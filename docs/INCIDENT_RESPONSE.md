# LeakLens Incident Response Runbook

This runbook documents emergency response procedures, kill switches, and key rotation workflows for the LeakLens platform.

---

## 1. Compromised Database Credential

**Scenario**: The database connection string (`DATABASE_URL` or `DIRECT_URL`) has been exposed or compromised.

### Immediate Containment & Rotation Steps:
1. **Rotate Password in Supabase Dashboard**:
   - Navigate to Supabase Project Settings -> Database -> Database Password.
   - Click **Reset Database Password** and generate a new high-entropy secret.
   - *Note*: This immediately breaks active connections using the old password.
2. **Update Application Environment Variables in Railway**:
   - Update `DATABASE_URL` and `DIRECT_URL` in both `apps/api` and `apps/worker` services.
   - Trigger an immediate redeployment of both services.
3. **Verify Old Credentials are Dead**:
   - From an external shell, test connection with old connection string:
     ```bash
     psql "<OLD_DATABASE_URL>"
     ```
   - Confirm connection fails with `FATAL: password authentication failed for user "postgres"`.
4. **Audit Connections and Activity**:
   - In Supabase SQL Editor, inspect active connections:
     ```sql
     SELECT pid, usename, client_addr, application_name, state, query_start 
     FROM pg_stat_activity 
     WHERE state != 'idle';
     ```
   - Inspect Postgres log history for unauthorized IP addresses or abnormal queries.

---

## 2. Leaked API Secret or Signing Key

**Scenario**: An API secret, Supabase JWT secret, or encryption key is leaked.

### Key Types & Procedures:

#### A. Supabase Service Role Key or JWT Secret
1. **Rotate in Supabase**:
   - Supabase Dashboard -> Project Settings -> API -> Generate new `service_role` and `anon` keys.
2. **Deploy New Keys**:
   - Update `SUPABASE_SERVICE_ROLE_KEY` in `apps/api` and `apps/worker`.
   - Update `VITE_SUPABASE_ANON_KEY` in `apps/web` (Vercel).
3. **Revoke Active Sessions**:
   - All previously issued JWTs signed with the old secret will fail validation immediately once the secret/JWKS updates.
   - In Supabase Auth dashboard, execute global session revocation for high-risk accounts.

#### B. Internal Scan Encryption Key (`SCAN_ENCRYPTION_KEY`)
1. Generate new 32-byte hex key:
   ```bash
   node -e "console.log(crypto.randomBytes(32).toString('hex'))"
   ```
2. Re-encrypt sensitive database fields with migration script if required.
3. Update `SCAN_ENCRYPTION_KEY` in API and Worker environment configurations.

---

## 3. Compromised Worker Host

**Scenario**: An untrusted site exploit or host compromise is suspected on a worker instance.

### Containment Steps:
1. **Pause pg-boss Queue**:
   - Stop further jobs from being dispatched to workers by pausing the queue directly in the database:
     ```sql
     -- In Supabase SQL editor:
     UPDATE pgboss.queue SET state = 'paused' WHERE name = 'scan-jobs';
     ```
2. **Isolate Worker Service**:
   - In Railway dashboard, immediately scale the `apps/worker` replica count to `0` or stop the service.
3. **Revoke Worker Database Credentials**:
   - If dedicated roles are in use, revoke worker privileges:
     ```sql
     REVOKE ALL ON ALL TABLES IN SCHEMA public FROM leaklens_worker;
     ```
4. **Drain In-Flight Scans**:
   - Check jobs stuck in `active` state in `pgboss.job`:
     ```sql
     UPDATE pgboss.job 
     SET state = 'failed', output = '{"error": "Terminated during worker incident isolation"}'
     WHERE state = 'active';
     ```
5. **Rebuild and Re-deploy**:
   - Verify worker source code integrity against git `master`.
   - Redeploy fresh worker container on Railway.
   - Resume queue (`UPDATE pgboss.queue SET state = 'active' WHERE name = 'scan-jobs';`).

---

## 4. Active Abusive Scan Target (Emergency Kill Switch)

**Scenario**: A user attempts to scan prohibited infrastructure (e.g. government, health, internal cloud metadata, or DDoS target) or an active scan must be halted instantly.

### Containment Steps:
1. **Cancel Running Scan in Database**:
   ```sql
   UPDATE "Scan" 
   SET status = 'FAILED', 
       "completedAt" = NOW()
   WHERE id = '<SCAN_ID>' AND status = 'RUNNING';
   ```
2. **Blacklist Domain Permanently**:
   - Add domain to blocklist / un-verify domain:
     ```sql
     UPDATE "Domain" 
     SET "isVerified" = false, 
         "verifiedAt" = NULL 
     WHERE domain = '<TARGET_DOMAIN>';
     ```
3. **Suspend User Account Kill Switch**:
   - Suspend offending user via environment configuration or direct DB update:
     ```sql
     -- Flag user or revoke access
     UPDATE "User" SET "suspended" = true WHERE id = '<USER_ID>';
     ```
   - In API, `SUSPENDED_USER_IDS` environment variable immediately rejects any requests with HTTP 403.
4. **Purge Cache**:
   - Invalidate any stored badge or finding summaries associated with the target domain.

---

## 5. Purging Malicious or Hazardous Findings

**Scenario**: A scanned target injected malicious HTML, binary payload, or illegal material into finding titles, evidence, or raw HTTP headers.

### Purge Procedure:
1. Identify scan and finding IDs:
   ```sql
   SELECT id, "domainId", "createdAt" FROM "Scan" WHERE id = '<SCAN_ID>';
   ```
2. Purge finding records from database:
   ```sql
   DELETE FROM "Finding" WHERE "scanId" = '<SCAN_ID>';
   DELETE FROM "Scan" WHERE id = '<SCAN_ID>';
   ```
3. Verify sanitization: LeakLens worker normalizes Unicode, strips bidirectional overrides, blocks `javascript:`/`data:` pseudo-protocols, and web frontend renders findings through standard React JSX text nodes (HTML escaped by default).

---

## 6. Log Redaction and Retention

1. **Structured Log Sanitization**:
   - API `logging.ts` sanitizes all headers (`authorization`, `cookie`, `x-api-key`), query parameters (`token`, `key`, `secret`, `password`), and JSON body keys before output.
   - Scanner logs never write target credentials, unmasked authorization tokens, or full binary payloads.
2. **Log Retention**:
   - Production log streams on Railway and Vercel are configured with a 14-day maximum retention window.

