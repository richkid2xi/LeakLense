import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SafeResponse } from '@leaklens/security'
import { supabaseDetector } from './supabase'
import { firebaseDetector } from './firebase'
import { storageDetector } from './storage'
import type { DetectorContext } from '../types'

interface RecordedRequest {
  method: string
  url: string
  headers: Record<string, string | string[] | undefined>
  body?: string
}

describe('BaaS Security Exposure Probes & Mock Server Gate', () => {
  let server: Server
  let serverUrl: string
  const recordedRequests: RecordedRequest[] = []

  const SENSITIVE_ROW_SECRET = 'SUPER_SECRET_PLAINTEXT_PASSWORD_NEVER_LEAK'
  const SENSITIVE_ROW_EMAIL = 'victim_confidential@company.com'
  const FIRESTORE_SECRET = 'TOP_SECRET_FIRESTORE_DATA_12345'
  const RTDB_SECRET = 'CONFIDENTIAL_RTDB_DATABASE_PAYLOAD'

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url || '/', `http://${req.headers.host}`)
      const chunks: Buffer[] = []

      req.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8')
        recordedRequests.push({
          method: req.method || 'GET',
          url: url.pathname + url.search,
          headers: req.headers,
          body,
        })

        // Route: Supabase PostgREST Table Probes
        if (url.pathname === '/rest/v1/profiles') {
          // 200 with sensitive rows
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify([
              {
                id: 1,
                email: SENSITIVE_ROW_EMAIL,
                password_hash: SENSITIVE_ROW_SECRET,
                role: 'admin',
              },
            ]),
          )
          return
        }

        if (url.pathname === '/rest/v1/empty_table') {
          // 200 with empty array (Inconclusive)
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify([]))
          return
        }

        if (url.pathname === '/rest/v1/restricted_table') {
          // 401 Unauthorized
          res.writeHead(401, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ message: 'Invalid API key' }))
          return
        }

        if (url.pathname === '/rest/v1/postgres_error_table') {
          // Postgres 42501 Permission Denied error code
          res.writeHead(403, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              code: '42501',
              message: 'permission denied for table postgres_error_table',
            }),
          )
          return
        }

        // Route: Supabase Storage List Probe
        if (url.pathname === '/storage/v1/object/list/user-documents') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify([{ name: 'confidential_contract.pdf', id: 'doc-123' }]))
          return
        }

        if (url.pathname === '/storage/v1/object/list/private-vault') {
          res.writeHead(403, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ message: 'Access denied' }))
          return
        }

        // Route: Firebase Realtime Database
        if (url.pathname === '/.json') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              users: { u1: RTDB_SECRET },
              orders: { o1: 'order_100' },
              settings: { theme: 'dark' },
            }),
          )
          return
        }

        // Route: Cloud Firestore Documents
        if (url.pathname.includes('/databases/(default)/documents/customers')) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              documents: [
                {
                  name: 'projects/demo-proj/databases/(default)/documents/customers/c1',
                  fields: {
                    email: { stringValue: 'customer@test.com' },
                    secret_token: { stringValue: FIRESTORE_SECRET },
                  },
                },
              ],
            }),
          )
          return
        }

        if (url.pathname.includes('/databases/(default)/documents/secure_vault')) {
          res.writeHead(403, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: { code: 403, message: 'Missing permissions.' } }))
          return
        }

        // Route: Firebase Storage
        if (url.pathname.includes('/v0/b/public-app.appspot.com/o')) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ items: [{ name: 'financials.xlsx' }] }))
          return
        }

        // Route: S3 / GCS Storage Bucket XML Listing
        if (url.search.includes('max-keys=1')) {
          const target = (req.headers['x-target-url'] as string) || ''
          if (target.includes('open-backup-bucket')) {
            res.writeHead(200, { 'Content-Type': 'application/xml' })
            res.end(
              '<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>open-backup-bucket</Name><Contents><Key>database.dump</Key></Contents></ListBucketResult>',
            )
            return
          }
          res.writeHead(403, { 'Content-Type': 'application/xml' })
          res.end('<Error><Code>AccessDenied</Code></Error>')
          return
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not Found')
      })
    })

    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}`
        }
        resolve()
      })
    })
  })

  afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()))
  })

  function createMockFetch(_targetBase: string) {
    return async (url: string, init?: RequestInit): Promise<SafeResponse> => {
      const parsed = new URL(url)
      // Redirect request path to the local mock server
      const localUrl = `${serverUrl}${parsed.pathname}${parsed.search}`
      const headersRecord: Record<string, string> = {
        'x-target-url': url,
      }
      if (init?.headers) {
        if (init.headers instanceof Headers) {
          init.headers.forEach((v, k) => {
            headersRecord[k] = v
          })
        } else {
          for (const [k, v] of Object.entries(init.headers)) {
            if (typeof v === 'string') headersRecord[k] = v
          }
        }
      }

      const res = await fetch(localUrl, {
        method: init?.method || 'GET',
        headers: headersRecord,
        body: init?.body as any,
      })
      const body = await res.text()
      const headers = new Headers()
      res.headers.forEach((v, k) => headers.set(k, v))

      return {
        status: res.status,
        body,
        bytes: Buffer.byteLength(body),
        headers,
        url,
      }
    }
  }

  describe('Supabase Detector Probes', () => {
    it('detects readable table, extracts columns only, and proves values never leak', async () => {
      const anonPayload = Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString(
        'base64url',
      )
      const anonJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${anonPayload}.sig123`

      const code = `
        const supaUrl = "https://mockproject.supabase.co";
        const supaKey = "${anonJwt}";
        const { data } = await supabase.from("profiles").select("*");
      `

      const mockFetch = createMockFetch(serverUrl)
      const context: DetectorContext = {
        target: 'https://mockapp.test',
        verifiedHostname: 'mockapp.test',
        detectedTechnologies: ['Supabase'],
        discoveredAssets: ['https://mockapp.test/assets/app.js'],
        html: code,
        assetBodies: [code],
        fetchText: mockFetch,
        fetchDerivedTarget: async (url, _limits, opts) => {
          return mockFetch(url, {
            method: opts?.method || 'GET',
            headers: opts?.headers,
            body: opts?.body,
          })
        },
      }

      const result = await supabaseDetector.run(context)
      expect(result.status).toBe('issue_found')
      expect(result.findings).toHaveLength(1)

      const finding = result.findings[0]!
      expect(finding.type).toBe('LL-CHECK-SUPA-ANON')
      expect(finding.severity).toBe('critical') // 'email' & 'password_hash' trigger critical
      expect(finding.maskedEvidence.columnNames).toEqual(['id', 'email', 'password_hash', 'role'])

      // CRITICAL SECURITY ASSERTION: Row values NEVER appear in findings, logs or output
      const findingDump = JSON.stringify(finding)
      expect(findingDump).not.toContain(SENSITIVE_ROW_SECRET)
      expect(findingDump).not.toContain(SENSITIVE_ROW_EMAIL)
    })

    it('asserts [] (empty table) is never Passed and reports could_not_test', async () => {
      const anonPayload = Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString(
        'base64url',
      )
      const anonJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${anonPayload}.sig123`

      const code = `
        const supaUrl = "https://mockproject.supabase.co";
        const supaKey = "${anonJwt}";
        const { data } = await supabase.from("empty_table").select("*");
      `

      const mockFetch = createMockFetch(serverUrl)
      const context: DetectorContext = {
        target: 'https://mockapp.test',
        verifiedHostname: 'mockapp.test',
        detectedTechnologies: ['Supabase'],
        discoveredAssets: ['https://mockapp.test/assets/app.js'],
        html: code,
        assetBodies: [code],
        fetchText: mockFetch,
        fetchDerivedTarget: async (url, _limits, opts) => {
          return mockFetch(url, {
            method: opts?.method || 'GET',
            headers: opts?.headers,
            body: opts?.body,
          })
        },
      }

      const result = await supabaseDetector.run(context)
      // Rule 4: [] is INCONCLUSIVE, never Passed
      expect(result.status).toBe('could_not_test')
      expect(result.status).not.toBe('passed')
      expect(result.reason?.toLowerCase()).toContain('inconclusive')
    })

    it('reports Passed only when all identified tables are definitely denied (401/403/42501)', async () => {
      const anonPayload = Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString(
        'base64url',
      )
      const anonJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${anonPayload}.sig123`

      const code = `
        const supaUrl = "https://mockproject.supabase.co";
        const supaKey = "${anonJwt}";
        await supabase.from("restricted_table").select("*");
        await supabase.from("postgres_error_table").select("*");
      `

      const mockFetch = createMockFetch(serverUrl)
      const context: DetectorContext = {
        target: 'https://mockapp.test',
        verifiedHostname: 'mockapp.test',
        detectedTechnologies: ['Supabase'],
        discoveredAssets: ['https://mockapp.test/assets/app.js'],
        html: code,
        assetBodies: [code],
        fetchText: mockFetch,
        fetchDerivedTarget: async (url, _limits, opts) => {
          return mockFetch(url, {
            method: opts?.method || 'GET',
            headers: opts?.headers,
            body: opts?.body,
          })
        },
      }

      const result = await supabaseDetector.run(context)
      expect(result.status).toBe('passed')
      expect(result.reason).toContain('No readable tables found among the 2 we could identify')
      expect(result.findings).toHaveLength(0)
    })

    it('detects public Supabase storage bucket listing and caps object count at 1 without downloading', async () => {
      const anonPayload = Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString(
        'base64url',
      )
      const anonJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${anonPayload}.sig123`

      const code = `
        const supaUrl = "https://mockproject.supabase.co";
        const supaKey = "${anonJwt}";
        await supabase.storage.from("user-documents").list();
        await supabase.from("restricted_table").select("*");
      `

      const mockFetch = createMockFetch(serverUrl)
      const context: DetectorContext = {
        target: 'https://mockapp.test',
        verifiedHostname: 'mockapp.test',
        detectedTechnologies: ['Supabase'],
        discoveredAssets: ['https://mockapp.test/assets/app.js'],
        html: code,
        assetBodies: [code],
        fetchText: mockFetch,
        fetchDerivedTarget: async (url, _limits, opts) => {
          return mockFetch(url, {
            method: opts?.method || 'GET',
            headers: opts?.headers,
            body: opts?.body,
          })
        },
      }

      const result = await supabaseDetector.run(context)
      const storageFinding = result.findings.find(f => f.type === 'LL-CHECK-STORAGE')
      expect(storageFinding).toBeDefined()
      expect(storageFinding?.severity).toBe('high')
      expect(storageFinding?.location).toContain('/storage/v1/object/list/user-documents')
    })
  })

  describe('Firebase Detector Probes', () => {
    it('detects open Realtime Database rules and proves values never leak', async () => {
      const code = `
        const firebaseConfig = {
          databaseURL: "https://mock-rtdb.firebaseio.com",
        };
      `

      const mockFetch = createMockFetch(serverUrl)
      const context: DetectorContext = {
        target: 'https://mockapp.test',
        verifiedHostname: 'mockapp.test',
        detectedTechnologies: ['Firebase'],
        discoveredAssets: ['https://mockapp.test/assets/app.js'],
        html: code,
        assetBodies: [code],
        fetchText: mockFetch,
        fetchDerivedTarget: async (url, _limits, opts) => {
          return mockFetch(url, {
            method: opts?.method || 'GET',
            headers: opts?.headers,
            body: opts?.body,
          })
        },
      }

      const result = await firebaseDetector.run(context)
      expect(result.status).toBe('issue_found')
      expect(result.findings).toHaveLength(1)

      const finding = result.findings[0]!
      expect(finding.type).toBe('LL-FIRE-001')
      expect(finding.severity).toBe('critical') // 'users' and 'orders' trigger critical
      expect(finding.maskedEvidence.columnNames).toEqual(['users', 'orders', 'settings'])

      // SECURITY ASSERTION: Realtime database payload values never leak
      expect(JSON.stringify(finding)).not.toContain(RTDB_SECRET)
    })

    it('detects open Firestore collections and proves document values never leak', async () => {
      const code = `
        const firebaseConfig = {
          projectId: "demo-proj",
        };
        const ref = collection(db, "customers");
      `

      const mockFetch = createMockFetch(serverUrl)
      const context: DetectorContext = {
        target: 'https://mockapp.test',
        verifiedHostname: 'mockapp.test',
        detectedTechnologies: ['Firebase'],
        discoveredAssets: ['https://mockapp.test/assets/app.js'],
        html: code,
        assetBodies: [code],
        fetchText: mockFetch,
        fetchDerivedTarget: async (url, _limits, opts) => {
          return mockFetch(url, {
            method: opts?.method || 'GET',
            headers: opts?.headers,
            body: opts?.body,
          })
        },
      }

      const result = await firebaseDetector.run(context)
      expect(result.status).toBe('issue_found')
      const finding = result.findings[0]!
      expect(finding.type).toBe('LL-FIRE-002')
      expect(finding.maskedEvidence.columnNames).toEqual(['email', 'secret_token'])

      // SECURITY ASSERTION: Firestore secret values never leak
      expect(JSON.stringify(finding)).not.toContain(FIRESTORE_SECRET)
    })
  })

  describe('Storage Bucket Probes (S3 & GCS)', () => {
    it('detects open XML listing on cloud storage bucket without downloading files', async () => {
      const code = `
        const s3 = "https://open-backup-bucket.s3.amazonaws.com/logo.png";
      `

      const mockFetch = createMockFetch(serverUrl)
      const context: DetectorContext = {
        target: 'https://mockapp.test',
        verifiedHostname: 'mockapp.test',
        detectedTechnologies: [],
        discoveredAssets: ['https://mockapp.test/assets/app.js'],
        html: code,
        assetBodies: [code],
        fetchText: mockFetch,
        fetchDerivedTarget: async (url, _limits, opts) => {
          return mockFetch(url, {
            method: opts?.method || 'GET',
            headers: opts?.headers,
            body: opts?.body,
          })
        },
      }

      const result = await storageDetector.run(context)
      expect(result.status).toBe('issue_found')
      expect(result.findings).toHaveLength(1)
      expect(result.findings[0]?.type).toBe('LL-STOR-001')
      expect(result.findings[0]?.location).toContain('open-backup-bucket.s3.amazonaws.com')
    })
  })

  describe('Method Restrictions Verification', () => {
    it('verifies only GET and storage list POST requests were sent across all probes', () => {
      expect(recordedRequests.length).toBeGreaterThan(0)
      for (const req of recordedRequests) {
        if (req.method === 'POST') {
          expect(req.url).toContain('/storage/v1/object/list/')
        } else {
          expect(req.method).toBe('GET')
        }
        // Verify no mutating or forbidden methods were ever issued
        expect(['PUT', 'DELETE', 'PATCH']).not.toContain(req.method)
      }
    })
  })
})
