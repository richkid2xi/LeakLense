import { isTruncatedOrTimeout, type SafeResponse } from '@leaklens/security'

export interface DiscoveredChunk {
  url: string
  depth: number
  body: string
  bytes: number
}

export interface DiscoveredSourceMapRef {
  sourceMapUrl: string
  assetUrl: string
}

export interface ChunkDiscoveryResult {
  chunks: DiscoveredChunk[]
  sourceMaps: DiscoveredSourceMapRef[]
  thirdPartyAssets: string[]
  limitHit: {
    hit: boolean
    reason?: string
    limitType?: 'max_files' | 'max_total_bytes' | 'max_file_bytes' | 'timeout'
  }
  totalBytes: number
  filesCount: number
}

export interface ChunkDiscoveryLimits {
  maxDepth: number // default 3
  maxFiles: number // default 60
  maxTotalBytes: number // default 25 MB (25,000,000)
  maxFileBytes: number // default 5 MB (5,000,000)
  concurrency: number // default 4
}

export const DEFAULT_CHUNK_LIMITS: ChunkDiscoveryLimits = {
  maxDepth: 3,
  maxFiles: 60,
  maxTotalBytes: 25_000_000,
  maxFileBytes: 5_000_000,
  concurrency: 4,
}

/**
 * Normalizes an asset URL candidate against a base URL:
 * - Resolves relative paths
 * - Removes URL fragment/hash
 * - Verifies http/https protocol
 */
export function normalizeAssetUrl(candidate: string, baseUrl: string): string | null {
  if (!candidate || typeof candidate !== 'string') return null
  let trimmed = candidate.trim()
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('javascript:')) {
    return null
  }

  // Handle bundler-relative assets like "assets/chunk.js" or "static/chunks/..."
  // In SPA bundles, these are almost universally served from root "/assets/..." or "/static/..."
  if ((trimmed.startsWith('assets/') || trimmed.startsWith('static/') || trimmed.startsWith('_next/')) && !trimmed.startsWith('http')) {
    trimmed = `/${trimmed}`
  }

  try {
    const parsed = new URL(trimmed, baseUrl)
    if (!['http:', 'https:'].includes(parsed.protocol)) return null
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return null
  }
}

/**
 * Extracts script and modulepreload URLs from HTML documents.
 */
export function extractChunkUrlsFromHtml(
  html: string,
  baseUrl: string,
  verifiedHostname: string,
): { sameHostUrls: string[]; thirdPartyUrls: string[] } {
  const sameHost = new Set<string>()
  const thirdParty = new Set<string>()

  // 1. <script src="...">
  const scriptRegex = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
  for (const match of html.matchAll(scriptRegex)) {
    const raw = match[1]
    if (!raw) continue
    const normalized = normalizeAssetUrl(raw, baseUrl)
    if (!normalized) continue

    const parsed = new URL(normalized)
    if (parsed.hostname.toLowerCase() === verifiedHostname.toLowerCase()) {
      sameHost.add(normalized)
    } else {
      thirdParty.add(normalized)
    }
  }

  // 2. <link rel="modulepreload|preload" href="...">
  const linkRegex = /<link\b[^>]*\brel\s*=\s*["'](?:modulepreload|preload)["'][^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi
  for (const match of html.matchAll(linkRegex)) {
    const raw = match[1]
    if (!raw) continue
    const normalized = normalizeAssetUrl(raw, baseUrl)
    if (!normalized) continue

    const parsed = new URL(normalized)
    if (parsed.hostname.toLowerCase() === verifiedHostname.toLowerCase()) {
      sameHost.add(normalized)
    } else {
      thirdParty.add(normalized)
    }
  }

  // 3. Inline scripts: inspect for Next.js build manifest or inline dynamic imports
  const inlineScriptRegex = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
  for (const match of html.matchAll(inlineScriptRegex)) {
    const inlineCode = match[1]
    if (!inlineCode) continue
    const inlineExtracted = extractChunkUrlsFromJs(inlineCode, baseUrl, verifiedHostname)
    for (const u of inlineExtracted.sameHostUrls) sameHost.add(u)
    for (const u of inlineExtracted.thirdPartyUrls) thirdParty.add(u)
  }

  return {
    sameHostUrls: Array.from(sameHost),
    thirdPartyUrls: Array.from(thirdParty),
  }
}

/**
 * Extracts JavaScript chunk URLs from JavaScript bundle bodies.
 */
export function extractChunkUrlsFromJs(
  code: string,
  baseUrl: string,
  verifiedHostname: string,
): { sameHostUrls: string[]; thirdPartyUrls: string[]; sourceMapUrl?: string } {
  const sameHost = new Set<string>()
  const thirdParty = new Set<string>()
  let sourceMapUrl: string | undefined

  const addCandidate = (raw: string, base: string = baseUrl) => {
    const normalized = normalizeAssetUrl(raw, base)
    if (!normalized) return

    const parsed = new URL(normalized)
    if (parsed.hostname.toLowerCase() === verifiedHostname.toLowerCase()) {
      sameHost.add(normalized)
    } else {
      thirdParty.add(normalized)
    }
  }

  // 1. Static import("...") and import('...')
  const importRegex = /\bimport\s*\(\s*["']([^"'\r\n]+)["']\s*\)/g
  for (const match of code.matchAll(importRegex)) {
    const raw = match[1]
    if (raw) addCandidate(raw)
  }

  // 2. Vite __vite__mapDeps arrays
  const viteIndex = code.indexOf('__vite__mapDeps')
  if (viteIndex !== -1) {
    const slice = code.slice(viteIndex, viteIndex + 4000)
    const viteChunkRegex = /["']([^"'\r\n]+\.js(?:[\?#][^"'\r\n]*)?)["']/g
    for (const match of slice.matchAll(viteChunkRegex)) {
      if (match[1]) addCandidate(match[1])
    }
  }

  // 3. Webpack publicPath & chunk filename maps
  let webpackPublicPath = '/'
  const publicPathMatch = code.match(/__webpack_require__\.p\s*=\s*["']([^"']+)["']/)
  if (publicPathMatch && publicPathMatch[1]) {
    webpackPublicPath = publicPathMatch[1]
  }

  const webpackMapMatch = code.match(/\{(?:\s*[0-9]+:\s*["'][a-zA-Z0-9_-]+["']\s*,?)+\s*\}/g)
  if (webpackMapMatch) {
    for (const block of webpackMapMatch) {
      const hashRegex = /:\s*["']([a-zA-Z0-9_-]+)["']/g
      for (const hashMatch of block.matchAll(hashRegex)) {
        if (hashMatch[1]) {
          addCandidate(`${webpackPublicPath}static/chunks/${hashMatch[1]}.js`)
        }
      }
    }
  }

  // 4. Next.js chunks: _next/static/chunks/... and build manifests
  const nextChunkRegex = /["']((?:(?:\/_next\/)?static\/chunks\/)[a-zA-Z0-9_\-\.\/]+?\.js)["']/g
  for (const match of code.matchAll(nextChunkRegex)) {
    let p = match[1]!
    if (!p.startsWith('/_next/') && !p.startsWith('http')) {
      p = `/_next/${p.replace(/^\//, '')}`
    }
    addCandidate(p)
  }

  // Next.js build manifest script reference discovery
  const nextManifestRegex = /["'](\/_next\/static\/[a-zA-Z0-9_-]+\/(?:_buildManifest|_ssgManifest)\.js)["']/g
  for (const match of code.matchAll(nextManifestRegex)) {
    if (match[1]) addCandidate(match[1])
  }

  // 5. Service Worker precache lists
  if (code.includes('__WB_MANIFEST') || code.includes('precacheAndRoute')) {
    const precacheItemRegex = /\{\s*url\s*:\s*["']([^"'\r\n]+)["']/g
    for (const match of code.matchAll(precacheItemRegex)) {
      if (match[1]) addCandidate(match[1])
    }
  }

  // 6. sourceMappingURL reference
  const mapMatch = code.match(/\/[#@]\s*sourceMappingURL=([^\s]+)/)
  if (mapMatch && mapMatch[1]) {
    const rawMap = mapMatch[1]
    const normalizedMap = normalizeAssetUrl(rawMap, baseUrl)
    if (normalizedMap) {
      const parsedMap = new URL(normalizedMap)
      if (parsedMap.hostname.toLowerCase() === verifiedHostname.toLowerCase()) {
        sourceMapUrl = normalizedMap
      }
    }
  }

  return {
    sameHostUrls: Array.from(sameHost),
    thirdPartyUrls: Array.from(thirdParty),
    sourceMapUrl,
  }
}

/**
 * Traverses JavaScript bundles breadth-first (BFS):
 * - Depth max 3
 * - Max 60 files total
 * - Max 25 MB total bytes
 * - Max 5 MB per individual file
 * - Concurrency 4
 * - Same-host scope lock
 * - Detects sourceMappingURL references
 * - De-duplicates by normalized URL
 */
export async function discoverAndFetchChunks(
  rootUrl: string,
  rootHtml: string,
  verifiedHostname: string,
  fetchText: (url: string) => Promise<SafeResponse>,
  customLimits: Partial<ChunkDiscoveryLimits> = {},
): Promise<ChunkDiscoveryResult> {
  const limits: ChunkDiscoveryLimits = { ...DEFAULT_CHUNK_LIMITS, ...customLimits }

  const discoveredChunks: DiscoveredChunk[] = []
  const discoveredSourceMaps: DiscoveredSourceMapRef[] = []
  const thirdPartyAssets = new Set<string>()
  const visitedUrls = new Set<string>()

  let totalBytes = 0
  let filesCount = 0
  let limitHit: ChunkDiscoveryResult['limitHit'] = { hit: false }

  // Level 0: HTML initial extraction
  const initial = extractChunkUrlsFromHtml(rootHtml, rootUrl, verifiedHostname)
  for (const tp of initial.thirdPartyUrls) {
    thirdPartyAssets.add(tp)
  }

  let currentLevel: Array<{ url: string; depth: number }> = initial.sameHostUrls.map(url => ({
    url,
    depth: 1,
  }))

  for (const item of currentLevel) {
    visitedUrls.add(item.url)
  }

  // BFS loop by depth levels (1 -> 2 -> 3)
  for (let currentDepth = 1; currentDepth <= limits.maxDepth; currentDepth++) {
    if (currentLevel.length === 0 || limitHit.hit) break

    const nextLevelQueue: Array<{ url: string; depth: number }> = []

    // Concurrently fetch level items with a worker pool capped at limits.concurrency
    let itemIdx = 0
    const workers = Array.from({ length: Math.min(limits.concurrency, currentLevel.length) }, async () => {
      while (itemIdx < currentLevel.length) {
        if (limitHit.hit) return

        if (filesCount >= limits.maxFiles) {
          limitHit = {
            hit: true,
            limitType: 'max_files',
            reason: `Discovered files reached safety limit (${limits.maxFiles} files).`,
          }
          return
        }

        const currentIndex = itemIdx++
        const item = currentLevel[currentIndex]
        if (!item) return

        filesCount++

        try {
          const response = await fetchText(item.url)

          if (response.bytes > limits.maxFileBytes) {
            limitHit = {
              hit: true,
              limitType: 'max_file_bytes',
              reason: `Asset exceeded single-file size cap of ${Math.round(limits.maxFileBytes / 1_000_000)} MB: ${item.url}`,
            }
            return
          }

          if (totalBytes + response.bytes > limits.maxTotalBytes) {
            limitHit = {
              hit: true,
              limitType: 'max_total_bytes',
              reason: `Cumulative bundle size exceeded total safety limit of ${Math.round(limits.maxTotalBytes / 1_000_000)} MB.`,
            }
            return
          }

          totalBytes += response.bytes

          discoveredChunks.push({
            url: item.url,
            depth: item.depth,
            body: response.body,
            bytes: response.bytes,
          })

          const extracted = extractChunkUrlsFromJs(response.body, item.url, verifiedHostname)

          if (extracted.sourceMapUrl) {
            discoveredSourceMaps.push({
              sourceMapUrl: extracted.sourceMapUrl,
              assetUrl: item.url,
            })
          }

          for (const tp of extracted.thirdPartyUrls) {
            thirdPartyAssets.add(tp)
          }

          if (item.depth < limits.maxDepth) {
            for (const nextUrl of extracted.sameHostUrls) {
              if (!visitedUrls.has(nextUrl)) {
                visitedUrls.add(nextUrl)
                nextLevelQueue.push({ url: nextUrl, depth: item.depth + 1 })
              }
            }
          }
        } catch (err: unknown) {
          const check = isTruncatedOrTimeout(err)
          if (check.isTruncated || check.isTimeout) {
            limitHit = {
              hit: true,
              limitType: 'timeout',
              reason: check.reason,
            }
          }
        }
      }
    })

    await Promise.all(workers)
    currentLevel = nextLevelQueue
  }

  return {
    chunks: discoveredChunks,
    sourceMaps: discoveredSourceMaps,
    thirdPartyAssets: Array.from(thirdPartyAssets),
    limitHit,
    totalBytes,
    filesCount,
  }
}
