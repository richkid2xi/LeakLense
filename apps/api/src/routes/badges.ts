import { Router, type Request, type Response, type NextFunction } from 'express'
import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'
import {
  generateBadgeEmbedCode,
  canUseBadge,
  type BadgeStyle,
} from '@leaklens/shared'
import { getPrismaClient } from '../db'
import { recordAuditLog } from '../modules/audit'
import { invalidateBadgeCache } from '../modules/badges/cache'
import {
  isBadgesEnabled,
  generateBadgePublicId,
  getLiveBadgeByPublicId,
} from '../modules/badges/service'
import { assertDomainScanEligible, VerificationError } from '../modules/verification'

const UpdateBadgeSchema = z.object({
  displayMode: z.enum(['neutral', 'clean_when_true']).optional(),
  style: z.enum(['light', 'dark', 'compact']).optional(),
})

export type ScanEnqueuer = (data: {
  scanId: string
  domainId: string
  verifiedHostname: string
}) => Promise<void>

export function createBadgesRouter(
  prismaClient?: PrismaClient,
  scanEnqueuer?: ScanEnqueuer,
): Router {
  const router = Router()
  const prisma = prismaClient || getPrismaClient()

  /**
   * Helper: validates domain ownership and fetches domain.
   */
  async function getOwnedDomain(domainId: string | string[] | undefined, userId: string) {
    if (!domainId || typeof domainId !== 'string') return null
    const domain = await prisma.domain.findFirst({
      where: {
        userId,
        OR: [{ id: domainId }, { hostname: domainId }],
      },
      include: {
        badge: true,
      },
    })
    return domain
  }

  /**
   * GET /domains/:domainId/badge
   * Returns current badge configuration, live state, and embed snippets.
   */
  router.get(
    '/domains/:domainId/badge',
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = req.user!.id
        const { domainId } = req.params

        const domain = await getOwnedDomain(domainId, userId)
        if (!domain) {
          res.status(404).json({ error: 'Domain not found or access denied.' })
          return
        }

        // Fetch latest completed scan
        const latestCompletedScan = await prisma.scan.findFirst({
          where: {
            domainId: domain.id,
            status: 'completed',
          },
          orderBy: { finishedAt: 'desc' },
          select: {
            id: true,
            createdAt: true,
            finishedAt: true,
          },
        })

        let badge = domain.badge
        if (!badge) {
          // Generate a draft publicId for preview even before first enable
          badge = await prisma.badge.create({
            data: {
              domainId: domain.id,
              publicId: generateBadgePublicId(),
              enabled: false,
              displayMode: 'neutral',
              style: 'light',
            },
          })
        }

        const live = await getLiveBadgeByPublicId(badge.publicId, prisma, { bypassCache: true })

        // Base URL for embeds
        const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https'
        const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000'
        const baseUrl = `${protocol}://${host}`

        const embedSnippets = generateBadgeEmbedCode(baseUrl, badge.publicId, badge.style as BadgeStyle)

        // Expiry date computation (30 days from latest scan or domain expiry)
        let expiryDate: string | null = null
        let isExpiringSoon = false
        const scanDate = latestCompletedScan?.finishedAt || latestCompletedScan?.createdAt
        if (scanDate) {
          const scanExpiryTime = new Date(scanDate).getTime() + 30 * 24 * 60 * 60 * 1000
          const domainExpiryTime = domain.expiresAt ? new Date(domain.expiresAt).getTime() : scanExpiryTime
          const effectiveExpiry = new Date(Math.min(scanExpiryTime, domainExpiryTime))
          expiryDate = effectiveExpiry.toISOString()

          const remainingDays = (effectiveExpiry.getTime() - Date.now()) / (24 * 60 * 60 * 1000)
          isExpiringSoon = remainingDays > 0 && remainingDays < 7
        }

        res.status(200).json({
          badgesEnabled: isBadgesEnabled(),
          badge: {
            id: badge.id,
            publicId: badge.publicId,
            enabled: badge.enabled,
            displayMode: badge.displayMode,
            style: badge.style,
            createdAt: badge.createdAt,
            rotatedAt: badge.rotatedAt,
            revokedAt: badge.revokedAt,
          },
          domain: {
            id: domain.id,
            hostname: domain.hostname,
            status: domain.status,
            expiresAt: domain.expiresAt,
          },
          hasCompletedScan: Boolean(latestCompletedScan),
          expiryDate,
          isExpiringSoon,
          currentState: live.stateResult,
          embedSnippets,
        })
      } catch (err) {
        next(err)
      }
    },
  )

  /**
   * POST /domains/:domainId/badge/enable
   * Enables the badge for the domain.
   * Gated: BADGES_ENABLED, canUseBadge(user), and domain MUST have at least one completed scan.
   */
  router.post(
    '/domains/:domainId/badge/enable',
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = req.user!.id
        const { domainId } = req.params

        if (!isBadgesEnabled()) {
          res.status(403).json({
            error: 'FEATURE_DISABLED',
            message: 'Badges are currently disabled.',
          })
          return
        }

        if (!canUseBadge(req.user?.role)) {
          res.status(403).json({
            error: 'PLAN_UPGRADE_REQUIRED',
            message: 'Your current plan does not include badge access.',
          })
          return
        }

        const domain = await getOwnedDomain(domainId, userId)
        if (!domain) {
          res.status(404).json({ error: 'Domain not found or access denied.' })
          return
        }

        // Must have at least one completed scan
        const completedScan = await prisma.scan.findFirst({
          where: {
            domainId: domain.id,
            status: 'completed',
          },
        })

        if (!completedScan) {
          res.status(400).json({
            error: 'SCAN_REQUIRED',
            message: 'A badge cannot be enabled until the domain has at least one completed scan.',
          })
          return
        }

        let badge = domain.badge
        if (badge) {
          badge = await prisma.badge.update({
            where: { id: badge.id },
            data: {
              enabled: true,
              revokedAt: null,
            },
          })
        } else {
          badge = await prisma.badge.create({
            data: {
              domainId: domain.id,
              publicId: generateBadgePublicId(),
              enabled: true,
              displayMode: 'neutral',
              style: 'light',
            },
          })
        }

        invalidateBadgeCache(`badge:${badge.publicId}`)

        // Audit log
        await recordAuditLog(
          {
            userId,
            action: 'badge.enable',
            hostname: domain.hostname,
            ip: req.ip || '127.0.0.1',
            metadata: {
              domainId: domain.id,
              publicId: badge.publicId,
              displayMode: badge.displayMode,
              style: badge.style,
            },
          },
          prisma,
        )

        res.status(200).json({
          message: 'Badge enabled successfully.',
          badge,
        })
      } catch (err) {
        next(err)
      }
    },
  )

  /**
   * POST /domains/:domainId/badge/disable
   * Disables the badge.
   */
  router.post(
    '/domains/:domainId/badge/disable',
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = req.user!.id
        const { domainId } = req.params

        const domain = await getOwnedDomain(domainId, userId)
        if (!domain || !domain.badge) {
          res.status(404).json({ error: 'Badge not found or access denied.' })
          return
        }

        const badge = await prisma.badge.update({
          where: { id: domain.badge.id },
          data: {
            enabled: false,
          },
        })

        invalidateBadgeCache(`badge:${badge.publicId}`)

        await recordAuditLog(
          {
            userId,
            action: 'badge.disable',
            hostname: domain.hostname,
            ip: req.ip || '127.0.0.1',
            metadata: {
              domainId: domain.id,
              publicId: badge.publicId,
            },
          },
          prisma,
        )

        res.status(200).json({
          message: 'Badge disabled successfully.',
          badge,
        })
      } catch (err) {
        next(err)
      }
    },
  )

  /**
   * PATCH /domains/:domainId/badge
   * Updates displayMode and/or style.
   */
  router.patch(
    '/domains/:domainId/badge',
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = req.user!.id
        const { domainId } = req.params

        const parsed = UpdateBadgeSchema.safeParse(req.body)
        if (!parsed.success) {
          res.status(400).json({
            error: 'INVALID_INPUT',
            message: 'Invalid badge configuration options.',
            details: parsed.error.format(),
          })
          return
        }

        const domain = await getOwnedDomain(domainId, userId)
        if (!domain || !domain.badge) {
          res.status(404).json({ error: 'Badge not found or access denied.' })
          return
        }

        const updateData: { displayMode?: string; style?: string } = {}
        if (parsed.data.displayMode) updateData.displayMode = parsed.data.displayMode
        if (parsed.data.style) updateData.style = parsed.data.style

        const badge = await prisma.badge.update({
          where: { id: domain.badge.id },
          data: updateData,
        })

        invalidateBadgeCache(`badge:${badge.publicId}`)

        if (parsed.data.displayMode) {
          await recordAuditLog(
            {
              userId,
              action: 'badge.update_display',
              hostname: domain.hostname,
              ip: req.ip || '127.0.0.1',
              metadata: {
                domainId: domain.id,
                publicId: badge.publicId,
                displayMode: parsed.data.displayMode,
              },
            },
            prisma,
          )
        }

        if (parsed.data.style) {
          await recordAuditLog(
            {
              userId,
              action: 'badge.update_style',
              hostname: domain.hostname,
              ip: req.ip || '127.0.0.1',
              metadata: {
                domainId: domain.id,
                publicId: badge.publicId,
                style: parsed.data.style,
              },
            },
            prisma,
          )
        }

        res.status(200).json({
          message: 'Badge updated successfully.',
          badge,
        })
      } catch (err) {
        next(err)
      }
    },
  )

  /**
   * POST /domains/:domainId/badge/rotate
   * Regenerates link (rotates publicId; old one becomes invalid immediately).
   */
  router.post(
    '/domains/:domainId/badge/rotate',
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = req.user!.id
        const { domainId } = req.params

        const domain = await getOwnedDomain(domainId, userId)
        if (!domain || !domain.badge) {
          res.status(404).json({ error: 'Badge not found or access denied.' })
          return
        }

        const oldPublicId = domain.badge.publicId
        const newPublicId = generateBadgePublicId()

        const badge = await prisma.badge.update({
          where: { id: domain.badge.id },
          data: {
            publicId: newPublicId,
            rotatedAt: new Date(),
          },
        })

        // Invalidate cache for both old and new
        invalidateBadgeCache(`badge:${oldPublicId}`)
        invalidateBadgeCache(`badge:${newPublicId}`)

        await recordAuditLog(
          {
            userId,
            action: 'badge.rotate',
            hostname: domain.hostname,
            ip: req.ip || '127.0.0.1',
            metadata: {
              domainId: domain.id,
              oldPublicId,
              newPublicId,
            },
          },
          prisma,
        )

        res.status(200).json({
          message: 'Badge link rotated successfully.',
          badge,
        })
      } catch (err) {
        next(err)
      }
    },
  )

  /**
   * POST /domains/:domainId/badge/renew
   * Renews the badge by triggering a rescan (reusing the normal scan flow).
   */
  router.post(
    '/domains/:domainId/badge/renew',
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = req.user!.id
        const domainId = typeof req.params.domainId === 'string' ? req.params.domainId : ''
        if (!domainId) {
          res.status(400).json({ error: 'Domain ID is required.' })
          return
        }

        const { domain } = await assertDomainScanEligible(domainId, userId, prisma)

        const scan = await prisma.scan.create({
          data: {
            domainId: domain.id,
            status: 'pending',
          },
        })

        if (scanEnqueuer) {
          await scanEnqueuer({
            scanId: scan.id,
            domainId: domain.id,
            verifiedHostname: domain.hostname,
          })
        }

        res.status(202).json({
          scan,
          message: 'Badge renewal rescan initiated.',
        })
      } catch (err) {
        if (err instanceof VerificationError) {
          res.status(err.statusCode).json({
            error: err.name,
            message: err.message,
          })
          return
        }
        next(err)
      }
    },
  )

  return router
}

