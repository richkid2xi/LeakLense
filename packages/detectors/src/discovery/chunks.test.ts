import { describe, it, expect } from 'vitest'
import {
  extractChunkUrlsFromHtml,
  extractChunkUrlsFromJs,
  discoverAndFetchChunks,
} from './chunks'
import type { SafeResponse } from '@leaklens/security'

describe('Deep Chunk Discovery (BFS, Same-Host Scope, Multi-Bundler Support)', () => {
  const verifiedHostname = 'myapp.test'
  const rootUrl = 'https://myapp.test/'

  it('extracts script and modulepreload tags from HTML and separates third-party hosts', () => {
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <link rel="modulepreload" href="/assets/vendor-123.js">
          <link rel="preload" as="script" href="https://myapp.test/assets/runtime.js">
          <script src="https://www.googletagmanager.com/gtm.js?id=GTM-123"></script>
          <script src="/static/js/main.js"></script>
        </head>
        <body>
          <script src="https://cdn.jsdelivr.net/npm/axios/dist/axios.min.js"></script>
        </body>
      </html>
    `

    const result = extractChunkUrlsFromHtml(html, rootUrl, verifiedHostname)
    expect(result.sameHostUrls).toContain('https://myapp.test/assets/vendor-123.js')
    expect(result.sameHostUrls).toContain('https://myapp.test/assets/runtime.js')
    expect(result.sameHostUrls).toContain('https://myapp.test/static/js/main.js')
    expect(result.sameHostUrls).toHaveLength(3)

    expect(result.thirdPartyUrls).toContain('https://www.googletagmanager.com/gtm.js?id=GTM-123')
    expect(result.thirdPartyUrls).toContain('https://cdn.jsdelivr.net/npm/axios/dist/axios.min.js')
    expect(result.thirdPartyUrls).toHaveLength(2)
  })

  it('extracts dynamic imports, Vite mapDeps, Webpack maps, Next.js chunks, and Service Worker precache', () => {
    const code = `
      // Dynamic import
      const loadProfile = () => import("./pages/profile-456.js");
      const loadSettings = () => import('/chunks/settings.js');
      // External import
      import("https://external-cdn.test/lib.js");

      // Vite mapDeps
      const __vite__mapDeps = (i, m = __vite__mapDeps, d = (m.f || (m.f = ["assets/chart-789.js", "assets/table-012.js"]))) => i.map(i => d[i]);

      // Webpack publicPath and chunk map
      __webpack_require__.p = "/";
      const webpackChunks = { 101: "auth-chunk", 102: "dashboard-chunk" };

      // Next.js static chunk references
      self.__BUILD_MANIFEST = {
        "/": ["static/chunks/pages/index-111.js", "static/chunks/main-222.js"]
      };

      // Service worker precache
      self.__WB_MANIFEST = [
        { url: "assets/sw-helper-333.js", revision: "abc" },
        { url: "https://thirdparty.test/sw-extra.js", revision: "def" }
      ];

      ` + '//' + `# sourceMappingURL=bundle.js.map
    `

    const result = extractChunkUrlsFromJs(code, 'https://myapp.test/assets/app.js', verifiedHostname)

    // Dynamic imports
    expect(result.sameHostUrls).toContain('https://myapp.test/assets/pages/profile-456.js')
    expect(result.sameHostUrls).toContain('https://myapp.test/chunks/settings.js')

    // Vite mapDeps
    expect(result.sameHostUrls).toContain('https://myapp.test/assets/chart-789.js')
    expect(result.sameHostUrls).toContain('https://myapp.test/assets/table-012.js')

    // Webpack chunks
    expect(result.sameHostUrls).toContain('https://myapp.test/static/chunks/auth-chunk.js')
    expect(result.sameHostUrls).toContain('https://myapp.test/static/chunks/dashboard-chunk.js')

    // Next.js chunks
    expect(result.sameHostUrls).toContain('https://myapp.test/_next/static/chunks/pages/index-111.js')
    expect(result.sameHostUrls).toContain('https://myapp.test/_next/static/chunks/main-222.js')

    // Service Worker precache
    expect(result.sameHostUrls).toContain('https://myapp.test/assets/sw-helper-333.js')

    // Third-party host protection
    expect(result.thirdPartyUrls).toContain('https://external-cdn.test/lib.js')
    expect(result.thirdPartyUrls).toContain('https://thirdparty.test/sw-extra.js')

    // Source map
    expect(result.sourceMapUrl).toBe('https://myapp.test/assets/bundle.js.map')
  })

  it('performs BFS traversal up to depth 3 and de-duplicates normalized URLs', async () => {
    const mockFiles: Record<string, string> = {
      'https://myapp.test/': '<script src="/depth1.js"></script>',
      'https://myapp.test/depth1.js': 'import("/depth2.js"); import("/depth1.js");',
      'https://myapp.test/depth2.js': 'import("/depth3.js");',
      'https://myapp.test/depth3.js': 'import("/depth4.js");',
      'https://myapp.test/depth4.js': 'console.log("too deep");',
    }

    const mockFetch = async (url: string): Promise<SafeResponse> => {
      const body = mockFiles[url] || ''
      return {
        url,
        status: 200,
        headers: new Headers(),
        body,
        bytes: Buffer.byteLength(body),
      }
    }

    const result = await discoverAndFetchChunks(
      rootUrl,
      mockFiles['https://myapp.test/']!,
      verifiedHostname,
      mockFetch,
      { maxDepth: 3 },
    )

    const urls = result.chunks.map(c => c.url)
    expect(urls).toContain('https://myapp.test/depth1.js')
    expect(urls).toContain('https://myapp.test/depth2.js')
    expect(urls).toContain('https://myapp.test/depth3.js')
    expect(urls).not.toContain('https://myapp.test/depth4.js')

    expect(result.chunks.find(c => c.url === 'https://myapp.test/depth1.js')?.depth).toBe(1)
    expect(result.chunks.find(c => c.url === 'https://myapp.test/depth2.js')?.depth).toBe(2)
    expect(result.chunks.find(c => c.url === 'https://myapp.test/depth3.js')?.depth).toBe(3)
  })

  it('triggers limitHit when maxFiles limit (e.g. 3) is exceeded', async () => {
    const html = `
      <script src="/file1.js"></script>
      <script src="/file2.js"></script>
      <script src="/file3.js"></script>
      <script src="/file4.js"></script>
      <script src="/file5.js"></script>
    `

    const mockFetch = async (url: string): Promise<SafeResponse> => ({
      url,
      status: 200,
      headers: new Headers(),
      body: 'console.log(1);',
      bytes: 15,
    })

    const result = await discoverAndFetchChunks(
      rootUrl,
      html,
      verifiedHostname,
      mockFetch,
      { maxFiles: 3, concurrency: 1 },
    )

    expect(result.limitHit.hit).toBe(true)
    expect(result.limitHit.limitType).toBe('max_files')
    expect(result.filesCount).toBe(3)
  })

  it('triggers limitHit when single file size cap (5 MB) is exceeded', async () => {
    const html = '<script src="/huge.js"></script>'
    const mockFetch = async (url: string): Promise<SafeResponse> => ({
      url,
      status: 200,
      headers: new Headers(),
      body: 'x',
      bytes: 6_000_000,
    })

    const result = await discoverAndFetchChunks(
      rootUrl,
      html,
      verifiedHostname,
      mockFetch,
      { maxFileBytes: 5_000_000 },
    )

    expect(result.limitHit.hit).toBe(true)
    expect(result.limitHit.limitType).toBe('max_file_bytes')
  })

  it('triggers limitHit when total byte cap (25 MB) is exceeded', async () => {
    const html = '<script src="/file1.js"></script><script src="/file2.js"></script>'
    const mockFetch = async (url: string): Promise<SafeResponse> => ({
      url,
      status: 200,
      headers: new Headers(),
      body: 'x',
      bytes: 15_000_000,
    })

    const result = await discoverAndFetchChunks(
      rootUrl,
      html,
      verifiedHostname,
      mockFetch,
      { maxTotalBytes: 25_000_000, maxFileBytes: 20_000_000 },
    )

    expect(result.limitHit.hit).toBe(true)
    expect(result.limitHit.limitType).toBe('max_total_bytes')
  })
})
