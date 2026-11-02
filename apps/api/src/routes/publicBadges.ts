import { Router, type Request, type Response, type NextFunction } from 'express'
import type { PrismaClient } from '@prisma/client'
import {
  generateBadgeSvg,
  parseBadgeLookupInput,
  type BadgeStyle,
} from '@leaklens/shared'
import { getPrismaClient } from '../db'
import { rateLimit } from '../middleware/rateLimit'
import {
  getLiveBadgeByPublicId,
  getLiveBadgeByHostname,
  formatPublicBadgeResponse,
  calculateSvgEtag,
} from '../modules/badges/service'

export function createPublicBadgesRouter(prismaClient?: PrismaClient): Router {
  const router = Router()
  const prisma = prismaClient || getPrismaClient()

  // Middleware ensuring no cookies or session headers are sent on public badge routes
  const stripCookies = (_req: Request, res: Response, next: NextFunction) => {
    res.removeHeader('Set-Cookie')
    res.setHeader('X-Robots-Tag', 'noindex')
    next()
  }

  /**
   * 1. GET /badge/:publicId.svg
   * A fixed-size SVG per state and style, built from template strings.
   * Invalid and expired badges render a grey "Badge not valid" or "Scan expired" image with HTTP 200.
   * Rate limit: 300 per minute per IP.
   */
  router.get(
    '/badge/:publicId.svg',
    stripCookies,
    rateLimit({ maxRequests: 300, windowMs: 60 * 1000 }),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const publicId = typeof req.params.publicId === 'string' ? req.params.publicId : ''
        if (!publicId || publicId.length > 64) {
          res.setHeader('Content-Type', 'image/svg+xml')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
          res.setHeader('X-Robots-Tag', 'noindex')
          res.setHeader('Cache-Control', 'public, max-age=60')
          res.removeHeader('Set-Cookie')
          const svg = generateBadgeSvg('invalid', 'light')
          res.status(200).send(svg)
          return
        }

        // Parse optional style query param or use badge's configured style
        const queryStyle = req.query.style as BadgeStyle | undefined
        const live = await getLiveBadgeByPublicId(publicId, prisma)
        const style: BadgeStyle = queryStyle && ['light', 'dark', 'compact'].includes(queryStyle)
          ? queryStyle
          : live.badge?.style || 'light'

        const svg = generateBadgeSvg(
          live.stateResult.state,
          style,
          live.stateResult.lastScanDate,
        )

        const etag = calculateSvgEtag(svg)

        // Security headers
        res.setHeader('Content-Type', 'image/svg+xml')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
        res.setHeader('X-Robots-Tag', 'noindex')
        res.setHeader('ETag', etag)
        res.removeHeader('Set-Cookie')

        // Cache-Control headers: active = 300s, invalid/expired = 60s
        if (live.stateResult.state === 'clean' || live.stateResult.state === 'neutral') {
          res.setHeader('Cache-Control', 'public, max-age=300')
        } else {
          res.setHeader('Cache-Control', 'public, max-age=60')
        }

        // Conditional GET check
        if (req.headers['if-none-match'] === etag) {
          res.status(304).end()
          return
        }

        res.status(200).send(svg)
      } catch (err) {
        next(err)
      }
    },
  )

  /**
   * 2. GET /api/public/badges/lookup
   * Accepts a pasted badge URL, a bare badge ID, or a hostname.
   * Strict allowlist parsing, length cap, NEVER fetches a user-supplied URL.
   * Hostname lookup returns a result only for active, opt-in badges.
   * Rate limit: 30 per minute per IP.
   */
  router.get(
    '/api/public/badges/lookup',
    stripCookies,
    rateLimit({ maxRequests: 30, windowMs: 60 * 1000 }),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query.q
        if (typeof query !== 'string' || !query.trim()) {
          res.status(200).json({
            status: 'invalid',
            checkedAt: new Date().toISOString(),
          })
          return
        }

        const parsed = parseBadgeLookupInput(query)
        if (!parsed) {
          res.status(200).json({
            status: 'invalid',
            checkedAt: new Date().toISOString(),
          })
          return
        }

        let live
        if (parsed.type === 'publicId') {
          live = await getLiveBadgeByPublicId(parsed.value, prisma)
        } else {
          live = await getLiveBadgeByHostname(parsed.value, prisma)
        }

        const payload = formatPublicBadgeResponse(live.stateResult)
        res.removeHeader('Set-Cookie')
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    },
  )

  /**
   * 3. GET /api/public/badges/:publicId
   * JSON with exactly { status: active_neutral | active_clean | expired | invalid, hostname?, lastScanDate?, checkedAt }.
   * Rate limit: 60 per minute per IP.
   */
  router.get(
    '/api/public/badges/:publicId',
    stripCookies,
    rateLimit({ maxRequests: 60, windowMs: 60 * 1000 }),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const publicId = typeof req.params.publicId === 'string' ? req.params.publicId : ''
        const live = await getLiveBadgeByPublicId(publicId, prisma)
        const payload = formatPublicBadgeResponse(live.stateResult)
        res.removeHeader('Set-Cookie')
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    },
  )

  return router
}

