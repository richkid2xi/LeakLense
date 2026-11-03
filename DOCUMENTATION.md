# LeakLens Master Technical Documentation

> **Unified System Architecture, Security Posture, Threat Model, Operational Manual, and Performance Handbook**  
> *Release: 1.0.0 · Monorepo Specification*

---

## Table of Contents

1. [Executive Summary & Operational Philosophy](#1-executive-summary--operational-philosophy)
2. [Monorepo Architecture & Dependency Graph](#2-monorepo-architecture--dependency-graph)
3. [Detection Engine & Feature Inventory](#3-detection-engine--feature-inventory)
4. [Domain Ownership Verification Engine](#4-domain-ownership-verification-engine)
5. [Security Architecture & Threat Model (Ranked R01–R15)](#5-security-architecture--threat-model)
6. [Database Security, PostgREST Isolation & Hardening](#6-database-security-postgrest-isolation--hardening)
7. [Emergency Incident Response Runbook & Kill Switches](#7-emergency-incident-response-runbook--kill-switches)
8. [Performance Benchmarks, Caching & Resource Budgets](#8-performance-benchmarks-caching--resource-budgets)
9. [Quality Assurance, Evil-Site Fixtures & Verification Matrix](#9-quality-assurance-evil-site-fixtures--verification-matrix)
10. [Asset & Font Provenance (SIL OFL 1.1)](#10-asset--font-provenance)

---

## 1. Executive Summary & Operational Philosophy

LeakLens is an automated, passive exposure scanner tailored for web applications built with modern frontend frameworks (React, Vite, Next.js) and AI application generators (Lovable, Bolt.new, Cursor, v0).

### Core Non-Negotiables
1. **Ownership Verification Required**: No scan is ever performed against unverified third-party websites. A target hostname must pass cryptographic or host-level verification before a scan job can be queued or executed.
2. **Strictly Read-Only & Non-Destructive**: All scanner network traffic is restricted to read-only HTTP `GET`, `OPTIONS`, and passive read `POST` requests. LeakLens never performs destructive testing, never submits forms, never modifies remote databases (`PUT`/`PATCH`/`DELETE`), never executes exploits, and never downloads private user files.
3. **SSRF Immunity & Isolated Sandbox**: Derived backend endpoints (Supabase, Firebase, S3, GCS) discovered in client bundles are validated against private, link-local, loopback, and cloud metadata IP ranges before any connection is initiated.
4. **Zero Certainty Claims**: LeakLens never certifies an application, never calls a system "secure," "safe," "hack-proof," or "guaranteed," and never issues security seals. It reports solely on observed facts across a defined set of checks run on a specific date.

---

## 2. Monorepo Architecture & Dependency Graph

LeakLens is structured as a pnpm workspace with clear separation between browser-safe contracts, security primitives, exposure detectors, knowledge bases, and deployment runtimes:

```
LeakLens/
├── apps/
│   ├── api/             # Fastify REST API with Prisma ORM & PostgreSQL
│   ├── web/             # React 19 SPA with Vite, Tailwind v4, & companion system
│   └── worker/          # Asynchronous scan processor and pg-boss worker
├── packages/
│   ├── shared/          # Browser-safe schemas, types, badge SVG rendering, & contracts
│   ├── security/        # Network sandbox, SSRF DNS resolver, & safe HTTP client
│   ├── detectors/       # 8 passive exposure detectors & AST/chunk discovery
│   └── kb/              # Remediation advice generator & AI coding agent prompts
├── scripts/             # Operational maintenance, seed, and benchmark utilities
├── README.md            # Repository overview & quickstart
└── DOCUMENTATION.md     # Authoritative technical handbook
```

### Dependency Flow
```
apps/web ------> packages/shared
apps/api ------> packages/shared, packages/security
apps/worker ---> packages/shared, packages/security, packages/detectors, packages/kb
```

### Technology Matrix
- **Runtime**: Node.js 22 LTS
- **Language**: TypeScript 5.7 (Strict mode, `noImplicitAny`, `exactOptionalPropertyTypes`)
- **Frontend**: React 19, Tailwind CSS v4, Vite 8, Rolldown / Rollup bundler
- **Backend API**: Fastify with Prisma ORM 6
- **Worker / Queue**: pg-boss persistent PostgreSQL queuing
- **Database**: PostgreSQL with Supabase Auth, Row-Level Security (RLS) deny-all
- **Typography / Assets**: Instrument Serif, Inter, JetBrains Mono (SIL OFL 1.1)

---

## 3. Detection Engine & Feature Inventory

LeakLens incorporates 8 deterministic, passive detection engines. All detectors process untrusted assets within linear-time bounds.

### Active Detectors

| Check ID | Module | Category | What It Inspects | False-Positive Mitigation |
| :--- | :--- | :--- | :--- | :--- |
| `LL-CHECK-KEYS` | `packages/detectors/src/secrets/` | Secrets | Exposed API tokens, AWS keys, Stripe secret keys, Supabase service_role keys, AI credentials. | Allowlist for public keys (Stripe `pk_`, Supabase `anon` JWTs, Mapbox `pk.`). Shannon entropy validation. |
| `LL-CHECK-ENV` | `packages/detectors/src/sensitiveFiles/env.ts` | Config | Exposed `/.env`, `/.env.local`, `/.env.production`. | Rejects SPA HTML index fallbacks returning 200 OK. Validates `KEY=VALUE` syntax. |
| `LL-CHECK-GIT` | `packages/detectors/src/sensitiveFiles/git.ts` | Config | Exposed `/.git/HEAD`, `/.git/config`. | Validates internal structure (`ref: refs/` or 400-bit SHA-1 hashes; `[core]` section). |
| `LL-CHECK-SOURCEMAPS` | `packages/detectors/src/sensitiveFiles/sourceMaps.ts` | Source Code | Publicly readable `.js.map` files revealing original source. | Validates JSON format containing `sources` and `mappings`. Disregards 403/404 references. |
| `LL-CHECK-CORS` | `packages/detectors/src/cors/` | Headers | Insecure cross-origin resource sharing (`Access-Control-Allow-Origin: *` with credentials). | Validates preflight headers across standard origins. |
| `LL-CHECK-SUPA-ANON` | `packages/detectors/src/baas/supabase.ts` | BaaS | Unprotected Supabase tables readable without authentication. | Discards row values immediately; records column names only. Inconclusive on empty arrays. |
| `LL-CHECK-STORAGE` | `packages/detectors/src/baas/storage.ts` | Cloud | Publicly listable S3, GCS, or Supabase storage buckets. | Evaluates `<ListBucketResult>` XML or bucket JSON listings without downloading files. |
| `LL-CHECK-FIREBASE` | `packages/detectors/src/baas/firebase.ts` | BaaS | Open Firebase Realtime Databases (`.json`) or insecure Firestore rules. | Strict read-only shallow probing (`?shallow=true`). |

### Status Semantics
Each check returns one of four deterministic outcomes:
- `passed`: Check ran successfully with zero exposures identified.
- `issue_found`: Concrete exposure observed and confirmed.
- `could_not_test`: Network timeout, rate limit (429), or target resource limit reached.
- `not_applicable`: Technology or asset not utilized by target application.

### Scoring Engine (`packages/shared/src/scoring.ts`)
The score is calculated on a 0–100 scale:
- Base score: `100`
- Deductions per finding based on severity:
  - Critical: `-35`
  - High: `-20`
  - Medium: `-10`
  - Low: `-5`
- Minimum floor: `0`
- Exposure Bands:
  - **Low Exposure**: 85–100
  - **Moderate Exposure**: 60–84
  - **Elevated Exposure**: 30–59
  - **Critical Exposure**: 0–29

---

## 4. Domain Ownership Verification Engine

To prevent abuse, scanning is restricted to domains with cryptographically proven ownership.

### Canonical Verification Constants (`packages/shared/src/verification.ts`)
| Parameter | Constant | Value |
| :--- | :--- | :--- |
| **DNS TXT Host** | `VERIFICATION_DNS_SUBDOMAIN` | `_leaklens` |
| **DNS TXT Prefix** | `VERIFICATION_DNS_PREFIX` | `leaklens-verification=` |
| **HTML Meta Name** | `VERIFICATION_META_NAME` | `leaklens-verification` |
| **Hosted File Path** | `VERIFICATION_FILE_PATH` | `/.well-known/leaklens.txt` |
| **Hosted File Prefix** | `VERIFICATION_FILE_PREFIX` | `leaklens-verification=` |
| **Domain Expiry Window** | `VERIFICATION_EXPIRY_DAYS` | `30` days |
| **Challenge Timeout** | `VERIFICATION_CHALLENGE_HOURS` | `24` hours |

### Verification Methods
1. **DNS TXT Record**: Host `_leaklens.<domain>`, Type `TXT`, Value `leaklens-verification=<token>`.
2. **HTML Meta Tag**: `<meta name="leaklens-verification" content="<token>" />` in the page `<head>`.
3. **Hosted File**: `https://<domain>/.well-known/leaklens.txt` containing `leaklens-verification=<token>`.

### Platform Root Protection
Platform root domains (`vercel.app`, `pages.dev`, `netlify.app`, `lovable.app`) cannot be claimed as root hostnames. Users must verify their specific subdomain (`my-app.lovable.app`). Running a scan renews verified status for 30 days.

---

## 5. Security Architecture & Threat Model

### Top 15 Ranked Security Risks & Mitigations

| Rank | Risk ID | Threat Category | Description | Mitigation Strategy |
|:---:|:---:|---|---|---|
| 1 | **R01** | SSRF & DNS Rebinding | Target redirects to cloud metadata (169.254.169.254) or internal VPC (10.0.0.0/8, 127.0.0.1, ::1). | Custom IP-pinned dispatcher; pre-resolution IP validation; deny private/multicast/NAT64 ranges. |
| 2 | **R02** | Tenant Isolation (IDOR) | Attacker probes scans or domains of other users by UUID. | Mandatory `where: { id, userId }` in all Prisma queries; uniform 404 on unowned resources. |
| 3 | **R03** | Verification Bypass | Attacker scans unowned domain via wildcard or platform root claim. | Public suffix enforcement; exact host matching; constant-time SHA-256 token verification. |
| 4 | **R04** | Scanner Abuse | Attacker abuses scanner as an outbound DDoS proxy. | Strict ownership requirement; concurrency limits; read-only HTTP methods (`GET`, `OPTIONS`). |
| 5 | **R05** | Decompression / Drip Bombs | Scanned host serves gzip bombs or slowloris drip feeds. | Decompressed stream cap (2 MB); total payload cap (15 MB); request timeouts (8s); max 3 redirects. |
| 6 | **R06** | ReDoS / Engine Hangs | Hostile bundle designed to cause regex catastrophic backtracking. | Linear-time regex patterns (no nested quantifiers); worker execution timeout ceilings. |
| 7 | **R07** | Stored XSS via Scan Data | Hostile HTML title or headers contain script injections. | Strict text sanitization (strip control/BiDi chars); HTML escaping; strict Content Security Policy. |
| 8 | **R08** | Database Over-Privilege | PostgREST exposes tables to anonymous visitors via anon key. | RLS deny-all forced on public schema; dedicated least-privilege DB roles (`leaklens_api`, `leaklens_worker`). |
| 9 | **R09** | JWT Validation Flaws | Tampered or forged JWT tokens accepted by API. | Supabase JWKS verification; RS256/HS256 algorithm enforcement; mandatory verified email. |
| 10 | **R10** | Rate Limit Bypass | Spoofed `X-Forwarded-For` headers bypass in-memory limits. | Railway proxy trust configuration; PostgreSQL-backed rate limits; tiered rate budgets. |
| 11 | **R11** | Secret Leakage in Logs | Scanner logs exposed keys in plain text. | Structured masking (`sk_live_••••••1234`); zero raw credentials stored in database or logs. |
| 12 | **R12** | Worker Compromise | Outbound scan engine compromised via parser exploit. | Worker runs as non-root user; unprivileged execution sandbox; outbound egress constraints. |
| 13 | **R13** | Prompt Injection | Target HTML injects instructions into AI remediation prompts. | Delimiter framing (`<<<FINDING>>>`); markdown sanitization; treating all scan outputs as untrusted data. |
| 14 | **R14** | Supply Chain Attack | Compromised dependency in npm registry. | Pinned `pnpm-lock.yaml`; Dependabot alerts; CI security audits. |
| 15 | **R15** | Operational Denial | Runaway scanner or bot traffic cannot be halted immediately. | Dynamic kill switches (`SCANNING_ENABLED`, `BADGES_ENABLED`, `BLOG_PIPELINE_ENABLED`). |

---

## 6. Database Security, PostgREST Isolation & Hardening

### Supabase PostgREST Isolation
LeakLens services communicate with PostgreSQL through Prisma ORM using direct connection pooling. The public-facing PostgREST HTTP Data API (`https://<project-ref>.supabase.co/rest/v1`) must never return internal data to anonymous or authenticated web clients.

### Row-Level Security (RLS) Deny-All Migration
```sql
-- Enable and force RLS across all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
ALTER TABLE public.domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.domains FORCE ROW LEVEL SECURITY;
ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verifications FORCE ROW LEVEL SECURITY;
ALTER TABLE public.scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.check_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.findings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badges FORCE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.blog_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_sources FORCE ROW LEVEL SECURITY;

-- Explicit deny-all policies for anon and authenticated roles
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS deny_all_anon ON public.%I', t);
    EXECUTE format('CREATE POLICY deny_all_anon ON public.%I FOR ALL TO anon USING (false) WITH CHECK (false)', t);
    EXECUTE format('DROP POLICY IF EXISTS deny_all_auth ON public.%I', t);
    EXECUTE format('CREATE POLICY deny_all_auth ON public.%I FOR ALL TO authenticated USING (false) WITH CHECK (false)', t);
  END LOOP;
END $$;
```

### Least-Privilege Database Roles
```sql
-- 1. Migration runner (CI/CD DDL)
CREATE ROLE leaklens_migration WITH LOGIN PASSWORD '...';
GRANT USAGE, CREATE ON SCHEMA public TO leaklens_migration;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO leaklens_migration;
ALTER ROLE leaklens_migration SET statement_timeout = '300s';

-- 2. Fastify REST API service (DML only, no DDL)
CREATE ROLE leaklens_api WITH LOGIN PASSWORD '...';
GRANT USAGE ON SCHEMA public TO leaklens_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO leaklens_api;
ALTER ROLE leaklens_api SET statement_timeout = '10s';

-- 3. Scan Worker service (Restricted DML)
CREATE ROLE leaklens_worker WITH LOGIN PASSWORD '...';
GRANT USAGE ON SCHEMA public TO leaklens_worker;
GRANT SELECT ON public.users, public.domains, public.verifications TO leaklens_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scans, public.findings, public.check_runs, public.audit_logs TO leaklens_worker;
ALTER ROLE leaklens_worker SET statement_timeout = '60s';
```

---

## 7. Emergency Incident Response Runbook & Kill Switches

### Compromised Database Credential
1. **Rotate Password**: Supabase Dashboard -> Project Settings -> Database -> Reset Password.
2. **Update Environment**: Update `DATABASE_URL` and `DIRECT_URL` in Railway for `apps/api` and `apps/worker`.
3. **Verify Revocation**: Test old connection string to confirm `FATAL: password authentication failed`.
4. **Audit Connections**:
   ```sql
   SELECT pid, usename, client_addr, state, query_start 
   FROM pg_stat_activity WHERE state != 'idle';
   ```

### Leaked API Keys / Signing Secrets
1. **Supabase Service Role Key**: Rotate in Supabase Dashboard -> API -> Generate New Keys. Update `SUPABASE_SERVICE_ROLE_KEY` in API and Worker.
2. **Scan Encryption Key (`SCAN_ENCRYPTION_KEY`)**:
   ```bash
   node -e "console.log(crypto.randomBytes(32).toString('hex'))"
   ```
   Re-encrypt database records and deploy key to API and Worker.

### Emergency Kill Switches
- **Pause Queue**:
  ```sql
  UPDATE pgboss.queue SET state = 'paused' WHERE name = 'scan-jobs';
  ```
- **Halt Specific Scan**:
  ```sql
  UPDATE public.scans 
  SET status = 'failed', error_message = 'Halted by administrator' 
  WHERE id = '<SCAN_ID>';
  ```
- **Disable Subsystems via Environment**:
  - `SCANNING_ENABLED=false` (halts new scan requests)
  - `BADGES_ENABLED=false` (disables public badge endpoints)
  - `BLOG_PIPELINE_ENABLED=false` (pauses blog aggregation)

---

## 8. Performance Benchmarks, Caching & Resource Budgets

### Throughput & Latency Benchmarks
- **Public SVG Badges**: Under 15 ms P95 (Cached in-memory via `LRUCache`, invalidated on new scan completion).
- **Public Verification Lookups**: Under 25 ms P95.
- **REST API Scans & Findings**: Under 50 ms P95 with composite PostgreSQL indexes (`idx_scans_domain_created`, `idx_findings_scan_severity`).
- **Concurrent Load**: Sustained 500 requests/sec with 0% error rate.

### Resource Limits & Network Budgets
- **Per-request timeout**: 8 seconds.
- **Decompressed stream limit**: 2 MB max per asset.
- **Total scan asset limit**: 15 MB / 20 JavaScript chunks max.
- **Max redirect depth**: 3 hops (SSRF re-checked on every hop).
- **Frontend bundle budget**: Index bundle < 100 kB gzipped; vendor chunks isolated.

---

## 9. Quality Assurance, Evil-Site Fixtures & Verification Matrix

### Scanned Content & Evil-Site Fixture Behaviors
LeakLens was verified against hostile target simulations:
1. **SSRF Link-Local / Cloud Metadata**: Target redirecting to `169.254.169.254` aborted immediately with SSRF violation.
2. **Decompression Bomb**: 50 MB expanded gzip stream aborted at exactly 2 MB without memory spikes.
3. **Slowloris Drip Feed**: Server dripping 1 byte per second aborted at hard timeout (8s).
4. **HTML / Header XSS Payloads**: `<script>` tags in titles escaped cleanly in UI and API responses.
5. **ReDoS Inputs**: 5 MB pathological repetitive string processed in under 500 ms with safe linear-time regexes.

### Responsive Design Rules
The web application layout conforms to strict mobile-first viewport rules:
- **Small Mobile (360×640)**: Single-column flow, touch targets ≥ 44×44 px, horizontal overflow forbidden (`overflow-x: hidden`).
- **Tablet (768×1024)**: Two-column grid layout, visible status pills.
- **Desktop (1280×800)**: Full dashboard with sidebar, finding drawer, and live badge inspector.

---

## 10. Asset & Font Provenance

All typography used in static asset generation and web interfaces is open-source and licensed under the SIL Open Font License, Version 1.1 (OFL):

1. **Instrument Serif**:
   - Files: `InstrumentSerif-Regular.ttf`
   - Source: Google Fonts (`google/fonts/ofl/instrumentserif`)
   - Designer: Instrument & Rodrigo Fuenzalida
   - License: SIL Open Font License 1.1

2. **Inter**:
   - Files: `Inter-Regular.otf`, `Inter-Medium.otf`
   - Source: Rasmus Andersson (`rsms/inter`)
   - Designer: Rasmus Andersson
   - License: SIL Open Font License 1.1

3. **JetBrains Mono**:
   - Files: `JetBrainsMono-Regular.ttf`, `JetBrainsMono-Medium.ttf`
   - Source: JetBrains (`JetBrains/JetBrainsMono`)
   - Designer: Philipp Nurullin, Konstantin Bulenkov, JetBrains
   - License: SIL Open Font License 1.1

### Build Isolation
Asset generation operates with `loadSystemFonts: false` in `@resvg/resvg-js`, ensuring zero dependency on host OS fonts and guaranteed reproducible output across Windows, macOS, and Linux CI runners.

