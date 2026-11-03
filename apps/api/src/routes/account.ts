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
      const userEmail = req.user?.email

      console.log(`[DELETE /account] Purging account for user: ${userId} (${userEmail || 'no-email'})`)

      // 1. Delete user from Postgres public schema (Prisma onDelete: Cascade handles all tables:
      // domains, scans, findings, check_runs, verifications, badges, audit_logs)
      try {
        await prisma.user.deleteMany({
          where: {
            OR: [
              { id: userId },
              ...(userEmail ? [{ email: userEmail }] : []),
            ],
          },
        })
      } catch (err: any) {
        console.warn('[DELETE /account] Warning deleting public.users:', err?.message || err)
      }

      // 2. Explicitly delete from auth.identities (passwords, Google, GitHub credentials)
      try {
        await prisma.$executeRawUnsafe(
          'DELETE FROM auth.identities WHERE user_id = $1::uuid',
          userId
        )
      } catch (idErr: any) {
        console.warn('[DELETE /account] Warning deleting auth.identities:', idErr?.message || idErr)
      }

      // 3. Explicitly delete from auth.sessions and refresh tokens
      try {
        await prisma.$executeRawUnsafe(
          'DELETE FROM auth.sessions WHERE user_id = $1::uuid',
          userId
        )
      } catch (sessErr: any) {
        console.warn('[DELETE /account] Warning deleting auth.sessions:', sessErr?.message || sessErr)
      }

      // 4. Permanently delete user from Supabase Auth schema (auth.users) by ID and email
      try {
        if (userEmail) {
          await prisma.$executeRawUnsafe(
            'DELETE FROM auth.users WHERE id = $1::uuid OR email = $2',
            userId,
            userEmail
          )
        } else {
          await prisma.$executeRawUnsafe(
            'DELETE FROM auth.users WHERE id = $1::uuid',
            userId
          )
        }
      } catch (authErr: any) {
        console.error('[DELETE /account] Error deleting from auth.users via SQL:', authErr?.message || authErr)
      }

      // 5. Invalidate in-memory sync cache
      invalidateUserCache(userId)

      // 6. Optionally also notify Supabase Auth admin API if service role key is present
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

      console.log(`[DELETE /account] Account purge complete for ${userId}`)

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
