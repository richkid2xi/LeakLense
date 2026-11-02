import { describe, expect, it } from 'vitest'
import { scrubLogValue, logStructured, setLogSink } from './logging'

describe('Logging Security Hardening', () => {
  it('redacts sensitive headers (authorization, cookie, token)', () => {
    const headers = {
      authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy.sig',
      cookie: 'session_id=abcdef123456',
      'x-test-user-id': '00000000-0000-0000-0000-000000000001',
      'user-agent': 'Mozilla/5.0',
    }

    const scrubbed = scrubLogValue(headers) as Record<string, string>
    expect(scrubbed.authorization).toBe('[REDACTED]')
    expect(scrubbed.cookie).toBe('[REDACTED]')
    expect(scrubbed['x-test-user-id']).toBe('[REDACTED]')
    expect(scrubbed['user-agent']).toBe('Mozilla/5.0')
  })

  it('masks secret-shaped strings before sending to log sink', () => {
    const logs: Record<string, unknown>[] = []
    setLogSink((entry) => logs.push(entry))

    const rawOpenAiKey = ['sk', 'proj', 'abcde12345ABCDE12345abcde12345ABCDE12345'].join('-')
    const rawPaystackSecret = ['sk', 'live', '0123456789abcdef0123456789abcdef01234567'].join('_')

    logStructured('info', `Attempted authentication with key: ${rawOpenAiKey}`, {
      detail: `Secondary key found: ${rawPaystackSecret}`,
    })

    expect(logs.length).toBe(1)
    const logEntry = logs[0]!

    // Raw secrets must NEVER appear in message or meta
    expect(logEntry.message).not.toContain(rawOpenAiKey)
    expect(JSON.stringify(logEntry)).not.toContain(rawOpenAiKey)
    expect(JSON.stringify(logEntry)).not.toContain(rawPaystackSecret)

    // Masked versions must appear instead
    expect(logEntry.message).toContain('••••')
    expect((logEntry as any).detail).toContain('••••')
  })
})
