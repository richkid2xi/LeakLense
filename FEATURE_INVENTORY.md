# LeakLens Feature & Engine Inventory

> **Document Status**: Phase 1 Working Document  
> **Repository Commit / Baseline**: Tag `baseline-qa-start` (`6d717c8`) on branch `chore/qa-cleanup-ui-sync`  
> **Architecture**: Monorepo (`pnpm`) with `apps/web`, `apps/api`, `apps/worker`, and `packages/shared`, `packages/security`, `packages/detectors`, `packages/kb`.

---

## 1. Executive Summary & Engine Status

LeakLens is a passive, read-only security exposure scanner strictly scoped to verified hostnames whose owners have proven ownership. It is **not** a full security audit and never certifies or guarantees that an application is secure.

| System / Engine | Primary Location | Feature Flag & Default | Status | Active Tests | UI Surfaces |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Secrets & Keys Detector** | `packages/detectors/src/secrets/` | Always active | **Implemented** | `packages/detectors/src/secrets/secrets.test.ts` (25 tests) | Results page, finding sheet, What We Find card 01, Hero card |
| **BaaS Probes (Supabase)** | `packages/detectors/src/baas/supabase.ts` | Always active | **Implemented** | `packages/detectors/src/baas/baas.test.ts` (8 tests) | Results page, What We Find card 02, Coverage modal |
| **BaaS Probes (Firebase)** | `packages/detectors/src/baas/firebase.ts` | Always active | **Implemented** | `packages/detectors/src/baas/baas.test.ts` | Results page, Coverage modal |
| **Storage Probes (S3, GCS, Supabase)** | `packages/detectors/src/baas/storage.ts` | Always active | **Implemented** | `packages/detectors/src/baas/baas.test.ts` | Results page, What We Find card 03, Coverage modal |
| **Deep Bundle & Chunk Discovery** | `packages/detectors/src/discovery/chunks.ts` | Always active | **Implemented** | `packages/detectors/src/discovery/chunks.test.ts` (6 tests) | Scan progress step 1 ("Reading bundle") |
| **Source Maps Inspector** | `packages/detectors/src/sensitiveFiles/sourceMaps.ts` | Always active | **Implemented** | `packages/detectors/src/sensitiveFiles/sourceMaps.test.ts` (4 tests) | Results page, Coverage modal |
| **Sensitive Files (.env, .git)** | `packages/detectors/src/sensitiveFiles/` | Always active | **Implemented** | `packages/detectors/src/sensitiveFiles/sensitiveFiles.test.ts` (11 tests) | Results page, Coverage modal |
| **CORS Misconfiguration** | `packages/detectors/src/cors/` | Always active | **Implemented** | `packages/detectors/src/registry.test.ts` | Results page, Coverage modal |
| **Domain Verification (DNS, Meta, File)** | `apps/api/src/modules/verification/` | Always active (Dev bypass: `AUTO_VERIFY_DEV=true`) | **Implemented** | `apps/api/src/modules/verification/service.test.ts` (10 tests), `meta.test.ts`, `file.test.ts`, `dns.test.ts` | New App flow, Verify screen, Re-verify |
| **Scoring Engine** | `packages/shared/src/scoring.ts` | Always active | **Implemented** | `packages/shared/src/scoring.test.ts` (9 tests) | Dashboard header, score pill, history delta |
| **Fingerprints & Comparison** | `packages/shared/src/fingerprint.ts`, `comparison.ts` | Always active | **Implemented** | `packages/shared/src/fingerprint.test.ts` (8 tests), `comparison.test.ts` (6 tests) | Compare modal, rescan delta badge, history tab |
| **Opt-in "Scanned by LeakLens" Badge** | `packages/shared/src/badge.ts`, `apps/api/src/modules/badges/`, `apps/web/src/components/badges/` | `BADGES_ENABLED=false` | **Implemented** | `packages/shared/src/badge.test.ts` (22 tests), `apps/api/src/routes/badges.test.ts` (11 tests) | Apps workspace Badge button, BadgePanel, `/verify`, `/terms/badge` |
| **Companion Assistant** | `apps/web/src/lib/companion/` | Always active in App | **Implemented** | `apps/web/src/lib/companion/companion.test.ts` (16 tests) | Bottom-right avatar & dialogue bubble |
| **Knowledge Base & Fix Prompts** | `packages/kb/` | Always active | **Implemented** | `packages/kb/src/generator.test.ts` (4 tests) | Finding detail drawer, Copy AI prompt button |
| **Transactional Email** | `apps/api/src/modules/email/` | `RESEND_API_KEY` (fallback: mock console log) | **Stubbed** | None | None (Internal service) |
| **Verification Reminders** | `apps/api/src/modules/email/` | None | **Stubbed (Docstring only)** | None | None |
| **Blog System** | None | None | **Removed** | None | None |
| **Scheduled Scans** | None | None | **Not Started (Explicitly Excluded)** | None | None |
| **Alert Channels (Discord/Slack Webhooks)** | None | None | **Not Started (Explicitly Excluded)** | None | None |
| **Subdomain Takeover** | None | None | **Not Started (Explicitly Excluded)** | None | None |
| **DNS Zone / SPF / DKIM / DMARC / CAA** | None | None | **Not Started (Explicitly Excluded)** | None | None |
| **Zone-level DNS Verification** | None | None | **Not Started (Explicitly Excluded)** | None | None |

---

## 2. Detailed Detector & Engine Inventory

### A. Detectors (`packages/detectors/src/`)

#### 1. `LL-CHECK-KEYS` (Secrets Detector)
- **Module**: `packages/detectors/src/secrets/index.ts`
- **Supported Providers & Key Formats**:
  - Stripe secret (`sk_live_...`, `rk_live_...`)
  - AWS Access Key (`AKIA...`)
  - Supabase service_role JWT (locally decoded payload with `role === "service_role"`) and new secret keys (`sb_secret_...`, `sbs_...`)
  - Paystack secret (`sk_live_...`)
  - Flutterwave secret (`FLWSECK_...`)
  - Anthropic (`sk-ant-api03-...`, `sk-ant-admin01-...`)
  - OpenAI API keys (`sk-proj-...`, `sk-admin-...`, `sk-...` with 48+ chars)
  - Google Gemini (`AIzaSy...`)
  - Twilio (`SK...` auth token paired with `AC...` SID)
  - SendGrid (`SG....`)
  - Resend (`re_...`)
  - Mailgun (`key-...`)
  - Slack API tokens (`xoxb-...`, `xoxp-...`) and incoming webhooks (`https://hooks.slack.com/services/...`)
  - Discord webhook URLs (`https://discord.com/api/webhooks/...`)
  - GitHub Personal Access Tokens (`ghp_...`, `github_pat_...`)
  - npm Access Tokens (`npm_...`)
  - HuggingFace (`hf_...`)
  - Replicate (`r8_...`)
  - Mapbox secret (`sk.eyJ...`)
  - Database connection strings (`postgres://`, `mysql://`, `mongodb+srv://`)
  - Generic high-entropy strings and client-side sensitive env variable names (`LL-ENV-NAME-001`)
- **Allowlisted Formats (Public by Design)**:
  - Stripe publishable (`pk_test_...`, `pk_live_...`)
  - Supabase publishable anon JWTs (`role === "anon"`) and `sb_publishable_...` (`sbp_...`)
  - Paystack public (`pk_live_...`, `pk_test_...`)
  - Flutterwave public (`FLWPUBK_...`)
  - Mapbox public (`pk.eyJ...`)
- **Status Semantics**:
  - `issue_found`: One or more non-allowlisted private keys or service_role tokens identified.
  - `passed`: Client scripts scanned completely with zero detected secrets.
  - `could_not_test`: Chunks hit file limits (5 MB max), total limits (25 MB max), or script downloads timed out / returned 429.
  - `not_applicable`: No client scripts discovered.
- **Fixtures & Tests**: `packages/detectors/src/secrets/secrets.test.ts` (25 tests, linear-time regex benchmarking on 5 MB inputs).

#### 2. `LL-CHECK-SUPA-ANON` (Supabase Detector)
- **Module**: `packages/detectors/src/baas/supabase.ts`
- **What it Checks**:
  - Extracts Supabase project URL (`https://<ref>.supabase.co`) and public anon key from scanned assets.
  - Extracts table candidates from `supabase.from("...")` and RPC names from `.rpc("...")`.
  - Sends read-only probe: `GET https://<ref>.supabase.co/rest/v1/<table>?select=*&limit=1` with `apikey` and `Authorization: Bearer <anon_key>`.
  - Records HTTP status and columns only; never retains row data in database or logs.
- **Status Semantics**:
  - `issue_found`: HTTP 200 with 1 or more rows returned without login.
  - `passed`: All candidate tables return 401, 403, or PostgreSQL error `42501` (row-level security denied).
  - `could_not_test`: Supabase detected in frontend bundle, but project URL or anon key could not be extracted, or table probe returned empty array `[]` (ambiguous whether table is empty or denied), or network error.
  - `not_applicable`: Supabase is not detected in page DOM or scripts.
- **Fixtures & Tests**: `packages/detectors/src/baas/baas.test.ts`.

#### 3. `LL-CHECK-STORAGE` (Public Storage Detector)
- **Module**: `packages/detectors/src/baas/storage.ts`
- **What it Checks**:
  - Discovers candidate S3/GCS bucket URLs (`<bucket>.s3.amazonaws.com`, `storage.googleapis.com/<bucket>`) and Supabase storage buckets (`storage.from("...")`).
  - Sends read-only list probe: `GET /storage/v1/s3/<bucket>?max-keys=1` or `GET https://<bucket>.s3.amazonaws.com/?list-type=2&max-keys=1`.
  - Checks for XML listing containing `<ListBucketResult>` or JSON listing containing files.
- **Status Semantics**:
  - `issue_found`: Storage endpoint returns 200 with public file listing.
  - `passed`: Probes return 401, 403, or 404 (private or nonexistent bucket).
  - `could_not_test`: Storage references found but probes timed out or failed with network error.
  - `not_applicable`: No storage bucket references identified.
- **Fixtures & Tests**: `packages/detectors/src/baas/baas.test.ts`.

#### 4. `LL-CHECK-FIREBASE` (Firebase Detector)
- **Module**: `packages/detectors/src/baas/firebase.ts`
- **What it Checks**:
  - Discovers Firebase config (`databaseURL`, `projectId`, `storageBucket`) and Firestore collections (`collection("...")`).
  - Probes Realtime Database: `GET https://<project>.firebaseio.com/.json?shallow=true&limitToFirst=1`.
  - Probes Firestore: `GET https://firestore.googleapis.com/v1/projects/<project>/databases/(default)/documents/<collection>?pageSize=1`.
- **Status Semantics**:
  - `issue_found`: HTTP 200 returned with readable database content without authentication.
  - `passed`: Denied with 401 or 403 (rules enforced).
  - `could_not_test`: Firebase project detected but databaseURL absent, or connection timed out.
  - `not_applicable`: Firebase not detected.
- **Fixtures & Tests**: `packages/detectors/src/baas/baas.test.ts`.

#### 5. `LL-CHECK-ENV` (Environment Files Detector)
- **Module**: `packages/detectors/src/sensitiveFiles/index.ts`
- **What it Checks**: Probes `/.env`, `/.env.local`, `/.env.production`, `/.env.development` on the verified host.
- **Anti-False-Positive Validation**:
  - Rejects SPA HTML fallbacks (checks `Content-Type: text/html` or presence of `<!DOCTYPE html>` / `<html`).
  - Requires valid key-value structure (`^[A-Z0-9_]+\s*=\s*.+`).
- **Status Semantics**:
  - `issue_found`: True `.env` format returned with HTTP 200.
  - `passed`: All probed files return 404, 403, or HTML fallbacks.
  - `could_not_test`: Probes timed out or connection refused.
  - `not_applicable`: Never (always evaluated for verified sites).
- **Fixtures & Tests**: `packages/detectors/src/sensitiveFiles/sensitiveFiles.test.ts`.

#### 6. `LL-CHECK-GIT` (Git Metadata Detector)
- **Module**: `packages/detectors/src/sensitiveFiles/index.ts`
- **What it Checks**: Probes `/.git/HEAD` and `/.git/config`.
- **Anti-False-Positive Validation**:
  - Validates internal Git signatures (`ref: refs/` for `HEAD` or `[core]` section for `config`).
- **Status Semantics**:
  - `issue_found`: Genuine Git repository metadata returned with HTTP 200.
  - `passed`: 404, 403, or HTML fallback.
  - `could_not_test`: Connection error.
- **Fixtures & Tests**: `packages/detectors/src/sensitiveFiles/sensitiveFiles.test.ts`.

#### 7. `LL-CHECK-SOURCEMAPS` (Source Maps Detector)
- **Module**: `packages/detectors/src/sensitiveFiles/sourceMaps.ts`
- **What it Checks**:
  - Inspects `//# sourceMappingURL=...` targets discovered from client chunks.
  - Probes `.map` URL on the same host (up to 5 MB per map).
  - Inspects `sourcesContent` array: flags exposure if proprietary unminified source code is embedded.
- **Status Semantics**:
  - `issue_found`: Source map returns 200 with valid JSON containing non-empty `sourcesContent`.
  - `passed`: Source map URLs return 403, 404, or contain no proprietary source content.
  - `could_not_test`: Probe timed out or was truncated.
  - `not_applicable`: No source map declarations found in bundles.
- **Fixtures & Tests**: `packages/detectors/src/sensitiveFiles/sourceMaps.test.ts`.

#### 8. `LL-CHECK-CORS` (CORS Misconfiguration Detector)
- **Module**: `packages/detectors/src/cors/index.ts`
- **What it Checks**:
  - Sends `OPTIONS` preflight request with `Origin: https://untrusted.invalid`.
  - Flags dangerous combination of `Access-Control-Allow-Origin: *` AND `Access-Control-Allow-Credentials: true`.
- **Status Semantics**:
  - `issue_found`: Permissive wildcard origin combined with credentials.
  - `passed`: Non-wildcard origin, credentials omitted, or CORS preflight rejected.
  - `could_not_test`: Endpoint does not respond to `OPTIONS`.
- **Fixtures & Tests**: `packages/detectors/src/registry.test.ts`.

---

### B. Core Infrastructure & Security Engines

#### 1. Network & SSRF Guard (`packages/security/src/`)
- **SSRF Hardening**:
  - DNS resolution with pinned IP.
  - Blocks IPv4 loopback (`127.0.0.0/8`), private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local (`169.254.0.0/16`), cloud metadata endpoints (`169.254.169.254`), and IPv6 equivalents (`::1`, `fc00::/7`, `fe80::/10`).
  - Blocks octal, decimal, hex IP representations, and userinfo tricks (`user:pass@host`).
  - Validates redirects: must not escape to disallowed private hosts.
- **Derived-Target Security**:
  - Strict provider-specific regex hostname validation (e.g. `^https://[a-z0-9_-]+\.supabase\.co$`, Firebase, S3, GCS).
  - Derived targets receive strictly read-only GET requests (and bucket listing POST); raw row/file content is never stored.
- **Limits**:
  - Max response: 5 MB per asset.
  - Max total scan bytes: 25 MB.
  - Timeout: 8 seconds per request, 60 seconds per scan.
  - Concurrency: 4 concurrent fetches.

#### 2. Domain Ownership Verification (`apps/api/src/modules/verification/`)
- **Methods**:
  - `dns`: `_leaklens-challenge.<hostname>` TXT record with unique cryptographically random token.
  - `meta`: `<meta name="leaklens-verification" content="<token>">` tag in root HTML.
  - `file`: `/.well-known/leaklens-verify.txt` serving `<token>`.
- **Public Suffix Restriction**:
  - Rejects platform multi-tenant roots: `.vercel.app`, `.netlify.app`, `.pages.dev`, `.fly.dev`, `.github.io`, `.firebaseapp.com`, `.web.app`, `.railway.app`, `.render.com`, `.awsapprunner.com`.
  - Enforces ownership at tenant subdomain level (e.g. `mytenant.vercel.app` allowed; `vercel.app` blocked).
- **Expiry & Automatic Renewal**:
  - 30-day verification lifespan.
  - Every scan re-validates ownership proof. If proof is still in place, the verification is automatically renewed for 30 days in a single step.

#### 3. Scoring & Fingerprinting Engine (`packages/shared/src/`)
- **Scoring**:
  - Base score: 100.
  - Deductions: Critical: -35 (capped), High: -20, Medium: -10, Low: -5.
  - Threshold bands: Clean (90–100), Moderate (60–89), Elevated (30–59), Critical (0–29).
- **Fingerprinting**:
  - Stable hash of `(checkId, locationType, normalizedTarget, secretType)`.
  - Ignores ephemeral line numbers, column numbers, and chunk build hashes (`main.a1b2c3d4.js` -> `main.js`).
- **Differential Comparison**:
  - Classifies findings between scans: `new`, `resolved`, `unchanged`, `recurring`.
  - "Not tested" / `could_not_test` findings are never marked as "resolved".

#### 4. Opt-in "Scanned by LeakLens" Badge (`packages/shared/src/badge.ts`, `apps/api/src/modules/badges/`)
- **Feature Flag**: `BADGES_ENABLED` (Default: `false`).
- **States**: `invalid`, `expired`, `neutral` ("Scanned by LeakLens"), `clean` ("No issues found in the checks we ran").
- **Strict Compliance Rules**:
  - Forbidden terms: `secure`, `safe`, `protected`, `certified`, `verified secure`, `guaranteed`, `hack-proof`, `compliant`.
  - Zero shield, padlock, or green "safe" imagery. Ink and blue tokens only.
  - Endpoints: `GET /badge/:publicId.svg` (SVG with CSP, nosniff, ETag, no cookies), `GET /api/public/badges/:publicId` (JSON), `GET /api/public/badges/lookup` (search without outbound network).
  - Rate limits: 300/min/IP for SVG, 60/min/IP for JSON.

---

## 3. Discrepancy & Mismatch Analysis

| Item | Shared Checks (`packages/shared/src/check.ts`) | Detector Registry (`packages/detectors/src/registry.ts`) | Marketing Coverage (`apps/web/src/constants/marketing.ts`) | Root README (`README.md`) | Discrepancy Description | Required Sync Action (Phase 4) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Check Definitions Source** | `PLANNED_CHECKS` constant defines all 8 checks | Defines the 8 detector instances | Hardcoded duplicate string array `coverageChecks` | Hardcoded markdown table | Coverage page strings are duplicated in `marketing.ts` instead of directly imported from `@leaklens/shared` | Drive `CoverageContent.tsx` directly from `PLANNED_CHECKS` |
| **Landing "Checks" Summary** | 8 checks | 8 detectors | `checks` list in `marketing.ts` only lists 5 checks | 8 checks | Misses source maps, CORS, and Firebase in the quick hero checks list | Expand list to reflect all 8 checks |
| **What We Find Cards** | 8 checks | 8 detectors | 3 cards (Keys, Tables, Storage) | Lists 8 checks | Cards 01-03 cover 3 checks; other 5 checks lack a compact "More checks" row | Add "More checks" row for `.env`, `.git`, source maps, CORS, Firebase |
| **BaaS Probes Documentation** | Mentions Supabase, Storage, Firebase | Implements probes for Supabase tables, storage buckets (S3/GCS/Supabase), Firebase RTDB/Firestore | Mentions Supabase tables and storage buckets | Details Supabase but lacks details on Firebase RTDB and S3/GCS bucket XML listings | README lacks details on newly added Firebase and S3/GCS bucket exposure probes | Update README Section 3 & 5 with complete probe details |
| **Opt-in Badge Documentation** | Fully implemented in `badge.ts` | N/A | `/verify` and `/terms/badge` views exist; landing showcase missing | README does not mention the Badge feature or `/verify` | Badge feature is implemented but missing on landing page and in README | Add "Show your scan" landing section and document in README |
| **Scanner User Agent & Info Page** | `LeakLensScanner/1.0 (+https://leaklens.com/about-scanner)` | N/A | `/about-scanner` route is missing in `apps/web/src/App.tsx` | Mentions user agent generally | The URL referenced in the user-agent string returns 404 on the frontend | Add `/about-scanner` view / legal modal document |

---

## 4. Excluded / Planned Features (Verification of Non-Exposure)

Per project policy, the following features are **NOT in this release**:
1. **Scheduled Scans**: No cron jobs, background schedulers, or recurring interval promises in product copy.
2. **Alert Channels (Discord/Slack Webhooks)**: No webhook notification dispatching in `apps/api` or `apps/worker`. (Client-side exposed webhook detection in `secretsDetector` is an exposure check, not an alert channel).
3. **Subdomain Takeover**: Not tested, not advertised.
4. **DNS Zone / SPF / DKIM / DMARC / CAA**: Not tested, not advertised.
5. **Zone-level DNS Verification**: Not implemented; all verification is per-hostname.

All references to these items must remain strictly under a clearly labelled "Planned" section in the public roadmap.

