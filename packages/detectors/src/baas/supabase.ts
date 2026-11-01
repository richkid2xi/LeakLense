import { createHash } from 'node:crypto'
import type { Finding, FindingSeverity } from '@leaklens/shared'
import { isTruncatedOrTimeout, type SafeResponse } from '@leaklens/security'
import type { CheckRunResult, Detector, DetectorContext } from '../types'
import { discoverBaas, DISCOVERY_LIMITS } from './discovery'

const SENSITIVE_COLUMN_PATTERN =
  /(?:^|_)(?:email|phone|password|token|secret|address|role|card|ssn|auth|api_key|access_token|hash|salt|private|credential)(?:$|_)/i

export interface SupabaseTableProbeResult {
  tableName: string
  status: number
  hasRows: boolean
  columns: string[]
  isDefiniteDenial: boolean
  isInconclusive: boolean
  isReadable: boolean
}

export interface SupabaseBucketProbeResult {
  bucketName: string
  status: number
  isPublicListing: boolean
  objectCountCapped: number
}

function isDefiniteDenialResponse(status: number, body: string): boolean {
  if (status === 401 || status === 403) return true
  try {
    const parsed = JSON.parse(body)
    if (parsed?.code === '42501' || (typeof parsed?.message === 'string' && /permission denied/i.test(parsed.message))) {
      return true
    }
  } catch {
    // Non-JSON response
  }
  return false
}

export function parsePostgrestResponse(
  status: number,
  bodyText: string,
  tableName: string,
): SupabaseTableProbeResult {
  const isDenial = isDefiniteDenialResponse(status, bodyText)
  if (isDenial) {
    return {
      tableName,
      status,
      hasRows: false,
      columns: [],
      isDefiniteDenial: true,
      isInconclusive: false,
      isReadable: false,
    }
  }

  if (status === 200) {
    try {
      const data = JSON.parse(bodyText)
      if (Array.isArray(data)) {
        if (data.length > 0 && data[0] && typeof data[0] === 'object') {
          // Record ONLY the column names. Discard row values immediately!
          const columns = Object.keys(data[0])
          return {
            tableName,
            status,
            hasRows: true,
            columns,
            isDefiniteDenial: false,
            isInconclusive: false,
            isReadable: true,
          }
        }
        // 200 with [] is INCONCLUSIVE (empty table or RLS filtered)
        return {
          tableName,
          status,
          hasRows: false,
          columns: [],
          isDefiniteDenial: false,
          isInconclusive: true,
          isReadable: false,
        }
      }
    } catch {
      // JSON parse failure
    }
  }

  // Any other non-200 / unexpected status is inconclusive
  return {
    tableName,
    status,
    hasRows: false,
    columns: [],
    isDefiniteDenial: false,
    isInconclusive: true,
    isReadable: false,
  }
}

export function parseStorageListResponse(
  status: number,
  bodyText: string,
  bucketName: string,
): SupabaseBucketProbeResult {
  if (status === 401 || status === 403) {
    return {
      bucketName,
      status,
      isPublicListing: false,
      objectCountCapped: 0,
    }
  }

  if (status === 200) {
    try {
      const data = JSON.parse(bodyText)
      if (Array.isArray(data) && data.length > 0) {
        // Record only count capped at 1; never download or inspect files
        return {
          bucketName,
          status,
          isPublicListing: true,
          objectCountCapped: 1,
        }
      }
    } catch {
      // Ignore
    }
  }

  return {
    bucketName,
    status,
    isPublicListing: false,
    objectCountCapped: 0,
  }
}

export const supabaseDetector: Detector = {
  id: 'LL-CHECK-SUPA-ANON',
  version: '2.0.0',
  riskTier: 'high',
  enabled: true,
  title: 'Supabase tables readable without login',
  category: 'Database',

  async run(context: DetectorContext): Promise<CheckRunResult> {
    const discovery = discoverBaas(context.html, context.assetBodies)
    const supa = discovery.supabase

    const hasSupabaseSignal =
      supa.detected || context.detectedTechnologies.includes('Supabase')

    if (!hasSupabaseSignal) {
      return {
        checkId: 'LL-CHECK-SUPA-ANON',
        title: 'Supabase tables readable without login',
        status: 'not_applicable',
        reason: 'Supabase was not detected in this application.',
        findings: [],
      }
    }

    if (supa.projectUrls.length === 0 || supa.anonKeys.length === 0) {
      return {
        checkId: 'LL-CHECK-SUPA-ANON',
        title: 'Supabase tables readable without login',
        status: 'could_not_test',
        reason:
          'Supabase detected, but project URL or public anon key could not be extracted from bundle.',
        findings: [],
      }
    }

    if (supa.tableNames.length === 0) {
      return {
        checkId: 'LL-CHECK-SUPA-ANON',
        title: 'Supabase tables readable without login',
        status: 'could_not_test',
        reason:
          'Supabase detected, but no database table names could be identified in public bundle to probe.',
        findings: [],
      }
    }

    const projectUrl = supa.projectUrls[0]!
    const anonKey = supa.anonKeys[0]!
    const candidateTables = supa.tableNames.slice(0, DISCOVERY_LIMITS.maxTables)

    const tableResults: SupabaseTableProbeResult[] = []
    const findings: Finding[] = []
    let truncationReason: string | undefined

    const probeHeaders: Record<string, string> = {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      accept: 'application/json',
    }

    // 1. Probe identified tables (GET /rest/v1/<table>?select=*&limit=1)
    for (const table of candidateTables) {
      const probeUrl = `${projectUrl}/rest/v1/${encodeURIComponent(table)}?select=*&limit=1`
      try {
        let res: SafeResponse
        if (context.fetchDerivedTarget) {
          res = await context.fetchDerivedTarget(probeUrl, undefined, {
            method: 'GET',
            headers: probeHeaders,
            expectedProvider: 'supabase',
            auditLogger: context.auditLogger,
          })
        } else {
          res = await context.fetchText(probeUrl, {
            method: 'GET',
            headers: probeHeaders,
          })
        }

        const probe = parsePostgrestResponse(res.status, res.body, table)
        tableResults.push(probe)

        if (probe.isReadable) {
          const hasSensitiveColumns = probe.columns.some(c => SENSITIVE_COLUMN_PATTERN.test(c))
          const severity: FindingSeverity = hasSensitiveColumns ? 'critical' : 'high'

          findings.push({
            id: `finding-${createHash('sha256').update(`LL-CHECK-SUPA-ANON:${projectUrl}:${table}`).digest('hex').slice(0, 16)}`,
            type: 'LL-CHECK-SUPA-ANON',
            ruleVersion: '2.0.0',
            severity,
            confidence: 'high',
            status: 'open',
            location: `${projectUrl}/rest/v1/${table}`,
            title: `Supabase table '${table}' readable without login: row-level security is missing or a policy is too open`,
            meaning: `Table '${table}' in your Supabase database can be queried directly using your public anon key without requiring user authentication.`,
            why: `Anyone can query the REST API and extract rows. Write access is NOT tested. Row values were discarded immediately and never recorded.`,
            maskedEvidence: {
              location: `${projectUrl}/rest/v1/${table}`,
              summary: `Table '${table}' returned data to unauthenticated requests. Columns found: ${probe.columns.join(', ') || 'unknown'}`,
              kind: 'table',
              columnNames: probe.columns,
            },
            technicalSteps: [
              `Open the Supabase dashboard and navigate to Database > Tables > ${table}.`,
              `Enable Row Level Security (RLS) on '${table}'.`,
              `Add a restrictive policy (e.g. auth.uid() = user_id) so users can only read authorized rows.`,
              `Verify with an unauthenticated probe that querying the table returns 401/403 or empty results.`,
            ],
            steps: [
              `Open the Supabase dashboard and navigate to Database > Tables > ${table}.`,
              `Enable Row Level Security (RLS) on '${table}'.`,
              `Add a restrictive policy (e.g. auth.uid() = user_id) so users can only read authorized rows.`,
              `Verify with an unauthenticated probe that querying the table returns 401/403 or empty results.`,
            ],
            verificationSteps: [
              `Query ${projectUrl}/rest/v1/${table}?select=*&limit=1 using your anon key.`,
              `Confirm response status is 401, 403, or returns empty array under RLS.`,
              `Rescan the application using LeakLens.`,
            ],
            references: [
              {
                title: 'Supabase: Row Level Security Documentation',
                url: 'https://supabase.com/docs/guides/database/postgres/row-level-security',
              },
            ],
            metadata: {
              provider: 'Supabase',
              tableName: table,
              columns: probe.columns,
              hasSensitiveColumns,
              writeTested: false,
            },
          })
        }
      } catch (err: unknown) {
        const check = isTruncatedOrTimeout(err)
        truncationReason = check.reason
        tableResults.push({
          tableName: table,
          status: 0,
          hasRows: false,
          columns: [],
          isDefiniteDenial: false,
          isInconclusive: true,
          isReadable: false,
        })
      }
    }

    // 2. Storage bucket listing probes (POST /storage/v1/object/list/<bucket>)
    for (const bucket of supa.bucketNames) {
      const storageListUrl = `${projectUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`
      try {
        let res: SafeResponse
        const postHeaders = {
          ...probeHeaders,
          'Content-Type': 'application/json',
        }
        if (context.fetchDerivedTarget) {
          res = await context.fetchDerivedTarget(storageListUrl, undefined, {
            method: 'POST',
            headers: postHeaders,
            body: JSON.stringify({ prefix: '', limit: 1 }),
            expectedProvider: 'supabase',
            auditLogger: context.auditLogger,
          })
        } else {
          res = await context.fetchText(storageListUrl, {
            method: 'POST',
            headers: postHeaders,
            body: JSON.stringify({ prefix: '', limit: 1 }),
          })
        }

        const bucketProbe = parseStorageListResponse(res.status, res.body, bucket)
        if (bucketProbe.isPublicListing) {
          findings.push({
            id: `finding-${createHash('sha256').update(`LL-CHECK-STORAGE:${projectUrl}:${bucket}`).digest('hex').slice(0, 16)}`,
            type: 'LL-CHECK-STORAGE',
            ruleVersion: '2.0.0',
            severity: 'high',
            confidence: 'high',
            status: 'open',
            location: `${projectUrl}/storage/v1/object/list/${bucket}`,
            title: `Supabase storage bucket '${bucket}' allows unauthenticated public listing`,
            meaning: `Unauthenticated visitors can list the objects stored in bucket '${bucket}' using the public anon key.`,
            why: `Public listing allows attackers to discover file names, directory structures, and private user uploads. No files were downloaded.`,
            maskedEvidence: {
              location: `${projectUrl}/storage/v1/object/list/${bucket}`,
              summary: `Storage bucket '${bucket}' permitted public object listing.`,
              kind: 'bucket',
            },
            technicalSteps: [
              `Open the Supabase dashboard > Storage > ${bucket}.`,
              `Ensure the bucket is not marked as Public if it contains private user data.`,
              `Configure RLS policies on storage.objects to restrict SELECT access to authenticated users.`,
            ],
            verificationSteps: [
              `Send unauthenticated POST to ${storageListUrl} with empty prefix.`,
              `Confirm response status is 401 or 403 Forbidden.`,
            ],
            references: [
              {
                title: 'Supabase Storage Access Control',
                url: 'https://supabase.com/docs/guides/storage/security/access-control',
              },
            ],
            metadata: {
              provider: 'Supabase Storage',
              bucketName: bucket,
            },
          })
        }
      } catch {
        // Storage bucket failure does not break table scanning
      }
    }

    // 3. Informational RPC function notes
    let rpcNote = ''
    if (supa.rpcFunctions.length > 0) {
      rpcNote = ` Note: functions callable by anyone with the public key may exist: review their permissions: ${supa.rpcFunctions.join(', ')}.`
    }

    // 4. Honest aggregation
    const totalIdentified = tableResults.length
    const readableCount = tableResults.filter(t => t.isReadable).length
    const inconclusiveCount = tableResults.filter(t => t.isInconclusive).length
    const deniedCount = tableResults.filter(t => t.isDefiniteDenial).length

    const summaryWording = `Checked ${totalIdentified} tables we could identify; ${readableCount} readable; ${inconclusiveCount} inconclusive; ${deniedCount} denied.${rpcNote}`

    if (readableCount > 0) {
      return {
        checkId: 'LL-CHECK-SUPA-ANON',
        title: 'Supabase tables readable without login',
        status: 'issue_found',
        reason: summaryWording,
        findings,
      }
    }

    if (inconclusiveCount > 0) {
      return {
        checkId: 'LL-CHECK-SUPA-ANON',
        title: 'Supabase tables readable without login',
        status: 'could_not_test',
        reason: `${summaryWording} (empty table or RLS filtered)`,
        findings,
      }
    }

    if (totalIdentified > 0 && deniedCount === totalIdentified) {
      return {
        checkId: 'LL-CHECK-SUPA-ANON',
        title: 'Supabase tables readable without login',
        status: 'passed',
        reason: `No readable tables found among the ${totalIdentified} we could identify.${rpcNote}`,
        findings,
      }
    }

    return {
      checkId: 'LL-CHECK-SUPA-ANON',
      title: 'Supabase tables readable without login',
      status: 'could_not_test',
      reason: truncationReason || summaryWording,
      findings,
    }
  },
}
