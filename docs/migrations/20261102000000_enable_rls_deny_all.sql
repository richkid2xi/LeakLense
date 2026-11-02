-- ==============================================================================
-- Migration: Enable Row Level Security (RLS) with Deny-All on Public Schema
-- LeakLens Database Hardening
-- ==============================================================================
-- Context: LeakLens backend services connect directly via PostgreSQL connection pooler
-- or direct connection using backend service credentials. The PostgREST Data API
-- exposed by Supabase on /rest/v1 should NEVER expose any internal tables to
-- anonymous or authenticated web clients directly.
-- ==============================================================================

-- 1. Enable RLS on all LeakLens tables in public schema
ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.check_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.blog_sources ENABLE ROW LEVEL SECURITY;

-- 2. Force RLS for table owners as well (prevents accidental bypass if role has owner privileges)
ALTER TABLE IF EXISTS public.users FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.domains FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.verifications FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.scans FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.check_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.findings FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.badges FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.blog_posts FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.blog_sources FORCE ROW LEVEL SECURITY;

-- 3. Deny-All Policies for anon and authenticated roles
DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'users', 'domains', 'verifications', 'scans', 'check_runs',
    'findings', 'audit_logs', 'subscriptions', 'badges',
    'blog_posts', 'blog_sources'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    -- Drop existing test or public policies if any
    EXECUTE format('DROP POLICY IF EXISTS "deny_anon_%I" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "deny_auth_%I" ON public.%I', tbl, tbl);

    -- Create explicit deny policies
    EXECUTE format('CREATE POLICY "deny_anon_%I" ON public.%I FOR ALL TO anon USING (false) WITH CHECK (false)', tbl, tbl);
    EXECUTE format('CREATE POLICY "deny_auth_%I" ON public.%I FOR ALL TO authenticated USING (false) WITH CHECK (false)', tbl, tbl);
  END LOOP;
END $$;

-- 4. Revoke schema public usage and creation from public / anon
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

