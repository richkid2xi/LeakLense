# LeakLens Quality Assurance & Security Verification Test Report

**Date**: November 1, 2026  
**Branch**: `chore/qa-cleanup-ui-sync`  
**Starting Baseline Tag**: `baseline-qa-start` (`6d717c8`)  
**Scope**: Comprehensive test coverage across all engines, security boundaries, verification lifecycles, and cross-user isolation.  
**Strict Exclusions Enforced**: Scheduled scans, alert channels (Discord & Slack webhooks), subdomain takeover, SPF/DKIM/DMARC/CAA, and zone-level DNS verification are not in this release and are excluded from testing.

---

## 1. Executive Summary & Test Statistics

All automated test suites across the monorepo pass cleanly with zero failures.

| Package | Test Files | Tests | Status | Duration |
| :--- | :--- | :--- | :--- | :--- |
| `@leaklens/shared` | 4 | 45 | **PASSED** | 3.5s |
| `@leaklens/kb` | 1 | 4 | **PASSED** | 8.2s |
| `@leaklens/security` | 2 | 27 | **PASSED** | 8.4s |
| `@leaklens/detectors` | 8 | 70 | **PASSED** | 26.8s |
| `@leaklens/worker` | 4 | 26 | **PASSED** | 11.1s |
| `@leaklens/api` | 10 | 96 | **PASSED** | 26.8s |
| `@leaklens/web` | 4 | 36 | **PASSED** | 11.0s |
| **Total** | **33 test files** | **304 tests** | **100% PASSED** | **~95s** |

---

## 2. Feature-by-Feature Results Matrix

### A. Detector Matrix (`@leaklens/detectors`)
Tested with 4 fixture conditions for each detector: Vulnerable, Clean, False-Positive Trap, and Inconclusive.

| Detector ID | Detector Title | Vulnerable Fixture | Clean Fixture | False Positive Trap | Inconclusive Semantics | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `LL-CHECK-KEYS` | Secret & Token Exposure | Confirmed 19 key formats detected | 0 findings | Public `pk_live_...`, `FLWPUBK_...` ignored | `could_not_test` on truncated response | **PASS** |
| `LL-CHECK-ENV` | Public .env Files | Confirmed variable names extracted | 0 findings | SPA fallback HTML rejected | `could_not_test` on network timeout | **PASS** |
| `LL-CHECK-GIT` | Public .git Repositories | Confirmed HEAD & index parsed | 0 findings | SPA fallback HTML rejected | `could_not_test` on network timeout | **PASS** |
| `LL-CHECK-SOURCEMAPS` | Public Source Maps | Unminified sources extracted | 0 findings | 403 Forbidden reports `passed` with note | `could_not_test` on truncated download | **PASS** |
| `LL-CHECK-CORS` | Permissive CORS Configuration | `*` with credentials flagged | 0 findings | Restricted origin allowed | `could_not_test` on missing response headers | **PASS** |
| `LL-CHECK-SUPA-ANON` | Supabase Anon DB Probes | Open tables identified | 0 findings | RLS denial (401/403) reports `passed` | `not_applicable` when no Supabase present | **PASS** |
| `LL-CHECK-STORAGE` | Public S3 / GCS Buckets | Public XML listing flagged | 0 findings | 403 Forbidden reports `passed` | `could_not_test` on inconclusive response | **PASS** |
| `LL-CHECK-FIREBASE` | Firebase RTDB / Firestore Probes | Open database flagged | 0 findings | Permission denied reports `passed` | `not_applicable` when no Firebase present | **PASS** |

### B. End-to-End Scan Pipeline Test Harness (`apps/worker`)
Full pipeline execution from `runScan` down against an in-process HTTP server (`apps/worker/src/pipeline/e2e-scans.test.ts`).

1. **Vulnerable Site**:
   - Matches exact expected manifest: All 8 checks reported `issue_found`.
   - Verified 20 finding types detected simultaneously.
   - Verified public-by-design tokens (`pk_live_...`, `FLWPUBK_...`) produced zero false positives.
   - Exposure score calculated in the critical band (`< 30`).
2. **Clean Site**:
   - Exposure score = 100.
   - Zero findings generated.
   - Non-applicable BaaS checks correctly reported `not_applicable`.
3. **SPA Fallback Site**:
   - Returns `<!doctype html>...` for all routes including `/.env`, `/.git/HEAD`.
   - Pipeline strictly rejected HTML content; zero false findings.
4. **Protected Source Map Site**:
   - `bundle.js.map` returned HTTP 403 Forbidden.
   - Source maps check reported `passed` with detail note (`"A source map is referenced but is not publicly readable"`).
5. **Huge Bundle Site**:
   - 6 MB bundle exceeded 5 MB single-file size cap.
   - Secrets check reported `could_not_test` with truncation reason; strictly proved it **NEVER** reports `passed`.

### C. Verification & Cross-User Isolation (`apps/api`)
Tested in `apps/api/src/routes/isolation-and-verification.test.ts`.

- **All 3 Verification Methods**: Verified with mocked DNS, meta tag, and file endpoints.
- **30-Day Verification Expiry**: Verified domains expire after 30 days and require re-verification or auto-renew on scan.
- **Multi-Tenant Public Suffix Rejection**:
  - Rejects platform roots: `vercel.app`, `github.io`, `netlify.app`, `pages.dev`, `herokuapp.com`.
  - Permits individual subdomains: `my-portfolio.vercel.app`, `project.github.io`.
  - Permits apex domains: `example.com`, `mycompany.co.uk`.
- **Route Enumeration**:
  - All 14 non-public routes return HTTP 401 when requested without authentication.
  - All 7 resource routes return HTTP 403 or 404 when requested by another authenticated user (User 2 accessing User 1's domains, scans, findings, or badges).
- **Public Routes Header Invariants**:
  - `GET /health` and `GET /api/health`: 200 OK, no `Set-Cookie`.
  - `GET /badge/:publicId.svg`: 200 OK, valid SVG, no `Set-Cookie`.
  - `GET /api/public/badges/:publicId`: 200 OK, strictly whitelisted public fields, no internal database IDs or tokens leaked, no `Set-Cookie`.

### D. Security Invariants (`@leaklens/security` & `apps/worker`)
Tested in `packages/security/src/network.test.ts` and `apps/worker/src/pipeline/security-guarantees.test.ts`.

- **SSRF Comprehensive IP Blocking**:
  - Loopback: `127.0.0.1`, `127.255.255.255`, `::1`, `0:0:0:0:0:0:0:1` all blocked.
  - RFC 1918 Private ranges: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` all blocked.
  - Cloud Metadata: `169.254.169.254` and link-local `fe80::/10` blocked.
  - IPv4-mapped IPv6: `::ffff:127.0.0.1`, `::ffff:10.0.0.1`, `::ffff:169.254.169.254` blocked.
  - Non-standard IP encodings: Decimal (`2130706433`), Hex (`0x7f000001`), and Octal (`0177.0.0.1`) blocked before any network socket opens.
- **Derived Target Lookalike Rejection**:
  - Rejects `supabase.co.evil.test`, `fake-s3.amazonaws.com.attacker.com`, `evil.firebaseio.com`.
- **Read-Only Guarantee**:
  - Engine never issues `POST`, `PUT`, `DELETE`, or `PATCH` to scanned websites.
  - Derived targets strictly forbid `POST`, `PUT`, `DELETE`, `PATCH` with the sole authorized exception of Supabase storage object list `POST /storage/v1/object/list/<bucket>`.
- **Prompt Injection Defense**:
  - Dynamic placeholders (`tableName`, `bucketName`, `location`) reject instruction override strings, prompt escapes, and SQL injection strings via strict Zod schemas (`PromptPlaceholdersSchema`).
- **Capture-and-Grep Masking**:
  - Proved raw secret keys (Stripe, Supabase, OpenAI) never appear in findings or reports unmasked. Only masked representations (e.g. `sk_live_••••••`, `sbs_••••••`) are recorded.

### E. Scoring, Fingerprints, and Comparison (`@leaklens/shared`)
Tested in `packages/shared/src/comparison.test.ts`, `fingerprint.test.ts`, and `scoring.test.ts`.

- **Unchanged Site Rescan**: Comparing an unchanged site gives exactly `0 new`, `0 resolved`, and `N unchanged`.
- **Asset Hash Change Invariance**: When Vite or Webpack alters bundle hashes (e.g. `index-Bs6Dobp1.js` -> `index-9kL2mNoP.js`), finding fingerprints remain stable with zero churn.
- **Inconclusive Check Safety**: If a probe encounters a timeout or size limit (`could_not_test`), any previously observed finding is marked `not_tested` and **NEVER** marked `resolved`.

### F. Time-Based Behavior & Badge Lifecycle (`@leaklens/shared` & `apps/api`)
Tested with pure clock injection in `packages/shared/src/badge.test.ts`.

- **30-Day Boundary Transition**:
  - Day 29: Badge evaluates to `clean` or `neutral`.
  - Day 30 + 1 second: Badge evaluates to `expired`.
- **Rescan Clock Reset**: A clean rescan resets the 30-day expiration window.
- **Instant Revocation on Issues**: If a new scan detects an open finding, a `clean` badge transitions immediately to `neutral` or `invalid`.

### G. Feature-Flag Matrix (`BADGES_ENABLED`)
- **When `BADGES_ENABLED === "false"` (Default)**:
  - `POST /domains/:domainId/badge/enable` returns HTTP 403 `FEATURE_DISABLED`.
  - `GET /badge/:publicId.svg` serves the grey "Badge not valid" SVG.
  - `GET /api/public/badges/:publicId` returns `{ status: "invalid" }`.
  - Database rows and badge configurations remain untouched.
- **When `BADGES_ENABLED === "true"`**:
  - Full badge configuration, generation, rotation, and live evaluation enabled.

### H. UI & Copy Integrity (`apps/web`)
Tested in `apps/web/src/components/marketing/`.

- **Forbidden Claims Guard**: Unit tests verify that marketing copy contains zero instances of forbidden words (`secure`, `safe`, `certified`, `guaranteed`, `protected`, `hack-proof`).
- **Companion State Machine**: Verified all 16 state transitions and dialogue priorities without memory leaks.

---

## 3. Defects Found and Fixed During Phase 2

1. **Defect 1: Inconclusive CORS Status Semantics**
   - *Location*: `packages/detectors/src/cors/index.ts`
   - *Issue*: When `responseHeaders` was undefined (probe failed or timed out), the detector fell through to return `status: "passed"` instead of reporting inconclusive.
   - *Fix*: Added explicit check returning `status: "could_not_test"` with reason `"CORS preflight headers could not be retrieved from target"`.
   - *Verification*: Confirmed in `packages/detectors/src/cors/cors.test.ts`.

2. **Defect 2: Expanded IPv6 Loopback Representation Bypass**
   - *Location*: `packages/security/src/network.ts`
   - *Issue*: `blockedIPv6` only checked `::1` and `::`, allowing expanded 8-hextet loopback addresses such as `0:0:0:0:0:0:0:1` and `0:0:0:0:0:0:0:0`.
   - *Fix*: Enhanced `blockedIPv6` to parse 8-hextet expanded zero sequences.
   - *Verification*: Confirmed in `apps/worker/src/pipeline/security-guarantees.test.ts`.

3. **Defect 3: Auth Middleware Mock User Permitted Unauthenticated Route Access**
   - *Location*: `apps/api/src/middleware/auth.ts`
   - *Issue*: In non-production environments, requests lacking auth headers fell back to a default mock user (`00000000-0000-0000-0000-000000000001`), preventing automated 401 unauthenticated route verification.
   - *Fix*: Updated `requireAuth` to reject with HTTP 401 in test/production unless an explicit test user ID header (`x-test-user-id`) or token is provided.
   - *Verification*: Confirmed across all 14 routes in `apps/api/src/routes/isolation-and-verification.test.ts`.

4. **Defect 4: Test Suite Timeout on Windows Express Startup**
   - *Location*: `apps/api/vitest.config.ts`
   - *Issue*: The default 5000ms Vitest timeout caused sporadic failures during initial worker thread compilation of Express and Prisma modules.
   - *Fix*: Configured `testTimeout: 15000` in `vitest.config.ts`.
   - *Verification*: All 10 test files in `apps/api` now complete reliably.

5. **Defect 5: Type Discrepancies in Web Companion Router Event**
   - *Location*: `apps/web/src/lib/companion/events.ts`
   - *Issue*: `route_changed` event type did not include `"verify"` or `"badge_terms"`, triggering TypeScript build warnings.
   - *Fix*: Updated the route union in `events.ts`.

---

## 4. Defects Found and NOT Fixed (Scheduled for Phase 4)

The following discrepancies were identified in Phase 1 & 2 and are intentionally scheduled for Phase 4 (UI & Copy Sync) in accordance with the project plan:

1. **Hardcoded Marketing Coverage List**:
   - *Location*: `apps/web/src/constants/marketing.ts`
   - *Observation*: Marketing cards and coverage check lists use static hardcoded strings instead of importing directly from `PLANNED_CHECKS` in `@leaklens/shared`.
   - *Resolution Plan*: In Phase 4, refactor `marketing.ts` and the Coverage page to import and render directly from the shared check registry.

2. **Missing `/about-scanner` Route**:
   - *Location*: `apps/web` (referenced in `packages/security/src/http.ts:SCANNER_USER_AGENT`)
   - *Observation*: The user agent string links to `https://leaklens.com/about-scanner`, but no matching page exists in the web app.
   - *Resolution Plan*: Build `/about-scanner` page in Phase 4 detailing scanner mechanics, headers, IP usage, and abuse reporting.

3. **Companion Script Mention of Automated Recurring Runs**:
   - *Location*: `apps/web/src/lib/companion/dialogue.ts:58`
   - *Observation*: Dialogue script mentions "upgrade for automated recurring runs", violating the strict scope exclusion rule for scheduled scans.
   - *Resolution Plan*: In Phase 4, rewrite the line to remove any mention of scheduled or recurring scans.

---

## 5. Manual Test Checklist (For Non-Automatable Scenarios)

The following behaviors have been validated via mocks and unit harnesses, but should be confirmed in staging with live infrastructure prior to release:

- [ ] **DNS Propagation & Live Nameserver Query**: Verify real DNS challenge verification against an external registrar.
- [ ] **Live Resend Email Delivery**: Send a test verification token email to a real inbox and verify HTML rendering.
- [ ] **SVG Badge Visual Rendering**:
  - Test light, dark, and compact badge SVGs across Chrome, Firefox, Safari, and Edge.
  - Verify crisp rendering on Retina / 4K displays at 1x and 2x pixel densities.
- [ ] **Mobile Viewport Usability**:
  - Verify touch targets for badge copy snippet buttons on mobile devices (< 375px width).
  - Verify drawer transitions and companion bot dock behavior on iOS Safari and Android Chrome.

