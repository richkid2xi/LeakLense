import crypto from 'crypto'
import type { PrismaClient } from '@prisma/client'
import {
  computeBadgeState,
  type BadgeStyle,
  type BadgeDisplayMode,
  type BadgeStateResult,
  type PublicBadgeResponse,
} from '@leaklens/shared'
import { getBadgeCache, setBadgeCache } from './cache'

export function isBadgesEnabled(): boolean {
  // Flag default is false unless explicitly enabled
  if (process.env.BADGES_ENABLED !== undefined) {
    return process.env.BADGES_ENABLED === 'true'
  }
  return process.env.NODE_ENV === 'development'
}

export function generateBadgePublicId(): string {
  // 16 random bytes from crypto, base64url (22 characters)
  return crypto.randomBytes(16).toString('base64url')
}

export interface LiveBadgeData {
  stateResult: BadgeStateResult
  badge: {
    id: string
    publicId: string
    enabled: boolean
    displayMode: BadgeDisplayMode
    style: BadgeStyle
    createdAt: Date
    rotatedAt: Date | null
    revokedAt: Date | null
  } | null
  domain: {
    id: string
    hostname: string
    status: string
    expiresAt: Date | null
  } | null
}

/**
 * Computes live badge state for a given publicId with 60s in-process caching.
 */
export async function getLiveBadgeByPublicId(
  publicId: string,
  prisma: PrismaClient,
  options: { bypassCache?: boolean; now?: Date } = {},
): Promise<LiveBadgeData> {
  const cacheKey = `badge:${publicId}`
  if (!options.bypassCache && !options.now) {
    const cached = getBadgeCache<LiveBadgeData>(cacheKey)
    if (cached) return cached
  }

  // If feature flag is disabled, always return invalid state
  if (!isBadgesEnabled()) {
    const invalidState = computeBadgeState({
      badge: null,
      domain: null,
      latestCompletedScan: null,
      now: options.now,
    })
    return {
      stateResult: invalidState,
      badge: null,
      domain: null,
    }
  }

  const badge = await prisma.badge.findUnique({
    where: { publicId },
    include: {
      domain: true,
    },
  })

  if (!badge || !badge.domain) {
    const invalidState = computeBadgeState({
      badge: null,
      domain: null,
      latestCompletedScan: null,
      now: options.now,
    })
    const result: LiveBadgeData = {
      stateResult: invalidState,
      badge: null,
      domain: null,
    }
    if (!options.now) {
      setBadgeCache(cacheKey, result, 60 * 1000)
    }
    return result
  }

  // Fetch latest completed scan and count open findings
  const latestCompletedScan = await prisma.scan.findFirst({
    where: {
      domainId: badge.domain.id,
      status: 'completed',
    },
    orderBy: { finishedAt: 'desc' },
    select: {
      id: true,
      createdAt: true,
      finishedAt: true,
    },
  })

  let openFindingsCount = 0
  if (latestCompletedScan) {
    openFindingsCount = await prisma.finding.count({
      where: {
        scanId: latestCompletedScan.id,
        status: 'open',
      },
    })
  }

  const stateResult = computeBadgeState({
    badge: {
      enabled: badge.enabled,
      displayMode: badge.displayMode as BadgeDisplayMode,
      revokedAt: badge.revokedAt,
    },
    domain: {
      status: badge.domain.status,
      expiresAt: badge.domain.expiresAt,
      hostname: badge.domain.hostname,
    },
    latestCompletedScan: latestCompletedScan
      ? {
          id: latestCompletedScan.id,
          createdAt: latestCompletedScan.createdAt,
          finishedAt: latestCompletedScan.finishedAt,
          openFindingsCount,
        }
      : null,
    now: options.now,
  })

  const liveData: LiveBadgeData = {
    stateResult,
    badge: {
      id: badge.id,
      publicId: badge.publicId,
      enabled: badge.enabled,
      displayMode: badge.displayMode as BadgeDisplayMode,
      style: badge.style as BadgeStyle,
      createdAt: badge.createdAt,
      rotatedAt: badge.rotatedAt,
      revokedAt: badge.revokedAt,
    },
    domain: {
      id: badge.domain.id,
      hostname: badge.domain.hostname,
      status: badge.domain.status,
      expiresAt: badge.domain.expiresAt,
    },
  }

  if (!options.now) {
    setBadgeCache(cacheKey, liveData, 60 * 1000)
  }

  return liveData
}

/**
 * Computes live badge state for a given hostname (opt-in active badges only).
 */
export async function getLiveBadgeByHostname(
  hostname: string,
  prisma: PrismaClient,
  options: { bypassCache?: boolean; now?: Date } = {},
): Promise<LiveBadgeData> {
  const cleanHost = hostname.toLowerCase()

  if (!isBadgesEnabled()) {
    const invalidState = computeBadgeState({
      badge: null,
      domain: null,
      latestCompletedScan: null,
      now: options.now,
    })
    return { stateResult: invalidState, badge: null, domain: null }
  }

  // Look up domain with active opt-in badge
  const domain = await prisma.domain.findUnique({
    where: { hostname: cleanHost },
    include: {
      badge: true,
    },
  })

  // A hostname lookup returns a result only for active, opt-in badges
  if (!domain || !domain.badge || !domain.badge.enabled || domain.badge.revokedAt != null) {
    const invalidState = computeBadgeState({
      badge: null,
      domain: null,
      latestCompletedScan: null,
      now: options.now,
    })
    return { stateResult: invalidState, badge: null, domain: null }
  }

  return getLiveBadgeByPublicId(domain.badge.publicId, prisma, options)
}

/**
 * Produces the exact JSON key set specified for GET /api/public/badges/:publicId
 */
export function formatPublicBadgeResponse(stateResult: BadgeStateResult): PublicBadgeResponse {
  if (stateResult.publicApiStatus === 'invalid') {
    return {
      status: 'invalid',
      checkedAt: stateResult.checkedAt,
    }
  }

  return {
    status: stateResult.publicApiStatus,
    hostname: stateResult.hostname!,
    lastScanDate: stateResult.lastScanDate!,
    checkedAt: stateResult.checkedAt,
  }
}

/**
 * Calculates a standard ETag for the SVG content.
 */
export function calculateSvgEtag(svg: string): string {
  const hash = crypto.createHash('md5').update(svg).digest('hex')
  return `"${hash}"`
}

