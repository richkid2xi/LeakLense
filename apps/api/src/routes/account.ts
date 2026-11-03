import { Router, type Request, type Response, type NextFunction } from 'express'
import type { PrismaClient } from '@prisma/client'
import { getPrismaClient } from '../db'

export function createAccountRouter(prismaClient?: PrismaClient): Router {
  const router = Router()
  const prisma = prismaClient || getPrismaClient()

  /**
   * DELETE /account
   * Permanently deletes the authenticated user and all cascaded data:
   * domains, scans, check_runs, findings, verifications, badges, audit_logs.
   */
  router.delete('/account', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id

      // 1. Delete user from Postgres (Prisma onDelete: Cascade handles all tables:
      // domains, scans, findings, check_runs, verifications, badges, audit_logs)
      try {
        await prisma.user.delete({
          where: { id: userId },
        })
      } catch (err: any) {
        if (err?.code !== 'P2025') {
          throw err
        }
        // If user record is already deleted from DB, continue to Supabase cleanup
      }

      // 2. Optionally delete user from Supabase Auth admin API if service role key is present
      const supabaseUrl = process.env.SUPABASE_URL
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
      if (supabaseUrl && serviceRoleKey) {
        try {
          await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${serviceRoleKey}`,
              apikey: serviceRoleKey,
            },
          })
        } catch (supabaseErr) {
          console.warn('[DELETE /account] Notice: Could not delete from Supabase Auth admin API:', supabaseErr)
        }
      }

      res.status(200).json({
        success: true,
        message: 'Account and all workspace data deleted successfully.',
      })
    } catch (err: any) {
      next(err)
    }
  })

  return router
}
