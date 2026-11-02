/**
 * Sanitizes untrusted text extracted from scanned external websites
 * before it is stored in database records (Findings, CheckRuns, etc.)
 * or rendered in user dashboards.
 */

// Banned bidirectional override and control characters (Trojan Source, bidi spoofing)
const BIDI_AND_CONTROL_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g

export interface SanitizeOptions {
  maxLength?: number
  stripHtmlTags?: boolean
}

/**
 * Strips dangerous control chars, bidirectional overrides, zero-width characters,
 * normalizes Unicode to NFC, and caps string length.
 */
export function sanitizeScannedText(input: unknown, options: SanitizeOptions = {}): string {
  if (input === null || input === undefined) return ''

  let text = typeof input === 'string' ? input : String(input)

  // 1. Normalize Unicode to Canonical Decomposition / Composition (NFC)
  text = text.normalize('NFC')

  // 2. Strip bidirectional override & invisible control characters
  text = text.replace(BIDI_AND_CONTROL_REGEX, '')

  // 3. Optional: strip raw HTML tags from titles/descriptions to prevent stored XSS
  if (options.stripHtmlTags) {
    text = text.replace(/<[^>]*>/g, '')
  }

  // 4. Cap length
  const max = options.maxLength || 1000
  if (text.length > max) {
    text = text.slice(0, max)
  }

  return text.trim()
}

/**
 * Validates and sanitizes a URL or path extracted from a scanned target.
 * Disallows dangerous pseudo-protocols like javascript:, data:, and vbscript:.
 */
export function sanitizeScannedUrl(rawUrl: string, baseUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null

  const cleaned = sanitizeScannedText(rawUrl, { maxLength: 2000 })
  const lower = cleaned.toLowerCase()

  // Block dangerous URI schemes
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return null
  }

  try {
    const parsed = baseUrl ? new URL(cleaned, baseUrl) : new URL(cleaned)
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null
    }
    return parsed.toString()
  } catch {
    // Relative path or invalid URL
    if (cleaned.startsWith('/')) {
      return cleaned
    }
    return null
  }
}

