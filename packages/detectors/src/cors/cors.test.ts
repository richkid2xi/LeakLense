import { describe, expect, it } from 'vitest'
import { corsDetector, evaluateCorsHeaders } from './index'
import type { DetectorContext } from '../types'

describe('LL-CHECK-CORS: CORS Misconfiguration Detector', () => {
  const dummyContext: DetectorContext = {
    target: 'https://example.com',
    verifiedHostname: 'example.com',
    detectedTechnologies: [],
    discoveredAssets: [],
    fetchText: async () => ({
      status: 200,
      headers: new Headers(),
      body: '',
      bytes: 0,
      url: 'https://example.com',
    }),
  }

  it('1. Vulnerable fixture: detects wildcard origin with credentials: true', async () => {
    const headers = new Headers({
      'access-control-allow-origin': '*',
      'access-control-allow-credentials': 'true',
    })

    const findings = evaluateCorsHeaders(headers, 'https://example.com')
    expect(findings).toHaveLength(1)
    expect(findings[0]?.type).toBe('LL-CORS-001')
    expect(findings[0]?.severity).toBe('high')

    const result = await corsDetector.run({
      ...dummyContext,
      responseHeaders: headers,
    })
    expect(result.status).toBe('issue_found')
    expect(result.findings).toHaveLength(1)
  })

  it('2. Clean fixture: specific trusted origin with credentials: true', async () => {
    const headers = new Headers({
      'access-control-allow-origin': 'https://trusted-client.example.com',
      'access-control-allow-credentials': 'true',
    })

    const findings = evaluateCorsHeaders(headers, 'https://example.com')
    expect(findings).toHaveLength(0)

    const result = await corsDetector.run({
      ...dummyContext,
      responseHeaders: headers,
    })
    expect(result.status).toBe('passed')
    expect(result.findings).toHaveLength(0)
  })

  it('3. False-positive fixture: wildcard origin without credentials (credentials: false or omitted)', async () => {
    // credentials omitted
    const headersOmitted = new Headers({
      'access-control-allow-origin': '*',
    })
    expect(evaluateCorsHeaders(headersOmitted, 'https://example.com')).toHaveLength(0)

    // credentials explicitly false
    const headersFalse = new Headers({
      'access-control-allow-origin': '*',
      'access-control-allow-credentials': 'false',
    })
    expect(evaluateCorsHeaders(headersFalse, 'https://example.com')).toHaveLength(0)

    const result = await corsDetector.run({
      ...dummyContext,
      responseHeaders: headersFalse,
    })
    expect(result.status).toBe('passed')
    expect(result.findings).toHaveLength(0)
  })

  it('4. Inconclusive fixture: missing responseHeaders (e.g. timeout / connection failure)', async () => {
    const result = await corsDetector.run({
      ...dummyContext,
      responseHeaders: undefined,
    })
    expect(result.status).toBe('could_not_test')
    expect(result.findings).toHaveLength(0)
    expect(result.reason).toContain('could not be completed')
  })
})

