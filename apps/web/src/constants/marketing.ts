import { PLANNED_CHECKS, EXPLICIT_EXCLUSIONS } from "@leaklens/shared";
import { HOW_IT_WORKS_STEPS } from "../components/marketing/howItWorksContent";

export const BRAND = "LeakLens";

export const builderBrands = [
  { name: "Lovable", logo: "/brands/lovable.svg" },
  { name: "Bolt", logo: "/brands/bolt.svg" },
  { name: "Cursor", logo: "/brands/cursor.svg" },
  { name: "v0", logo: "/brands/v0.svg" },
];

export const checks = PLANNED_CHECKS.map((c) => c.title);

export const coverageChecks = PLANNED_CHECKS.map((c) => c.title);

export const coverageExclusions = [...EXPLICIT_EXCLUSIONS];

export const faqs: [string, string][] = [
  [
    "Will LeakLens change or disrupt my app?",
    "No. Every probe is strictly read-only. LeakLens reports what it can see publicly and gives you a prompt to make the fix yourself.",
  ],
  [
    "How do I prove I own the app?",
    "Add a temporary DNS TXT record, a hosted verification file, or a meta tag. Verification lasts 30 days and automatically renews during rescans if the proof remains in place.",
  ],
  [
    "What is checked during a scan?",
    "LeakLens checks for secret and API keys in public JavaScript, open Supabase tables, public storage buckets (S3, GCS, Supabase), reachable .env files, exposed .git metadata, public source maps with source code, open Firebase database rules, and overly permissive CORS policies.",
  ],
  [
    "What is not checked?",
    "LeakLens does not inspect servers or operating systems, CMS plugins, logic flaws in business rules, anything behind a login, private repositories, DNS or email configuration (SPF, DKIM, DMARC), subdomain takeover, or denial of service.",
  ],
  [
    "What is the 'Scanned by LeakLens' badge?",
    "Site owners can embed an opt-in live badge that links to a public verification page. The badge expires 30 days after your last scan, and is never a security seal or certification.",
  ],
  [
    "Where can I read research and updates?",
    "Our blog and guides provide research on common frontend exposures, release notes, and remediation guidance.",
  ],
  [
    "Which AI builders do you support?",
    "LeakLens is tuned for apps built with Lovable, Bolt, Cursor, and v0, as well as any custom website you own.",
  ],
  [
    "Does it only work on AI-built apps?",
    "No. It is tuned for common patterns in AI builders, but the checks run on any website you own, inspecting public exposures regardless of what stack built it.",
  ],
  [
    "Does a clean scan mean the app is invulnerable?",
    "No. It means zero issues were identified in the specific checks we ran. We list exactly what we do and don't check so you know where the boundaries are.",
  ],
];

export const steps = HOW_IT_WORKS_STEPS.map((s) => ({
  number: s.number,
  title: s.title,
  body: s.description,
}));
