import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { BlogSummaryModal } from "./BlogSummaryModal";
import type { BlogPost } from "@leaklens/shared";

describe("BlogSummaryModal Clean Canvas Specification", () => {
  const samplePost: BlogPost = {
    id: "post-123",
    sourceId: "src-1",
    source: {
      id: "src-1",
      name: "CISA KEV",
      homepage: "https://www.cisa.gov",
      feedUrl: "https://www.cisa.gov/rss",
      tier: 1,
      enabled: true,
      trustNote: "Official federal agency advisory feed",
      failureCount: 0,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
    },
    canonicalUrl: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
    slug: "cve-2026-1234-active-secret-leak",
    title: "CVE-2026-1234: Exposed Environment Keys Exploited in the Wild",
    summary:
      "A security vulnerability in frontend bundle generation allows unauthenticated attackers to inspect environment variables. Several production deployments inadvertently packaged service credentials into public JavaScript assets.",
    takeaways: [
      "Audit all client-side bundler configuration for exposed service role keys.",
      "Verify row level security policies are enforced on database backends.",
      "Rotate any tokens discovered in client artifacts immediately.",
    ],
    whyItMatters:
      "AI coding assistants frequently scaffold apps with environment variables mapped directly into client-side build files without warning.",
    relatedChecks: ["LL-CHECK-KEYS", "LL-CHECK-SUPA-RLS"],
    publishedAtSource: new Date("2026-10-28T10:00:00Z"),
    weekStart: "2026-10-26",
    rank: 1,
    tier: 1,
    tags: ["exposed-secrets", "ai-builder"],
    relevanceScore: 95,
    relevanceReasons: ["Direct credential exposure"],
    status: "published",
    generatedBy: "deterministic",
    createdAt: new Date("2026-11-02T06:00:00Z"),
    updatedAt: new Date("2026-11-02T06:00:00Z"),
  };

  const sampleAllPosts: BlogPost[] = [
    samplePost,
    {
      ...samplePost,
      id: "post-456",
      slug: "post-two-slug",
      title: "Second Security Disclosure",
    },
  ];

  it("renders clean modal panel with dialog role and aria-modal", () => {
    const html = renderToString(
      <BlogSummaryModal
        post={samplePost}
        allPosts={sampleAllPosts}
        onSelectPost={() => {}}
        onClose={() => {}}
        onShareClick={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("blog-summary-modal-panel");
  });

  it("renders modal header with tier badge, source name, real publication date, share button and close button", () => {
    const html = renderToString(
      <BlogSummaryModal
        post={samplePost}
        allPosts={sampleAllPosts}
        onSelectPost={() => {}}
        onClose={() => {}}
        onShareClick={() => {}}
      />
    );

    expect(html).toContain("tier-1");
    expect(html).toContain("Official");
    expect(html).toContain("CISA KEV");
    expect(html).toContain("Oct 28, 2026");
    expect(html).toContain("blog-modal-close-btn");
    expect(html).toContain("blog-modal-action-btn share");
  });

  it("renders modal body with title, micro-labels, 3 takeaways, why it matters, and related checks", () => {
    const html = renderToString(
      <BlogSummaryModal
        post={samplePost}
        allPosts={sampleAllPosts}
        onSelectPost={() => {}}
        onClose={() => {}}
        onShareClick={() => {}}
      />
    );

    expect(html).toContain("CVE-2026-1234: Exposed Environment Keys Exploited in the Wild");
    expect(html).toContain("SUMMARY");
    expect(html).toContain("KEY TAKEAWAYS");
    expect(html).toContain("WHY THIS MATTERS FOR AI-BUILT APPS");
    expect(html).toContain("RELATED LEAKLENS CHECKS");
    expect(html).toContain("LL-CHECK-KEYS");
    expect(html).toContain("LL-CHECK-SUPA-RLS");
    expect(html).toContain("Report an issue with this summary");
  });

  it("renders sticky footer with previous/next buttons and primary external link", () => {
    const html = renderToString(
      <BlogSummaryModal
        post={samplePost}
        allPosts={sampleAllPosts}
        onSelectPost={() => {}}
        onClose={() => {}}
        onShareClick={() => {}}
      />
    );

    expect(html).toContain("Previous pick");
    expect(html).toContain("Next pick");
    expect(html).toContain("Read original at cisa.gov");
    expect(html).toContain(samplePost.canonicalUrl);
  });
});
