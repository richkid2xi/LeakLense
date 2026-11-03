const userUpsertCache = new Map<string, number>();
import { Request, Response, NextFunction } from "express";
import { User } from "@leaklens/shared";
import { getPrismaClient } from "../db";
import { verifySupabaseJwt } from "../modules/auth/jwt";

// Extend Express Request type to include authenticated user
declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

/**
 * Auth Middleware
 *
 * Validates Supabase Auth JWT cryptographically against JWKS / secret,
 * checks algorithm allowlists and expiry, checks user suspension,
 * and provisions the user record in Postgres via Prisma.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const supabaseUrl = process.env.SUPABASE_URL;

  let resolvedUser: User | null = null;

  // 1. If Bearer token is provided, cryptographically verify it with JWKS / secret
  if (token) {
    try {
      const verified = await verifySupabaseJwt(token, { supabaseUrl });
      const { payload } = verified;

      const isEmailVerified =
        payload.email_confirmed_at !== undefined
          ? Boolean(payload.email_confirmed_at)
          : payload.email_verified !== undefined
          ? Boolean(payload.email_verified)
          : payload.user_metadata?.email_verified !== undefined
          ? Boolean(payload.user_metadata?.email_verified)
          : Boolean(payload.email && (payload.aud === "authenticated" || payload.role === "authenticated"));

      resolvedUser = {
        id: payload.sub,
        email: payload.email || `${payload.sub}@user.leaklens.com`,
        name: payload.user_metadata?.full_name || payload.user_metadata?.name || null,
        role: payload.app_metadata?.role || payload.role || "user",
        emailVerified: isEmailVerified,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    } catch (err: any) {
      // Fallback verification via Supabase Auth API if online
      if (supabaseUrl && process.env.SUPABASE_ANON_KEY) {
        try {
          const userRes = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
            headers: {
              Authorization: `Bearer ${token}`,
              apikey: process.env.SUPABASE_ANON_KEY,
            },
          });
          if (userRes.ok) {
            const data: any = await userRes.json();
            if (data?.id) {
              const isFallbackEmailVerified =
                data.email_confirmed_at !== undefined
                  ? Boolean(data.email_confirmed_at)
                  : data.email_verified !== undefined
                  ? Boolean(data.email_verified)
                  : data.user_metadata?.email_verified !== undefined
                  ? Boolean(data.user_metadata?.email_verified)
                  : Boolean(data.email);

              resolvedUser = {
                id: data.id,
                email: data.email || `${data.id}@user.leaklens.com`,
                name: data.user_metadata?.full_name || data.user_metadata?.name || null,
                role: data.app_metadata?.role || data.role || "user",
                emailVerified: isFallbackEmailVerified,
                createdAt: new Date(),
                updatedAt: new Date(),
              };
            }
          }
        } catch {
          // ignore fallback error and reject below
        }
      }

      if (!resolvedUser) {
        // Signature or claim verification failed — reject with 401
        res.status(401).json({
          error: "INVALID_TOKEN",
          message: err.message || "Invalid authentication token.",
        });
        return;
      }
    }
  }

  // 2. Reject unauthenticated requests in production or when no test credentials provided
  if (!resolvedUser) {
    if (
      process.env.NODE_ENV === "production" ||
      (!req.headers["x-test-user-id"] && process.env.NODE_ENV !== "development")
    ) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    // Fallback for local development or test suites with x-test-user-id
    const mockUserId = (req.headers["x-test-user-id"] as string) || "00000000-0000-0000-0000-000000000001";
    const mockEmailVerified = req.headers["x-test-email-verified"] !== "false";

    resolvedUser = {
      id: mockUserId,
      email: `${mockUserId}@example.com`,
      name: "Alex Morgan",
      role: "user",
      emailVerified: mockEmailVerified,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  // 3. Enforce Per-User Suspension Kill Switch (Item 8)
  if ((resolvedUser as any).role === "suspended" || (resolvedUser as any).suspended === true) {
    res.status(403).json({
      error: "ACCOUNT_SUSPENDED",
      message: "Your account has been suspended.",
    });
    return;
  }

  req.user = resolvedUser;

  // Private Cache-Control for all authenticated responses
  res.setHeader("Cache-Control", "private, no-cache, no-store, must-revalidate");

  // 4. Ensure user exists in Postgres database with 60s in-memory sync cache
  // Eliminates redundant DB upsert roundtrips on back-to-back API calls
  const cachedExpiry = userUpsertCache.get(resolvedUser.id);
  if (!cachedExpiry || cachedExpiry < Date.now()) {
    try {
      const prisma = getPrismaClient();
      const dbUser = await prisma.user.upsert({
        where: { id: resolvedUser.id },
        create: {
          id: resolvedUser.id,
          email: resolvedUser.email,
          name: resolvedUser.name,
          role: resolvedUser.role,
        },
        update: {
          email: resolvedUser.email,
          name: resolvedUser.name,
        },
      });

      if (dbUser.role === "suspended") {
        res.status(403).json({
          error: "ACCOUNT_SUSPENDED",
          message: "Your account has been suspended.",
        });
        return;
      }
      userUpsertCache.set(resolvedUser.id, Date.now() + 60000);
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        console.error("Failed to sync user record with Postgres:", err);
      }
    }
  }

  next();
}

/**
 * Evict a user from the in-memory sync cache upon account deletion or role revocation.
 */
export function invalidateUserCache(userId: string): void {
  userUpsertCache.delete(userId);
}

