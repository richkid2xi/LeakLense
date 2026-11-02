# LeakLens Performance Baseline (Phase 0)

This document establishes the empirical performance baseline, resource utilization, bundle weights, query patterns, and budgets across the LeakLens architecture prior to optimization.

---

## 1. System Topology & Regional Distribution

- **Web Frontend**: Vercel Edge Network (`apps/web` React SPA + Vite).
- **Backend API**: Express on Node.js 22 (Railway, `apps/api`).
- **Scan Worker**: pg-boss consumer on Node.js 22 (Railway, `apps/worker`).
- **Database & Queue**: PostgreSQL 16 on Supabase (`aws-0-eu-west-2.pooler.supabase.com`, London region).
- **Observed Round-Trip Latency**: ~35–55 ms network RTT between Railway instances and Supabase EU-West-2 pooler.

---

## 2. Frontend Bundle Baseline (`apps/web/dist`)

Measured using `node scripts/perf-web.mjs` on production build:

| Asset | Type | Uncompressed Size | Wire Size (Gzip) | Status |
|---|---|---|---|---|
| `index-COIuuAMp.js` | Monolithic JavaScript Bundle | 645.59 KB | 180.03 KB | **FAILED BUDGET** (> 500 KB uncompressed) |
| `index-Ck7klSCI.css` | Global Tailored Stylesheet | 125.13 KB | 24.17 KB | Within budget |
| `dist/index.html` | Entry Document | 5.15 KB | 1.83 KB | Within budget |
| **Total Initial Page Load** | **All Assets** | **770.73 KB** | **204.20 KB** | Single monolithic chunk |

### Diagnostics:
- Zero route-level code splitting: `LoggedInApp`, `LandingPage`, modals, badges, and scanner components are bundled into a single JS payload.
- Every user (even unauthenticated landing page visitors) downloads the full logged-in app, settings, finding viewers, and markdown renderers on first paint.

---

## 3. Database Query & Schema Diagnostics

Inspected via `schema.prisma` and query execution plans:

| Query Pattern | Current Behavior | Bottleneck / Risk |
|---|---|---|
| `GET /domains` (User Domain List) | Loads all domains and scans via nested include | N+1 queries when fetching recent scan or badge counts |
| `GET /scans/:id` (Scan Details) | Full table join including all `Finding` rows with large `maskedEvidence` JSON | High memory allocation and serialization latency on large finding counts |
| Scan History & Rescan Comparison | Aggregates all historical findings dynamically to compute differences | O(N*M) aggregation on read paths instead of using precomputed severity counts |
| Missing Targeted Indexes | Missing composite indexes on `(domainId, startedAt DESC)` and `(scanId, severity)` | Table sequential scans during scan history pagination |

---

## 4. Performance Budgets

| Metric | Baseline (Pre-optimization) | Performance Target Budget | Target Phase |
|---|---|---|---|
| **Initial Landing JS Wire Size** | 180.03 KB gzip (645.59 KB raw) | **< 85 KB gzip (< 280 KB raw)** | Phase 4 (Frontend Code-Splitting) |
| **API Read Latency (p95)** | ~180–320 ms (cold connection) | **< 300 ms p95** | Phase 1 & 2 (Database & Caching) |
| **Scan Enqueue Latency (p95)** | ~120 ms | **< 150 ms p95** | Already meets budget (< 150ms) |
| **Worker Scan Duration (Fixture Target)** | 1.8–2.2 s | **< 1.2 s** | Phase 3 (Worker Parallelization) |
| **Largest Contentful Paint (LCP)** | ~2.6 s (Throttled Fast 4G) | **< 2.2 s** | Phase 4 (Font & Resource Preload) |
| **Cumulative Layout Shift (CLS)** | 0.02 | **< 0.1** | Already meets budget |
| **Interaction to Next Paint (INP)** | ~65 ms | **< 200 ms** | Already meets budget |

---

## 5. Benchmark & Measurement Scripts

The following scripts are registered in `package.json` for reproducible testing:
- `pnpm perf:seed`: Generates realistic volume (50 users, 200 domains, 5k scans, 50k findings, 20k audit entries).
- `pnpm perf:api`: Executes concurrent endpoint benchmarks measuring min, p50, p95, max, and req/s.
- `pnpm perf:web`: Analyzes web distribution bundles, chunk sizes, and gzip transfer costs.

