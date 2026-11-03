import express, { Express, Request, Response, NextFunction } from 'express'
import cors from 'cors'
import type { PrismaClient } from '@prisma/client'
import { healthRouter } from './routes/health'
import { createPublicBadgesRouter } from './routes/publicBadges'
import { createBlogRouter } from './routes/blog'
import { createDomainsRouter } from './routes/domains'
import { createScansRouter, type ScanEnqueuer } from './routes/scans'
import { createFindingsRouter } from './routes/findings'
import { createBadgesRouter } from './routes/badges'
import { createAccountRouter } from './routes/account'
import { requireAuth } from './middleware/auth'
import { rateLimit } from './middleware/rateLimit'
import { errorHandler } from './middleware/errors'
import { requestLogger } from './middleware/logging'

export interface AppOptions {
  prisma?: PrismaClient
  scanEnqueuer?: ScanEnqueuer
}

export function createApp(options: AppOptions = {}): Express {
  const app = express()

  // 1. Proxy Trust Configuration for Railway Edge Proxies
  // Trust single upstream hop so X-Forwarded-For cannot be client-spoofed
  app.set('trust proxy', 1)

  // 2. Security Headers (Explicit Helmet configuration without extra dependencies)
  app.disable('x-powered-by')
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.removeHeader('X-Powered-By')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('X-Robots-Tag', 'noindex')
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
    }
    next()
  })

  // 3. Strict CORS with Exact Origin Allowlist (No Wildcards, No Reflected Origins)
  const defaultAllowedOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:8443',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8443',
    'https://leaklens.com',
    'https://www.leaklens.com',
  ]
  const envOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim())
    : []
  const allowedOrigins = [...new Set([...defaultAllowedOrigins, ...envOrigins])]

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow non-browser agents (cURL, mobile apps, health checks) with no Origin header
        if (!origin) return callback(null, true)
        if (allowedOrigins.includes(origin)) {
          return callback(null, true)
        }
        // In non-production, allow any localhost / 127.0.0.1 dev server
        if (process.env.NODE_ENV !== 'production') {
          try {
            const parsed = new URL(origin)
            if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
              return callback(null, true)
            }
          } catch {
            // invalid URL format
          }
        }
        return callback(new Error('CORS origin not allowed'))
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'x-test-user-id',
        'x-test-email-verified',
        'x-request-id',
      ],
    }),
  )

  // 4. Server-Timing Header (Non-production diagnostics)
  if (process.env.NODE_ENV !== 'production') {
    app.use((_req: Request, res: Response, next: NextFunction) => {
      const startTime = performance.now()
      res.on('finish', () => {
        const duration = (performance.now() - startTime).toFixed(1)
        try {
          if (!res.headersSent) {
            res.setHeader('Server-Timing', `total;dur=${duration}`)
          }
        } catch {
          // ignore if headers already committed
        }
      })
      next()
    })
  }

  // 5. Structured Request Logging with Request ID and Secret Scrubbing
  app.use(requestLogger)

  // 5. JSON Body Limit (64kb) and Content-Type Enforcement
  app.use(express.json({ limit: '64kb' }))
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      ['POST', 'PUT', 'PATCH'].includes(req.method) &&
      req.headers['content-length'] &&
      Number(req.headers['content-length']) > 0
    ) {
      const contentType = req.headers['content-type'] || ''
      if (!contentType.includes('application/json')) {
        res.status(415).json({
          error: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Content-Type must be application/json',
        })
        return
      }
    }
    next()
  })

  // 6. Global Rate Limiter per IP: 120 req / minute
  app.use(rateLimit({ maxRequests: 120, windowMs: 60 * 1000 }))

  // 7. Public Routes Allowlist (No authentication required)
  app.use(healthRouter)
  app.use('/api', healthRouter)

  const publicBadgesRouter = createPublicBadgesRouter(options.prisma)
  app.use(publicBadgesRouter)

  const blogRouter = createBlogRouter(options.prisma)
  app.use('/api/blog', blogRouter)
  app.use('/blog', blogRouter)

  // 8. Deny by Default: Authentication Middleware for all subsequent routes
  app.use(requireAuth)

  // 9. Authenticated Routers
  const domainsRouter = createDomainsRouter(options.prisma)
  const scansRouter = createScansRouter(options.prisma, options.scanEnqueuer)
  const findingsRouter = createFindingsRouter(options.prisma)
  const badgesRouter = createBadgesRouter(options.prisma, options.scanEnqueuer)
  const accountRouter = createAccountRouter(options.prisma)

  app.use(domainsRouter)
  app.use('/api', domainsRouter)

  app.use(scansRouter)
  app.use('/api', scansRouter)

  app.use(findingsRouter)
  app.use('/api', findingsRouter)

  app.use(badgesRouter)
  app.use('/api', badgesRouter)

  app.use(accountRouter)
  app.use('/api', accountRouter)

  // 10. 404 Handler for Unmatched Routes
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Route not found' })
  })

  // 11. Global Error Handler (Never leaks internal stack traces)
  app.use(errorHandler)

  return app
}
