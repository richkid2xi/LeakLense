import type {
  SafeResponse,
  DerivedFetchOptions,
  AuditLogger,
} from '@leaklens/security'
import type { CheckStatus, Finding, FindingSeverity } from '@leaklens/shared'

export interface DiscoveredChunkContextItem {
  url: string
  depth: number
  body: string
  bytes: number
}

export interface DetectorContext {
  target: string
  verifiedHostname: string
  fetchText: (url: string, init?: RequestInit) => Promise<SafeResponse>
  fetchDerivedTarget?: (
    url: string,
    limits?: any,
    options?: DerivedFetchOptions,
  ) => Promise<SafeResponse>
  auditLogger?: AuditLogger
  detectedTechnologies: string[]
  discoveredAssets: string[]
  discoveredChunks?: DiscoveredChunkContextItem[]
  discoveredSourceMaps?: Array<{ sourceMapUrl: string; assetUrl: string }>
  thirdPartyAssets?: string[]
  chunkLimitHit?: { hit: boolean; reason?: string }
  enableEntropyDetector?: boolean
  html?: string
  assetBodies?: string[]
  responseHeaders?: Headers
}

export interface CheckRunResult {
  checkId: string
  title: string
  status: CheckStatus
  reason?: string
  findings: Finding[]
}

export interface Detector {
  id: string
  version?: string
  riskTier?: FindingSeverity
  enabled?: boolean
  title: string
  category: string
  appliesTo?: (context: DetectorContext) => boolean
  run: (context: DetectorContext) => Promise<CheckRunResult>
}
