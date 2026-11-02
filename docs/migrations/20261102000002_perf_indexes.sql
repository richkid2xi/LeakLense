-- Migration: 20261102000002_perf_indexes.sql
-- Description: Composite performance indexes for scan timelines, finding aggregation, and audit logs.
-- Note: Uses CREATE INDEX CONCURRENTLY to prevent locking tables during deployment.

-- 1. Index for domain scan history timeline & pagination
CREATE INDEX CONCURRENTLY IF NOT EXISTS "scans_domainId_createdAt_idx" 
  ON "scans"("domainId", "createdAt" DESC);

-- 2. Composite index for finding breakdown by severity per scan
CREATE INDEX CONCURRENTLY IF NOT EXISTS "findings_scanId_severity_idx" 
  ON "findings"("scanId", "severity");

-- 3. Composite index for fingerprint diffing and comparison
CREATE INDEX CONCURRENTLY IF NOT EXISTS "findings_scanId_fingerprint_idx" 
  ON "findings"("scanId", "fingerprint");

-- 4. Composite index for user audit log chronological pagination
CREATE INDEX CONCURRENTLY IF NOT EXISTS "audit_logs_userId_timestamp_idx" 
  ON "audit_logs"("userId", "timestamp" DESC);

