# LeakLens Operational Manual & System Architecture Guide

> **Authoritative Handbook for Developers, Security Engineers, and Site Operators**  
> *Release Version: 1.0.0 · Last Updated: November 2026*

---

## 1. System Philosophy & Operational Boundaries

LeakLens is an automated, passive exposure scanner tailored for web applications built with modern frontend frameworks (React, Vite, Next.js) and AI application generators (Lovable, Bolt.new, Cursor, v0).

### Core Non-Negotiables
1. **Ownership Verification Required**: No scan is ever performed against unverified third-party websites. A domain or subdomain must pass cryptographic or host-level verification before a scan job can be queued or executed.
2. **Strictly Read-Only & Non-Destructive**: All scanner network traffic is restricted to read-only HTTP `GET`, `OPTIONS`, and passive read `POST` requests. LeakLens never performs destructive testing, never submits forms, never modifies databases (`PUT`/`PATCH`/`DELETE`), never executes exploits, and never downloads private user files.
3. **SSRF Immunity & Isolated Sandbox**: Derived backend endpoints (Supabase, Firebase, S3, GCS) discovered in client bundles are validated against private, link-local, loopback, and cloud metadata IP ranges before any connection is initiated.
4. **Zero Certainty Claims**: LeakLens never certifies an application, never calls a system "secure," "safe," "hack-proof," or "guaranteed," and never issues security seals. It reports solely on observed facts across a defined set of checks run on a specific date.

---

## 2. Monorepo Architecture

LeakLens is structured as a pnpm workspace with clear separation between browser-safe contracts, security primitives, exposure detectors, knowledge bases, and deployment runtimes:

```
LeakLens/
├── apps/
│   ├── api/             # Express.js REST API with Prisma ORM & PostgreSQL
│   ├── web/             # React 19 SPA with Vite, Tailwind v4, & companion system
│   └── worker/          # Asynchronous scan processor and pg-boss worker
├── packages/
│   ├── shared/          # Browser-safe schemas, types, badge SVG rendering, & contracts
│   ├── security/        # Network sandbox, SSRF DNS resolver, & safe HTTP client
│   ├── detectors/       # 8 passive exposure detectors & AST/chunk discovery
│   └── kb/              # Remediation advice generator & AI coding agent prompts
├── docs/
│   └── manual.md        # This operational manual
├── CLEANUP_PLAN.md      # Record of deprecated env vars & dependency cleanups
├── FEATURE_INVENTORY.md # Baseline feature audit and discrepancy log
├── TEST_REPORT.md       # Comprehensive multi-layer QA test matrix
└── README.md            # Product overview and onboarding guide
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

### Canonical Verification Constants (`packages/shared/src/verification.ts`)
| Parameter | Constant | Value |
| :--- | :--- | :--- |
| **DNS TXT Host** | `VERIFICATION_DNS_SUBDOMAIN` | `_leaklens` |
| **DNS TXT Value Prefix** | `VERIFICATION_DNS_PREFIX` | `leaklens-verification=` |
| **HTML Meta Tag Name** | `VERIFICATION_META_NAME` | `leaklens-verification` |
| **Hosted File Path** | `VERIFICATION_FILE_PATH` | `/.well-known/leaklens.txt` |
| **Hosted File Prefix** | `VERIFICATION_FILE_PREFIX` | `leaklens-verification=` |
| **Domain Expiry Window** | `VERIFICATION_EXPIRY_DAYS` | `30` days |
| **Challenge Timeout** | `VERIFICATION_CHALLENGE_HOURS` | `24` hours |

### Verification Methods
1. **DNS TXT Record**:
   - Host: `_leaklens` (or `_leaklens.<domain>`)
   - Record Type: `TXT`
   - Value: `leaklens-verification=<token>`
   - Validated via direct DNS lookup with automatic retries and TTL awareness.
2. **HTML Meta Tag**:
   - Tag: `<meta name="leaklens-verification" content="<token>" />`
   - Validated by fetching the root page and inspecting the `<head>` DOM tree.
3. **Hosted File**:
   - Path: `https://<target>/.well-known/leaklens.txt`
   - Content: `leaklens-verification=<token>`
   - Validated with strict Content-Type and exact whitespace-trimmed token equality.

### Platform Root Protection & Scoping
- Platform root domains (e.g. `vercel.app`, `pages.dev`, `netlify.app`, `lovable.app`) cannot be claimed or verified as bare hostnames.
- Users must claim their specific dedicated subdomain (e.g. `my-app.lovable.app`).
- Verification expires automatically after 30 days of inactivity, requiring re-validation. Running a scan renews the verified domain status for another 30 days.

---

## 4. Scan Pipeline Lifecycle & Queue Architecture

The scanning pipeline uses **PostgreSQL and pg-boss** (`DATABASE_URL`) for persistent background job queuing. Neither Redis nor BullMQ are used.

```
User Requests Scan
       │
       ▼
[apps/api]
   1. Validates user session & email confirmation.
   2. Confirms active, verified domain ownership.
   3. Creates Scan record in PostgreSQL (`status: queued`).
   4. Enqueues job via pg-boss on PostgreSQL.
       │
       ▼
[apps/worker]
   1. Worker dequeues job (`status: running`).
   2. Pipeline Step 1: Base Fetch (HTML, Headers, Title, Technologies).
   3. Pipeline Step 2: Deep Chunk Traversal (Follows dynamic imports, scripts, maps).
   4. Pipeline Step 3: Run 8 Passive Detectors concurrently via Registry.
   5. Pipeline Step 4: Aggregate findings & generate remediation knowledge base.
   6. Pipeline Step 5: Compute score, generate SHA-256 fingerprints, update Scan (`status: completed`).
       │
       ▼
[apps/web]
   Polling or dashboard reload updates results in real time.
```

### Concurrency & Crawling Limits
- **Max Depth**: 3 levels of import following.
- **Max Files**: 60 chunks per scan.
- **Max Size**: 5 MB per individual file; 25 MB total scan payload.
- **Concurrency**: 4 parallel requests.
- **Derived-Target Rate Limit**: $\le 6\text{ requests/sec}$ per target host.
- **Execution Timeout**: 60 seconds hard ceiling per scan job.

---

## 5. HTTP Methods Sent by Scanner

LeakLens sends only a minimal, non-destructive set of HTTP methods. The table below lists every method, its destination, and the reason:

| Method | Target Host | Purpose |
| :--- | :--- | :--- |
| `GET` | Verified target domain | Retrieve HTML, JavaScript bundles, manifests, source maps, and check sensitive file paths (`/.env`, `/.git/HEAD`). |
| `GET` | Derived Supabase PostgREST | Query discovered table `/rest/v1/<table_name>?select=*&limit=1` with anon key to check Row-Level Security. |
| `GET` | Derived Firebase RTDB | Probe `https://<project>.firebaseio.com/.json?shallow=true` to test open read rules. |
| `GET` | Derived Cloud Storage | Inspect XML/JSON bucket root listing (`*.s3.amazonaws.com`, `storage.googleapis.com`, Supabase Storage). |
| `OPTIONS` | Verified target domain | Send CORS preflight request with `Origin: https://evil.example.com` to test for wildcard/reflected CORS with credentials. |
| `POST` | Derived Supabase RPC | Send empty JSON payload `{}` to `/rest/v1/rpc/<func_name>` to test unauthenticated procedure execution. |
| `POST` | Derived Supabase Storage | Send empty search prefix to `/storage/v1/object/list/<bucket>` to test public object enumeration. |

*No `PUT`, `DELETE`, `PATCH`, `CONNECT`, or `TRACE` methods are ever sent.*

---

## 6. The 8 Live Exposure Detectors

### Engine 01: Client Bundle Secret Keys
* **Implementation**: `packages/detectors/src/secrets/`
* **Target**: Inline scripts, external JavaScript chunks, and source maps.
* **Tested Key Formats**:
  - **Supabase**: `service_role` JWTs (decoded payload check), new secret keys (`sb_secret_...` and `sbs_...`). Public anon keys (`sb_publishable_...`, `sbp_...`, and anon JWTs) are allowlisted.
  - **Paystack**: Live secret keys (`sk_live_[0-9a-fA-F]{40}`, `sk_test_[0-9a-fA-F]{40}`). Public keys (`pk_live_...`, `pk_test_...`) are allowlisted.
  - **Flutterwave**: Live secret keys (`FLWSECK-[0-9a-fA-F]{32}-X` and `FLWSECK_TEST-...`). Public keys (`FLWPUBK-...`) are allowlisted.
  - **Stripe**: Live secret keys (`sk_live_[A-Za-z0-9]{24,}`). Public keys (`pk_live_...`) are allowlisted.
  - **Anthropic**: Production API keys (`sk-ant-api03-...`, `sk-ant-admin01-...`, `sk-ant-usr-...`, `sk-ant-oat01-...`).
  - **OpenAI**: Project keys (`sk-proj-...`), service account keys (`sk-svcacct-...`), admin keys (`sk-admin-...`), and legacy `sk-...`.
  - **Gemini**: `AIzaSy...` keys flagged **only** when used in Gemini API context. Firebase client web keys are allowlisted.
  - **Twilio**: API credentials (`SK...` 34 chars), Account SIDs (`AC...` with context), and auth tokens (32 hex with context).
  - **SendGrid / Resend**: Mail API keys (`SG.<22 chars>.<40-64 chars>`, `re_[a-zA-Z0-9_]{24,}`).
  - **Mapbox**: Secret access tokens (`sk.[a-zA-Z0-9._-]{20,}`). Public tokens (`pk....`) are allowlisted.
  - **GitHub**: Personal access tokens (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`).
  - **npm / Hugging Face / Replicate**: Access tokens (`npm_...`, `hf_...`, `r8_...`).
  - **AWS**: Access key IDs (`AKIA...`, `ASIA...`).
  - **Database URLs**: Embedded credentials in `postgres://`, `mysql://`, `mongodb://`, `redis://` (filtered against placeholders).
  - **Private Keys**: Cryptographic private keys (`-----BEGIN PRIVATE KEY-----`).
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
* **Safety Boundary**: Extracts at most 1 sample object key name (`uploads/•••••/export.csv`) to prove exposure. Never downloads or reads file contents.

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

## 7. Scoring System

LeakLens computes an exposure score between **0** and **100** for every completed scan (`packages/shared/src/scoring.ts`):

$$\text{Score} = \max\left(0, 100 - \sum \text{Penalties}\right)$$

### Severity Penalties
| Severity | Deduction per Finding | Definition |
| :--- | :--- | :--- |
| **Critical** | **-40 points** | Direct access to backend databases (RLS bypass), administrative secrets (service_role, AWS keys), or private crypto keys. |
| **High** | **-20 points** | Exposed production API keys with spending capability, readable cloud storage buckets, or public Git repositories. |
| **Medium** | **-10 points** | Permissive wildcard CORS with credentials, sensitive configuration files without credentials. |
| **Low** | **-5 points** | Public source maps containing frontend TypeScript/JSX sources. |

- An application with 0 findings receives a score of **100**.
- The score cannot drop below **0**.
- Scores are strictly technical assessments of observed exposures, not safety guarantees.

---

## 8. Fingerprints & Rescan Comparison

To track whether findings have been resolved between successive scans, LeakLens generates SHA-256 fingerprints (`packages/shared/src/fingerprint.ts`):

$$\text{Fingerprint} = \text{SHA-256}\left(\text{type} + \text{targetUrl} + \text{normalizedKeyOrPath}\right)$$

### Diffing States (`packages/shared/src/comparison.ts`)
When comparing a scan to a prior scan on the same domain:
1. **New Finding**: A fingerprint present in the current scan that did not exist in the prior scan.
2. **Fixed Finding**: A fingerprint that was open in the prior scan but is absent in the current scan.
3. **Unchanged Finding**: A fingerprint present in both scans.

---

## 9. Security Sandbox & SSRF Protection

All outbound network requests pass through `packages/security/src/network.ts`:

### Exhaustive IP Blocklist
| Category | CIDR / Range | Reason |
| :--- | :--- | :--- |
| **Current Network** | `0.0.0.0/8` | Broadcast / current network RFC 1122 |
| **Loopback** | `127.0.0.0/8`, `::1/128`, `::/128` | Host internal loopback |
| **Private Networks** | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` | RFC 1918 internal networks |
| **Carrier-Grade NAT** | `100.64.0.0/10` | Shared address space RFC 6598 |
| **Link-Local & Metadata** | `169.254.0.0/16`, `fe80::/10` | AWS, GCP, Azure, and local metadata endpoints |
| **Unique Local (ULA)** | `fc00::/7` | IPv6 private addresses RFC 4193 |
| **Multicast & Reserved** | `224.0.0.0/4`, `240.0.0.0/4`, `ff00::/8` | Multicast groups & reserved addresses |
| **NAT64 Prefix** | `64:ff9b::/96` | IPv4/IPv6 translation range RFC 6052 |
| **6to4 Relays** | `2002::/16` | 6to4 encapsulation RFC 3056 |
| **Teredo Tunneling** | `2001:0000::/32` | Teredo encapsulation RFC 4380 |
| **Documentation & Test** | `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32` | Non-routable documentation ranges |
| **Benchmarking** | `198.18.0.0/15`, `2001:2::/48` | Benchmark testing RFC 2544 |
| **IPv4-Mapped / Compatible**| `::ffff:0:0/96`, `::/96` | Encapsulated IPv4 addresses targeting private networks |

### Network Guarantees
- **DNS Pinning**: IP address resolved prior to request issuance; target socket pinned to verified public IP to prevent DNS rebinding.
- **Port Allowlist**: Outbound requests restricted strictly to ports `80` (HTTP) and `443` (HTTPS).
- **Redirect Limits**: Maximum 5 hops; each redirect hop re-evaluates the SSRF filter before connecting.
- **Test Harness Override**: Requires BOTH `NODE_ENV === "test"` and `LEAKLENS_TEST_ALLOW_LOCAL_HARNESS === "true"`. It throws and cannot be enabled in production builds.

---

## 10. Opt-In Badges & Live Verification System

### Badge Image Endpoint
* **Endpoint**: `GET /badge/:publicId.svg?style={light|dark|compact}`
* **Headers Delivered**:
  ```http
  Content-Type: image/svg+xml; charset=utf-8
  Cross-Origin-Resource-Policy: cross-origin
  X-Robots-Tag: noindex
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'
  Cache-Control: public, max-age=300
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
  - Rate limit: 30 requests per minute per IP.
- **Authoritative Internal Lookup vs. External Scraping**:
  - Verification queries the LeakLens database directly (`prisma.domain` & `prisma.badge`).
  - **A site owner does NOT need to embed the badge on their site for verification to show.**
  - LeakLens **never crawls, visits, or scrapes the user's live website** during verification lookup. This completely prevents SSRF vulnerabilities, eliminates crawler latency, works even when sites have strict Content Security Policies that block external images, and allows anyone to verify any site simply by entering its domain.

### Dashboard One-Click Embed Copy & Configuration Panel
- In the verified apps table (`apps/web`), clicking the **Badge** button:
  1. Copies the HTML embed snippet directly to clipboard.
  2. Displays a toast notification:
     > *"Badge embed link copied to clipboard! Your badge dynamically reflects the results of your most recent scan."*
  3. Opens the `BadgePanel` configuration drawer with an instant client-side SVG preview (`generateBadgeSvg`), style selector (Light, Dark, Compact), display mode toggle, and renewal trigger.

---

## 11. Rate Limits & Audit Logging

### Rate Limits
- **Public Badge Image**: 300 requests per minute per IP.
- **Public Verification Lookup**: 30 requests per minute per IP.
- **Scanner Traffic to Derived Hosts**: Maximum 6 requests per second per host.
- **Scan Creation**: 5 concurrent scans per account; rate-limited rescan intervals.

### Structured Audit Log (`prisma.auditLog`)
All sensitive management events are recorded with user ID, action, hostname, timestamp, and metadata:
- `domain.verify`: Domain ownership successfully proven.
- `domain.delete`: Domain removed from workspace.
- `badge.enable`: Badge opt-in activated.
- `badge.disable`: Badge turned off.
- `badge.rotate`: Public ID rotated (revoking prior embeds).
- `badge.update_style` / `badge.update_display`: Badge visual preferences modified.

---

## 12. The AI Companion

LeakLens includes an intelligent context-aware companion on the marketing and onboarding pages:
- **Zero Hallucination / Claim Linting**: All companion dialogue strings are tested by automated linters to prevent certainty claims.
- **Route Synchronization**: Listens to client route changes (`companionEvents.emit("route_changed")`) to offer relevant, step-specific guidance.
- **Non-Blocking Architecture**: Runs entirely client-side without interfering with scan operations or user interactions.

---

## 13. Public Real Routes & Security.txt

LeakLens provides clean, real routes that render dedicated modal or page content:
- `/about-scanner`: User-Agent information, scanner IP ranges, read-only principles, and opt-out instructions.
- `/terms`: Terms of service, acceptable use, and scanning ownership requirement.
- `/privacy`: Minimal telemetry, no cookie tracking on public badge requests, zero storage of raw customer secrets.
- `/security`: Vulnerability disclosure policy, response SLAs, and safe harbor guidelines.
- `/badge-terms`: The 4 rules governing badge display and usage.
- `/verify/:id`: Public verification view with `noindex` and `Referrer-Policy: no-referrer`.
- `/.well-known/security.txt`: RFC 9116 security contact information with expiry and policy links.

---

## 14. What LeakLens Does Not Check

To maintain transparency and avoid overpromising, LeakLens explicitly defines what it **does not** test:
- **Authenticated Portals & Logic**: Does not log into private accounts, bypass authentication, or test authenticated business logic.
- **Active Exploitation**: Does not inject SQL payloads, execute XSS attacks, or manipulate server state.
- **Private Networks / VPNs**: Does not scan internal IP ranges or assets behind corporate firewalls.
- **Denial of Service**: Does not perform load testing, stress testing, or volume flood attacks.
- **Full Penetration Testing**: LeakLens is a passive exposure check, not a comprehensive manual penetration test or certification audit.

---

## 15. Product Roadmap (Planned Features)

The following capabilities are **not** present in this release and are clearly labelled as **Planned**:
- **Scheduled & Recurring Scans**: Automated daily/weekly rescanning is planned for a future release.
- **Alert Channels & Webhooks**: Native Slack, Discord, and email webhook notifications for scan completions.
- **Subdomain Takeover Detection**: Identifying dangling CNAME and DNS alias records.
- **Zone-Level DNS & Email Hygiene**: Automated checks for SPF, DKIM, DMARC, and CAA records.

---

## 16. Developer & Operator Runbook

### Prerequisites
- Node.js $\ge 20.10.0$ (LTS recommended)
- pnpm $\ge 9.0.0$
- PostgreSQL 14+ (Supabase Postgres or standard PostgreSQL)
- *(Redis and BullMQ are NOT required).*

### Essential Commands
```bash
# Install dependencies across all packages
pnpm install

# Run static typechecking across all 7 projects
pnpm run typecheck

# Execute ESLint across entire monorepo
pnpm run lint

# Run all automated tests (unit, integration, e2e, security)
pnpm test

# Build production artifacts (web bundle, worker, API)
pnpm run build

# Start local development servers
pnpm run dev
```

### Environment Configuration Checklist

#### Root / API (`apps/api/.env`)
- `PORT`: API server port (default `3001`).
- `DATABASE_URL`: PostgreSQL connection string.
- `DIRECT_URL`: Direct PostgreSQL connection string for migrations.
- `SUPABASE_URL`: Supabase project URL for authentication.
- `SUPABASE_ANON_KEY`: Public Supabase anonymous key for JWT validation.
- `BADGES_ENABLED`: Set to `true` to enable public badge endpoints.
- `AUTO_VERIFY_DEV`: Set to `true` in development to auto-verify domains.

#### Worker (`apps/worker/.env`)
- `DATABASE_URL`: PostgreSQL connection string for pg-boss queue.
- `SCANNER_INFO_URL`: Information URL embedded in the User-Agent (default `https://leaklens.com/about-scanner`).
- `OWNED_DOMAINS`: Comma-separated list of authorized domains for scanner info (default `leaklens.com`).

#### Web Frontend (`apps/web/.env`)
- `VITE_API_URL`: Backend API base URL.
- `VITE_SUPABASE_URL`: Supabase URL for client authentication.
- `VITE_SUPABASE_ANON_KEY`: Public anonymous Supabase key.
- `VITE_BADGES_ENABLED`: Set to `true` to enable badge showcase on landing page.

