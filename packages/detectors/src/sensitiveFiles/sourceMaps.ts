import { createHash } from 'node:crypto'
import { isTruncatedOrTimeout } from '@leaklens/security'
import type { Finding, FindingSeverity } from '@leaklens/shared'
import type { CheckRunResult, Detector, DetectorContext } from '../types'
import { scanBodyForSecrets } from '../secrets'

export const MAX_SOURCEMAP_CONTENT_BYTES = 15_000_000 // 15 MB cap

/**
 * Validates whether a response is a legitimate production source map JSON file.
 * Requires JSON object with 'version', 'sources', and ('mappings' or 'sourcesContent').
 */
export function isValidSourceMap(body: string): boolean {
  if (!body || typeof body !== 'string') return false
  const trimmed = body.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false
  try {
    const parsed = JSON.parse(trimmed)
    return (
      parsed &&
      typeof parsed === 'object' &&
      'version' in parsed &&
      'sources' in parsed &&
      ('mappings' in parsed || 'sourcesContent' in parsed)
    )
  } catch {
    return false
  }
}

const SENSITIVE_ENV_VAR_REGEX =
  /\b((?:VITE_|NEXT_PUBLIC_)[A-Z0-9_]*(?:SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|ADMIN_KEY|TOKEN|CREDENTIAL)[A-Z0-9_]*)\b/g

/**
 * Scans source text for client-prefixed environment variable names that contain
 * sensitive keywords (e.g. VITE_SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_ADMIN_SECRET).
 * Shows the variable name ONLY.
 */
export function scanSourceForSensitiveEnvVars(
  content: string,
  location: string,
): Finding[] {
  const findings: Finding[] = []
  const seenVars = new Set<string>()

  for (const match of content.matchAll(SENSITIVE_ENV_VAR_REGEX)) {
    const varName = match[1]
    if (!varName || seenVars.has(varName)) continue
    seenVars.add(varName)

    const fingerprint = createHash('sha256')
      .update(`LL-ENV-NAME-001:${location}:${varName}`)
      .digest('hex')

    findings.push({
      id: `finding-${fingerprint.slice(0, 16)}`,
      type: 'LL-ENV-NAME-001',
      ruleVersion: '1.0.0',
      severity: 'high',
      confidence: 'high',
      status: 'open',
      location,
      title: `Secret-looking environment variable name exposed in client bundle: ${varName}`,
      meaning: `The environment variable name '${varName}' was found in public client code or source maps. Client-prefixed variables (VITE_, NEXT_PUBLIC_) are embedded into browser bundles at build time.`,
      why: 'Giving client-accessible variables names like SECRET, PRIVATE, or SERVICE_ROLE indicates that a server-only credential may have been exposed to public visitors.',
      maskedEvidence: {
        location,
        summary: `Exposed environment variable name: ${varName} (name only; values are never logged).`,
        snippet: varName,
        kind: 'file',
      },
      technicalSteps: [
        `Remove the client-side prefix from '${varName}' (e.g. rename to remove VITE_ or NEXT_PUBLIC_).`,
        'Ensure the credential is only accessed in backend routes, server actions, or edge functions.',
        'Rotate the underlying credential in the provider dashboard.',
        'Rebuild and redeploy the application.',
      ],
      steps: [
        `Remove the client-side prefix from '${varName}' (e.g. rename to remove VITE_ or NEXT_PUBLIC_).`,
        'Ensure the credential is only accessed in backend routes, server actions, or edge functions.',
        'Rotate the underlying credential in the provider dashboard.',
        'Rebuild and redeploy the application.',
      ],
      verificationSteps: [
        `Verify that '${varName}' no longer appears in production JavaScript or source maps.`,
        'Run a new LeakLens scan.',
      ],
      references: [
        {
          title: 'Vite: Env Variables and Modes',
          url: 'https://vitejs.dev/guide/env-and-mode.html',
        },
        {
          title: 'Next.js: Bundling Environment Variables',
          url: 'https://nextjs.org/docs/pages/building-your-application/configuring/environment-variables',
        },
      ],
      metadata: {
        variableName: varName,
      },
    })
  }

  return findings
}

export const sourceMapsDetector: Detector = {
  id: 'LL-CHECK-SOURCEMAPS',
  title: 'Public production source maps',
  category: 'Configuration',
  async run(context: DetectorContext): Promise<CheckRunResult> {
    const findings: Finding[] = []
    let truncationReason: string | undefined

    const referencedMaps = context.discoveredSourceMaps ?? []

    if (referencedMaps.length === 0) {
      return {
        checkId: sourceMapsDetector.id,
        title: sourceMapsDetector.title,
        status: 'passed',
        reason: 'no source map referenced',
        findings: [],
      }
    }

    let allProbesDefiniteNegative = true
    let totalSourcesContentBytes = 0

    // Probe every referenced source map URL using GET
    for (const { sourceMapUrl, assetUrl } of referencedMaps) {
      try {
        const response = await context.fetchText(sourceMapUrl, { method: 'GET' })

        // 404 or 403 or non-map content is a definite negative
        if (response.status === 404 || response.status === 403) {
          continue
        }

        if (response.status === 200 && isValidSourceMap(response.body)) {
          allProbesDefiniteNegative = false

          let parsedMap: { sources?: string[]; sourcesContent?: string[] } | null = null
          try {
            parsedMap = JSON.parse(response.body)
          } catch {
            // Handled
          }

          const nestedSecrets: Finding[] = []
          const nestedEnvVars: Finding[] = []

          // Scan sourcesContent with detectors if present (capped at 15 MB total)
          if (
            parsedMap?.sources &&
            parsedMap?.sourcesContent &&
            Array.isArray(parsedMap.sources) &&
            Array.isArray(parsedMap.sourcesContent)
          ) {
            const sources = parsedMap.sources
            const contents = parsedMap.sourcesContent

            for (let i = 0; i < Math.min(sources.length, contents.length); i++) {
              const srcPath = sources[i] || `source-${i}`
              const srcBody = contents[i]
              if (!srcBody || typeof srcBody !== 'string') continue

              const entryBytes = Buffer.byteLength(srcBody)
              if (totalSourcesContentBytes + entryBytes > MAX_SOURCEMAP_CONTENT_BYTES) {
                truncationReason = `sourcesContent exceeded safety limit of ${Math.round(MAX_SOURCEMAP_CONTENT_BYTES / 1_000_000)} MB.`
                break
              }
              totalSourcesContentBytes += entryBytes

              const fileLocation = `${sourceMapUrl} -> ${srcPath}`

              // 1. Scan for secrets in original source code
              const fileSecrets = scanBodyForSecrets(srcBody, fileLocation)
              nestedSecrets.push(...fileSecrets)

              // 2. Scan for secret-looking environment variable names in original source code
              const fileEnvVars = scanSourceForSensitiveEnvVars(srcBody, fileLocation)
              nestedEnvVars.push(...fileEnvVars)
            }
          }

          // Compute severity of the source map exposure based on its contents
          let mapSeverity: FindingSeverity = 'medium'
          if (nestedSecrets.some(s => s.severity === 'critical')) {
            mapSeverity = 'critical'
          } else if (nestedSecrets.length > 0 || nestedEnvVars.length > 0) {
            mapSeverity = 'high'
          }

          const findingsSummary =
            nestedSecrets.length > 0 || nestedEnvVars.length > 0
              ? `Source map exposes original source code containing ${nestedSecrets.length} secret(s) and ${nestedEnvVars.length} sensitive environment variable name(s).`
              : 'Production source map (.map) is publicly reachable and exposes your original unminified source code.'

          // Primary finding: Source map exposes your original source code
          findings.push({
            id: `finding-sourcemap-${sourceMapUrl.replace(/[^a-zA-Z0-9]/g, '_').slice(-24)}`,
            type: 'LL-FILE-SOURCEMAP',
            ruleVersion: '2.0.0',
            severity: mapSeverity,
            confidence: 'confirmed',
            status: 'open',
            location: sourceMapUrl,
            title: 'Source map exposes your original source code',
            meaning:
              'The server exposes an unminified JavaScript source map (.map) alongside production assets, allowing visitors to inspect original source files.',
            why: 'Public source maps reveal internal comments, typescript types, directory architectures, and development credentials. Attackers can reconstruct your complete frontend application.',
            maskedEvidence: {
              location: sourceMapUrl,
              summary: findingsSummary,
              kind: 'file',
            },
            technicalSteps: [
              'Disable source map generation for production builds in your bundler (Vite, Next.js, Webpack).',
              'If source maps are needed for error monitoring (e.g. Sentry), upload them privately during CI/CD and delete them from public web deployment folders.',
            ],
            steps: [
              'Disable source map generation for production builds in your bundler (Vite, Next.js, Webpack).',
              'If source maps are needed for error monitoring (e.g. Sentry), upload them privately during CI/CD and delete them from public web deployment folders.',
            ],
            verificationSteps: [
              `Verify that requesting ${sourceMapUrl} returns 404 Not Found or 403 Forbidden.`,
              'Run a new LeakLens scan.',
            ],
            references: [
              {
                title: 'OWASP: Source Code Disclosure via Source Maps',
                url: 'https://cheatsheetseries.owasp.org/cheatsheets/Source_Map_Security_Cheat_Sheet.html',
              },
            ],
            metadata: {
              assetUrl,
              sourceMapUrl,
              nestedSecretsCount: nestedSecrets.length,
              nestedEnvVarsCount: nestedEnvVars.length,
            },
          })

          // Append discovered findings from inside the source map
          findings.push(...nestedSecrets)
          findings.push(...nestedEnvVars)
        }
      } catch (err: unknown) {
        allProbesDefiniteNegative = false
        const check = isTruncatedOrTimeout(err)
        truncationReason = check.reason || (err instanceof Error ? err.message : String(err))
      }
    }

    if (findings.length > 0) {
      return {
        checkId: sourceMapsDetector.id,
        title: sourceMapsDetector.title,
        status: 'issue_found',
        findings,
      }
    }

    if (!allProbesDefiniteNegative || truncationReason) {
      return {
        checkId: sourceMapsDetector.id,
        title: sourceMapsDetector.title,
        status: 'could_not_test',
        reason: `Could not verify source map reachability: ${truncationReason || 'probe incomplete'}`,
        findings: [],
      }
    }

    return {
      checkId: sourceMapsDetector.id,
      title: sourceMapsDetector.title,
      status: 'passed',
      reason: 'A source map is referenced but is not publicly readable',
      findings: [],
    }
  },
}
