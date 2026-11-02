import { createHash } from 'node:crypto'
import { isTruncatedOrTimeout, maskSecret } from '@leaklens/security'
import type { Finding, FindingSeverity } from '@leaklens/shared'
import type { CheckRunResult, Detector, DetectorContext } from '../types'
import { scanBodyForGenericEntropy } from './entropy'

export * from './entropy'

export interface SecretRule {
  id: string
  label: string
  pattern: RegExp
  severity: FindingSeverity
  contextCheck?: (match: string, fullBody: string, matchIndex: number) => { match: boolean; customLabel?: string; customType?: string }
  ignored?: (value: string, fullBody: string, matchIndex: number) => boolean
}

/**
 * Checks if a candidate token is an intentionally public key that should never be flagged.
 * (Stripe/Paystack/Clerk pk_, Supabase anon keys, Firebase web API keys, Sentry DSNs, PostHog, Mapbox pk.)
 */
export function isKnownPublicKey(value: string, fullBody?: string, matchIndex?: number): boolean {
  // Stripe / Paystack / Clerk publishable keys
  if (/^pk_(?:live|test)_[A-Za-z0-9_-]{16,}/i.test(value)) return true

  // Flutterwave publishable keys
  if (/^FLWPUBK(?:_TEST)?-[0-9a-fA-F]{32}-X$/i.test(value)) return true

  // Mapbox public tokens
  if (/^pk\.[A-Za-z0-9._-]{20,}$/.test(value)) return true

  // Supabase new publishable key format (sb_publishable_ or sbp_)
  if (/^(?:sbp_|sb_publishable_)[A-Za-z0-9_-]{20,}$/.test(value)) return true

  // PostHog project API key
  if (/^phc_[A-Za-z0-9_-]{32,}$/.test(value)) return true

  // Sentry DSN
  if (/^https:\/\/[a-f0-9]+@(?:o[0-9]+\.)?ingest(?:\.[a-z]+)?\.sentry\.io\/[0-9]+/i.test(value)) return true

  // Google AIza key without Gemini context: Firebase web API key or Google Maps key (public by design)
  if (/^AIzaSy[A-Za-z0-9_-]{33}$/.test(value)) {
    if (fullBody && typeof matchIndex === 'number') {
      const windowStart = Math.max(0, matchIndex - 300)
      const windowEnd = Math.min(fullBody.length, matchIndex + value.length + 300)
      const surroundingContext = fullBody.slice(windowStart, windowEnd)
      const hasGeminiContext =
        /gemini|generativelanguage|GoogleGenerativeAI|@google\/generative-ai|generateContent|models\/gemini/i.test(
          surroundingContext,
        )
      // If it is NOT Gemini context, it is treated as public by design
      if (!hasGeminiContext) return true
    } else {
      return true
    }
  }

  // Supabase anon public key (JWT)
  if (/^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
    try {
      const parts = value.split('.')
      if (parts[1]) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
        // If role is service_role or supabase_admin, it is a critical secret and NOT public!
        if (payload?.role === 'service_role' || payload?.role === 'supabase_admin') {
          return false
        }
        if (payload?.role === 'anon' || payload?.iss === 'supabase') return true
      }
    } catch {
      // Fall through
    }
  }

  return false
}

const DB_PASSWORD_PLACEHOLDERS = new Set([
  'password',
  'user',
  'username',
  'xxx',
  'example',
  'admin',
  'change_me',
  'changeme',
  'placeholder',
  'secret',
  'test',
  'postgres',
  'root',
  '123456',
  '12345678',
  'your_password',
  'yourpassword',
  'dbpassword',
])

export const SECRET_RULES: SecretRule[] = [
  // 1. Supabase Service Role JWT or New Secret Key (sb_secret_ / sbs_)
  {
    id: 'LL-SECRET-SUPABASE-SERVICE-ROLE',
    label: 'Supabase service_role key',
    pattern: /(?:eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|\b(?:sbs_|sb_secret_)[a-zA-Z0-9_-]{20,}\b)/g,
    severity: 'critical',
    contextCheck: (match: string) => {
      if (match.startsWith('sbs_') || match.startsWith('sb_secret_')) {
        return { match: true, customLabel: 'Supabase secret API key' }
      }
      try {
        const parts = match.split('.')
        if (parts[1]) {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
          if (payload?.role === 'service_role' || payload?.role === 'supabase_admin') {
            return { match: true, customLabel: 'Supabase service_role JWT' }
          }
        }
      } catch {
        // Not a valid JWT
      }
      return { match: false }
    },
  },

  // 2. Paystack Secret Key (sk_live_ or sk_test_ with 40 hex chars)
  {
    id: 'LL-SECRET-PAYSTACK',
    label: 'Paystack secret key',
    pattern: /\bsk_(?:live|test)_[0-9a-fA-F]{40}\b/g,
    severity: 'critical',
    ignored: isKnownPublicKey,
  },

  // 3. Flutterwave Secret Key
  {
    id: 'LL-SECRET-FLUTTERWAVE',
    label: 'Flutterwave secret key',
    pattern: /\bFLWSECK(?:_TEST)?-[0-9a-fA-F]{32}-X\b/gi,
    severity: 'critical',
    ignored: isKnownPublicKey,
  },

  // 4. Anthropic API Key
  {
    id: 'LL-SECRET-ANTHROPIC',
    label: 'Anthropic API key',
    pattern: /\bsk-ant-(?:api03|admin01|usr|oat01)-[a-zA-Z0-9_-]{80,}\b/g,
    severity: 'critical',
  },

  // 5. OpenAI Project & Service Account Keys
  {
    id: 'LL-SECRET-OPENAI',
    label: 'OpenAI API key',
    pattern: /\bsk-(?:proj|svcacct|admin)-[a-zA-Z0-9_-]{20,}\b|\bsk-[a-zA-Z0-9]{32,48}\b/g,
    severity: 'critical',
  },

  // 6. Gemini / Google Generative Language API
  {
    id: 'LL-SECRET-GEMINI',
    label: 'Google Gemini API key',
    pattern: /\bAIzaSy[A-Za-z0-9_-]{33}\b/g,
    severity: 'critical',
    contextCheck: (_match: string, fullBody: string, matchIndex: number) => {
      const windowStart = Math.max(0, matchIndex - 300)
      const windowEnd = Math.min(fullBody.length, matchIndex + 333)
      const contextSlice = fullBody.slice(windowStart, windowEnd)
      const hasGemini =
        /gemini|generativelanguage|GoogleGenerativeAI|@google\/generative-ai|generateContent|models\/gemini/i.test(
          contextSlice,
        )
      return { match: hasGemini }
    },
  },

  // 7. Twilio API Key Secret or Auth Token with context
  {
    id: 'LL-SECRET-TWILIO',
    label: 'Twilio API credential',
    pattern: /\bSK[0-9a-fA-F]{32}\b|\bAC[0-9a-fA-F]{32}\b|\b[0-9a-fA-F]{32}\b/g,
    severity: 'critical',
    contextCheck: (match: string, fullBody: string, matchIndex: number) => {
      // Twilio API Key Secret (always starts with SK)
      if (match.startsWith('SK') && match.length === 34) {
        return { match: true, customLabel: 'Twilio API key secret' }
      }

      // Account SID or bare 32-hex Auth Token: require nearby Twilio context
      const windowStart = Math.max(0, matchIndex - 200)
      const windowEnd = Math.min(fullBody.length, matchIndex + match.length + 200)
      const contextSlice = fullBody.slice(windowStart, windowEnd)

      if (match.startsWith('AC') && match.length === 34) {
        if (/twilio|account_sid|accountsid/i.test(contextSlice)) {
          return { match: true, customLabel: 'Twilio Account SID' }
        }
      }

      if (match.length === 32 && /^[0-9a-fA-F]{32}$/.test(match)) {
        if (/authToken|auth_token|TWILIO_AUTH_TOKEN|twilio_auth/i.test(contextSlice)) {
          return { match: true, customLabel: 'Twilio auth token' }
        }
      }

      return { match: false }
    },
  },

  // 8. SendGrid API Key
  {
    id: 'LL-SECRET-SENDGRID',
    label: 'SendGrid API key',
    pattern: /\bSG\.[a-zA-Z0-9_-]{22}\.[a-zA-Z0-9_-]{40,64}\b/g,
    severity: 'critical',
  },

  // 9. Resend API Key
  {
    id: 'LL-SECRET-RESEND',
    label: 'Resend API key',
    pattern: /\bre_[a-zA-Z0-9_]{24,}\b/g,
    severity: 'critical',
  },

  // 10. Mailgun API Key
  {
    id: 'LL-SECRET-MAILGUN',
    label: 'Mailgun API key',
    pattern: /\bkey-[0-9a-zA-Z]{32}\b/g,
    severity: 'critical',
  },

  // 11. Slack Tokens & Webhook URLs
  {
    id: 'LL-SECRET-SLACK',
    label: 'Slack token or webhook',
    pattern:
      /\bxox[baprs]-[0-9a-zA-Z-]{24,}\b|https:\/\/hooks\.slack\.com\/services\/T[a-zA-Z0-9_]{8,12}\/B[a-zA-Z0-9_]{8,12}\/[a-zA-Z0-9_]{24}/g,
    severity: 'critical',
    contextCheck: (match: string) => {
      if (match.startsWith('https://hooks.slack.com')) {
        return { match: true, customLabel: 'Slack webhook URL' }
      }
      return { match: true, customLabel: 'Slack API token' }
    },
  },

  // 12. Discord Webhook URL
  {
    id: 'LL-SECRET-DISCORD',
    label: 'Discord webhook URL',
    pattern:
      /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]{17,20}\/[a-zA-Z0-9_-]{60,70}/g,
    severity: 'high',
  },

  // 13. GitHub Access Tokens (classic, fine-grained, oauth, user/server)
  {
    id: 'LL-SECRET-GITHUB',
    label: 'GitHub personal access token',
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[a-zA-Z0-9]{36}\b|\bgithub_pat_[a-zA-Z0-9]{20,24}_[a-zA-Z0-9]{50,90}\b/g,
    severity: 'critical',
  },

  // 14. npm Access Token
  {
    id: 'LL-SECRET-NPM',
    label: 'npm access token',
    pattern: /\bnpm_[a-zA-Z0-9]{32,36}\b/g,
    severity: 'critical',
  },

  // 15. Hugging Face Access Token
  {
    id: 'LL-SECRET-HUGGINGFACE',
    label: 'Hugging Face user token',
    pattern: /\bhf_[a-zA-Z0-9]{32,}\b/g,
    severity: 'critical',
  },

  // 16. Replicate API Token
  {
    id: 'LL-SECRET-REPLICATE',
    label: 'Replicate API token',
    pattern: /\br8_[a-zA-Z0-9]{32,}\b/g,
    severity: 'critical',
  },

  // 17. Mapbox Secret Token
  {
    id: 'LL-SECRET-MAPBOX',
    label: 'Mapbox secret token',
    pattern: /\bsk\.[a-zA-Z0-9._-]{20,}\b/g,
    severity: 'critical',
    ignored: isKnownPublicKey,
  },

  // 18. Database Connection Strings with Embedded Credentials
  {
    id: 'LL-SECRET-DATABASE',
    label: 'Database connection string with credentials',
    pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?):\/\/[^:\s@\/]+:([^@\s\/]+)@[^:\s\/]+/gi,
    severity: 'critical',
    contextCheck: (match: string) => {
      const parts = match.match(/^[a-z]+:\/\/[^:\s@\/]+:([^@\s\/]+)@/i)
      if (!parts || !parts[1]) return { match: false }
      const pwd = parts[1]

      // Filter out obvious placeholders and template variables
      const lowerPwd = pwd.toLowerCase()
      if (DB_PASSWORD_PLACEHOLDERS.has(lowerPwd)) return { match: false }
      if (pwd.startsWith('<') || pwd.startsWith('[') || pwd.startsWith('$') || pwd.startsWith('{')) {
        return { match: false }
      }
      if (pwd.length < 4) return { match: false }

      return { match: true, customLabel: 'Database connection string' }
    },
  },

  // 19. AWS Access Key ID
  {
    id: 'LL-SECRET-AWS',
    label: 'AWS access key ID',
    pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
    severity: 'critical',
  },

  // 20. Private Cryptographic Key
  {
    id: 'LL-SECRET-PRIVATE-KEY',
    label: 'Private cryptographic key',
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    severity: 'critical',
  },

  // 21. Ambiguous sk_live_ Key (Stripe, Clerk, Paystack, or unconfirmed)
  {
    id: 'LL-SECRET-STRIPE',
    label: 'Secret key (provider unconfirmed)',
    pattern: /\bsk_(?:live|test)_[A-Za-z0-9_-]{16,}\b/g,
    severity: 'critical',
    ignored: isKnownPublicKey,
    contextCheck: (match: string, fullBody: string, matchIndex: number) => {
      // If already matches Paystack exactly (40 hex chars), let Paystack rule handle it
      if (/^sk_(?:live|test)_[0-9a-fA-F]{40}$/.test(match)) {
        return { match: false }
      }

      const windowStart = Math.max(0, matchIndex - 200)
      const windowEnd = Math.min(fullBody.length, matchIndex + match.length + 200)
      const contextSlice = fullBody.slice(windowStart, windowEnd).toLowerCase()

      if (contextSlice.includes('stripe')) {
        return { match: true, customLabel: 'Stripe secret key', customType: 'LL-SECRET-STRIPE' }
      }
      if (contextSlice.includes('clerk')) {
        return { match: true, customLabel: 'Clerk secret key', customType: 'LL-SECRET-CLERK' }
      }
      if (contextSlice.includes('paystack')) {
        return { match: true, customLabel: 'Paystack secret key', customType: 'LL-SECRET-PAYSTACK' }
      }

      return {
        match: true,
        customLabel: 'Live secret key (provider unconfirmed)',
        customType: 'LL-SECRET-GENERIC-LIVE',
      }
    },
  },
]

function createSecretFinding(
  ruleId: string,
  ruleLabel: string,
  ruleSeverity: FindingSeverity,
  rawValue: string,
  location: string,
  locations: string[] = [location],
): Finding {
  const masked = maskSecret(rawValue)
  const locDisplay = locations.length > 1 ? `${locations[0]} (+${locations.length - 1} other chunks)` : location

  return {
    id: `finding-${createHash('sha256').update(`${ruleId}:${rawValue}`).digest('hex').slice(0, 16)}`,
    type: ruleId,
    ruleVersion: '2.0.0',
    severity: ruleSeverity,
    confidence: 'high',
    status: 'open',
    location: locDisplay,
    title: `${ruleLabel} exposed in public JavaScript`,
    meaning: 'A private secret or API credential was discovered in client-side code delivered to web visitors.',
    why: 'Anyone who downloads the public bundle can extract this credential. Privileged keys allow attackers to compromise backend services, trigger billed API usage, or access private data.',
    maskedEvidence: {
      location: locDisplay,
      summary: `${ruleLabel} discovered in public client bundle. Discovered across ${locations.length} file(s).`,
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
      provider: ruleLabel,
      locations,
    },
  }
}

/**
 * Scans a code or asset body for exposed secrets using high-confidence rules.
 * Deduplicates findings by secret fingerprint across multiple occurrences.
 */
export function scanBodyForSecrets(
  body: string,
  location: string,
  existingMap: Map<string, { finding: Finding; locations: Set<string> }> = new Map(),
): Finding[] {
  for (const rule of SECRET_RULES) {
    rule.pattern.lastIndex = 0
    for (const match of body.matchAll(rule.pattern)) {
      const rawValue = match[0]
      const matchIndex = match.index ?? 0

      if (isKnownPublicKey(rawValue, body, matchIndex)) continue
      if (rule.ignored?.(rawValue, body, matchIndex)) continue

      let ruleId = rule.id
      let ruleLabel = rule.label
      let ruleSeverity = rule.severity

      if (rule.contextCheck) {
        const check = rule.contextCheck(rawValue, body, matchIndex)
        if (!check.match) continue
        if (check.customLabel) ruleLabel = check.customLabel
        if (check.customType) ruleId = check.customType
      }

      const fingerprint = createHash('sha256').update(`${ruleId}:${rawValue}`).digest('hex')

      if (existingMap.has(fingerprint)) {
        const item = existingMap.get(fingerprint)!
        item.locations.add(location)
        item.finding.metadata.locations = Array.from(item.locations)
        item.finding.location =
          item.locations.size > 1 ? `${Array.from(item.locations)[0]} (+${item.locations.size - 1} other chunks)` : location
      } else {
        const locSet = new Set<string>([location])
        const finding = createSecretFinding(ruleId, ruleLabel, ruleSeverity, rawValue, location, [location])
        existingMap.set(fingerprint, { finding, locations: locSet })
      }
    }
  }

  return Array.from(existingMap.values()).map(v => v.finding)
}

export const secretsDetector: Detector = {
  id: 'LL-CHECK-KEYS',
  title: 'Secret and API keys exposed in public JavaScript',
  category: 'Secrets',
  async run(context: DetectorContext): Promise<CheckRunResult> {
    const findingsMap = new Map<string, { finding: Finding; locations: Set<string> }>()
    let truncationReason: string | undefined

    // 1. Scan primary HTML page if available
    if (context.html) {
      scanBodyForSecrets(context.html, context.target, findingsMap)
    }

    // 2. Scan discovered JavaScript chunks (pre-fetched during discovery) or fallback to fetching discoveredAssets
    if (context.discoveredChunks && context.discoveredChunks.length > 0) {
      for (const chunk of context.discoveredChunks) {
        if (chunk.body) {
          scanBodyForSecrets(chunk.body, chunk.url, findingsMap)
          if (context.enableEntropyDetector) {
            const chunkEntropy = scanBodyForGenericEntropy(chunk.body, chunk.url, { enabled: true })
            for (const ef of chunkEntropy) {
              findingsMap.set(ef.id, { finding: ef, locations: new Set([chunk.url]) })
            }
          }
        }
      }
    } else {
      const assetsToScan = context.discoveredAssets || []
      for (const assetUrl of assetsToScan) {
        try {
          const response = await context.fetchText(assetUrl)
          if (response.status === 200 && response.body) {
            scanBodyForSecrets(response.body, assetUrl, findingsMap)
            if (context.enableEntropyDetector) {
              const assetEntropy = scanBodyForGenericEntropy(response.body, assetUrl, { enabled: true })
              for (const ef of assetEntropy) {
                findingsMap.set(ef.id, { finding: ef, locations: new Set([assetUrl]) })
              }
            }
          }
        } catch (err: unknown) {
          const check = isTruncatedOrTimeout(err)
          if (check.isTruncated || check.isTimeout) {
            truncationReason = check.reason
          }
        }
      }
    }

    // 3. Optional low-confidence entropy detector for primary HTML (behind flag, default OFF)
    if (context.enableEntropyDetector && context.html) {
      const entropyFindings = scanBodyForGenericEntropy(context.html, context.target, { enabled: true })
      for (const ef of entropyFindings) {
        findingsMap.set(ef.id, { finding: ef, locations: new Set([context.target]) })
      }
    }

    const allFindings = Array.from(findingsMap.values()).map(v => v.finding)

    // Check if limits were hit during chunk discovery
    if (context.chunkLimitHit?.hit) {
      truncationReason = context.chunkLimitHit.reason || 'Safety limit reached during bundle discovery.'
    }

    if (allFindings.length > 0) {
      return {
        checkId: secretsDetector.id,
        title: secretsDetector.title,
        status: 'issue_found',
        findings: allFindings,
      }
    }

    // Coverage Honesty: On truncation, size cap, or timeout, report could_not_test, NEVER passed!
    if (truncationReason) {
      return {
        checkId: secretsDetector.id,
        title: secretsDetector.title,
        status: 'could_not_test',
        reason: `Could not complete scan: ${truncationReason}`,
        findings: [],
      }
    }

    return {
      checkId: secretsDetector.id,
      title: secretsDetector.title,
      status: 'passed',
      findings: [],
    }
  },
}
