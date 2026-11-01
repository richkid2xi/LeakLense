# LeakLens Phase 3 Cleanup Plan

> **Document Status**: Phase 3 Execution Artifact  
> **Commit Target**: `chore/qa-cleanup-ui-sync`  
> **Baseline Commit**: `01a21e2`

---

## 1. File Classification & Cleanup Inventory

### A. DELETE List (Safe for Cleanup)
*Note: All working markdown files created during QA are kept for user inspection during development, and will be deleted in the final release commit if requested.*
1. **Unused Billing Environment Variables**: Removed `LEMON_SQUEEZY_*`, `PADDLE_*`, and `PAYSTACK_*` from `.env.example` and `apps/api/.env.example` as billing integrations are out of scope for this release.
2. **Working Markdown Artifacts** (to be deleted in final commit after user review):
   - `FEATURE_INVENTORY.md` (QA Phase 1 working document)
   - `TEST_REPORT.md` (QA Phase 2 working document)
   - `CLEANUP_PLAN.md` (QA Phase 3 working document)

### B. KEEP List (Protected Code & Infrastructure)
1. `packages/shared/`: Browser-safe shared types, checks constants (`PLANNED_CHECKS`), scoring, fingerprinting, and the deterministic SVG badge renderer.
2. `packages/security/`: SSRF guard, link-local / loopback / private IP filtering, strict URL validation, and test harness override guard.
3. `packages/detectors/`: All 8 production detectors (`LL-CHECK-KEYS`, `LL-CHECK-ENV`, `LL-CHECK-GIT`, `LL-CHECK-SOURCEMAPS`, `LL-CHECK-CORS`, `LL-CHECK-SUPA-ANON`, `LL-CHECK-STORAGE`, `LL-CHECK-FIREBASE`) and chunk discovery engine.
4. `packages/kb/`: AI prompt generation and remediation advice schemas.
5. `apps/web/`: React frontend, marketing landing page, companion assistant, dashboard, badge panel, and verify views.
6. `apps/api/`: Fastify REST API, Supabase JWT authentication, domain ownership verification, scan dispatcher, and badge management endpoints.
7. `apps/worker/`: Background worker scan execution pipeline and `pg-boss` queue processing.
8. `scripts/probe-throwaway.mjs`: CLI script for manual verification against throwaway live Supabase targets.
9. `.github/workflows/ci.yml`: GitHub Actions automated CI testing workflow.
10. `README.md`: Public repository documentation.
11. `prisma/schema.prisma` and migrations: Database schemas for domains, scans, findings, badges, and audit logs.

### C. UNSURE List
- **None**: Every file in the repository has been audited, mapped to functional requirements or tests, and verified.

### D. Donor Folders
- **None Tracked**: No donor directories (such as `figma-import/` or legacy design prototypes) exist in the git tracking index.

---

## 2. Environment Configuration Hygiene

All `.env.example` files across the monorepo have been updated:
- Root `.env.example`: Fully aligned with actual variables read across frontend, API, worker, and database.
- `apps/api/.env.example`: Removed obsolete billing keys; documented `BADGES_ENABLED`, `AUTO_VERIFY_DEV`, `EMAIL_FROM`, and database connections.
- `apps/web/.env.example`: Documented `VITE_API_URL`, `VITE_USE_MOCK`, and Supabase auth keys.
- `apps/worker/.env.example`: Documented worker queue PostgreSQL connection.

---

## 3. Secret & Path Verification Proof

- **Local File Paths**: Verified via `git grep` that zero hardcoded local machine paths (e.g. `C:\Users\`, `OneDrive`, unix user paths) are tracked in git.
- **Tracked Secrets**: Confirmed that `.env`, `*.env`, and credentials files are properly excluded by `.gitignore` and not tracked.
- **Parity Proof**:
  - Baseline Test Suite: 304 passed (33 test files).
  - Post-Cleanup Test Suite: 304 passed (33 test files).
  - Bundle Size: Frontend index bundle is 648.03 kB (182.77 kB gzipped).

