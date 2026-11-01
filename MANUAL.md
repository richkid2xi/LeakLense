# LeakLens Operational Manual & System Architecture Guide

> **Authoritative Handbook for Developers, Security Engineers, and Site Operators**  
> *Release Version: 1.0.0 · Last Updated: November 2026*

---

## 1. System Philosophy & Operational Boundaries

LeakLens is an automated, passive security exposure scanner tailored for web applications built with modern frontend frameworks (React, Vite, Next.js) and AI application generators (Lovable, Bolt.new, Cursor, v0).

### Core Non-Negotiables
1. **Ownership Verification Required**: No scan is ever performed against unverified third-party websites. A domain or subdomain must pass cryptographic or host-level verification before a scan job can be scheduled or executed.
2. **Strictly Read-Only & Non-Destructive**: All scanner network traffic is restricted to HTTP `GET`, `HEAD`, and `OPTIONS` requests. LeakLens never performs destructive testing, never submits forms (`POST`), never modifies databases (`PUT`/`PATCH`/`DELETE`), never executes exploits, and never downloads private user files.
3. **SSRF Immunity & Isolated Sandbox**: Derived backend endpoints (Supabase, Firebase, S3, GCS) discovered in client bundles are validated against private, link-local, loopback, and cloud metadata IP ranges before any connection is initiated.
4. **Zero-Hype Terminology**: LeakLens never certifies an application, never calls a system "secure," "safe," "hack-proof," or "guaranteed," and never issues security seals. It reports solely on observed facts across a defined set of checks run on a specific date.

---

## 2. Monorepo Architecture

LeakLens is structured as a pnpm workspace with clear separation between browser-safe contracts, security primitives, exposure detectors, knowledge bases, and deployment runtimes:

```
LeakLens/
├── apps/
│   ├── api/             # Express.js REST API with Prisma ORM & PostgreSQL
│   ├── web/             # React 19 SPA with Vite, Tailwind v4, & companion system
│   └── worker/          # Asynchronous scan processor and pipeline orchestrator
├── packages/
│   ├── shared/          # Browser-safe schemas, types, badge SVG rendering, & contracts
│   ├── security/        # Network sandbox, SSRF DNS resolver, & safe HTTP client
│   ├── detectors/       # 8 passive exposure detectors & AST/chunk discovery
│   └── kb/              # Remediation advice generator & AI coding agent prompts
├── CLEANUP_PLAN.md      # Record of deprecated env vars & dependency cleanups
├── FEATURE_INVENTORY.md # Baseline feature audit and discrepancy log
├── TEST_REPORT.md       # Comprehensive multi-layer QA test matrix
└── MANUAL.md            # This operational manual
```

### Monorepo Dependency Flow
```
apps/web ------> packages/shared
apps/api ------> packages/shared, packages/security
apps/worker ---> packages/shared, packages/security, packages/detectors, packages/kb
```

---

## 3. Ownership Verification Engine

Before an application can be scanned, ownership of the target hostname must be cryptographically or administratively proven.

### Verification Methods
1. **DNS TXT Record**:
   - Host: `@` or target subdomain
   - Value: `leaklens-verification=<token>`
   - Validated via direct DNS lookup with automatic retries and TTL awareness.
2. **HTML Meta Tag**:
   - Tag: `<meta name="leaklens-verification" content="<token>" />`
   - Validated by fetching the root page and inspecting the `<head>` DOM tree.
3. **Hosted File**:
   - Path: `https://<target>/.well-known/leaklens.txt`
   - Content: `<token>`
   - Validated with strict Content-Type and exact whitespace-trimmed token equality.

### Platform Root Protection & Scoping
- Platform root domains (e.g. `vercel.app`, `pages.dev`, `netlify.app`, `lovable.app`) cannot be claimed or verified as bare hostnames.
- Users must claim their specific dedicated subdomain (e.g. `my-app.lovable.app`).
- Verification expires automatically after 30 days of inactivity, requiring re-validation.

---

## 4. Scan Pipeline Lifecycle & Queue Architecture

```
User Requests Scan
       │
       ▼
[apps/api]
   1. Validates user session & email confirmation.
   2. Confirms active, verified domain ownership.
   3. Creates Scan record in PostgreSQL (`status: queued`).
   4. Enqueues job to Redis queue.
       │
       ▼
[apps/worker]
   1. Worker dequeues job (`status: running`).
   2. Pipeline Step 1: Base Fetch (HTML, Headers, Title, Technologies).
   3. Pipeline Step 2: Deep Chunk Traversal (Follows dynamic imports, scripts, maps).
   4. Pipeline Step 3: Run 8 Passive Detectors concurrently via Registry.
   5. Pipeline Step 4: Aggregate findings & generate remediation knowledge base.
   6. Pipeline Step 5: Persist findings, compute score, update Scan (`status: completed`).
       │
       ▼
[apps/web]
   Live polling or websocket updates dashboard in real time.
```

### Concurrency & Polite Crawling Guardrails
- **Max Depth**: 3 levels of import following.
- **Max Files**: 60 chunks per scan.
- **Max Size**: 5 MB per individual file; 25 MB total scan payload.
- **Concurrency**: 4 parallel requests.
- **Derived-Target Rate Limit**: $\le 6\text{ requests/sec}$ per target host.
- **Execution Timeout**: 60 seconds hard ceiling per scan job.

---

## 5. The 8 Live Exposure Detectors

### Engine 01: Client Bundle Secret Keys
* **Implementation**: `packages/detectors/src/secrets/`
* **Target**: Inline scripts, external JavaScript chunks, and source maps.
* **Tested Key Formats**:
  - **Stripe**: Live secret keys (`sk_live_...`). Publishable keys (`pk_live_...`) are strictly allowlisted.
  - **Supabase**: `service_role` JWTs (decoded payload role check) and new secret keys (`sbs_...`). Anonymous keys (`sbp_...` and anon JWTs) are allowlisted.
  - **Paystack**: Live secret keys (`sk_live_...`, `sk_test_...`). Public keys (`pk_live_...`) are allowlisted.
  - **Flutterwave**: Live secret keys (`FLWSECK_...`). Public keys (`FLWPUBK_...`) are allowlisted.
  - **Anthropic**: Production API keys (`sk-ant-api03-...`).
  - **OpenAI**: Project keys (`sk-proj-...`) and service account keys (`sk-svcacct-...`).
  - **Gemini**: `AIza...` keys flagged **only** when used in Gemini API context. Firebase client web keys are allowlisted.
  - **Twilio**: API credentials (`SK...`) and Auth Tokens.
  - **SendGrid / Resend**: Mail API keys (`SG....`, `re_...`).
  - **Mapbox**: Secret access tokens (`sk....`). Public tokens (`pk....`) are allowlisted.
* **Safety Boundary**: Masked evidence format only (`sk_live_••••••••••••4Kp2`). Raw secrets are never saved or displayed.

### Engine 02: Open Database Tables (Row-Level Security)
* **Implementation**: `packages/detectors/src/baas/supabase.ts`
* **Target**: Discovered Supabase PostgREST endpoints (`/rest/v1/<table_name>?limit=1`).
* **Method**: Sends anonymous `GET` requests with public anon key to identified table names.
* **Exposure Criteria**: HTTP 200 containing data records indicates Row-Level Security (RLS) is not enabled or permits anonymous reads.
* **Safety Boundary**: Extracts table schema column names only (`id`, `created_at`, `email`). Data row values are immediately discarded.

### Engine 03: Public Cloud Storage Bucket Listings
* **Implementation**: `packages/detectors/src/baas/storage.ts`
* **Target**: AWS S3 (`*.s3.amazonaws.com`), Google Cloud Storage (`storage.googleapis.com`), and Supabase Storage (`/storage/v1/s3/<bucket>`).
* **Method**: Anonymous `GET` request to inspect XML/JSON bucket root listing.
* **Exposure Criteria**: HTTP 200 with XML `<ListBucketResult>` containing public object keys.
* **Safety Boundary**: Extracts at most 1 sample object key name (`uploads/•••••/export.csv`) to prove exposure. Never downloads or reads the file contents.

### Engine 04: Firebase Realtime Database Rules
* **Implementation**: `packages/detectors/src/baas/firebase.ts`
* **Target**: Discovered Firebase instances (`https://<project>.firebaseio.com/.json?shallow=true`).
* **Method**: Checks if open read rules (`".read": true`) allow anonymous JSON access.
* **Safety Boundary**: Probes using shallow query parameter. Extracts top-level key names only; raw values are purged.

### Engine 05: Sensitive Files & Metadata
* **Implementation**: `packages/detectors/src/sensitiveFiles/`
* **Target**: Paths such as `/.env`, `/.git/HEAD`, `/.npmrc`, `/.id_rsa`, `/.DS_Store`.
* **Validation**: Distinguishes true leaks from SPA soft-404 fallbacks by verifying structural signatures (e.g. `ref: refs/heads/` for Git, `KEY=VALUE` for `.env`).

### Engine 06: Public JavaScript Source Maps
* **Implementation**: `packages/detectors/src/sensitiveFiles/sourceMaps.ts`
* **Target**: Resolved `sourceMappingURL` comments and unminified `.js.map` endpoints.
* **Exposure Criteria**: Public source map containing full original unminified TypeScript/JSX sources, proprietary logic, or developer comments.

### Engine 07: Deep Chunk Discovery
* **Implementation**: `packages/detectors/src/discovery/chunks.ts`
* **Target**: Dynamic `import("...")` statements, Vite `__vite__mapDeps`, Webpack chunk manifests, and Next.js static manifests.
* **Boundary**: Crawls same-host assets only. Third-party hosts (CDNs, analytics) are recorded as "not scanned: third-party host."

### Engine 08: Wildcard Permissive CORS
* **Implementation**: `packages/detectors/src/cors/`
* **Target**: API routes and static asset endpoints.
* **Exposure Criteria**: Server reflects arbitrary origins (`Access-Control-Allow-Origin: *` or dynamically mirrors request origin) while simultaneously setting `Access-Control-Allow-Credentials: true`.

---

## 6. Opt-In Badges & Live Verification System

### Badge Image Specifications
* **Endpoint**: `GET /badge/:publicId.svg?style={light|dark|compact}`
* **Headers Delivered**:
  ```http
  Content-Type: image/svg+xml; charset=utf-8
  Cache-Control: public, max-age=300, s-maxage=300, stale-while-revalidate=60
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'
  ```
  *(Strictly zero `Set-Cookie` headers).*

### Badge Visual States
1. **Active Clean** (`clean_when_true`): Displays *"No issues found"* only when the most recent completed scan within 30 days detected zero vulnerabilities.
2. **Active Neutral** (`neutral`): Displays *"Scanned by LeakLens · [Date]"*. Scan findings remain private.
3. **Expired**: Displays *"Scan expired"*. Automatically triggers if 30 days elapse without a completed rescan.
4. **Invalid**: Displays *"Badge not valid"*. Emitted when a badge ID is disabled, rotated, or unverified.

### Real-Time Verification Modal & Mechanics
- Accessible via the **Verify a badge** button across the marketing view, footer, and badge showcase.
- Features a debounced (280ms) real-time query handler:
  - Entering a domain, URL, or badge ID immediately queries `GET /api/public/badges/lookup`.
  - Typing `demo` instantly triggers the sample verification preview.
- Displays live SVG preview, last scanned date, verification scope, and honest explanatory notes without page navigation.
- **Authoritative Internal Lookup vs. External Scraping**:
  - **Does a site owner need to embed the badge on their site for verification to work? No.**
  - Verification queries the LeakLens database directly (`prisma.domain` & `prisma.badge`). It checks verified ownership and latest scan timestamps.
  - LeakLens **never crawls, visits, or scrapes the user's live website** during verification lookup. This completely prevents SSRF vulnerabilities, eliminates crawler latency/timeouts, works even when sites have strict Content Security Policies that block third-party images, and allows clients/auditors to verify any site simply by entering its domain.

### Dashboard One-Click Embed Copy & Configuration Panel
- In the verified apps table (`apps/web`), clicking the **Badge** button:
  1. Copies the HTML embed snippet directly to clipboard.
  2. Fires a toast notification:
     > *"Badge embed link copied to clipboard! Your badge dynamically reflects the results of your most recent scan."*
  3. Opens the `BadgePanel` configuration drawer with an instant client-side SVG preview (`generateBadgeSvg`), style selector (Light, Dark, Compact), display mode toggle, and renewal trigger. If backend connectivity is interrupted, the panel falls back gracefully and never hangs indefinitely.

---

## 7. Security Sandbox & SSRF Protection

All network interactions initiated by the worker engine run through `packages/security/src/network.ts`:

```typescript
// Strict SSRF IP Blocklist Rules
const BLOCKED_RANGES = [
  '0.0.0.0/8',         // Current network
  '10.0.0.0/8',        // Private network RFC 1918
  '100.64.0.0/10',     // Carrier-grade NAT
  '127.0.0.0/8',       // Loopback
  '169.254.0.0/16',    // Link-local / Cloud Metadata (AWS/GCP/Azure)
  '172.16.0.0/12',     // Private network RFC 1918
  '192.168.0.0/16',    // Private network RFC 1918
  '::1/128',           // IPv6 Loopback
  'fc00::/7',          // IPv6 Unique Local Address (ULA)
  'fe80::/10',         // IPv6 Link-local
  '::ffff:0:0/96',     // IPv4-mapped IPv6 ranges
];
```

### Network Guarantees
- **DNS Pinning**: IP address resolved prior to request issuance; target socket pinned to verified public IP to prevent DNS rebinding.
- **Port Allowlist**: Outbound requests restricted strictly to ports `80` (HTTP) and `443` (HTTPS).
- **Redirect Limits**: Maximum 5 hops; each redirect hop re-evaluates the SSRF filter before connecting.
- **Production-Inert Harness**: Automated tests operate against an in-memory loopback harness guarded by a production-inert check that throws if instantiated outside `NODE_ENV=test`.

---

## 8. Modal & Navigation System

All secondary legal, verification, and transparency documents open cleanly as modals over the core interface rather than redirecting to unstyled blank pages:

| Modal Trigger | Component | Scope & Content |
| :--- | :--- | :--- |
| **Verify a badge** | `BadgeVerifyModal.tsx` | Real-time domain and badge lookup, SVG preview, scan dates, and scope notes. |
| **Badge terms** | `LegalModal.tsx` (`badge_terms`) | 4 rules of badge display: 30-day expiry, no certification claims, revocation, owner liability. |
| **Scanner info** | `LegalModal.tsx` (`scanner_info`) | User-Agent disclosure (`LeakLens-Scanner/1.0`), read-only boundaries, rate limits, abuse contact. |
| **Security & disclosure** | `LegalModal.tsx` (`disclosure`) | Vulnerability reporting program, PGP keys, safe harbor policy, response SLAs. |
| **Terms of Service** | `LegalModal.tsx` (`terms`) | Permitted use, authorization requirement, liability boundaries, service level disclaimer. |
| **Privacy Policy** | `LegalModal.tsx` (`privacy`) | Minimal telemetry, no cookie tracking for badge visitors, zero data retention of scanned secrets. |

---

## 9. Developer & Operator Runbook

### Prerequisites
- Node.js $\ge 20.10.0$ (LTS recommended)
- pnpm $\ge 9.0.0$
- PostgreSQL 15+ (with Prisma migration access)
- Redis 6+ (for BullMQ job processing)

### Essential Commands
```bash
# Install dependencies across all packages
pnpm install

# Run static typechecking across all 7 projects
pnpm run typecheck

# Execute ESLint across entire monorepo
pnpm run lint

# Run all 310 automated tests (unit, integration, e2e, security)
pnpm test

# Build production artifacts (web bundle, worker, API)
pnpm run build

# Start local development servers
pnpm run dev
```

### Environment Configuration Checklist

#### Root / API (`apps/api/.env`)
- `PORT`: API server port (default `3000`).
- `DATABASE_URL`: PostgreSQL connection string.
- `REDIS_URL`: Redis connection string for worker queues.
- `SUPABASE_URL`: Supabase project URL for authentication.
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key (kept on server only).
- `ALLOWED_ORIGINS`: CORS allowlist (e.g. `http://localhost:5173,https://leaklens.com`).

#### Worker (`apps/worker/.env`)
- `REDIS_URL`: Redis connection string.
- `DATABASE_URL`: PostgreSQL connection string.
- `SCANNER_USER_AGENT`: `LeakLens-Scanner/1.0 (+https://leaklens.com/about-scanner)`

#### Web Frontend (`apps/web/.env`)
- `VITE_API_URL`: Backend API base URL.
- `VITE_SUPABASE_URL`: Supabase URL for client authentication.
- `VITE_SUPABASE_ANON_KEY`: Public anonymous Supabase key.
- `VITE_BADGES_ENABLED`: `true` to display the badge showcase section on the landing page.

---

## 10. Honest Marketing & Tone Enforcement

All user-facing copy, badge verifications, marketing pages, and companion dialogues are validated by automated linters (`apps/web/src/claims-lint.test.ts` and `companion.test.ts`).

### Banned Words (Zero Tolerance)
The following words must **never** appear in product descriptions, badges, embed instructions, or AI companion copy:
- `secure` / `safety guaranteed`
- `safe` (when referring to an application's security posture)
- `protected` / `hack-proof` / `unhackable`
- `certified` / `verified secure`
- `100%` / `complete coverage`

### Permitted Phrasing
- *"Scanned by LeakLens on [Date]"*
- *"No issues found in the checks we ran"*
- *"Scan expired"*
- *"Passive exposure detection"*
- *"Read-only inspection of public assets"*

---

## 11. Git Branching & Synchronization

All release branches are maintained in complete synchronization with `master`:

| Branch Name | Role | Tracking Target |
| :--- | :--- | :--- |
| `master` | Production release trunk | `origin/master` |
| `chore/qa-cleanup-ui-sync` | Final QA and UI sync branch | `origin/chore/qa-cleanup-ui-sync` |
| `feat/badges` | Opt-in badge and verifier system | `origin/feat/badges` |
| `feat/engine-baas-probes` | Supabase, Firebase, and Storage probes | `origin/feat/engine-baas-probes` |
| `feat/engine-deep-bundle` | Deep chunk following and secret formats | `origin/feat/engine-deep-bundle` |
| `fix/responsive-shell` | Viewport responsive fixes and layout | `origin/fix/responsive-shell` |
| `fix/scan-results-and-dashboard` | Instant scan execution and drawer loaders | `origin/fix/scan-results-and-dashboard` |
| `docs/readme-accuracy` | Verifiable documentation and honest copy | `origin/docs/readme-accuracy` |

