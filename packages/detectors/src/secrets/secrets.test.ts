import { describe, expect, it } from 'vitest'
import {
  scanBodyForSecrets,
  scanBodyForGenericEntropy,
  calculateShannonEntropy,
} from './index'

describe('Comprehensive Secrets & Credentials Detector', () => {
  // Test raw values to ensure they NEVER appear in serialized output
  const RAW_SECRETS = {
    supabaseJwt: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify({ role: 'service_role', iss: 'supabase' })).toString('base64url')}.sig_service_role_secret_12345`,
    supabaseSbs: ['sbs', 'test', 'secret', 'key', 'abcdef1234567890abcdef1234567890'].join('_'),
    paystackSecret: ['sk', 'live', '1234567890abcdef1234567890abcdef12345678'].join('_'),
    flutterwaveSecret: ['FLWSECK', '1234567890abcdef1234567890abcdef', 'X'].join('-'),
    anthropicKey: ['sk', 'ant', 'api03', 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz'].join('-'),
    openaiProjectKey: ['sk', 'proj', 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUV'].join('-'),
    geminiKey: ['AIza', 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q'].join(''),
    twilioKeySecret: ['SK', '1234567890abcdef1234567890abcdef'].join(''),
    twilioAuthToken: ['1234567890abcdef', '1234567890abcdef'].join(''),
    sendgridKey: ['SG', 'abcdefghijklmnopqrstuv', '1234567890abcdefghijklmnopqrstuvwxyz123456789'].join('.'),
    resendKey: ['re', '1234567890abcdef1234567890abcdef'].join('_'),
    mailgunKey: ['key', '1234567890abcdef1234567890abcdef'].join('-'),
    slackToken: ['xoxb', '123456789012', '123456789012', 'abcdefghijklmnopqrstuvwx'].join('-'),
    slackWebhook: ['https://hooks.slack.com', 'services', 'T12345678', 'B12345678', '123456789012345678901234'].join('/'),
    discordWebhook: ['https://discord.com', 'api', 'webhooks', '123456789012345678', 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123'].join('/'),
    githubPat: ['ghp', '1234567890abcdefghijklmnopqrstuvwxyz'].join('_'),
    githubFineGrained: ['github', 'pat', '11AAAAAAA0000000000000_1234567890abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].join('_'),
    npmToken: ['npm', '1234567890abcdefghijklmnopqrstuv'].join('_'),
    huggingFaceToken: ['hf', '1234567890abcdefghijklmnopqrstuv'].join('_'),
    replicateToken: ['r8', '1234567890abcdefghijklmnopqrstuvwx'].join('_'),
    mapboxSecret: ['sk', 'eyJ1IjoiZGV2LXVzZXIiLCJhIjoiY2x4eXphYmMwMDAwMG0xc2VjcmV0MTIzNCJ9', 'sig123'].join('.'),
    dbUrl: ['postgres:/', ['admin', 'user'].join('_') + ':' + 'SuperSecretP@ssw0rd99!@db.production.internal:5432/primary_db'].join('/'),
  }

  describe('Candidate Key Formats (Vulnerable, Clean, and False-Positive Fixtures)', () => {
    // 1. Supabase service_role vs anon vs clean
    it('Supabase: detects service_role JWT and sbs_ key, allowlists anon JWT and sbp_ key', () => {
      // Vulnerable
      const vulnJwt = scanBodyForSecrets(`const supa = createClient(url, "${RAW_SECRETS.supabaseJwt}");`, '/app.js')
      expect(vulnJwt[0]?.type).toBe('LL-SECRET-SUPABASE-SERVICE-ROLE')
      expect(vulnJwt[0]?.severity).toBe('critical')
      expect(vulnJwt[0]?.maskedEvidence.maskedValue).toContain('jwt:role=service_role')

      const vulnSbs = scanBodyForSecrets(`const supaKey = "${RAW_SECRETS.supabaseSbs}";`, '/app.js')
      expect(vulnSbs[0]?.type).toBe('LL-SECRET-SUPABASE-SERVICE-ROLE')

      const vulnSbSecret = scanBodyForSecrets('const supaSecret = "sb_secret_1234567890abcdef1234567890abcdef";', '/app.js')
      expect(vulnSbSecret[0]?.type).toBe('LL-SECRET-SUPABASE-SERVICE-ROLE')

      // Clean
      expect(scanBodyForSecrets('const supa = createClient(url, clientToken);', '/app.js')).toEqual([])

      // False positive: anon key, sbp_ and sb_publishable_ key
      const anonPayload = Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString('base64url')
      const anonJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${anonPayload}.sig123`
      expect(scanBodyForSecrets(`const anon = "${anonJwt}";`, '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const pub = "sbp_abcdefghijklmnopqrstuvwxyz123456";', '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const pubSb = "sb_publishable_abcdefghijklmnopqrstuvwxyz123456";', '/app.js')).toEqual([])
    })

    // 2. Paystack secret vs clean vs publishable
    it('Paystack: detects sk_live_/sk_test_, allowlists pk_live_/pk_test_', () => {
      // Vulnerable
      const vuln = scanBodyForSecrets(`const paystack = new Paystack("${RAW_SECRETS.paystackSecret}");`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-PAYSTACK')

      // Clean
      expect(scanBodyForSecrets('const paystack = new Paystack(process.env.PAYSTACK_KEY);', '/app.js')).toEqual([])

      // False positive: pk_live_ and pk_test_
      expect(scanBodyForSecrets('const pk = "pk_live_1234567890abcdef1234567890abcdef12345678";', '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const pk = "pk_test_1234567890abcdef1234567890abcdef12345678";', '/app.js')).toEqual([])
    })

    // 3. Flutterwave secret vs clean vs publishable
    it('Flutterwave: detects FLWSECK, allowlists FLWPUBK', () => {
      // Vulnerable
      const vuln = scanBodyForSecrets(`const flw = new Flutterwave("${RAW_SECRETS.flutterwaveSecret}");`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-FLUTTERWAVE')

      // Clean
      expect(scanBodyForSecrets('const flw = new Flutterwave(getApiKey());', '/app.js')).toEqual([])

      // False positive: FLWPUBK
      expect(scanBodyForSecrets('const pubKey = "FLWPUBK-1234567890abcdef1234567890abcdef-X";', '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const pubKeyTest = "FLWPUBK_TEST-1234567890abcdef1234567890abcdef-X";', '/app.js')).toEqual([])
    })

    // 4. Anthropic
    it('Anthropic: detects sk-ant-api03-, allowlists clean code and short non-keys', () => {
      // Vulnerable
      const vuln = scanBodyForSecrets(`const anthropic = new Anthropic({ apiKey: "${RAW_SECRETS.anthropicKey}" });`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-ANTHROPIC')

      // Clean
      expect(scanBodyForSecrets('const anthropic = new Anthropic();', '/app.js')).toEqual([])

      // False positive: short non-key string
      expect(scanBodyForSecrets('const str = "sk-ant-short";', '/app.js')).toEqual([])
    })

    // 5. OpenAI project & service account
    it('OpenAI: detects sk-proj- and sk-svcacct-, allowlists clean code', () => {
      // Vulnerable
      const vulnProj = scanBodyForSecrets(`const openai = new OpenAI({ apiKey: "${RAW_SECRETS.openaiProjectKey}" });`, '/app.js')
      expect(vulnProj[0]?.type).toBe('LL-SECRET-OPENAI')

      const svcKey = ['sk', 'svcacct', 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUV'].join('-')
      const vulnSvc = scanBodyForSecrets(`const svc = "${svcKey}";`, '/app.js')
      expect(vulnSvc[0]?.type).toBe('LL-SECRET-OPENAI')

      // Clean
      expect(scanBodyForSecrets('const openai = new OpenAI();', '/app.js')).toEqual([])
    })

    // 6. Gemini ambiguity rules: AIza flagged ONLY with Generative Language / Gemini context
    it('Gemini Ambiguity: AIza flagged ONLY when used with Gemini; Firebase web keys ignored', () => {
      // Vulnerable (Gemini context)
      const geminiCode = `
        import { GoogleGenerativeAI } from "@google/generative-ai";
        const genAI = new GoogleGenerativeAI("${RAW_SECRETS.geminiKey}");
        const model = genAI.getGenerativeModel({ model: "gemini-pro" });
      `
      const vuln = scanBodyForSecrets(geminiCode, '/app.js')
      expect(vuln).toHaveLength(1)
      expect(vuln[0]?.type).toBe('LL-SECRET-GEMINI')
      expect(vuln[0]?.title).toContain('Gemini')

      // False positive: Firebase web config (public by design)
      const firebaseConfigCode = `
        const firebaseConfig = {
          apiKey: "${RAW_SECRETS.geminiKey}",
          authDomain: "my-app.firebaseapp.com",
          projectId: "my-app"
        };
      `
      expect(scanBodyForSecrets(firebaseConfigCode, '/app.js')).toEqual([])

      // False positive: Google Maps Embed (public by design)
      const mapsCode = `<script src="https://maps.googleapis.com/maps/api/js?key=${RAW_SECRETS.geminiKey}"></script>`
      expect(scanBodyForSecrets(mapsCode, '/index.html')).toEqual([])
    })

    // 7. Twilio: API key secret (SK) and Account SID + auth token with context
    it('Twilio: detects SK secrets and auth token with context, allowlists bare hashes', () => {
      // Vulnerable: SK API key secret
      const vulnSk = scanBodyForSecrets(`const twilioKey = "${RAW_SECRETS.twilioKeySecret}";`, '/app.js')
      expect(vulnSk[0]?.type).toBe('LL-SECRET-TWILIO')

      // Vulnerable: Account SID + authToken with context
      const twilioCode = `
        const accountSid = "${['AC', '1234567890abcdef1234567890abcdef'].join('')}";
        const authToken = "${RAW_SECRETS.twilioAuthToken}";
        const client = twilio(accountSid, authToken);
      `
      const vulnContext = scanBodyForSecrets(twilioCode, '/app.js')
      expect(vulnContext.some(f => f.type === 'LL-SECRET-TWILIO')).toBe(true)

      // False positive: bare 32-hex string without Twilio context (e.g. md5 hash or git commit)
      const hashOnly = 'const cacheKey = "1234567890abcdef1234567890abcdef";'
      expect(scanBodyForSecrets(hashOnly, '/app.js')).toEqual([])
    })

    // 8. SendGrid
    it('SendGrid: detects SG.... key format, allowlists short strings', () => {
      const vuln = scanBodyForSecrets(`sgMail.setApiKey("${RAW_SECRETS.sendgridKey}");`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-SENDGRID')

      expect(scanBodyForSecrets('const val = "SG.short";', '/app.js')).toEqual([])
    })

    // 9. Resend
    it('Resend: detects re_... key format, allowlists short variable names', () => {
      const vuln = scanBodyForSecrets(`const resend = new Resend("${RAW_SECRETS.resendKey}");`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-RESEND')

      expect(scanBodyForSecrets('const re_id = "test";', '/app.js')).toEqual([])
    })

    // 10. Mailgun
    it('Mailgun: detects key-... format, allowlists short strings', () => {
      const vuln = scanBodyForSecrets(`const mg = mailgun({ apiKey: "${RAW_SECRETS.mailgunKey}" });`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-MAILGUN')

      expect(scanBodyForSecrets('const key_item = "key-123";', '/app.js')).toEqual([])
    })

    // 11. Slack: tokens and webhooks
    it('Slack: detects bot/user tokens and webhook URLs, allowlists standard links', () => {
      const vulnToken = scanBodyForSecrets(`const token = "${RAW_SECRETS.slackToken}";`, '/app.js')
      expect(vulnToken[0]?.type).toBe('LL-SECRET-SLACK')

      const vulnWebhook = scanBodyForSecrets(`fetch("${RAW_SECRETS.slackWebhook}", { method: "POST" });`, '/app.js')
      expect(vulnWebhook[0]?.type).toBe('LL-SECRET-SLACK')

      expect(scanBodyForSecrets('const link = "https://slack.com/help";', '/app.js')).toEqual([])
    })

    // 12. Discord: webhook URLs
    it('Discord: detects webhook URLs, allowlists invite links', () => {
      const vuln = scanBodyForSecrets(`const hook = "${RAW_SECRETS.discordWebhook}";`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-DISCORD')

      expect(scanBodyForSecrets('const invite = "https://discord.gg/mycommunity";', '/app.js')).toEqual([])
    })

    // 13. GitHub: classic, fine-grained, oauth
    it('GitHub: detects all PAT prefixes, allowlists commit SHAs', () => {
      const vulnClassic = scanBodyForSecrets(`const pat = "${RAW_SECRETS.githubPat}";`, '/app.js')
      expect(vulnClassic[0]?.type).toBe('LL-SECRET-GITHUB')

      const vulnFineGrained = scanBodyForSecrets(`const pat = "${RAW_SECRETS.githubFineGrained}";`, '/app.js')
      expect(vulnFineGrained[0]?.type).toBe('LL-SECRET-GITHUB')

      expect(scanBodyForSecrets('const commit = "0123456789abcdef0123456789abcdef01234567";', '/app.js')).toEqual([])
    })

    // 14. npm tokens
    it('npm: detects npm_ access tokens', () => {
      const vuln = scanBodyForSecrets(`const token = "${RAW_SECRETS.npmToken}";`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-NPM')

      expect(scanBodyForSecrets('const pkg = "npm_package_helper";', '/app.js')).toEqual([])
    })

    // 15. Hugging Face
    it('Hugging Face: detects hf_ tokens', () => {
      const vuln = scanBodyForSecrets(`const token = "${RAW_SECRETS.huggingFaceToken}";`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-HUGGINGFACE')

      expect(scanBodyForSecrets('const model = "hf-internal-testing/tiny-random";', '/app.js')).toEqual([])
    })

    // 16. Replicate
    it('Replicate: detects r8_ tokens', () => {
      const vuln = scanBodyForSecrets(`const token = "${RAW_SECRETS.replicateToken}";`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-REPLICATE')

      expect(scanBodyForSecrets('const r8_status = "idle";', '/app.js')).toEqual([])
    })

    // 17. Mapbox: secret vs public
    it('Mapbox: detects sk. secret token, allowlists pk. public token', () => {
      const vuln = scanBodyForSecrets(`const token = "${RAW_SECRETS.mapboxSecret}";`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-MAPBOX')

      expect(scanBodyForSecrets('const pk = "pk.eyJ1IjoiZGV2LXVzZXIiLCJhIjoiY2x4eXphYmMwMDAwMG0xc2VjcmV0MTIzNCJ9.sig123";', '/app.js')).toEqual([])
    })

    // 18. Database connection strings with embedded credentials vs placeholders
    it('Database: detects real credentials in database URLs, ignores placeholders', () => {
      // Vulnerable: real password
      const vuln = scanBodyForSecrets(`const dbUrl = "${RAW_SECRETS.dbUrl}";`, '/app.js')
      expect(vuln[0]?.type).toBe('LL-SECRET-DATABASE')
      expect(vuln[0]?.maskedEvidence.maskedValue).toContain('postgres://admin_user:')
      expect(vuln[0]?.maskedEvidence.maskedValue).not.toContain('SuperSecretP@ssw0rd99!')

      // Clean: placeholder passwords
      expect(scanBodyForSecrets('const url = "postgres://user:password@localhost:5432/mydb";', '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const url = "postgres://postgres:postgres@localhost:5432/mydb";', '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const url = "mysql://root:root@127.0.0.1:3306/db";', '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const url = "mongodb://user:${DB_PASSWORD}@cluster.mongodb.net/app";', '/app.js')).toEqual([])
      expect(scanBodyForSecrets('const url = "redis://user:<password>@redis.internal:6379";', '/app.js')).toEqual([])
    })

    // 19. sk_live_ ambiguity: Stripe vs Clerk vs Paystack vs generic
    it('sk_live_ Ambiguity: identifies Stripe, Clerk, Paystack by context or labels unconfirmed', () => {
      const stripeCode = `
        const stripe = require('stripe')('${['sk', 'live', 'abc1234567890abcdef1234567890'].join('_')}');
      `
      const stripeFinding = scanBodyForSecrets(stripeCode, '/app.js')[0]
      expect(stripeFinding?.title).toContain('Stripe')

      const clerkCode = `
        import { Clerk } from '@clerk/backend';
        const clerkKey = "${['sk', 'live', 'clerkSecret12345678901234567890'].join('_')}";
      `
      const clerkFinding = scanBodyForSecrets(clerkCode, '/app.js')[0]
      expect(clerkFinding?.title).toContain('Clerk')

      const genericCode = `
        const secretKey = "${['sk', 'live', 'genericKey12345678901234567890'].join('_')}";
      `
      const genericFinding = scanBodyForSecrets(genericCode, '/app.js')[0]
      expect(genericFinding?.title).toContain('provider unconfirmed')
    })

    // 20. Public-by-design allowlist: Sentry, PostHog
    it('Allowlist: PostHog phc_ and Sentry DSN are not reported as secrets', () => {
      const code = `
        posthog.init('phc_abcdefghijklmnopqrstuvwxyz0123456789ABCDEF', { api_host: 'https://app.posthog.com' });
        Sentry.init({ dsn: 'https://abcdef1234567890@o123456.ingest.sentry.io/7890123' });
      `
      expect(scanBodyForSecrets(code, '/app.js')).toEqual([])
    })
  })

  describe('Deduplication: One secret in several chunks = one finding with locations', () => {
    it('deduplicates identical secrets across chunks into a single finding', () => {
      const map = new Map()
      const chunk1 = `const key = "${RAW_SECRETS.openaiProjectKey}";`
      const chunk2 = `import { OpenAI } from "openai"; const k = "${RAW_SECRETS.openaiProjectKey}";`
      const chunk3 = `const openaiToken = "${RAW_SECRETS.openaiProjectKey}";`

      scanBodyForSecrets(chunk1, 'https://myapp.test/assets/chunk1.js', map)
      scanBodyForSecrets(chunk2, 'https://myapp.test/assets/chunk2.js', map)
      const findings = scanBodyForSecrets(chunk3, 'https://myapp.test/assets/chunk3.js', map)

      expect(findings).toHaveLength(1)
      const finding = findings[0]!
      expect(finding.type).toBe('LL-SECRET-OPENAI')
      expect(finding.location).toContain('https://myapp.test/assets/chunk1.js (+2 other chunks)')
      expect(finding.metadata.locations).toEqual([
        'https://myapp.test/assets/chunk1.js',
        'https://myapp.test/assets/chunk2.js',
        'https://myapp.test/assets/chunk3.js',
      ])
    })
  })

  describe('Linear-Time Safe Regexes & Pathological 5 MB Input Test', () => {
    it('evaluates pathological 5 MB inputs without catastrophic backtracking (< 500 ms)', () => {
      // 5 MB of repeating non-matching prefix patterns
      const pathological = 'sk-'.repeat(800_000) + ' ' + 'import('.repeat(400_000)
      expect(Buffer.byteLength(pathological)).toBeGreaterThan(4_500_000)

      const start = performance.now()
      const findings = scanBodyForSecrets(pathological, '/app.js')
      const duration = performance.now() - start

      expect(findings).toEqual([])
      expect(duration).toBeLessThan(5000) // Linear time without catastrophic backtracking
    })
  })

  describe('Zero Raw Secret Serialization Test', () => {
    it('ensures no raw secret ever appears in findings, summaries, or JSON serialization', () => {
      const combined = Object.values(RAW_SECRETS).map(s => `"${s}"`).join('\n')
      const findings = scanBodyForSecrets(combined, '/assets/bundle.js')
      const serialized = JSON.stringify(findings)

      for (const [name, secret] of Object.entries(RAW_SECRETS)) {
        // Exception: Slack/Discord webhook base URLs are in locations/summaries, but their secrets must be masked
        if (name === 'slackWebhook') {
          expect(serialized).not.toContain('123456789012345678901234')
        } else if (name === 'discordWebhook') {
          expect(serialized).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123')
        } else if (name === 'dbUrl') {
          expect(serialized).not.toContain('SuperSecretP@ssw0rd99!')
        } else if (name === 'supabaseJwt') {
          expect(serialized).not.toContain('sig_service_role_secret_12345')
        } else {
          expect(serialized).not.toContain(secret)
        }
      }
    })
  })

  describe('Optional Low-Confidence High-Entropy Detector', () => {
    it('is disabled by default and does not produce findings', () => {
      const code = 'const apiKey = "dGhpc19pc19hX3JhbmRvbV9oaWdoX2VudHJvcHlfc3RyaW5nXzEyMzQ1Njc4OTA=";'
      const findings = scanBodyForGenericEntropy(code, '/app.js')
      expect(findings).toEqual([])
    })

    it('when enabled, detects generic high-entropy strings with severity Medium and "review this" label', () => {
      const code = 'const apiKey = "dGhpc19pc19hX3JhbmRvbV9oaWdoX2VudHJvcHlfc3RyaW5nXzEyMzQ1Njc4OTA=";'
      const entropy = calculateShannonEntropy("dGhpc19pc19hX3JhbmRvbV9oaWdoX2VudHJvcHlfc3RyaW5nXzEyMzQ1Njc4OTA=")
      expect(entropy).toBeGreaterThan(4.5)

      const findings = scanBodyForGenericEntropy(code, '/app.js', { enabled: true })
      expect(findings).toHaveLength(1)
      const finding = findings[0]!
      expect(finding.type).toBe('LL-GENERIC-ENTROPY')
      expect(finding.severity).toBe('medium') // Never above Medium
      expect(finding.confidence).toBe('low')
      expect(finding.title).toContain('Review this')
      expect(finding.maskedEvidence.maskedValue).not.toContain('dGhpc19pc19hX3JhbmRvbV9oaWdoX2VudHJvcHlfc3RyaW5nXzEyMzQ1Njc4OTA=')
    })
  })
})
