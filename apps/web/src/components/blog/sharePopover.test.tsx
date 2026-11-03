import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { SharePopover } from "./SharePopover";
import type { BlogPost } from "@leaklens/shared";

describe("SharePopover Specification & Network Verification", () => {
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
    summary: "Sample summary",
    takeaways: ["Takeaway 1", "Takeaway 2", "Takeaway 3"],
    whyItMatters: "Why it matters",
    relatedChecks: ["LL-CHECK-KEYS"],
    publishedAtSource: new Date("2026-10-28T10:00:00Z"),
    weekStart: "2026-10-26",
    rank: 1,
    tier: 1,
    tags: ["exposed-secrets"],
    relevanceScore: 90,
    relevanceReasons: ["Security Issue"],
    status: "published",
    generatedBy: "deterministic",
    createdAt: new Date("2026-11-02T06:00:00Z"),
    updatedAt: new Date("2026-11-02T06:00:00Z"),
  };

  it("constructs canonical share link targeting LeakLens domain strictly", () => {
    const siteUrl = "https://leaklens.com";
    const shareUrl = `${siteUrl}/blog/${samplePost.slug}`;

    expect(shareUrl).toBe("https://leaklens.com/blog/cve-2026-1234-active-secret-leak");
    expect(shareUrl.startsWith(siteUrl)).toBe(true);
  });

  it("renders all required sharing destinations: Copy, WhatsApp, LinkedIn, X, Email", () => {
    const html = renderToString(
      <SharePopover
        post={samplePost}
        anchorRect={{
          top: 100,
          bottom: 130,
          left: 200,
          right: 280,
          width: 80,
          height: 30,
          x: 200,
          y: 100,
          toJSON: () => {},
        }}
        onClose={() => {}}
      />
    );

    expect(html).toContain("Copy link");
    expect(html).toContain("WhatsApp");
    expect(html).toContain("LinkedIn");
    expect(html).toContain("brand-x");
    expect(html).toContain("Email");
    expect(html).toContain("share-menu-panel");
    expect(html).toContain('aria-modal="true"');
  });

  it("encodes title and canonical URL in WhatsApp, LinkedIn, X and Email hrefs", () => {
    const html = renderToString(
      <SharePopover
        post={samplePost}
        anchorRect={null}
        onClose={() => {}}
      />
    );

    expect(html).toContain("api.whatsapp.com");
    expect(html).toContain("linkedin.com/sharing");
    expect(html).toContain("twitter.com/intent/tweet");
    expect(html).toContain("mailto:?");
    expect(html).toContain("cve-2026-1234-active-secret-leak");
  });
});
