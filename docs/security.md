# LeakLens Security Hardening & Threat Architecture Report

This report documents the security posture, mitigations, OWASP API Security Top 10 defenses, verification results, and operator manual checklist for LeakLens.

---

## 1. Executive Summary

LeakLens is a passive security scanner that checks public exposures for domains verified by their owners. It does not perform invasive penetration testing, does not attempt exploitation or state changes, and explicitly refrains from claiming a site is secure.

During the security hardening phase (`chore/security-hardening`), the entire platform was audited and fortified across:
1. **Database & Persistence**: Row-Level Security (RLS) deny-all policies, least-privilege SQL roles (`leaklens_migration`, `leaklens_api`, `leaklens_worker`), role statement/lock timeouts, forced TLS encryption with cert validation, and AES-256-GCM symmetric field encryption.
2. **API & Authentication**: Cryptographically strict Supabase JWT verification (RS256 with JWKS caching and HS256 allowlist; algorithm confusion prevention), account suspension kill switch, structured logging with automatic secret scrubbing, explicit CORS allowlisting, 64 KB JSON body caps, server-level timeouts (`headersTimeout = 10s`, `requestTimeout = 30s`), and uniform 404 responses for foreign entity lookups.
3. **Worker & Scanner**: Streaming decompression bomb protection (streaming byte counters capped to `maxResponseBytes`), header byte counters (capped to 16 KB), manual safe redirect following with host re-validation, slowloris hard timeout aborts, untrusted content sanitization (Unicode NFC normalization, bidirectional Trojan Source override stripping, `javascript:` / `data:` pseudo-protocol blocking), and hostile target fault-tolerance (mapping fetch rejections to `could_not_test` instead of worker crashing).
4. **Web Frontend**: Inline script elimination (`index.html` inline fallback moved to static `public/fallback.js`), production sourcemaps disabled (`sourcemap: false`), strict headers with Content Security Policy in Report-Only mode (`Content-Security-Policy-Report-Only`), and CORP headers on badge SVG endpoints.
5. **Supply Chain & CI/CD**: Pinned GitHub Actions by immutable commit SHA, `permissions: { contents: read }`, automated repository secret scanning step, production dependency vulnerability audit, and Dependabot weekly updates configuration.

---

## 2. Test Results: Before vs. After

| Workspace Package | Test Files (Before) | Tests Passed (Before) | Test Files (After) | Tests Passed (After) | New Security Tests Added |
|---|---|---|---|---|---|
| `packages/shared` | 5 | 48 | 5 | 48 | 0 |
| `packages/kb` | 1 | 4 | 1 | 4 | 0 |
| `packages/security` | 2 | 30 | 4 | 38 | +8 (AES-256-GCM, Unicode & Trojan Source Sanitizer) |
| `packages/detectors` | 8 | 70 | 8 | 70 | 0 |
| `apps/web` | 5 | 42 | 5 | 42 | 0 |
| `apps/worker` | 4 | 26 | 5 | 34 | +8 (Evil site fixtures: Gzip bombs, slowloris, header overflows, binary garbage) |
| `apps/api` | 11 | 98 | 14 | 110 | +12 (RS256/HS256 JWT, Route enumeration, Proxy trust, Structured log scrubbing) |
| **Total Monorepo** | **36** | **318** | **42** | **346** | **+28 tests (100% pass rate)** |

---

## 3. OWASP API Security Top 10 (2023) Mapping

| OWASP Vulnerability | LeakLens Defense Architecture | Code Implementation | Test File & Verification |
|---|---|---|---|
| **API1:2023 Broken Object Level Authorization (BOLA)** | Every database query for domains, scans, or badges scopes by `userId: req.user.id`. Foreign IDs return uniform `404 Not Found` rather than 403 to prevent object ID enumeration. | [`apps/api/src/routes/domains.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/routes/domains.ts#L45-L75)<br>[`apps/api/src/routes/badges.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/routes/badges.ts#L40-L55) | `apps/api/src/routes/route-enumeration-and-isolation.test.ts`<br>`apps/api/src/routes/isolation-and-verification.test.ts` |
| **API2:2023 Broken Authentication** | Supabase JWTs validated with explicit algorithm allowlist (RS256/HS256). Blocks `none` algorithm, verifies issuer, audience, expiration with clock skew, and fetches keys via Supabase JWKS. Suspended accounts halted at auth middleware. | [`apps/api/src/modules/auth/jwt.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/modules/auth/jwt.ts#L30-L100)<br>[`apps/api/src/middleware/auth.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/middleware/auth.ts#L40-L85) | `apps/api/src/modules/auth/jwt.test.ts` (6 tests) |
| **API3:2023 Broken Object Property Level Authorization** | Strict Zod request schemas strip unknown properties and enforce typed limits. Only permitted domain and badge fields are mutable. | [`packages/shared/src/scan.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/packages/shared/src/scan.ts#L23-L35)<br>[`apps/api/src/routes/domains.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/routes/domains.ts#L100-L125) | `apps/api/src/routes/domains.test.ts` |
| **API4:2023 Unrestricted Resource Consumption** | Express JSON body capped to 64 KB (`express.json({ limit: '64kb' })`). Server timeouts enforced (`headersTimeout = 10s`, `requestTimeout = 30s`). Worker enforces per-scan byte limits (25 MB), response limits (5 MB), and 6 req/s rate ceiling per derived host. | [`apps/api/src/app.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/app.ts#L55-L65)<br>[`apps/api/src/server.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/server.ts#L40-L55)<br>[`packages/security/src/http.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/packages/security/src/http.ts#L198-L236) | `apps/worker/src/pipeline/evil-site-fixtures.test.ts`<br>`packages/detectors/src/secrets/secrets.test.ts` (evaluates pathological 5 MB inputs) |
| **API5:2023 Broken Function Level Authorization (BFLA)** | Route tree structured deny-by-default. All routes require valid user session except explicit public endpoints (`/healthz`, `/readyz`, `/badges/:domainId/badge.svg`, `/badges/verify`). Ownership verified before scan or badge actions. | [`apps/api/src/app.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/app.ts#L70-L110)<br>[`apps/api/src/routes/scans.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/routes/scans.ts#L50-L80) | `apps/api/src/routes/route-enumeration-and-isolation.test.ts` |
| **API6:2023 Unrestricted Access to Sensitive Business Flows** | Scans strictly require verified domain ownership and email verification. Prevents unverified domain harassment and scanner queue saturation. | [`apps/api/src/routes/scans.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/routes/scans.ts#L55-L75)<br>[`apps/api/src/modules/verification/service.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/modules/verification/service.ts#L30-L60) | `apps/api/src/routes/scans.test.ts` |
| **API7:2023 Server Side Request Forgery (SSRF)** | Comprehensive private IP and loopback blocking (`isPrivateOrRestrictedIp`) across IPv4, IPv6, hex, octal, decimal, and IPv4-mapped IPv6 formats. Pinned DNS resolution prevents DNS rebinding. Probes to third-party providers restricted to strictly classified domains and read-only methods. | [`packages/security/src/network.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/packages/security/src/network.ts#L25-L160)<br>[`packages/security/src/http.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/packages/security/src/http.ts#L315-L350) | `packages/security/src/network.test.ts` (21 tests)<br>`apps/worker/src/pipeline/security-guarantees.test.ts` (16 tests) |
| **API8:2023 Security Misconfiguration** | Strict CORS allowlist matching exact configured web origins. Security headers configured via helmet on API and `vercel.json` on web app. CSP in Report-Only mode without unsafe-eval. Sourcemaps disabled in production builds. PostgREST public exposure blocked via RLS deny-all. | [`apps/api/src/app.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/api/src/app.ts#L20-L45)<br>[`apps/web/vercel.json`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/web/vercel.json#L1-L40)<br>[`docs/migrations/20261102000000_enable_rls_deny_all.sql`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/docs/migrations/20261102000000_enable_rls_deny_all.sql) | `scripts/audit-db-exposure.mjs`<br>`apps/api/src/middleware/proxy-trust.test.ts` |
| **API9:2023 Improper Inventory Management** | Scope notes strictly enforced: unreleased features (subdomain takeover, SPF/DKIM/DMARC/CAA scanner checks, webhooks) removed from active UI and API surfaces. Public roadmap explicitly marks planned features. | `FEATURE_INVENTORY.md`<br>[`apps/web/src/components/marketing/whatWeFindContent.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/web/src/components/marketing/whatWeFindContent.ts) | `apps/web/src/claims-lint.test.ts`<br>`apps/web/src/components/marketing/whatWeFindContent.test.ts` |
| **API10:2023 Unsafe Consumption of APIs** | Untrusted content from scanned sites passes through streaming size caps, Trojan Source bidirectional override stripper, and Unicode NFC normalization before storage or processing. All external fetch failures handled gracefully without crashing workers. | [`packages/security/src/sanitizer.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/packages/security/src/sanitizer.ts#L1-L60)<br>[`apps/worker/src/pipeline/engine.ts`](file:///c:/Users/richa/OneDrive/Desktop/Projects/LeakLens/apps/worker/src/pipeline/engine.ts#L80-L105) | `packages/security/src/sanitizer.test.ts` (4 tests)<br>`apps/worker/src/pipeline/evil-site-fixtures.test.ts` (8 tests) |

---

## 4. Architecture-Level Mitigations Table

| Threat / Risk Vector | Defense Architecture | Primary File | Regression Test |
|---|---|---|---|
| **SSRF / DNS Rebinding** | Pinned socket IP connection (`createPinnedAgent`), RFC 1918 + loopback + link-local + cloud metadata validation. | `packages/security/src/network.ts` | `packages/security/src/network.test.ts` |
| **Decompression Bomb (Gzip / Deflate / Brotli)** | Pipe through streaming decompressor with real-time byte count threshold abort. | `packages/security/src/http.ts` | `apps/worker/src/pipeline/evil-site-fixtures.test.ts` |
| **Slowloris / Drip Response** | Strict per-request hard timeout timer coupled to `AbortController`. | `packages/security/src/http.ts` | `apps/worker/src/pipeline/evil-site-fixtures.test.ts` |
| **Trojan Source / Unicode Smuggling** | Strips Unicode Bidi control characters (`\u202A`–`\u202E`, `\u2066`–`\u2069`) and normalizes to NFC. | `packages/security/src/sanitizer.ts` | `packages/security/src/sanitizer.test.ts` |
| **Credential & Secret Logging Leakage** | Express middleware and log sink automatically scrub headers and mask token/key signatures. | `apps/api/src/middleware/logging.ts` | `apps/api/src/middleware/logging.test.ts` |
| **Database Direct PostgREST Exposure** | RLS enabled on all public schema tables with explicit deny-all policies for `anon` and `authenticated`. | `docs/migrations/20261102000000_enable_rls_deny_all.sql` | `scripts/audit-db-exposure.mjs` |
| **Cross-Tenant ID Enumeration** | Uniform 404 response on any entity lookup not owned by the requesting session user. | `apps/api/src/routes/domains.ts` | `apps/api/src/routes/route-enumeration-and-isolation.test.ts` |
| **ReDoS via Regex Catastrophic Backtracking** | All detector regexes structured in linear time; validated against 5 MB pathological payloads. | `packages/detectors/src/secrets/index.ts` | `packages/detectors/src/secrets/secrets.test.ts` |
| **Supply Chain / Action Compromise** | Pinned GitHub Action dependencies by commit SHA; dependabot grouped updates; read-only token permissions. | `.github/workflows/ci.yml` | CI execution & `package.json` |

---

## 5. Manual Verification Checklist for Human Operator

The following production configurations must be manually verified in the third-party provider dashboards:

### A. GitHub Repository Settings
- [ ] **Branch Protection**: Enforce branch protection on `main`/`master` requiring CI status checks to pass before merging.
- [ ] **Secret Scanning Alerts**: Ensure GitHub Secret Scanning and Push Protection are enabled in repository security settings.
- [ ] **Dependabot Alerts**: Confirm Dependabot alerts and security pull requests are active.
- [ ] **Two-Factor Authentication (2FA)**: Ensure 2FA is required for all organization members with commit or administrative access.

### B. Supabase Dashboard Settings
- [ ] **Row Level Security (RLS)**: Run `docs/migrations/20261102000000_enable_rls_deny_all.sql` in the Supabase SQL Editor. Confirm in Table Editor that RLS is enabled on all tables.
- [ ] **Point-in-Time Recovery (PITR)**: Verify PITR backup is enabled in Project Settings -> Database -> Backups.
- [ ] **Enforce SSL**: In Project Settings -> Database -> Network, confirm **Enforce SSL on incoming connections** is toggled ON.
- [ ] **Database Roles**: Apply `docs/migrations/20261102000001_least_privilege_roles.sql` if using split connection strings for API vs Worker vs Migrations.

### C. Railway Dashboard Settings
- [ ] **Private Networking**: Ensure `apps/worker` and `apps/api` communicate with shared databases over secure private addresses where applicable.
- [ ] **Environment Variable Isolation**: Ensure production keys (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SCAN_ENCRYPTION_KEY`) are isolated to the Production environment.
- [ ] **Health Check Path**: Confirm `apps/api` health check path is configured to `/healthz` with a 15-second timeout.

### D. Vercel Dashboard Settings
- [ ] **CSP Report-Only Monitoring**: Inspect Vercel Analytics / Functions logs for incoming CSP violation reports triggered by `Content-Security-Policy-Report-Only`. Once zero legitimate violations occur over a 7-day period, promote to active `Content-Security-Policy`.
- [ ] **Environment Variable Encryption**: Confirm `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are scoped strictly to Production.

### E. DNS Hygiene for leaklens.com (Platform Domain)
- [ ] **SPF Record**: Configure `v=spf1 -all` (or include your authorized transactional email provider, e.g. Resend: `v=spf1 include:amazonses.com ~all`).
- [ ] **DKIM Record**: Confirm 2048-bit DKIM keys are published and verified in your DNS provider.
- [ ] **DMARC Record**: Configure `_dmarc.leaklens.com` TXT record with `v=DMARC1; p=reject; rua=mailto:dmarc-reports@leaklens.com; aspf=s; adkim=s;`.
- [ ] **CAA Records**: Configure `leaklens.com CAA 0 issue "letsencrypt.org"` (or designated certificate authority).
- [ ] **DNSSEC**: Enable DNSSEC signing at your domain registrar.

