import { describe, it, expect } from "vitest";
import { selectWeeklyPicks, areTitlesSimilar, type CandidatePost } from "./weekSelector";

describe("Week Selector", () => {
  const baseDate = new Date("2026-11-02T12:00:00Z");

  it("detects similar titles correctly using token similarity", () => {
    expect(
      areTitlesSimilar(
        "Critical Supabase RLS Vulnerability in AI Apps",
        "Critical Supabase RLS Vulnerability in AI Web Apps"
      )
    ).toBe(true);

    expect(
      areTitlesSimilar(
        "Critical Supabase RLS Vulnerability in AI Apps",
        "Public S3 Storage Bucket Discovered Exposing Customer Records"
      )
    ).toBe(false);
  });

  it("selects exactly 6 picks from 7-day window with max 2 per source", () => {
    const candidates: CandidatePost[] = [
      // Source A (Tier 1) - 3 distinct items
      {
        sourceId: "src-A",
        canonicalUrl: "https://a.com/1",
        title: "Supabase PostgREST Row Policy Vulnerability",
        summary: "text",
        publishedAtSource: new Date("2026-11-01T10:00:00Z"),
        tier: 1,
        tags: ["supabase-rls"],
        relatedChecks: ["LL-CHECK-SUPA-RLS"],
        relevanceScore: 95,
        relevanceReasons: [],
      },
      {
        sourceId: "src-A",
        canonicalUrl: "https://a.com/2",
        title: "Database Anon Key Authentication Flaw",
        summary: "text",
        publishedAtSource: new Date("2026-11-01T09:00:00Z"),
        tier: 1,
        tags: ["supabase-rls"],
        relatedChecks: ["LL-CHECK-SUPA-RLS"],
        relevanceScore: 94,
        relevanceReasons: [],
      },
      {
        sourceId: "src-A",
        canonicalUrl: "https://a.com/3",
        title: "Storage Bucket Policy Bypass Advisory",
        summary: "text",
        publishedAtSource: new Date("2026-11-01T08:00:00Z"),
        tier: 1,
        tags: ["cloud-storage"],
        relatedChecks: ["LL-CHECK-STORAGE"],
        relevanceScore: 93,
        relevanceReasons: [],
      },
      // Source B (Tier 1) - 2 items
      {
        sourceId: "src-B",
        canonicalUrl: "https://b.com/1",
        title: "Vercel Server Actions Boundary Exploit",
        summary: "text",
        publishedAtSource: new Date("2026-10-31T10:00:00Z"),
        tier: 1,
        tags: ["client-exposure"],
        relatedChecks: ["LL-CHECK-KEYS"],
        relevanceScore: 90,
        relevanceReasons: [],
      },
      {
        sourceId: "src-B",
        canonicalUrl: "https://b.com/2",
        title: "Next.js Environment Variable Bleed",
        summary: "text",
        publishedAtSource: new Date("2026-10-30T10:00:00Z"),
        tier: 1,
        tags: ["source-maps"],
        relatedChecks: ["LL-CHECK-SOURCEMAPS"],
        relevanceScore: 89,
        relevanceReasons: [],
      },
      // Source C (Tier 2) - 2 items
      {
        sourceId: "src-C",
        canonicalUrl: "https://c.com/1",
        title: "GitGuardian Leaked Keys Report",
        summary: "text",
        publishedAtSource: new Date("2026-10-29T10:00:00Z"),
        tier: 2,
        tags: ["exposed-secrets"],
        relatedChecks: ["LL-CHECK-KEYS"],
        relevanceScore: 85,
        relevanceReasons: [],
      },
      {
        sourceId: "src-C",
        canonicalUrl: "https://c.com/2",
        title: "AI Agent Secrets Extraction In The Wild",
        summary: "text",
        publishedAtSource: new Date("2026-10-28T10:00:00Z"),
        tier: 2,
        tags: ["ai-agents"],
        relatedChecks: ["LL-CHECK-KEYS"],
        relevanceScore: 84,
        relevanceReasons: [],
      },
    ];

    const result = selectWeeklyPicks(candidates, { now: baseDate });
    expect(result.selected).toHaveLength(6);
    expect(result.windowDaysUsed).toBe(7);

    // Verify max 2 per source
    const sourceCounts = new Map<string, number>();
    for (const p of result.selected) {
      sourceCounts.set(p.sourceId, (sourceCounts.get(p.sourceId) || 0) + 1);
    }
    expect(sourceCounts.get("src-A")).toBe(2); // Capped at 2 even though it had 3 top scores
    expect(sourceCounts.get("src-B")).toBe(2);
    expect(sourceCounts.get("src-C")).toBe(2);
  });

  it("widens candidate window to 21 days when fewer than 6 qualify in 7 days", () => {
    const candidates: CandidatePost[] = [
      // Only 2 in last 7 days
      {
        sourceId: "src-A",
        canonicalUrl: "https://a.com/recent1",
        title: "Recent Supabase Token Incident",
        summary: "text",
        publishedAtSource: new Date("2026-11-01T10:00:00Z"),
        tier: 1,
        tags: ["supabase-rls"],
        relatedChecks: ["LL-CHECK-SUPA-RLS"],
        relevanceScore: 90,
        relevanceReasons: [],
      },
      {
        sourceId: "src-B",
        canonicalUrl: "https://b.com/recent2",
        title: "Recent Next.js Client Leaks",
        summary: "text",
        publishedAtSource: new Date("2026-10-31T10:00:00Z"),
        tier: 1,
        tags: ["exposed-secrets"],
        relatedChecks: ["LL-CHECK-KEYS"],
        relevanceScore: 88,
        relevanceReasons: [],
      },
      // 4 older ones (within 14-18 days ago) with distinct titles and sources
      {
        sourceId: "src-C",
        canonicalUrl: "https://c.com/older1",
        title: "Source Maps Exposed in Modern Frontend Bundles",
        summary: "text",
        publishedAtSource: new Date("2026-10-20T10:00:00Z"),
        tier: 2,
        tags: ["source-maps"],
        relatedChecks: ["LL-CHECK-SOURCEMAPS"],
        relevanceScore: 80,
        relevanceReasons: [],
      },
      {
        sourceId: "src-D",
        canonicalUrl: "https://d.com/older2",
        title: "Public Cloud Bucket Data Breach Assessment",
        summary: "text",
        publishedAtSource: new Date("2026-10-18T10:00:00Z"),
        tier: 2,
        tags: ["cloud-storage"],
        relatedChecks: ["LL-CHECK-STORAGE"],
        relevanceScore: 78,
        relevanceReasons: [],
      },
      {
        sourceId: "src-E",
        canonicalUrl: "https://e.com/older3",
        title: "Firestore Anonymous Write Exploit Analysis",
        summary: "text",
        publishedAtSource: new Date("2026-10-16T10:00:00Z"),
        tier: 2,
        tags: ["firebase"],
        relatedChecks: ["LL-CHECK-FIREBASE"],
        relevanceScore: 76,
        relevanceReasons: [],
      },
      {
        sourceId: "src-F",
        canonicalUrl: "https://f.com/older4",
        title: "CORS Wildcard Vulnerability in BaaS Endpoints",
        summary: "text",
        publishedAtSource: new Date("2026-10-14T10:00:00Z"),
        tier: 2,
        tags: ["cors"],
        relatedChecks: ["LL-CHECK-CORS"],
        relevanceScore: 75,
        relevanceReasons: [],
      },
    ];

    const result = selectWeeklyPicks(candidates, { now: baseDate });
    expect(result.selected).toHaveLength(6);
    expect(result.windowDaysUsed).toBe(21);
    expect(result.note).toContain("extended to 21 days");
  });

  it("returns honest count without padding if fewer than 6 qualify after 21 days", () => {
    const fewCandidates: CandidatePost[] = [
      {
        sourceId: "src-A",
        canonicalUrl: "https://a.com/1",
        title: "Solitary Supabase Disclosure",
        summary: "text",
        publishedAtSource: new Date("2026-10-25T10:00:00Z"),
        tier: 1,
        tags: ["supabase-rls"],
        relatedChecks: ["LL-CHECK-SUPA-RLS"],
        relevanceScore: 90,
        relevanceReasons: [],
      },
      {
        sourceId: "src-B",
        canonicalUrl: "https://b.com/2",
        title: "Solitary Firebase Rules Audit",
        summary: "text",
        publishedAtSource: new Date("2026-10-22T10:00:00Z"),
        tier: 2,
        tags: ["exposed-secrets"],
        relatedChecks: ["LL-CHECK-KEYS"],
        relevanceScore: 80,
        relevanceReasons: [],
      },
    ];

    const result = selectWeeklyPicks(fewCandidates, { now: baseDate });
    expect(result.selected).toHaveLength(2);
    expect(result.windowDaysUsed).toBe(21);
    expect(result.note).toContain("Published 2 verified picks qualifying under current editorial thresholds.");
  });

  it("never selects previously featured posts", () => {
    const already = new Set(["https://a.com/1"]);
    const candidates: CandidatePost[] = [
      {
        sourceId: "src-A",
        canonicalUrl: "https://a.com/1",
        title: "Already Featured Article",
        summary: "text",
        publishedAtSource: new Date("2026-11-01T10:00:00Z"),
        tier: 1,
        tags: ["supabase-rls"],
        relatedChecks: ["LL-CHECK-SUPA-RLS"],
        relevanceScore: 100,
        relevanceReasons: [],
      },
      {
        sourceId: "src-B",
        canonicalUrl: "https://b.com/fresh",
        title: "Fresh Unfeatured Article",
        summary: "text",
        publishedAtSource: new Date("2026-11-01T10:00:00Z"),
        tier: 1,
        tags: ["exposed-secrets"],
        relatedChecks: ["LL-CHECK-KEYS"],
        relevanceScore: 90,
        relevanceReasons: [],
      },
    ];

    const result = selectWeeklyPicks(candidates, { now: baseDate, alreadyPublishedUrls: already });
    expect(result.selected).toHaveLength(1);
    expect(result.selected[0]!.canonicalUrl).toBe("https://b.com/fresh");
  });
});
