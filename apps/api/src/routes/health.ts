import { Router, Request, Response } from 'express'
import { getPrismaClient } from '../db'

export const healthRouter = Router()

/**
 * Cheap liveness probe (/health, /healthz)
 */
const livenessHandler = (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'leaklens-api',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  })
}

healthRouter.get('/health', livenessHandler)
healthRouter.get('/healthz', livenessHandler)

/**
 * DB-aware readiness probe (/readyz)
 */
healthRouter.get('/readyz', async (_req: Request, res: Response) => {
  try {
    const prisma = getPrismaClient()
    // Simple fast read check against DB
    await prisma.user.findFirst({ select: { id: true } })
    res.status(200).json({
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch (err: any) {
    res.status(503).json({
      status: 'unready',
      database: 'disconnected',
      error: err.message || 'Database unavailable',
    })
  }
})

healthRouter.get('/stats', async (_req: Request, res: Response) => {
  try {
    const prisma = getPrismaClient()
    const [userCount, scanCount] = await Promise.all([
      prisma.user.count(),
      prisma.scan.count(),
    ])
    res.status(200).json({
      userCount,
      scanCount,
    })
  } catch {
    res.status(200).json({
      userCount: 0,
      scanCount: 0,
    })
  }
})
