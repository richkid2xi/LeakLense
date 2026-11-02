import {
  DEFAULT_SCAN_LIMITS,
  computeExposureScore,
  SCORE_VERSION,
  type CheckResult,
  type Finding,
  type ScanEngineResult,
  type ScanLimits,
} from '@leaklens/shared'
import {
  isTruncatedOrTimeout,
  safeFetchText,
  safeFetchDerivedTarget,
  type SafeResponse,
  type DerivedFetchOptions,
} from '@leaklens/security'
import {
  ALL_DETECTORS,
  detectTechnologies,
  discoverAndFetchChunks,
  type ChunkDiscoveryLimits,
  type DetectorContext,
} from '@leaklens/detectors'

export type FetchFunction = (
  url: string,
  verifiedHostname: string,
  limits: ScanLimits,
  init?: RequestInit,
) => Promise<SafeResponse>

export type DerivedFetchFunction = (
  url: string,
  limits: ScanLimits,
  options?: DerivedFetchOptions,
) => Promise<SafeResponse>

export interface RunScanOptions {
  customLimits?: Partial<ScanLimits>
  customFetcher?: FetchFunction
  customDerivedFetcher?: DerivedFetchFunction
  onProgress?: (stage: string, stepIndex: number) => Promise<void> | void
  enableEntropyDetector?: boolean
}

/**
 * Orchestrates a complete security scan against a verified target website.
 *
 * Flow:
 * 1. Scope lock: targets strictly verifiedHostname.
 * 2. Fetches root HTML using SSRF-hardened, pinned-IP HTTP client.
 * 3. Discovers scripts, dynamic chunks, preloads, and source maps referenced in the page (BFS depth 3, capped).
 * 4. Passively detects frontend and backend frameworks and providers.
 * 5. Runs all modular detectors (secrets, CORS, sensitive files, BaaS probes).
 * 6. Calculates exposure score and aggregates metrics.
 */
export async function runScan(
  target: string,
  verifiedHostname: string,
  options: RunScanOptions = {},
): Promise<ScanEngineResult> {
  const limits: ScanLimits = { ...DEFAULT_SCAN_LIMITS, ...options.customLimits }
  const fetcher: FetchFunction = options.customFetcher ?? safeFetchText
  const derivedFetcher: DerivedFetchFunction =
    options.customDerivedFetcher ?? safeFetchDerivedTarget
  const startedAt = new Date().toISOString()

  let bytesRead = 0
  let requestsMade = 0
  const findings: Finding[] = []
  const checks: CheckResult[] = []

  // 1. Fetch primary target page
  await options.onProgress?.('Fetching app', 0)
  let page: SafeResponse
  try {
    page = await fetcher(target, verifiedHostname, limits)
    bytesRead += page.bytes
    requestsMade += 1
  } catch (err: unknown) {
    const errorInfo = isTruncatedOrTimeout(err)
    for (const detector of ALL_DETECTORS) {
      checks.push({
        id: detector.id,
        checkId: detector.id,
        label: detector.title,
        title: detector.title,
        status: 'could_not_test',
        reason: errorInfo.reason || 'Target could not be tested: page fetch failed',
      })
    }
    return {
      target,
      detectedStack: [],
      checks,
      findings: [],
      exposureScore: 100,
      scoreVersion: SCORE_VERSION,
      startedAt,
      completedAt: new Date().toISOString(),
      metrics: {
        assetsFetched: 0,
        bytesRead,
        requestsMade,
      },
    }
  }

  // 2. Discover JavaScript assets and dynamic chunks scope-locked to verifiedHostname
  await options.onProgress?.('Reading bundle', 1)
  const chunkLimits: ChunkDiscoveryLimits = {
    maxDepth: limits.maxDepth ?? 3,
    maxFiles: limits.maxAssets ?? 60,
    maxTotalBytes: limits.maxTotalBytes ?? 25_000_000,
    maxFileBytes: limits.maxResponseBytes ?? 5_000_000,
    concurrency: limits.maxConcurrency ?? 4,
  }

  const chunkResult = await discoverAndFetchChunks(
    page.url,
    page.body,
    verifiedHostname,
    async (url: string) => {
      requestsMade += 1
      const res = await fetcher(url, verifiedHostname, limits)
      bytesRead += res.bytes
      return res
    },
    chunkLimits,
  )

  const assetBodies = chunkResult.chunks.map(c => c.body)
  const assetUrls = chunkResult.chunks.map(c => c.url)
  const discoveredSourceMaps = chunkResult.sourceMaps

  // 3. Passive technology stack identification
  await options.onProgress?.('Checking Supabase', 2)
  const detectedStack = detectTechnologies(page.body, assetBodies, page.headers)

  // 4. Perform CORS preflight check
  let corsHeaders: Headers | undefined
  try {
    const cors = await fetcher(
      page.url,
      verifiedHostname,
      { ...limits, maxResponseBytes: 32_000 },
      {
        method: 'OPTIONS',
        headers: {
          origin: 'https://untrusted.invalid',
          'access-control-request-method': 'GET',
        },
      },
    )
    requestsMade += 1
    bytesRead += cors.bytes
    corsHeaders = cors.headers
  } catch {
    // CORS preflight error handled gracefully
  }

  // 5. Construct DetectorContext with derived-target capability
  const context: DetectorContext = {
    target: page.url,
    verifiedHostname,
    fetchText: async (url, init) => {
      requestsMade += 1
      const res = await fetcher(url, verifiedHostname, limits, init)
      bytesRead += res.bytes
      return res
    },
    fetchDerivedTarget: async (url, customLimits, fetchOptions) => {
      requestsMade += 1
      const res = await derivedFetcher(url, { ...limits, ...customLimits }, fetchOptions)
      bytesRead += res.bytes
      return res
    },
    detectedTechnologies: detectedStack,
    discoveredAssets: assetUrls,
    discoveredChunks: chunkResult.chunks,
    discoveredSourceMaps,
    thirdPartyAssets: chunkResult.thirdPartyAssets,
    chunkLimitHit: chunkResult.limitHit,
    enableEntropyDetector: options.enableEntropyDetector ?? false,
    html: page.body,
    assetBodies,
    responseHeaders: corsHeaders ?? page.headers,
  }

  // 6. Run all registered detectors in parallel while preserving exact check ordering
  await options.onProgress?.('Checking storage', 3)
  const detectorResults = await Promise.all(
    ALL_DETECTORS.map(async (detector) => {
      if (detector.appliesTo && !detector.appliesTo(context)) {
        return {
          check: {
            id: detector.id,
            checkId: detector.id,
            label: detector.title,
            title: detector.title,
            status: 'not_applicable' as const,
            reason: 'Detector criteria not met for this target',
          },
          findings: [],
        }
      }

      try {
        const result = await detector.run(context)
        return {
          check: {
            id: result.checkId,
            checkId: result.checkId,
            label: result.title,
            title: result.title,
            status: result.status,
            reason: result.reason,
          },
          findings: result.findings,
        }
      } catch (err: unknown) {
        const check = isTruncatedOrTimeout(err)
        return {
          check: {
            id: detector.id,
            checkId: detector.id,
            label: detector.title,
            title: detector.title,
            status: 'could_not_test' as const,
            reason: check.reason,
          },
          findings: [],
        }
      }
    }),
  )

  for (const res of detectorResults) {
    checks.push(res.check)
    findings.push(...res.findings)
  }

  // 7. Calculate exposure score using pure computeExposureScore
  await options.onProgress?.('Building report', 4)
  const scoreResult = computeExposureScore(findings, checks)
  const exposureScore = scoreResult.score

  return {
    target: page.url,
    detectedStack,
    checks,
    findings,
    exposureScore,
    scoreVersion: SCORE_VERSION,
    startedAt,
    completedAt: new Date().toISOString(),
    metrics: {
      assetsFetched: assetBodies.length,
      bytesRead,
      requestsMade,
    },
  }
}
