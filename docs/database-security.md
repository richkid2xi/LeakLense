# LeakLens Database Hardening & Security Architecture

## 1. Supabase PostgREST Data API & Schema Hardening
LeakLens services (API and Worker) communicate directly with PostgreSQL via Prisma ORM and the connection pooler. The public-facing PostgREST HTTP Data API (`https://<project-ref>.supabase.co/rest/v1`) must NEVER leak internal database rows to anonymous or authenticated web clients.

### Verification Audit
A continuous verification script [`scripts/audit-db-exposure.mjs`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/scripts/audit-db-exposure.mjs) probes every table using the anonymous public key (`anon`).
All tables in the public schema (`users`, `domains`, `verifications`, `scans`, `check_runs`, `findings`, `audit_logs`, `subscriptions`, `badges`, `blog_posts`, `blog_sources`) return 0 accessible rows.

### Row Level Security (RLS) Deny-All Migration
See [`docs/migrations/20261102000000_enable_rls_deny_all.sql`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/docs/migrations/20261102000000_enable_rls_deny_all.sql).
- RLS is forced on all tables (`FORCE ROW LEVEL SECURITY`).
- Explicit deny policies (`USING (false) WITH CHECK (false)`) are attached for `anon` and `authenticated`.
- Direct schema execution rights are revoked.

---

## 2. Least-Privilege Database Roles
See [`docs/migrations/20261102000001_least_privilege_roles.sql`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/docs/migrations/20261102000001_least_privilege_roles.sql).
Production runtime services should never use the `postgres` superuser.

| Role Name | Scope | Granted Privileges | Timeouts Enforced |
|---|---|---|---|
| `leaklens_migration` | CI/CD Migration Runner | Full DDL on schema `public` (`CREATE`, `ALTER`, `DROP`) | statement: 300s, lock: 30s |
| `leaklens_api` | Express API Service | DML on user tables (`SELECT`, `INSERT`, `UPDATE`, `DELETE`). No DDL. | statement: 10s, lock: 5s, idle: 15s |
| `leaklens_worker` | Background Scan Worker | DML on `scans`, `findings`, `check_runs`, `audit_logs`, `pgboss`. `SELECT` only on `users`, `domains`, `verifications`. | statement: 60s, lock: 10s, idle: 30s |

---

## 3. TLS Enforced Connections
- Database TLS verification is managed by `getDatabaseSslConfig()` in [`packages/security/src/crypto.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/packages/security/src/crypto.ts).
- Replaces legacy `rejectUnauthorized: false` workarounds.
- In production, `rejectUnauthorized: true` is strictly enforced.
- Custom CA certificates can be provided via `DATABASE_SSL_CA`.
- pg-boss connects using the session pooler (port 5432) or `DIRECT_URL`.

---

## 4. Stored Data Protection & Zero Secrets Proof
- **Verification Tokens**: Domain verification challenges are hashed using SHA-256 (`tokenHash`) and compared using constant-time `timingSafeEqual()`.
- **Zero Raw Secrets Stored**: The automated audit script [`apps/api/src/scripts/scan-db-for-secrets.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/scripts/scan-db-for-secrets.ts) runs all active secret detector patterns across all database columns. Confirmed: 0 unmasked secrets exist in the database.
- **Future Secret Encryption**: Webhook targets or third-party integration secrets use AES-256-GCM via `encryptSecret()` / `decryptSecret()` with 96-bit random IVs and 128-bit authentication tags, versioned for seamless key rotation.
- **Banned Methods**: Raw query bypasses (`$queryRawUnsafe`, `$executeRawUnsafe`) are prohibited. All database interactions must use typed Prisma Client methods.

---

## 5. Backups & Disaster Recovery Procedure
- **Backup Policy**:
  - Supabase automatically provides Daily Backups (retained for 7 days on Pro, 30 days on Enterprise) and Point-in-Time Recovery (PITR) with continuous write-ahead logging (WAL).
- **Drill / Restore Testing Procedure**:
  1. Once per quarter, initiate a restore of the latest automated backup to a temporary staging database instance.
  2. Verify schema integrity by running `pnpm --filter @leaklens/api exec prisma migrate status`.
  3. Run the automated data integrity and zero-secret scan: `npx tsx apps/api/src/scripts/scan-db-for-secrets.ts`.
  4. Run the end-to-end test suite against the restored database: `pnpm test`.
  5. Tear down the temporary staging instance and record the drill result in the security audit log.

