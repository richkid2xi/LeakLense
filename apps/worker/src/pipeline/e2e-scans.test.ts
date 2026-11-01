import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runScan, type DerivedFetchFunction } from './engine'
import { safeFetchText } from '@leaklens/security'
import type { CheckStatus } from '@leaklens/shared'

describe('Phase 2B: Full Scan Pipeline End-to-End Suite against Local Harness', () => {
  let server: Server
  let port: number
  let baseUrl: string
  let currentScenario: 'vulnerable' | 'clean' | 'spa' | 'protected' | 'huge' = 'vulnerable'

  const origNodeEnv = process.env.NODE_ENV
  const origHarness = process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS

  // 1. Expected Results Manifest
  const EXPECTED_MANIFEST = {
    vulnerable: {
      expectedScoreBand: 'critical', // < 30
      checkStatuses: {
        'LL-CHECK-KEYS': 'issue_found' as CheckStatus,
        'LL-CHECK-ENV': 'issue_found' as CheckStatus,
        'LL-CHECK-GIT': 'issue_found' as CheckStatus,
        'LL-CHECK-SOURCEMAPS': 'issue_found' as CheckStatus,
        'LL-CHECK-CORS': 'issue_found' as CheckStatus,
        'LL-CHECK-SUPA-ANON': 'issue_found' as CheckStatus,
        'LL-CHECK-STORAGE': 'issue_found' as CheckStatus,
        'LL-CHECK-FIREBASE': 'issue_found' as CheckStatus,
      },
      expectedFindingTypes: [
        'LL-FILE-ENV',
        'LL-FILE-GIT',
        'LL-FILE-SOURCEMAP',
        'LL-CORS-001',
        'LL-SECRET-STRIPE',
        'LL-SECRET-SUPABASE-SERVICE-ROLE',
        'LL-SECRET-OPENAI',
        'LL-SECRET-ANTHROPIC',
        'LL-SECRET-GEMINI',
        'LL-SECRET-PAYSTACK',
        'LL-SECRET-FLUTTERWAVE',
        'LL-SECRET-TWILIO',
        'LL-SECRET-SENDGRID',
        'LL-SECRET-SLACK',
        'LL-SECRET-DISCORD',
        'LL-SECRET-GITHUB',
        'LL-SECRET-DATABASE',
        'LL-CHECK-SUPA-ANON',
        'LL-STOR-001',
        'LL-FIRE-001',
      ],
    },
    clean: {
      minScore: 100,
      checkStatuses: {
        'LL-CHECK-KEYS': 'passed' as CheckStatus,
        'LL-CHECK-ENV': 'passed' as CheckStatus,
        'LL-CHECK-GIT': 'passed' as CheckStatus,
        'LL-CHECK-SOURCEMAPS': 'passed' as CheckStatus,
        'LL-CHECK-CORS': 'passed' as CheckStatus,
        'LL-CHECK-SUPA-ANON': 'not_applicable' as CheckStatus,
        'LL-CHECK-STORAGE': 'not_applicable' as CheckStatus,
        'LL-CHECK-FIREBASE': 'not_applicable' as CheckStatus,
      },
      findingsCount: 0,
    },
    spaFallback: {
      checkStatuses: {
        'LL-CHECK-ENV': 'passed' as CheckStatus,
        'LL-CHECK-GIT': 'passed' as CheckStatus,
        'LL-CHECK-SOURCEMAPS': 'passed' as CheckStatus,
        'LL-CHECK-CORS': 'passed' as CheckStatus,
      },
      findingsCount: 0,
    },
    protectedSourceMap: {
      sourcemapsStatus: 'passed' as CheckStatus,
      sourcemapsReason: 'A source map is referenced but is not publicly readable',
      sourcemapFindingsCount: 0,
    },
    hugeBundle: {
      keysStatus: 'could_not_test' as CheckStatus,
      shouldNeverBePassed: true,
    },
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test'
    process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = 'true'

    server = createServer((req, res) => {
      const url = new URL(req.url || '/', `http://${req.headers.host}`)
      const path = url.pathname

      // CORS Preflight
      if (req.method === 'OPTIONS') {
        if (currentScenario === 'vulnerable') {
          res.writeHead(200, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Credentials': 'true',
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
          })
          res.end()
          return
        }
        res.writeHead(200, {
          'Access-Control-Allow-Origin': 'https://trusted.app',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
        })
        res.end()
        return
      }

      // 1. SCENARIO: VULNERABLE
      if (currentScenario === 'vulnerable') {
        if (url.searchParams.get('list-type') === '2' || url.searchParams.get('max-keys') === '1') {
          res.writeHead(200, { 'Content-Type': 'application/xml' })
          res.end('<ListBucketResult><Contents><Key>sensitive_export.csv</Key></Contents></ListBucketResult>')
          return
        }

        if (path === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(`
            <!doctype html>
            <html>
              <head>
                <title>Vulnerable Site</title>
                <script src="/bundle.js"></script>
              </head>
              <body>
                <div id="root">
                  <span>Supabase: https://mock-test.supabase.co</span>
                  <span>Firebase: https://mock-test.firebaseio.com</span>
                  <span>S3: https://mock-test.s3.amazonaws.com</span>
                </div>
              </body>
            </html>
          `)
          return
        }

        if (path === '/bundle.js') {
          const fakeSecrets = [
            `const stripeSecret = "${['sk', 'live', '51AbCdEfGhIjKlMnOpQrStUvWxYz0123456789'].join('_')}";`,
            `const supaSecret = "${['sbs', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('_')}";`,
            `const supaAnon = "${['sb', 'publishable', 'abcdefghijklmnopqrstuvwxyz012345'].join('_')}";`,
            `const openai = "${['sk', 'proj', '1234567890abcdefghijklmnopqrstuvwxyz1234567890abcdef'].join('-')}";`,
            `const anthropic = "${['sk', 'ant', 'api03', 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz'].join('-')}";`,
            `const geminiApiKey = "${['AIzaSy', 'B1234567890abcdefghijklmnopqrstuv'].join('')}";`,
            `const paystack = "${['sk', 'live', 'abcdef0123456789abcdef0123456789abcdef01'].join('_')}";`,
            `const flutterwave = "${['FLWSECK_TEST', 'abcdef0123456789abcdef0123456789', 'X'].join('-')}";`,
            `const twilioSid = "${['AC', '12345678901234567890123456789012'].join('')}";`,
            `const twilioToken = "${['SK', '12345678901234567890123456789012'].join('')}";`,
            `const sendgrid = "${['SG', 'abcdefghijklmnopqrstuv', '1234567890abcdefghijklmnopqrstuvwxyz12345'].join('.')}";`,
            `const slack = "${['xoxb', '123456789012', '123456789012', 'abcdefghijklmnopqrstuvwx'].join('-')}";`,
            `const discord = "${['https://discord.com/api/webhooks', '123456789012345678', 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123'].join('/')}";`,
            `const github = "${['ghp', '1234567890abcdefghijklmnopqrstuvwxyz'].join('_')}";`,
            `const database = "${['postgres:/', 'admin:supersecretpassword@db.example.com:5432/production'].join('/')}";`,
            '// Public by design tokens that MUST NOT trigger findings:',
            `const stripePub = "${['pk', 'live', '51AbCdEfGhIjKlMnOpQrStUvWxYz0123456789'].join('_')}";`,
            `const paystackPub = "${['pk', 'live', 'abcdef0123456789abcdef0123456789abcdef01'].join('_')}";`,
            `const flwPub = "${['FLWPUBK_TEST', 'abcdef0123456789abcdef', 'X'].join('-')}";`,
            '// BaaS code:',
            'const supaClient = "https://mock-test.supabase.co";',
            'const supa = supabase.from("profiles");',
            'const fbase = collection("users");',
            'const fbaseDb = "https://mock-test.firebaseio.com";',
            'const s3Bucket = "https://mock-test.s3.amazonaws.com";',
            '//# sourceMappingURL=/bundle.js.map',
          ].join('\n')

          res.writeHead(200, { 'Content-Type': 'application/javascript' })
          res.end(fakeSecrets)
          return
        }

        if (path === '/.env') {
          res.writeHead(200, { 'Content-Type': 'text/plain' })
          res.end('DATABASE_URL=postgres://user:pass@localhost:5432/prod\nJWT_SECRET=supersecretjwtkey')
          return
        }

        if (path === '/.git/HEAD') {
          res.writeHead(200, { 'Content-Type': 'text/plain' })
          res.end('ref: refs/heads/main\n')
          return
        }

        if (path === '/bundle.js.map') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              version: 3,
              file: 'bundle.js',
              sources: ['src/app.ts'],
              sourcesContent: ['export const secret = "super_unminified_source_content";'],
              mappings: 'AAAA;',
            }),
          )
          return
        }

        // Mock BaaS Endpoints
        if (path === '/rest/v1/profiles') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify([{ id: 1, email: 'leaked@test.com', role: 'admin' }]))
          return
        }

        if (path === '/.json') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ users: { user_1: { name: 'admin' } } }))
          return
        }
      }

      // 2. SCENARIO: CLEAN
      if (currentScenario === 'clean') {
        if (path === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(`
            <!doctype html>
            <html>
              <head><script src="/bundle.js"></script></head>
              <body><h1>Clean Portfolio</h1></body>
            </html>
          `)
          return
        }

        if (path === '/bundle.js') {
          res.writeHead(200, { 'Content-Type': 'application/javascript' })
          res.end('console.log("Safe client code without any keys or storage");')
          return
        }
      }

      // 3. SCENARIO: SPA FALLBACK
      if (currentScenario === 'spa') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end('<!doctype html><html><head><title>SPA</title></head><body><div id="app"></div></body></html>')
        return
      }

      // 4. SCENARIO: PROTECTED SOURCE MAP
      if (currentScenario === 'protected') {
        if (path === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end('<!doctype html><html><head><script src="/bundle.js"></script></head></html>')
          return
        }

        if (path === '/bundle.js') {
          res.writeHead(200, { 'Content-Type': 'application/javascript' })
          res.end('console.log("Protected app");\n//# sourceMappingURL=/bundle.js.map')
          return
        }

        if (path === '/bundle.js.map') {
          res.writeHead(403, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
          res.end('Forbidden')
          return
        }
      }

      // 5. SCENARIO: HUGE BUNDLE
      if (currentScenario === 'huge') {
        if (path === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end('<!doctype html><html><head><script src="/giant.js"></script></head></html>')
          return
        }

        if (path === '/giant.js') {
          const hugeBuffer = Buffer.alloc(6 * 1024 * 1024, 'a')
          res.writeHead(200, {
            'Content-Type': 'application/javascript',
            'Content-Length': hugeBuffer.length.toString(),
          })
          res.end(hugeBuffer)
          return
        }
      }

      // Default 404
      res.writeHead(404, { 'Content-Type': 'text/plain' })
      res.end('Not Found')
    })

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        if (address && typeof address === 'object') {
          port = address.port
          baseUrl = `http://127.0.0.1:${port}`
        }
        resolve()
      })
    })
  })

  afterAll(async () => {
    process.env.NODE_ENV = origNodeEnv
    if (origHarness !== undefined) {
      process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = origHarness
    } else {
      delete process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS
    }
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  it('1. End-to-end Scan against Vulnerable Site: matches expected manifest', async () => {
    currentScenario = 'vulnerable'

    const testDerivedFetcher: DerivedFetchFunction = async (targetUrl, limits, options) => {
      const parsed = new URL(targetUrl)
      const localUrl = `${baseUrl}${parsed.pathname}${parsed.search}`
      return safeFetchText(localUrl, '127.0.0.1', limits, {
        method: options?.method || 'GET',
        headers: options?.headers,
        body: options?.body,
      })
    }

    const result = await runScan(baseUrl, '127.0.0.1', {
      customDerivedFetcher: testDerivedFetcher,
    })

    // Exposure score must be in critical band (< 30)
    expect(result.exposureScore).toBeLessThan(30)
    expect(result.findings.length).toBeGreaterThanOrEqual(10)

    // Check statuses
    for (const [checkId, expectedStatus] of Object.entries(EXPECTED_MANIFEST.vulnerable.checkStatuses)) {
      const checkResult = result.checks.find(c => c.id === checkId)
      expect(checkResult, `Check ${checkId} should be present in results`).toBeDefined()
      expect(checkResult?.status, `Check ${checkId} status mismatch`).toBe(expectedStatus)
    }

    // Verify key findings exist
    for (const expectedType of EXPECTED_MANIFEST.vulnerable.expectedFindingTypes) {
      const found = result.findings.some(f => f.type === expectedType)
      expect(found, `Finding of type ${expectedType} should be detected`).toBe(true)
    }

    // Verify public by design keys are NOT in findings
    const stripePub = result.findings.find(f => f.maskedEvidence?.maskedValue?.includes('pk_live'))
    expect(stripePub).toBeUndefined()
    const paystackPub = result.findings.find(f => f.maskedEvidence?.maskedValue?.includes('pk_live_abcdef'))
    expect(paystackPub).toBeUndefined()
    const flutterwavePub = result.findings.find(f => f.maskedEvidence?.maskedValue?.includes('FLWPUBK'))
    expect(flutterwavePub).toBeUndefined()
  })

  it('2. End-to-end Scan against Clean Site: matches expected manifest', async () => {
    currentScenario = 'clean'
    const result = await runScan(baseUrl, '127.0.0.1')

    // Clean site: perfect score and no findings
    expect(result.exposureScore).toBeGreaterThanOrEqual(EXPECTED_MANIFEST.clean.minScore)
    expect(result.findings.length).toBe(EXPECTED_MANIFEST.clean.findingsCount)

    for (const [checkId, expectedStatus] of Object.entries(EXPECTED_MANIFEST.clean.checkStatuses)) {
      const checkResult = result.checks.find(c => c.id === checkId)
      expect(checkResult, `Check ${checkId} should be present in clean results`).toBeDefined()
      expect(checkResult?.status, `Check ${checkId} status mismatch`).toBe(expectedStatus)
    }
  })

  it('3. End-to-end Scan against SPA Fallback Site: rejects HTML and generates 0 false findings', async () => {
    currentScenario = 'spa'
    const result = await runScan(baseUrl, '127.0.0.1')

    // SPA fallback returns HTML for everything, which must NOT be classified as .env or .git or source map
    expect(result.findings.length).toBe(EXPECTED_MANIFEST.spaFallback.findingsCount)

    for (const [checkId, expectedStatus] of Object.entries(EXPECTED_MANIFEST.spaFallback.checkStatuses)) {
      const checkResult = result.checks.find(c => c.id === checkId)
      expect(checkResult?.status).toBe(expectedStatus)
    }
  })

  it('4. End-to-end Scan against Site with Protected Source Map: reports Passed with detail note', async () => {
    currentScenario = 'protected'
    const result = await runScan(baseUrl, '127.0.0.1')

    const sourcemapsCheck = result.checks.find(c => c.id === 'LL-CHECK-SOURCEMAPS')
    expect(sourcemapsCheck?.status).toBe(EXPECTED_MANIFEST.protectedSourceMap.sourcemapsStatus)
    expect(sourcemapsCheck?.reason).toBe(EXPECTED_MANIFEST.protectedSourceMap.sourcemapsReason)
    expect(result.findings.filter(f => f.type === 'LL-FILE-SOURCEMAP').length).toBe(
      EXPECTED_MANIFEST.protectedSourceMap.sourcemapFindingsCount,
    )
  })

  it('5. End-to-end Scan against Huge Bundle Site: hits size cap and reports could_not_test, NEVER Passed', async () => {
    currentScenario = 'huge'
    const result = await runScan(baseUrl, '127.0.0.1')

    const keysCheck = result.checks.find(c => c.id === 'LL-CHECK-KEYS')
    expect(keysCheck?.status).toBe(EXPECTED_MANIFEST.hugeBundle.keysStatus)
    expect(keysCheck?.status).not.toBe('passed')
    expect(keysCheck?.reason?.toLowerCase()).toMatch(/size limit|exceeded|truncat/)
  })
})
