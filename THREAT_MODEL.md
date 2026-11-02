# LeakLens Security Threat Model & Risk Analysis

## 1. Overview & Scope
LeakLens is a passive security scanner that checks public exposures (secrets, BaaS configurations, security headers, sensitive files) on web applications whose owners have proven domain ownership. By design, the scanner interacts with untrusted, potentially hostile web services and third-party feeds.

## 2. Assets
- **Accounts & Authentication**: User profiles, session tokens, Supabase Auth metadata.
- **Verified Domains & Ownership Proof**: Domain records, verification tokens (DNS TXT, meta tags, hosted files), verification status and expiry timestamps.
- **Scan Data & Findings**: Scan manifests, detected secrets metadata (masked values, locations), BaaS misconfigurations, security scores and change comparisons.
- **Audit Logs**: Immutable records of security actions (domain additions, verifications, scans, badge manipulations, rotations).
- **Internal Database & Credentials**: PostgreSQL connection strings, Prisma schemas, pg-boss job tables.
- **Service API Keys**: Supabase service keys, third-party integration keys.
- **Worker Infrastructure**: Node.js worker execution environment, outbound network sockets, IPC channels.

## 3. Actors
- **Anonymous Visitor**: Public visitor probing landing page, documentation, badge SVGs, or public verification lookups.
- **Authenticated User**: Legitimate user scanning their own verified domains and viewing reports.
- **Malicious Authenticated User**: User attempting cross-tenant IDOR, scanning unverified targets, exhausting system resources, or tampering with badge states.
- **Hostile Scanned Target**: Web server targeted for scanning designed to exploit the scanner (SSRF, DNS rebinding, decompression bombs, slowloris/drip feeds, giant headers, malicious XSS payloads in titles/HTML).
- **Hostile Feed / External Source**: Compromised or malicious external blog RSS/API feeds attempting stored XSS or feed injection.
- **Security Researcher / Bug Hunter**: External party assessing LeakLens's own attack surface or reading `.well-known/security.txt`.
- **Compromised Dependency / Supply Chain**: Malicious npm package attempting code execution in CI/CD, build phases, or runtime.
- **Privileged Insider**: Operator with database, hosting, or deployment credentials.

## 4. Entry Points
- **Web Client (`apps/web`)**: Browser UI, query parameters, local storage, public routes, dashboard modals.
- **REST API (`apps/api`)**:
  - Public routes: `/badge/:publicId.svg`, `/badge/verify/:target`, `/health`, `/readyz`, `/blog`
  - Authenticated routes: `/domains`, `/domains/:id/verify`, `/scans`, `/scans/compare`, `/badges`
- **Background Worker (`apps/worker`)**:
  - `pg-boss` PostgreSQL job queue
  - Outbound HTTP(S) fetching engine (HTML, JavaScript bundles, source maps, `.env`, well-known files, Supabase/Firebase endpoints)
  - Blog post fetchers and feed parsers
- **Supabase PostgreSQL / Data API**:
  - Direct connection strings (port 5432/6543)
  - PostgREST Data API endpoints (`/rest/v1/*`)

## 5. Ranked Top 15 Security Risks & Threat Matrix

| Rank | Risk ID | Threat Category | Description | Impact | Likelihood | Mitigation Strategy |
|------|---------|-----------------|-------------|--------|------------|---------------------|
| 1 | **R01** | SSRF & DNS Rebinding | Hostile domain redirects to internal cloud metadata (169.254.169.254), private VPC (10.0.0.0/8, 127.0.0.1, ::1), or changes DNS resolution mid-scan (Time-of-Check to Time-of-Use). | Critical | High | IP-pinned custom dispatcher, validate resolved IP before every request, deny private/multicast/NAT64 ranges, disable automatic redirect following across IP boundaries. |
| 2 | **R02** | Tenant Isolation (IDOR) | Malicious user reads or modifies domains, scans, findings, or badges belonging to another user by guessing UUIDs. | Critical | Med | Strict tenant checks on every query (`where: { id, userId }`), deny-by-default API middleware, uniform 404 responses for non-owned entities. |
| 3 | **R03** | Verification Bypass | Attacker tricks the scanner into scanning an unowned domain (e.g., wildcards, platform root claiming, race conditions in token checks). | High | Med | Public suffix list enforcement, explicit host matching, one-way hash token comparison, re-verification expiration enforcement (30-day expiry). |
| 4 | **R04** | Scanner Abuse as Attack Tool | Attacker uses LeakLens scanner infrastructure to launch DDoS, probe third-party ports, or spam external servers. | High | High | Scan only verified domains, strict rate limits (per-user, per-domain, global), max concurrency caps, safe HTTP methods only (GET/HEAD/OPTIONS, single-row BaaS probes). |
| 5 | **R05** | Decompression & Resource Bombs | Scanned target serves gzip/brotli bombs, endless HTTP streams (slowloris), or megabyte-sized header blocks to crash the worker. | High | Med | Decompressed body streaming limits (max 2 MB), total scan payload cap (15 MB), strict request timeouts (8s), max header size (16 KB), max redirect limit (3). |
| 6 | **R06** | ReDoS & Engine Hangs | Hostile bundle or source map crafted to trigger catastrophic backtracking in detector regexes, locking event loops. | High | Med | Linear-time regex patterns (no nested quantifiers), isolated worker threads/subprocesses with hard timeouts and memory limits for detector evaluation. |
| 7 | **R07** | Stored XSS via Scanned Content | Scanned site contains `<script>` tags, event handlers, or JavaScript URIs in page titles, URLs, or headers that execute in user dashboards. | High | Med | Strict text sanitization (strip control chars, bidirectional overrides), HTML escaping in UI, Content-Security-Policy with `default-src 'self'` and no `unsafe-inline`. |
| 8 | **R08** | Database Over-Privilege & Data API Leak | Supabase Data API (PostgREST) exposes public schema tables to anonymous actors with the public anon key. | High | Med | Enable RLS on every table in public schema with deny-all policies for `anon` and `authenticated`; restrict runtime DB roles to least privilege. |
| 9 | **R09** | JWT Validation Flaws | Tampered or forged JWT tokens accepted due to missing signature check, permissive `none` algorithm, or lack of audience/issuer validation. | High | Low | Validate JWT signature using Supabase JWKS, enforce algorithm allowlist (`RS256`, `HS256`), verify issuer and audience, enforce email verification before scan initiation. |
| 10 | **R10** | Rate-Limit Bypass | Attacker rotates `X-Forwarded-For` headers to circumvent in-memory rate limiters or bypass limits across multi-instance restarts. | Med | High | Proper proxy trust configuration for Railway, persistent rate limiting backed by PostgreSQL, tiered limits (auth, scans, verifications, badges). |
| 11 | **R11** | Secret Leakage in Logs | Scanner captures real API keys or DB credentials during scans and outputs them into application logs or audit records. | High | Med | Mandatory masking before logging/storage (mask all but first 4 and last 4 chars), zero raw finding evidence logged, structured log scrubbing for secret-shaped strings. |
| 12 | **R12** | Worker Compromise | Outbound scan engine compromised through a parsing exploit or memory corruption in node dependencies. | High | Low | Run worker processes as unprivileged non-root user, minimal environment variables (no third-party admin keys), strict outbound egress filtering. |
| 13 | **R13** | Prompt Injection via Remediation Prompts | Scanned content or finding details injected into AI/fix prompts to execute arbitrary LLM instructions. | Med | Low | Strict delimiter framing, sanitize finding descriptions before interpolating into prompt templates, treat all scan findings as untrusted user data. |
| 14 | **R14** | Supply Chain Attack | Malicious dependency installed via npm compromised by maintainer account takeover or typo-squatting. | High | Low | Commit locked `pnpm-lock.yaml`, pin GitHub Actions by commit SHA, run `pnpm audit` in CI (fail on high), enable Dependabot. |
| 15 | **R15** | Kill Switch & Operational Denial | Runaway scanner, badge abuse, or malicious bot flood cannot be halted without code redeployment. | Med | Med | Dynamic kill switches (`SCANNING_ENABLED`, `BADGES_ENABLED`, `BLOG_PIPELINE_ENABLED`), per-user suspension checks on all API paths. |

