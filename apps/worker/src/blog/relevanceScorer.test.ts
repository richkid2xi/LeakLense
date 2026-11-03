import { describe, it, expect } from "vitest";
import { scoreRelevance } from "./relevanceScorer";

describe("Deterministic Relevance Scorer (40+ Corpus)", () => {
  const ACCEPT_CORPUS = [
    {
      title: "Leaked API Keys in LLMs: How AI Agents Expose Secrets",
      summary: "Hardcoded API tokens in prompt workflows expose production credentials to end visitors.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Row Level Security: Protecting User Data in Supabase AI Apps",
      summary: "AI coding assistants frequently forget to enable RLS on newly generated PostgREST tables.",
      expectedCheck: "LL-CHECK-SUPA-RLS",
    },
    {
      title: "Public Source Maps Leaking Client Bundles and Secrets in Production",
      summary: "Exposing source map files allows unauthenticated visitors to inspect client code and env variables.",
      expectedCheck: "LL-CHECK-SOURCEMAPS",
    },
    {
      title: "Malicious .cursorrules Files: Attacking Developer Environments",
      summary: "Crafted cursor rules trigger arbitrary command execution and prompt injection in coding assistants.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Firebase Firestore Security Rules Left Open by AI Builders",
      summary: "Vibe-coded prototypes frequently deploy with public read and write access on database rules.",
      expectedCheck: "LL-CHECK-FIREBASE",
    },
    {
      title: "Slopsquatting: Attackers Exploiting AI Package Hallucinations",
      summary: "AI coding assistants generate fictitious npm packages that attackers pre-register with malware.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Exposed S3 Buckets in Modern Web Application Deployments",
      summary: "Misconfigured cloud storage buckets allow anonymous directory listing and data exfiltration.",
      expectedCheck: "LL-CHECK-STORAGE",
    },
    {
      title: "Bolt.new Architecture and Client-Side Token Exposure",
      summary: "Preventing bundle leakages, source maps, and token extraction in in-browser vibe-coding environments.",
      expectedCheck: "LL-CHECK-SOURCEMAPS",
    },
    {
      title: "CORS Misconfigurations Leaking Private Session Tokens",
      summary: "Overly permissive Access-Control-Allow-Origin headers allow malicious sites to steal auth tokens.",
      expectedCheck: "LL-CHECK-CORS",
    },
    {
      title: "CVE-2026-1122: Unauthenticated Remote Code Execution in Web Framework",
      summary: "Critical CVE vulnerability allowing unauthenticated attackers to bypass authentication and execute code.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Lovable Web App Exposed Supabase service_role Key in Client Bundle",
      summary: "Hardcoded service_role JWT key was shipped to frontend browser, allowing full database takeover.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Git Folder (.git/config) Deployed to Public Static Host",
      summary: "Accidental deployment of git metadata allows scrapers to reconstruct entire source code repository.",
      expectedCheck: "LL-CHECK-SOURCEMAPS",
    },
    {
      title: "Unsecured PostgREST Anon Key Allowing Unrestricted Table Reads",
      summary: "Default Supabase anon key combined with missing RLS exposes all sensitive customer records.",
      expectedCheck: "LL-CHECK-SUPA-RLS",
    },
    {
      title: "MCP Server Tool Vulnerability Allows Prompt Injection Takeover",
      summary: "Model Context Protocol tools exposed to untrusted user input execute unintended shell commands.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Replit Workspace Leakage of Sensitive Environment Variables",
      summary: "Public replit web views accidentally exposing .env file contents to unauthenticated visitors.",
      expectedCheck: "LL-CHECK-SOURCEMAPS",
    },
    {
      title: "Prompt Injection in AI Coding Agents Leads to Secret Token Leak",
      summary: "Autonomous developer agent exfiltrated environment variables through crafted comments.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Public Cloudflare R2 Storage Bucket Left Without Access Controls",
      summary: "Client-side uploads stored in misconfigured public bucket accessible to anyone.",
      expectedCheck: "LL-CHECK-STORAGE",
    },
    {
      title: "OpenAI Secret Key Discovered in Minified React Application Bundle",
      summary: "Developers building with v0 embedded the raw OpenAI API key directly inside client JavaScript.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "v0 React Starter App Shipped With Debug Source Maps Enabled",
      summary: "Production bundle contained full source maps with backend database credentials visible.",
      expectedCheck: "LL-CHECK-SOURCEMAPS",
    },
    {
      title: "Firestore Rules Misconfiguration Leaves User Profiles Publicly Writable",
      summary: "Missing authorization checks in firebase security rules allow any client to modify records.",
      expectedCheck: "LL-CHECK-FIREBASE",
    },
    {
      title: "Anthropic Claude API Key Exposed in Public GitHub Repo for Vibe App",
      summary: "Hardcoded secret token leaked in client code pushed to public repository by coding assistant.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Typosquatting Attack Exploits Hallucinated Dependency in Copilot Suggestions",
      summary: "Malicious package published to npm matching common LLM package hallucination name.",
      expectedCheck: "LL-CHECK-KEYS",
    },
    {
      title: "Authentication Bypass in AI Builder PostgREST Integration",
      summary: "Flawed authentication token validation allows unauthenticated access to database API endpoints.",
      expectedCheck: "LL-CHECK-SUPA-RLS",
    },
    {
      title: "AWS S3 Bucket Storage Policy Misconfiguration in Modern Web Apps",
      summary: "Unprotected bucket endpoints expose uploaded customer documents and assets.",
      expectedCheck: "LL-CHECK-STORAGE",
    },
    {
      title: "Cross-Origin Token Leak in AI-Generated Frontend Architecture",
      summary: "Improper CORS policy sends bearer tokens to third-party scripts loaded in the browser.",
      expectedCheck: "LL-CHECK-CORS",
    },
    // Genuine Accept Fixtures (Advisories & CVE Disclosures)
    {
      title: "CVE-2026-4481: Unauthenticated PostgREST RLS Bypass Exploited in the Wild",
      summary: "CISA added active exploitation of PostgREST anonymous authorization bypass to the KEV catalog.",
      expectedCheck: "LL-CHECK-SUPA-RLS",
    },
    {
      title: "Security Advisory: Supabase Auth and PostgREST Row Level Security Policy Bypass",
      summary: "A vulnerability disclosure detailing a row level security bypass where anon keys could bypass RLS filters.",
      expectedCheck: "LL-CHECK-SUPA-RLS",
    },
  ];

  const REJECT_CORPUS = [
    {
      title: "We Are Hiring: Senior Security Engineer in San Francisco",
      summary: "Join our fast growing team to help scale our enterprise security compliance platform.",
    },
    {
      title: "Join Our Webinar: Mastering Cloud Compliance in 2026",
      summary: "Register now to watch our panel discussion on upcoming enterprise governance frameworks.",
    },
    {
      title: "Company Announces $50M Series B Funding Round",
      summary: "Excited to share our latest funding round led by top Silicon Valley venture capital firms.",
    },
    {
      title: "Linux Kernel Patch Fixes Memory Management in NUMA Nodes",
      summary: "Patch resolves low level memory allocation issue on bare metal multi-socket enterprise servers.",
    },
    {
      title: "Black Friday Sale: 50% Off All Developer Tools",
      summary: "Use promo code BLACKFRIDAY at checkout for exclusive discounts on annual subscriptions.",
    },
    {
      title: "Meet Our New VP of Sales and Marketing",
      summary: "We are thrilled to welcome John Doe to our executive team to drive global enterprise sales.",
    },
    {
      title: "Critical SCADA Firmware Vulnerability in Water Treatment Systems",
      summary: "Industrial control system patch released for programmable logic controller hardware.",
    },
    {
      title: "Keynote Highlights From RSA Conference 2026",
      summary: "Reflections and photos from the largest annual enterprise cybersecurity exhibition in Vegas.",
    },
    {
      title: "How to Plan Your Corporate 401(k) Retirement Strategy",
      summary: "Financial advisory guidance for technology workers managing equity and pension accounts.",
    },
    {
      title: "A Brief History of Classical Cryptography From Caesar to Enigma",
      summary: "Educational retrospective on historical cipher machines used in the twentieth century.",
    },
    {
      title: "Will Quantum Computing Replace Modern Silicon Microprocessors?",
      summary: "Theoretical physics overview of superconducting qubits and prospective quantum supremacy.",
    },
    {
      title: "Preparing Your Engineering Organization for ISO 27001 Certification",
      summary: "Step by step checklist for documentation audits and administrative policy controls.",
    },
    {
      title: "Listen Now: Episode 42 of The Tech Leadership Podcast",
      summary: "In this episode we interview thought leaders about managing remote software engineering teams.",
    },
    {
      title: "10 Productivity Habits for Remote Software Engineers",
      summary: "How standing desks, Pomodoro timers, and ergonomic mice improve daily coding focus.",
    },
    {
      title: "Bluetooth Vulnerability Discovered in Automotive Tire Sensors",
      summary: "Short range radio frequency exploit allows eavesdropping on vehicle tire pressure monitors.",
    },
    {
      title: "Quarterly Financial Results: Q3 Revenue Exceeds Analyst Expectations",
      summary: "Read our official SEC filing and shareholder letter regarding fiscal performance.",
    },
    {
      title: "Welcome Our Summer Security Engineering Interns",
      summary: "Celebrating the arrival of twelve talented university students joining our research group.",
    },
    {
      title: "Register Today for the Annual Austin Developer Hackathon",
      summary: "Prizes, pizza, and mentorship for engineers building fun weekend open source projects.",
    },
    {
      title: "Review: The New 200MP Smartphone Camera Sensor",
      summary: "In-depth test comparing low light performance, dynamic range, and digital zoom optics.",
    },
    {
      title: "Legacy Banking Mainframe Migration Strategies for 2026",
      summary: "How financial institutions are gradually wrapping COBOL transactions with REST wrappers.",
    },
    {
      title: "Top 5 Mechanical Keyboards for Software Developers",
      summary: "Comparing tactile switches, lubrication, and keycap profiles for typing comfort.",
    },
    {
      title: "Server Motherboard BIOS Update Resolves Power Surge Faults",
      summary: "Hardware vendor issues critical firmware patch for rackmount server power regulators.",
    },
    {
      title: "Scandinavian Office Furniture Design Trends for Modern Startups",
      summary: "Minimalist oak desks and acoustic felt dividers transforming open plan tech offices.",
    },
    {
      title: "Cybersecurity Awareness Month Poster Contest Winners Announced",
      summary: "See the creative artwork submitted by employees highlighting password hygiene and phishing.",
    },
    {
      title: "Why Regular Coffee Breaks Boost Afternoon Coding Productivity",
      summary: "Scientific research on caffeine metabolism, rest intervals, and sustained cognitive performance.",
    },
    // Mandatory Changelog / Feature Announcements that mention keys/credentials/tokens in passing
    {
      title: "Give your Supabase app its own MCP server",
      summary: "Learn how to build a Model Context Protocol server that exposes your Supabase database to Claude.",
    },
    {
      title: "Evaluate Vercel Flags from another project without sharing SDK keys",
      summary: "Introducing cross-project flag evaluation in Vercel Edge Config without sharing sensitive access keys.",
    },
    {
      title: "v0 now reads npm credentials from shared environment variables",
      summary: "Now available in v0: configure custom npm registry tokens and credentials via shared team environment variables.",
    },
  ];

  it("accepts all valid on-topic security disclosures with appropriate scores and checks", () => {
    for (const item of ACCEPT_CORPUS) {
      const res = scoreRelevance(item.title, item.summary);
      expect(res.accepted, `Failed to accept: "${item.title}" (score: ${res.score})`).toBe(true);
      expect(res.score).toBeGreaterThanOrEqual(45);
      expect(res.reasons.length).toBeGreaterThan(0);
      if (item.expectedCheck) {
        expect(
          res.relatedChecks,
          `Expected related check ${item.expectedCheck} for "${item.title}"`
        ).toContain(item.expectedCheck);
      }
    }
  });

  it("rejects all off-topic items, feature announcements, and changelogs", () => {
    for (const item of REJECT_CORPUS) {
      const res = scoreRelevance(item.title, item.summary);
      expect(res.accepted, `Incorrectly accepted off-topic item: "${item.title}" (score: ${res.score})`).toBe(false);
    }
  });

  it("specifically rejects the 3 real feature changelogs with score < 45", () => {
    const fixture1 = scoreRelevance(
      "Give your Supabase app its own MCP server",
      "Learn how to build a Model Context Protocol server that exposes your Supabase database to Claude."
    );
    expect(fixture1.accepted).toBe(false);
    expect(fixture1.score).toBeLessThan(45);

    const fixture2 = scoreRelevance(
      "Evaluate Vercel Flags from another project without sharing SDK keys",
      "Introducing cross-project flag evaluation in Vercel Edge Config without sharing sensitive access keys."
    );
    expect(fixture2.accepted).toBe(false);
    expect(fixture2.score).toBeLessThan(45);

    const fixture3 = scoreRelevance(
      "v0 now reads npm credentials from shared environment variables",
      "Now available in v0: configure custom npm registry tokens and credentials via shared team environment variables."
    );
    expect(fixture3.accepted).toBe(false);
    expect(fixture3.score).toBeLessThan(45);
  });

  it("ensures total corpus exceeds the mandatory 40 items", () => {
    expect(ACCEPT_CORPUS.length + REJECT_CORPUS.length).toBeGreaterThanOrEqual(40);
  });
});
