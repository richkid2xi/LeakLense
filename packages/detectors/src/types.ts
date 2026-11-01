import type {
  SafeResponse,
  DerivedFetchOptions,
  AuditLogger,
} from '@leaklens/security'
import type { CheckStatus, Finding, FindingSeverity } from '@leaklens/shared'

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
  discoveredSourceMaps?: Array<{ sourceMapUrl: string; assetUrl: string }>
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
