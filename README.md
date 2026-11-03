# LeakLens

> **Passive exposure detection for applications built with modern web frameworks and AI generation tools.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7%20strict-blue?style=flat-square)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.0-61dafb?style=flat-square)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-22%20LTS-green?style=flat-square)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square)](LICENSE)

LeakLens is a focused, educational security scanner that inspects public, client-facing web assets to identify exposures in deployed web applications. It is tailored for projects built with AI coding assistants (such as Lovable, Bolt.new, Cursor, and v0) as well as modern React, Vite, and Next.js applications.

Instead of generating alarmist compliance reports, LeakLens explains observed exposures in plain language, provides human remediation checklists, and generates parameterized prompts engineered for AI coding agents.

Rather than claiming unprovable guarantees, LeakLens relies on concrete mechanisms to reduce false alarms:

- **SPA Fallback Protection**: Validates responses returning HTTP 200 to confirm whether they are actually the target asset or merely the Single-Page Application HTML index fallback.
- **Structure Validation**: Verifies internal formatting before raising findings (for example, verifying Git internal structures or `.env` `KEY=VALUE` syntax).
- **Public-Key Allowlist**: Distinguishes between secret credentials and intentionally public identifiers (such as Stripe publishable keys, Supabase anonymous JWTs, and Firebase web API keys).
- **Opt-in Transparency Badges**: Site owners can embed live verification badges that expire automatically after 30 days without claiming security certifications.

---

## Table of Contents

1. [Overview & Problem Statement](#1-overview--problem-statement)
2. [Case Study: Self-Test Validation](#2-case-study-self-test-validation)
3. [What is Checked & Pipeline Coverage](#3-what-is-checked--pipeline-coverage)
4. [Limitations & Exclusions](#4-limitations--exclusions)
5. [How the Engine Works](#5-how-the-engine-works)
   - [Verification Engine](#51-verification-engine)
   - [Network Sandbox & SSRF Isolation](#52-network-sandbox--ssrf-isolation)
   - [Detection Engine](#53-detection-engine)
   - [Opt-in Badges & Public Verification](#54-opt-in-badges--public-verification)
   - [Scoring Algorithm](#55-scoring-algorithm)
   - [Differential Comparison & Fingerprinting](#56-differential-comparison--fingerprinting)
   - [Worker Queue & Database Connections](#57-worker-queue--database-connections)
   - [Knowledge Base & Remediation Prompts](#58-knowledge-base--remediation-prompts)
6. [Design & User Experience](#6-design--user-experience)
7. [Monorepo Architecture](#7-monorepo-architecture)
8. [Installation & Setup](#8-installation--setup)
9. [Security & Responsible Use](#9-security--responsible-use)
10. [Technical Documentation](#10-technical-documentation)
11. [License](#11-license)

---

## 1. Overview & Problem Statement

### Client-Side Exposures in Modern Builds

Modern web build tools and AI coding platforms accelerate feature development, but frontend bundling often leads to unintended exposure:

1. **Client-Side Secret Embedding**: Developers storing credentials in environment variables prefixed with `VITE_` or `NEXT_PUBLIC_` inadvertently bundle private tokens directly into client-side JavaScript chunks distributed to every visitor.
2. **SPA Fallback Ambiguity**: When an unconfigured single-page application server receives a request for non-existent files like `/.env`, it often responds with HTTP 200 OK serving `index.html`. Naive scanners flag these as severe leaks, while developers may overlook genuinely exposed configuration files.
3. **Open Backend-as-a-Service Rules**: Client apps connecting directly to BaaS providers (such as Supabase or Firebase) can expose database tables, Firestore collections, or Realtime Databases to anonymous queries when row-level security or security rules are disabled.
4. **Public Cloud Storage Buckets**: S3, Google Cloud Storage, and Supabase Storage bucket URLs left in client code may permit anonymous XML listing of user uploads and exports.
5. **Overly Permissive Cross-Origin Resource Sharing (CORS)**: Rapid development configurations sometimes combine wildcard origins (`Access-Control-Allow-Origin: *`) with credential flags (`Access-Control-Allow-Credentials: true`), permitting third-party contexts to read cross-origin responses.

LeakLens acts as a passive observer of public assets, identifying these issues without executing destructive attacks.

---

## 2. Case Study: Self-Test Validation

To validate the scanner's real-world behavior, a self-test deployment was evaluated against deliberately planted test conditions:

### Planted Test Conditions (All Values Fake)

- **Bundled Keys**: Fake credentials inserted into client-side JavaScript (including fake OpenAI, Stripe secret, GitHub, AWS, and private key structures).
- **Public Git Metadata**: Exposed `.git` repository metadata files (`/.git/HEAD` and `/.git/config`).
- **Permissive CORS**: An endpoint returning `Access-Control-Allow-Origin: *` alongside `Access-Control-Allow-Credentials: true`.
- **SPA Fallback Test**: A request to `/.env` that returned HTTP 200 with `Content-Type: text/html` serving the single-page application index page.
- **Source Map Test**: A bundle ending with `//# sourceMappingURL=index.js.map` where requesting the `.map` URL returned HTTP 403 Forbidden (`text/plain`, `Cache-Control: no-store`).

### Scan Observations

1. **Identified Exposures**:
   - **Secrets Detected**: Flagged the fake credentials in client JavaScript while applying provider-specific regex patterns and entropy checks.
   - **Git Metadata Detected**: Flagged reachable `.git` metadata after confirming internal structure (`ref: refs/` and `[core]` configuration).
   - **CORS Detected**: Flagged the wildcard origin combined with credentialed access.
2. **Accurate Non-Findings**:
   - **SPA `.env` Fallback**: Correctly identified the HTTP 200 HTML document as an application index page rather than an environment file, reporting no `.env` exposure.
   - **Protected Source Map**: Recorded HTTP 403 on the source map probe and reported the check as `passed`, avoiding a false alert for an inaccessible map.
   - **Public Keys Ignored**: Intentionally public tokens (such as Stripe `pk_test_...` and Supabase anon JWTs) were recognized by the allowlist and omitted from findings.
3. **Score Calculation**:
   Running the scoring function placed the target in the **Critical exposure** band (raw score under 30), driven by the presence of multiple critical secret exposures and high-severity Git metadata.

---

## 3. What is Checked & Pipeline Coverage

LeakLens categorizes checks into implemented detectors and planned extensions defined in the shared coverage module (`packages/shared/src/check.ts`).

### Check Registry & Status

| Check ID | Title | Category | Status in Engine |
| :--- | :--- | :--- | :--- |
| `LL-CHECK-KEYS` | Secret and API keys exposed in public JavaScript | Secrets | **Implemented** |
| `LL-CHECK-ENV` | Publicly reachable .env files | Configuration | **Implemented** |
| `LL-CHECK-GIT` | Publicly reachable .git directory | Configuration | **Implemented** |
| `LL-CHECK-SOURCEMAPS` | Exposed production JavaScript source maps | Source Code | **Implemented** |
| `LL-CHECK-CORS` | Overly permissive CORS misconfiguration | Network / API | **Implemented** |
| `LL-CHECK-SUPA-ANON` | Exposed Supabase anon key with unauthenticated table access | BaaS & Database | **Implemented** |
| `LL-CHECK-STORAGE` | Publicly listable cloud storage buckets (S3, GCS, Supabase) | Cloud Storage | **Implemented** |
| `LL-CHECK-FIREBASE` | Open Firebase database rules | BaaS & Database | **Implemented** |

Planned extensions such as subdomain takeover detection and DNS zone record audits are explicitly cataloged in the shared check definitions and will be implemented in future releases.

---

## 4. Limitations & Exclusions

To maintain safe, legal, and reliable operation, LeakLens enforces strict scope boundaries:

- **Ownership Required**: You can only scan hostnames where you have completed cryptographic DNS, meta tag, or hosted file verification.
- **Client-Side Asset Scope**: LeakLens analyzes only public client-facing assets (HTML, JavaScript bundles, public files, and publicly exposed BaaS endpoints). It does not test internal network infrastructure, authenticated dashboards, private APIs, or server operating systems.
- **Strictly Passive Testing**: Scans consist exclusively of read-only HTTP `GET`, `OPTIONS`, and passive read `POST` requests. LeakLens never fuzzes endpoints, never injects malicious payloads, never executes exploits, and never attempts brute-force logins.
- **No Certification**: A score of 100 indicates only that none of the supported checks detected exposures on the target's public assets at the time of the scan. It does not certify that the application is secure or free of vulnerabilities.

---

## 5. How the Engine Works

### 5.1 Verification Engine

Before a domain can be scanned, ownership must be validated through one of three challenge methods:

1. **DNS TXT Record**: Creating a TXT record at `_leaklens.<domain>` with the value `leaklens-verification=<token>`.
2. **HTML Meta Tag**: Placing `<meta name="leaklens-verification" content="<token>" />` inside the `<head>` of the root page.
3. **Hosted File**: Hosting a text file at `/.well-known/leaklens.txt` containing `leaklens-verification=<token>`.

Verification tokens expire after 30 days of inactivity. Scanning an active domain automatically extends its verification window. Platform root domains (`vercel.app`, `pages.dev`, `netlify.app`, `lovable.app`) cannot be claimed as root hostnames; users must verify their dedicated subdomains.

### 5.2 Network Sandbox & SSRF Isolation

Every outbound request passes through a dedicated network sandbox (`packages/security`):

- **Private Network Blocking**: Automatically rejects loopback (`127.0.0.0/8`), private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local (`169.254.0.0/16`), multicast, and carrier-grade NAT address ranges.
- **Cloud Metadata Protection**: Blocks access to cloud metadata endpoints (`169.254.169.254`) and IPv6 equivalents.
- **DNS Resolution Pinning**: Resolves hostnames prior to connection and pins the validated IP address to prevent DNS rebinding attacks.
- **Strict Method and Payload Controls**: Restricts HTTP verbs to `GET` and `OPTIONS`, caps response sizes at 2 MB per asset, and enforces an 8-second timeout per request.

### 5.3 Detection Engine

The scanning pipeline executes through an asynchronous worker (`apps/worker`):

1. **Discovery**: Fetches the entry HTML, parses `<script src="...">` tags, and scans for dynamic import chunks up to a limit of 20 scripts or 15 MB total payload.
2. **Secret Detection**: Runs linear-time regular expressions and Shannon entropy calculations against JavaScript chunks to detect private keys, service role tokens, and database connection strings while ignoring public tokens.
3. **Sensitive File Probing**: Requests `/.env`, `/.git/HEAD`, and `/.git/config`, verifying that HTTP 200 responses contain genuine configuration data rather than SPA index fallback pages.
4. **BaaS Analysis**: Identifies configured Supabase and Firebase instances, probing for anonymous table readability or open Realtime Database rules using read-only requests. Column names are recorded for diagnostic context; row values are discarded immediately.
5. **Storage Bucket Listing**: Detects S3, GCS, and Supabase storage bucket references, verifying whether bucket listings are publicly accessible without authentication.
6. **CORS Inspection**: Sends preflight requests to check for combinations of wildcard origins (`*`) with credential support (`Access-Control-Allow-Credentials: true`).

### 5.4 Opt-in Badges & Public Verification

Site owners can display an opt-in SVG badge on their site. Badges are served directly from the API:

```html
<a href="https://leaklens.site/verify/yourdomain.com">
  <img src="https://api.leaklens.site/badge/yourdomain.com.svg" alt="LeakLens Scan Status" />
</a>
```

- **Live & Deterministic**: The badge SVG renders dynamically based on the most recent completed scan.
- **30-Day Freshness Window**: Badges older than 30 days automatically display an "Expired" status until a new scan is conducted.
- **Transparency Page**: Public verification URLs (`/verify/:domain`) show the exact date of the last scan, the checks performed, and the current status without exposing private account information.

### 5.5 Scoring Algorithm

LeakLens calculates an overall score on a 0–100 scale:

$$\text{Score} = \max\left(0, 100 - \sum \text{Deductions}\right)$$

| Severity | Deduction per Finding |
| :--- | :--- |
| **Critical** | `-35` points |
| **High** | `-20` points |
| **Medium** | `-10` points |
| **Low** | `-5` points |

### 5.6 Differential Comparison & Fingerprinting

Every finding receives a deterministic SHA-256 fingerprint derived from its check ID, rule ID, and target location. When rescanning a domain, LeakLens compares the new manifest against previous scans to categorize findings as:

- **New**: Exposures introduced since the last scan.
- **Resolved**: Previously observed exposures that are no longer detected.
- **Persistent**: Existing exposures that remain unaddressed.

### 5.7 Worker Queue & Database Connections

- **Persistent Queue**: The background worker runs on `pg-boss`, utilizing PostgreSQL for reliable job queuing without external Redis dependencies.
- **Session Pooling**: Prisma connects through the Supabase connection pooler on port 6543, with a direct connection on port 5432 reserved for migrations.
- **Row-Level Security**: Production database tables enforce deny-all policies for the public PostgREST API to prevent data leaks.

### 5.8 Knowledge Base & Remediation Prompts

For each detected exposure, the knowledge base (`packages/kb`) generates:

1. **Remediation Checklists**: Concrete, step-by-step instructions for developers to revoke compromised credentials and adjust access policies.
2. **AI Fix Prompts**: Tailored prompts formatted with unambiguous delimiters (`<<<FINDING>>>`), designed to be pasted directly into AI coding tools (such as Cursor, Lovable, Bolt.new, or v0) to apply code fixes automatically.

---

## 6. Design & User Experience

The LeakLens interface is built on a clean aesthetic:

- **Warm Editorial Palette**: Paper light backgrounds (`#FBFBFA`, `#F4F4F0`), graphite text (`#0E0E0E`), muted borders (`#E5E5DF`), and muted amber accents (`#D97706`).
- **Typography**: Instrument Serif for editorial headlines, Inter for crisp UI labels, and JetBrains Mono for hashes, code snippets, and endpoints.
- **Mobile-First Layout**: Fully responsive across small mobile (360 px), tablet (768 px), and desktop (1280 px+) screens.
- **Companion Assistant**: An in-app assistant that guides users through domain verification, scan progress, and remediation checklists.

---

## 7. Monorepo Architecture

```
LeakLens/
├── apps/
│   ├── api/             # Fastify REST API, Supabase JWT auth, verification & badge service
│   ├── web/             # React 19 frontend, marketing landing page, dashboard & companion
│   └── worker/          # pg-boss scan processing engine & background job runner
├── packages/
│   ├── shared/          # Browser-safe types, check registry, badge renderer, scoring
│   ├── security/        # SSRF guard, network sandbox, safe HTTP client, crypto utilities
│   ├── detectors/       # 8 passive exposure detectors & AST discovery engine
│   └── kb/              # Knowledge base, remediation schemas, and AI fix prompt generator
├── scripts/             # Asset generation, benchmarking, and database seed scripts
├── README.md            # Repository overview & quickstart
└── DOCUMENTATION.md     # Authoritative technical handbook
```

---

## 8. Installation & Setup

### Prerequisites

- **Node.js**: `22.x` (LTS recommended)
- **pnpm**: `10.x`
- **PostgreSQL**: Local PostgreSQL or Supabase instance

### Quick Start

```bash
# 1. Clone repository
git clone https://github.com/richkid2xi/LeakLense.git
cd LeakLense

# 2. Install dependencies
pnpm install

# 3. Configure environment
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
cp apps/worker/.env.example apps/worker/.env

# 4. Generate Prisma Client & apply schema
pnpm --filter @leaklens/api prisma:generate
pnpm --filter @leaklens/api prisma:migrate

# 5. Build all packages and applications
pnpm build

# 6. Start local development
pnpm dev:all
```

The web dashboard runs at `http://localhost:5173`, the API server runs at `http://localhost:3001`, and the background worker processes queued scans concurrently.

---

## 9. Security & Responsible Use

LeakLens is designed exclusively for defense and visibility:

- You may only scan web applications and hostnames that you own or have explicit authorization to test.
- The scanner operates in a read-only mode and never attempts exploitation, payload injection, or data destruction.
- Vulnerability reports and security concerns regarding LeakLens itself should be directed to the contact information listed in [`apps/web/public/.well-known/security.txt`](apps/web/public/.well-known/security.txt).

---

## 10. Technical Documentation

For the complete technical handbook, detailed threat model (R01–R15), database least-privilege role migrations, emergency incident response runbooks, and performance benchmark tables, see:

- [`DOCUMENTATION.md`](DOCUMENTATION.md)

---

## 11. License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
