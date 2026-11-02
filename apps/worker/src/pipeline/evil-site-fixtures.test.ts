import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import http from 'node:http'
import zlib from 'node:zlib'
import {
  safeFetchText,
  ResponseTruncatedError,
  RequestTimeoutError,
  sanitizeScannedText,
  sanitizeScannedUrl,
} from '@leaklens/security'
import { runScan } from './engine'
import { DEFAULT_SCAN_LIMITS, type ScanLimits } from '@leaklens/shared'

describe('Phase 4: Hostile Scanned Content & Evil Site Fixtures', () => {
  let server: http.Server
  let port: number
  let baseUrl: string
  const originalHarness = process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS

  const limits: ScanLimits = {
    ...DEFAULT_SCAN_LIMITS,
    maxResponseBytes: 256 * 1024,
    maxTotalBytes: 1024 * 1024,
    requestTimeoutMs: 1500,
    maxRedirects: 3,
    maxConcurrency: 2,
    maxAssets: 10,
    maxDepth: 1,
  }

  beforeAll(async () => {
    process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = 'true'
    server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', `http://127.0.0.1`)

      if (url.pathname === '/gzip-bomb') {
        // Gzip decompression bomb: highly compressible 5 MB buffer of zeroes
        const bigBuffer = Buffer.alloc(5 * 1024 * 1024, 0)
        const compressed = zlib.gzipSync(bigBuffer)
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Encoding': 'gzip',
          'Content-Length': String(compressed.length),
        })
        res.end(compressed)
        return
      }

      if (url.pathname.startsWith('/endless-redirect')) {
        const step = parseInt(url.searchParams.get('step') || '1', 10)
        res.writeHead(302, {
          Location: `/endless-redirect?step=${step + 1}`,
        })
        res.end()
        return
      }

      if (url.pathname === '/slow-drip') {
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        res.write('part1')
        setTimeout(() => {
          try {
            res.write('part2')
            res.end()
          } catch {}
        }, 3000)
        return
      }

      if (url.pathname === '/huge-headers') {
        // 32 KB of headers
        const headers: Record<string, string> = { 'Content-Type': 'text/html' }
        for (let i = 0; i < 35; i++) {
          headers[`X-Evil-Header-${i}`] = 'A'.repeat(1000)
        }
        res.writeHead(200, headers)
        res.end('<h1>Huge headers</h1>')
        return
      }

      if (url.pathname === '/lying-content-length') {
        // Claims 50 bytes via Content-Length or sends chunked stream exceeding limits
        res.writeHead(200, {
          'Content-Type': 'text/plain',
          'Transfer-Encoding': 'chunked',
        })
        res.write(Buffer.alloc(200 * 1024, 'X'))
        res.write(Buffer.alloc(200 * 1024, 'Y'))
        res.end()
        return
      }

      if (url.pathname === '/binary-garbage') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
        const randomBytes = Buffer.from([0x00, 0xff, 0xfe, 0x12, 0x07, 0x80, 0x99, 0x00, 0x1f])
        res.end(randomBytes)
        return
      }

      if (url.pathname === '/hostile-html') {
        const hostile = `
          <!DOCTYPE html>
          <html>
            <head>
              <title><script>alert("PWNED_TITLE")</script>Hostile Site\u202E\u2066[TROJAN]</title>
            </head>
            <body>
              <a href="javascript:alert('XSS_LINK')">Dangerous Link</a>
              <a href="data:text/html,<script>evil()</script>">Data Link</a>
              <script src="/evil.js"></script>
            </body>
          </html>
        `
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(hostile)
        return
      }

      res.writeHead(404)
      res.end('Not Found')
    })

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any
        port = addr.port
        baseUrl = `http://127.0.0.1:${port}`
        resolve()
      })
    })
  })

  afterAll(async () => {
    process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = originalHarness
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  it('1. Gzip Decompression Bomb: aborts when decompressed size exceeds limits, never crashing worker', async () => {
    await expect(
      safeFetchText(`${baseUrl}/gzip-bomb`, '127.0.0.1', limits),
    ).rejects.toThrow(ResponseTruncatedError)
  })

  it('2. Endless Redirects: terminates after maxRedirects limit, never infinite-looping', async () => {
    await expect(
      safeFetchText(`${baseUrl}/endless-redirect`, '127.0.0.1', limits),
    ).rejects.toThrow(/exceeded maximum redirect limit/)
  })

  it('3. Slow Drip / Slowloris Response: triggers hard timeout abort, never hanging worker threads', async () => {
    await expect(
      safeFetchText(`${baseUrl}/slow-drip`, '127.0.0.1', limits),
    ).rejects.toThrow(RequestTimeoutError)
  })

  it('4. Huge Headers Bomb: rejects responses with headers exceeding 16 KB', async () => {
    await expect(
      safeFetchText(`${baseUrl}/huge-headers`, '127.0.0.1', limits),
    ).rejects.toThrow()
  })

  it('5. Lying Content-Length: halts streaming immediately once actual byte limit is exceeded', async () => {
    await expect(
      safeFetchText(`${baseUrl}/lying-content-length`, '127.0.0.1', limits),
    ).rejects.toThrow(ResponseTruncatedError)
  })

  it('6. Binary Garbage Stream: parses safely without unhandled exceptions', async () => {
    const res = await safeFetchText(`${baseUrl}/binary-garbage`, '127.0.0.1', limits)
    expect(res.status).toBe(200)
    expect(res.bytes).toBeGreaterThan(0)
  })

  it('7. Hostile HTML Sanitization: neutralizes script tags, bidi Trojan Source, and javascript: links', async () => {
    const res = await safeFetchText(`${baseUrl}/hostile-html`, '127.0.0.1', limits)
    expect(res.status).toBe(200)

    // Verify sanitizer cleans title
    const sanitizedTitle = sanitizeScannedText('<script>alert("PWNED_TITLE")</script>Hostile Site\u202E\u2066[TROJAN]', {
      stripHtmlTags: true,
    })
    expect(sanitizedTitle).not.toContain('<script>')
    expect(sanitizedTitle).not.toContain('\u202E')
    expect(sanitizedTitle).toBe('alert("PWNED_TITLE")Hostile Site[TROJAN]')

    // Verify dangerous URI schemes are rejected
    expect(sanitizeScannedUrl("javascript:alert('XSS_LINK')")).toBeNull()
    expect(sanitizeScannedUrl('data:text/html,<script>evil()</script>')).toBeNull()
  })

  it('8. Full Engine Resiliency: runScan against evil gzip-bomb target records could_not_test and never Passed', async () => {
    const scanResult = await runScan(`${baseUrl}/gzip-bomb`, '127.0.0.1', {
      customLimits: limits,
    })

    expect(scanResult).toBeDefined()
    expect(scanResult.exposureScore).toBe(100)
    const failedChecks = scanResult.checks.filter((c: any) => c.status === 'could_not_test')
    expect(failedChecks.length).toBeGreaterThan(0)
    expect(failedChecks.some((c) => c.reason?.includes('exceeded') || c.reason?.includes('failed'))).toBe(true)
    // NEVER falsely report passed
    expect(scanResult.checks.every((c: any) => c.status !== 'passed')).toBe(true)
  })
})
