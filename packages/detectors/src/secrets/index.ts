import { createHash } from 'node:crypto'
import { isTruncatedOrTimeout, maskSecret } from '@leaklens/security'
import type { Finding, FindingSeverity } from '@leaklens/shared'
import type { CheckRunResult, Detector, DetectorContext } from '../types'

export interface SecretRule {
  id: string
  label: string
  pattern: RegExp
  severity: FindingSeverity
  ignored?: (value: string) => boolean
}

/**
 * Checks if a candidate token is an intentionally public key that should never be flagged.
 * (Amendment d: Stripe pk_, Supabase anon keys, Firebase web API keys)
 */
export function isKnownPublicKey(value: string): boolean {
  // Stripe publishable key
  if (/^pk_(?:live|test)_[A-Za-z0-9]{16,}/i.test(value)) return true

  // Firebase web API key
  if (/^AIzaSy[A-Za-z0-9_-]{33}$/.test(value)) return true

  // Supabase publishable key (modern format)
  if (/^(?:sbp_|sb_publishable_)[A-Za-z0-9_-]{20,}$/.test(value)) return true

  // Supabase anon public key (JWT)
  if (/^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
    try {
      const parts = value.split('.')
      if (parts[1]) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
        // Only allow anon role; service_role is strictly secret
        if (payload?.role === 'anon') return true
      }
    } catch {
      // Fall through
    }
  }
  return false
}

export const SECRET_RULES: SecretRule[] = [
  {
    id: 'LL-SECRET-OPENAI',
    label: 'OpenAI API key',
    pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g,
    severity: 'critical',
  },
  {
    id: 'LL-SECRET-STRIPE',
    label: 'Stripe secret key',
    pattern: /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
    severity: 'critical',
    ignored: isKnownPublicKey,
  },
  {
    id: 'LL-SECRET-GITHUB',
    label: 'GitHub personal access token',
    pattern: /\b(?:ghp|github_pat)_[A-Za-z0-9_]{20,}\b/g,
    severity: 'critical',
  },
  {
    id: 'LL-SECRET-AWS',
    label: 'AWS access key ID',
    pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
    severity: 'critical',
  },
  {
    id: 'LL-SECRET-PRIVATE-KEY',
    label: 'Private cryptographic key',
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    severity: 'critical',
  },
  {
    id: 'LL-SECRET-SUPABASE-SECRET',
    label: 'Supabase secret key',
    pattern: /\b(?:sbs_|sb_secret_)[A-Za-z0-9_-]{20,}\b/g,
    severity: 'critical',
  },
]

function checkServiceRoleJwt(jwt: string, location: string): Finding | null {
  try {
    const parts = jwt.split('.')
    if (!parts[1]) return null
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    if (payload?.role === 'service_role') {
      const masked = maskSecret(jwt)
      return {
        id: `finding-${createHash('sha256').update(`LL-SECRET-SUPABASE-SERVICE-ROLE:${location}:${jwt}`).digest('hex').slice(0, 16)}`,
        type: 'LL-SECRET-SUPABASE-SERVICE-ROLE',
        ruleVersion: '1.0.0',
        severity: 'critical',
        confidence: 'high',
        status: 'open',
        location,
        title: 'Supabase service_role secret key exposed in public JavaScript',
        meaning:
          'A Supabase service_role JWT key with admin bypass privileges is embedded in client-side code delivered to every visitor.',
        why: 'Anyone who extracts this key completely bypasses Row Level Security (RLS) and gains full administrative read/write access to your entire Supabase database and storage.',
        maskedEvidence: {
          location,
          summary: 'Supabase service_role admin JWT detected in client bundle.',
          maskedValue: masked,
          kind: 'key',
        },
        technicalSteps: [
          'Rotate the service_role key immediately in your Supabase project dashboard (Settings > API).',
          'Ensure the service_role key is strictly stored in server-only environment variables and never prefixed with NEXT_PUBLIC_ or VITE_.',
          'Audit database logs for unauthorized access using the exposed key.',
          'Rebuild and redeploy your application.',
        ],
        steps: [
          'Rotate the service_role key immediately in your Supabase project dashboard (Settings > API).',
          'Ensure the service_role key is strictly stored in server-only environment variables and never prefixed with NEXT_PUBLIC_ or VITE_.',
          'Audit database logs for unauthorized access using the exposed key.',
          'Rebuild and redeploy your application.',
        ],
        verificationSteps: [
          'Confirm requests with the rotated key return 401 Unauthorized.',
          'Verify only the anon / publishable key is shipped in public bundles.',
          'Run a new LeakLens scan.',
        ],
        references: [
          {
            title: 'Supabase: Managing API Keys & Service Role Security',
            url: 'https://supabase.com/docs/guides/api/api-keys',
          },
        ],
        metadata: {
          provider: 'Supabase',
          role: 'service_role',
        },
      }
    }
  } catch {
    // Invalid JWT payload
  }
  return null
}

function createSecretFinding(
  rule: SecretRule,
  rawValue: string,
  location: string,
): Finding {
  const masked = maskSecret(rawValue)

  return {
    id: `finding-${createHash('sha256').update(`${rule.id}:${location}:${rawValue}`).digest('hex').slice(0, 16)}`,
    type: rule.id,
    ruleVersion: '1.0.0',
    severity: rule.severity,
    confidence: 'high',
    status: 'open',
    location,
    title: `${rule.label} exposed in public JavaScript`,
    meaning: 'A credential-like value is present in client-side code delivered to every visitor.',
    why: 'Anyone who downloads the public bundle can extract the value. If it holds privileged permissions, attackers can compromise your backend services, trigger billed API usage, or access private data.',
    maskedEvidence: {
      location,
      summary: `${rule.label} matched a high-confidence provider pattern.`,
      maskedValue: masked,
      kind: 'key',
    },
    technicalSteps: [
      'Revoke or rotate the exposed credential immediately in the provider dashboard.',
      'Move the replacement credential to a server-only environment variable.',
      'Route privileged operations through a backend API endpoint.',
      'Remove the credential from client code, rebuild, and redeploy.',
    ],
    steps: [
      'Revoke or rotate the exposed credential immediately in the provider dashboard.',
      'Move the replacement credential to a server-only environment variable.',
      'Route privileged operations through a backend API endpoint.',
      'Remove the credential from client code, rebuild, and redeploy.',
    ],
    verificationSteps: [
      'Confirm the old credential is fully revoked and returns 401 Unauthorized.',
      'Search the production bundle for the old credential fingerprint.',
      'Run a new LeakLens scan against the deployment.',
    ],
    references: [
      {
        title: 'OWASP: Secrets Management Cheat Sheet',
        url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html',
      },
    ],
    metadata: {
      provider: rule.label,
    },
  }
}

/**
 * Scans a code or asset body for exposed secrets.
 * Ensures raw secrets are immediately masked and never returned in plain text.
 */
export function scanBodyForSecrets(body: string, location: string): Finding[] {
  const findings: Finding[] = []
  const seenFingerprints = new Set<string>()

  // 1. Scan for standard secret rules
  for (const rule of SECRET_RULES) {
    rule.pattern.lastIndex = 0
    for (const match of body.matchAll(rule.pattern)) {
      const rawValue = match[0]
      if (isKnownPublicKey(rawValue)) continue
      if (rule.ignored?.(rawValue)) continue

      const fingerprint = createHash('sha256').update(`${rule.id}:${rawValue}`).digest('hex')
      if (!seenFingerprints.has(fingerprint)) {
        seenFingerprints.add(fingerprint)
        findings.push(createSecretFinding(rule, rawValue, location))
      }
    }
  }

  // 2. Scan specifically for Supabase service_role JWTs
  const jwtRegex = /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
  for (const match of body.matchAll(jwtRegex)) {
    const rawJwt = match[0]
    const serviceRoleFinding = checkServiceRoleJwt(rawJwt, location)
    if (serviceRoleFinding) {
      const fingerprint = createHash('sha256').update(`LL-SECRET-SUPABASE-SERVICE-ROLE:${rawJwt}`).digest('hex')
      if (!seenFingerprints.has(fingerprint)) {
        seenFingerprints.add(fingerprint)
        findings.push(serviceRoleFinding)
      }
    }
  }

  return findings
}

export const secretsDetector: Detector = {
  id: 'LL-CHECK-KEYS',
  title: 'Secret and API keys exposed in public JavaScript',
  category: 'Secrets',
  async run(context: DetectorContext): Promise<CheckRunResult> {
    const findings: Finding[] = []
    let truncationReason: string | undefined

    // 1. Scan primary HTML page if available
    if (context.html) {
      findings.push(...scanBodyForSecrets(context.html, context.target))
    }

    // 2. Scan already fetched asset bodies or fetch discovered assets
    if (context.assetBodies && context.assetBodies.length > 0) {
      context.assetBodies.forEach((body, idx) => {
        const assetUrl = context.discoveredAssets[idx] || `${context.target}/asset-${idx}.js`
        findings.push(...scanBodyForSecrets(body, assetUrl))
      })
    } else {
      for (const assetUrl of context.discoveredAssets) {
        try {
          const response = await context.fetchText(assetUrl)
          if (response.status === 200 && response.body) {
            findings.push(...scanBodyForSecrets(response.body, assetUrl))
          }
        } catch (err: unknown) {
          const check = isTruncatedOrTimeout(err)
          if (check.isTruncated || check.isTimeout) {
            truncationReason = check.reason
          }
        }
      }
    }

    if (findings.length > 0) {
      return {
        checkId: 'LL-CHECK-KEYS',
        title: 'Secret and API keys exposed in public JavaScript',
        status: 'issue_found',
        findings,
      }
    }

    if (truncationReason) {
      return {
        checkId: 'LL-CHECK-KEYS',
        title: 'Secret and API keys exposed in public JavaScript',
        status: 'could_not_test',
        reason: truncationReason,
        findings: [],
      }
    }

    return {
      checkId: 'LL-CHECK-KEYS',
      title: 'Secret and API keys exposed in public JavaScript',
      status: 'passed',
      findings: [],
    }
  },
}
