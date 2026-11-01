import { createHash } from 'node:crypto'
import type { Finding } from '@leaklens/shared'

/**
 * Calculates Shannon entropy in bits per character.
 */
export function calculateShannonEntropy(str: string): number {
  if (!str || str.length === 0) return 0

  const frequencies = new Map<string, number>()
  for (const char of str) {
    frequencies.set(char, (frequencies.get(char) || 0) + 1)
  }

  let entropy = 0
  const len = str.length
  for (const count of frequencies.values()) {
    const p = count / len
    entropy -= p * Math.log2(p)
  }

  return entropy
}

const COMMON_PLACEHOLDERS = new Set([
  'password',
  'changeme',
  'change_me',
  'placeholder',
  'secret',
  'your_secret_here',
  'your_api_key_here',
  'xxxxxxxxxxxxxxxx',
  '1234567890123456',
  'abcdefghijklmnopqrstuvwxyz',
])

/**
 * Optional low-confidence detector for generic high-entropy strings assigned
 * to names like apiKey, secret, token, password.
 *
 * Rules:
 * - Behind separate flag, default OFF
 * - Never above Medium severity
 * - Labelled "review this"
 * - Always a distinct finding type (LL-GENERIC-ENTROPY)
 */
export function scanBodyForGenericEntropy(
  body: string,
  location: string,
  options?: { enabled?: boolean; minEntropy?: number },
): Finding[] {
  if (!options?.enabled) return []

  const minEntropy = options.minEntropy ?? 4.5
  const findings: Finding[] = []
  const seenValues = new Set<string>()

  // Pattern: sensitive variable name followed by assignment of a long string
  const assignmentPattern =
    /\b(?:apiKey|api_key|apiSecret|api_secret|clientSecret|client_secret|authToken|auth_token|secretKey|secret_key|secretToken|secret_token|privateKey|private_key|databasePassword|dbPassword)\s*[:=]\s*["']([A-Za-z0-9_=-]{20,})["']/g

  for (const match of body.matchAll(assignmentPattern)) {
    const candidate = match[1]
    if (!candidate || seenValues.has(candidate)) continue

    // Filter common false positives
    const lower = candidate.toLowerCase()
    if (COMMON_PLACEHOLDERS.has(lower)) continue
    if (/^[0-9]+$/.test(candidate)) continue // purely numeric IDs
    if (/^pk_(?:live|test)_/i.test(candidate)) continue // public keys
    if (candidate.startsWith('eyJ')) continue // JWT handled elsewhere

    const entropy = calculateShannonEntropy(candidate)
    if (entropy >= minEntropy) {
      seenValues.add(candidate)

      const masked = `${candidate.slice(0, 4)}••••••••••••${candidate.slice(-4)}`
      const fingerprint = createHash('sha256')
        .update(`LL-GENERIC-ENTROPY:${location}:${candidate}`)
        .digest('hex')

      findings.push({
        id: `finding-${fingerprint.slice(0, 16)}`,
        type: 'LL-GENERIC-ENTROPY',
        ruleVersion: '1.0.0',
        severity: 'medium', // Never above Medium
        confidence: 'low',
        status: 'open',
        location,
        title: 'Review this: high-entropy string assigned to sensitive variable',
        meaning: `A high-entropy string (${entropy.toFixed(2)} bits/char) was found assigned to a credential-related variable in client code.`,
        why: 'Variable names like apiKey, secret, or authToken often hold private credentials. If this is a real secret, unauthenticated visitors can extract it.',
        maskedEvidence: {
          location,
          summary: `High-entropy string (${entropy.toFixed(2)} bits/char) assigned to variable in client bundle.`,
          maskedValue: masked,
          kind: 'key',
        },
        technicalSteps: [
          'Review the variable to determine whether it holds a private secret or an intentionally public identifier.',
          'If private: revoke it immediately in the provider dashboard and move it to a server-side environment variable.',
          'If intentionally public (e.g. public client ID): consider renaming the variable to avoid false alarms.',
        ],
        steps: [
          'Review the variable to determine whether it holds a private secret or an intentionally public identifier.',
          'If private: revoke it immediately in the provider dashboard and move it to a server-side environment variable.',
          'If intentionally public (e.g. public client ID): consider renaming the variable to avoid false alarms.',
        ],
        verificationSteps: [
          'Verify that the sensitive value is no longer bundled in frontend JavaScript.',
          'Run a new LeakLens scan.',
        ],
        references: [
          {
            title: 'OWASP: Secrets Management Cheat Sheet',
            url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html',
          },
        ],
        metadata: {
          entropy: Number(entropy.toFixed(2)),
          candidateLength: candidate.length,
        },
      })
    }
  }

  return findings
}
