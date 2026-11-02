-- ==============================================================================
-- Migration: Least-Privilege Database Roles & Session Timeouts
-- LeakLens Database Hardening
-- ==============================================================================
-- Note: Replace '<SECURE_PASSWORD_...>' placeholders with cryptographically secure
-- random passwords (min 32 chars) when applying in your staging/production environments.
-- ==============================================================================

-- 1. Create Least-Privilege Roles
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'leaklens_migration') THEN
    CREATE ROLE leaklens_migration WITH LOGIN PASSWORD '<SECURE_PASSWORD_MIGRATION>';
  END IF;

  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'leaklens_api') THEN
    CREATE ROLE leaklens_api WITH LOGIN PASSWORD '<SECURE_PASSWORD_API>';
  END IF;

  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'leaklens_worker') THEN
    CREATE ROLE leaklens_worker WITH LOGIN PASSWORD '<SECURE_PASSWORD_WORKER>';
  END IF;
END $$;

-- 2. Revoke default PUBLIC privileges
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- 3. Migration Role Permissions (DDL + Full Schema Control)
GRANT USAGE, CREATE ON SCHEMA public TO leaklens_migration;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO leaklens_migration;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO leaklens_migration;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO leaklens_migration;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL PRIVILEGES ON TABLES TO leaklens_migration;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL PRIVILEGES ON SEQUENCES TO leaklens_migration;

-- 4. API Role Permissions (DML on user-facing tables, No DDL, No superuser)
GRANT USAGE ON SCHEMA public TO leaklens_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.users,
  public.domains,
  public.verifications,
  public.scans,
  public.check_runs,
  public.findings,
  public.audit_logs,
  public.subscriptions,
  public.badges,
  public.blog_posts,
  public.blog_sources
TO leaklens_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO leaklens_api;

-- 5. Worker Role Permissions (DML on scans, check_runs, findings, pg-boss queue, read-only on users & verifications)
GRANT USAGE ON SCHEMA public TO leaklens_worker;
GRANT SELECT ON public.users, public.domains, public.verifications TO leaklens_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.scans,
  public.check_runs,
  public.findings,
  public.audit_logs,
  public.badges
TO leaklens_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO leaklens_worker;

-- Grants for pg-boss schema (if pgboss schema is used)
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname = 'pgboss') THEN
    GRANT USAGE, CREATE ON SCHEMA pgboss TO leaklens_worker, leaklens_api;
    GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA pgboss TO leaklens_worker, leaklens_api;
    GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA pgboss TO leaklens_worker, leaklens_api;
  END IF;
END $$;

-- 6. Enforce Strict Guardrail Timeouts Per Role
-- API role: short aggressive timeouts to protect HTTP request threads
ALTER ROLE leaklens_api SET statement_timeout = '10s';
ALTER ROLE leaklens_api SET lock_timeout = '5s';
ALTER ROLE leaklens_api SET idle_in_transaction_session_timeout = '15s';

-- Worker role: longer timeouts for batch operations and pipeline analysis
ALTER ROLE leaklens_worker SET statement_timeout = '60s';
ALTER ROLE leaklens_worker SET lock_timeout = '10s';
ALTER ROLE leaklens_worker SET idle_in_transaction_session_timeout = '30s';

-- Migration role: appropriate for DDL migrations
ALTER ROLE leaklens_migration SET statement_timeout = '300s';
ALTER ROLE leaklens_migration SET lock_timeout = '30s';
ALTER ROLE leaklens_migration SET idle_in_transaction_session_timeout = '60s';

