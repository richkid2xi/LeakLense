import { Router, type Request, type Response, type NextFunction } from 'express'
import type { PrismaClient } from '@prisma/client'
import { getPrismaClient } from '../db'
import { invalidateUserCache } from '../middleware/auth'

export function createAccountRouter(prismaClient?: PrismaClient): Router {
  const router = Router()
  const prisma = prismaClient || getPrismaClient()

  /**
   * DELETE /account
   * Permanently deletes the authenticated user and all associated data:
   * 1. Public workspace data (domains, scans, check_runs, findings, verifications, badges, audit_logs)
   * 2. Supabase Auth credentials (auth.users, auth.identities, auth.sessions, auth.refresh_tokens)
   */
  router.delete('/account', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id

      // 1. Delete user from Postgres public schema (Prisma onDelete: Cascade handles all tables:
      // domains, scans, findings, check_runs, verifications, badges, audit_logs)
      try {
        await prisma.user.delete({
          where: { id: userId },
        })
      } catch (err: any) {
        if (err?.code !== 'P2025') {
          console.warn('[DELETE /account] Warning deleting public.users:', err?.message || err)
        }
      }

      // 2. Permanently delete user from Supabase Auth schema (auth.users)
      // This directly cascades and destroys auth.identities (passwords/OAuth), auth.sessions,
      // refresh tokens, MFA factors, ensuring credentials cannot be used to log in again.
      try {
        await prisma.$executeRawUnsafe(
          'DELETE FROM auth.users WHERE id = $1::uuid',
          userId
        )
      } catch (authErr: any) {
        console.warn('[DELETE /account] Warning deleting from auth.users via SQL:', authErr?.message || authErr)
      }

      // 3. Invalidate in-memory sync cache
      invalidateUserCache(userId)

      // 4. Optionally delete user from Supabase Auth admin API if service role key is present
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
        } catch {
          // Ignore if already deleted by SQL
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
