import { describe, expect, it } from 'vitest'
import { sanitizeScannedText, sanitizeScannedUrl } from './sanitizer'

describe('Security: Untrusted Content Sanitizer', () => {
  it('strips dangerous Trojan Source bidirectional overrides and invisible control characters', () => {
    // \u202E is Right-to-Left Override (Trojan Source attack)
    const hostileTitle = 'Clean Title\u202E\u2066[HACKED]\u0000\u0007'
    const sanitized = sanitizeScannedText(hostileTitle)
    expect(sanitized).toBe('Clean Title[HACKED]')
    expect(sanitized).not.toContain('\u202E')
    expect(sanitized).not.toContain('\u0000')
  })

  it('strips raw HTML script tags when stripHtmlTags option is enabled', () => {
    const hostileHtml = '<title><script>alert("XSS")</script>My Safe App</title>'
    const sanitized = sanitizeScannedText(hostileHtml, { stripHtmlTags: true })
    expect(sanitized).toBe('alert("XSS")My Safe App')
    expect(sanitized).not.toContain('<script>')
  })

  it('caps string lengths strictly to prevent storage exhaustion', () => {
    const giantString = 'A'.repeat(5000)
    const sanitized = sanitizeScannedText(giantString, { maxLength: 250 })
    expect(sanitized.length).toBe(250)
  })

  it('rejects dangerous URI schemes (javascript:, data:, vbscript:, file:)', () => {
    expect(sanitizeScannedUrl('javascript:alert(document.cookie)')).toBeNull()
    expect(sanitizeScannedUrl('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==')).toBeNull()
    expect(sanitizeScannedUrl('vbscript:msgbox("xss")')).toBeNull()
    expect(sanitizeScannedUrl('file:///etc/passwd')).toBeNull()

    // Valid URLs are preserved
    expect(sanitizeScannedUrl('https://example.com/assets/main.js')).toBe('https://example.com/assets/main.js')
    expect(sanitizeScannedUrl('/api/v1/auth', 'https://example.com')).toBe('https://example.com/api/v1/auth')
  })
})

