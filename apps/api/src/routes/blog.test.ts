import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import type { PrismaClient } from "@prisma/client";

describe("Blog Routes (API)", () => {
  let mockPrisma: any;
  let app: any;

  beforeEach(() => {
    mockPrisma = {
      blogPost: {
        groupBy: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        count: vi.fn(),
      },
    };
    app = createApp({ prisma: mockPrisma as unknown as PrismaClient });
  });

  describe("GET /api/blog/weeks", () => {
    it("returns list of weeks with counts and cache headers", async () => {
      mockPrisma.blogPost.groupBy.mockResolvedValueOnce([
        {
          weekStart: "2026-11-02",
          _count: { id: 6 },
        },
      ]);

      const res = await request(app).get("/api/blog/weeks");
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toContain("public");
      expect(res.headers["cache-control"]).toContain("max-age=300");
      expect(res.headers["set-cookie"]).toBeUndefined();
      expect(res.body.weeks).toHaveLength(1);
      expect(res.body.weeks[0]).toEqual({
        weekStart: "2026-11-02",
        formattedWeek: "Week of Nov 2, 2026",
        postCount: 6,
      });
    });
  });

  describe("GET /api/blog/weeks/:weekStart", () => {
    it("rejects invalid date formats with 400", async () => {
      const res = await request(app).get("/api/blog/weeks/not-a-date");
      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Invalid weekStart format");
    });

    it("returns 404 when no posts exist for week", async () => {
      mockPrisma.blogPost.findMany.mockResolvedValueOnce([]);
      const res = await request(app).get("/api/blog/weeks/2026-11-02");
      expect(res.status).toBe(404);
      expect(res.body.error).toContain("No published posts found");
    });

    it("returns 6 posts with source attribution and cache headers", async () => {
      mockPrisma.blogPost.findMany.mockResolvedValueOnce([
        {
          id: "post-1",
          slug: "test-slug-1",
          canonicalUrl: "https://source.com/article",
          title: "Test Title 1",
          summary: "Summary text",
          takeaways: ["Takeaway 1", "Takeaway 2", "Takeaway 3"],
          whyItMatters: "Why it matters",
          publishedAtSource: new Date("2026-11-02T10:00:00Z"),
          weekStart: "2026-11-02",
          rank: 1,
          tier: 1,
          tags: ["supabase-rls"],
          relatedChecks: ["LL-CHECK-SUPA-RLS"],
          generatedBy: "deterministic",
          source: {
            id: "src-1",
            name: "Supabase Blog",
            homepage: "https://supabase.com/blog",
            tier: 1,
            license: "CC-BY-4.0",
            licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
            attribution: "Supabase Inc.",
            trustNote: "Primary vendor",
          },
        },
      ]);

      const res = await request(app).get("/api/blog/weeks/2026-11-02");
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toContain("public");
      expect(res.body.weekStart).toBe("2026-11-02");
      expect(res.body.formattedWeek).toBe("Week of Nov 2, 2026");
      expect(res.body.posts).toHaveLength(1);
      expect(res.body.posts[0].slug).toBe("test-slug-1");
      expect(res.body.posts[0].source.name).toBe("Supabase Blog");
    });
  });

  describe("GET /api/blog/posts/:slug", () => {
    it("returns 404 for unknown slug", async () => {
      mockPrisma.blogPost.findFirst.mockResolvedValueOnce(null);
      const res = await request(app).get("/api/blog/posts/unknown-slug");
      expect(res.status).toBe(404);
      expect(res.body.error).toContain("not found");
    });

    it("returns single post with source attribution", async () => {
      mockPrisma.blogPost.findFirst.mockResolvedValueOnce({
        id: "post-1",
        slug: "known-slug",
        canonicalUrl: "https://source.com/article",
        title: "Known Slug Title",
        summary: "Detailed summary text",
        takeaways: ["Point 1", "Point 2", "Point 3"],
        whyItMatters: "Why it matters to vibe-coders",
        publishedAtSource: new Date("2026-11-02T10:00:00Z"),
        weekStart: "2026-11-02",
        rank: 1,
        tier: 1,
        tags: ["exposed-secrets"],
        relatedChecks: ["LL-CHECK-KEYS"],
        generatedBy: "llm",
        source: {
          id: "src-1",
          name: "GitGuardian",
          homepage: "https://blog.gitguardian.com",
          tier: 2,
          license: null,
          licenseUrl: null,
          attribution: null,
          trustNote: "Industry research",
        },
      });

      const res = await request(app).get("/api/blog/posts/known-slug");
      expect(res.status).toBe(200);
      expect(res.body.post.slug).toBe("known-slug");
      expect(res.body.post.title).toBe("Known Slug Title");
      expect(res.body.post.source.name).toBe("GitGuardian");
    });
  });

  describe("GET /blog/rss.xml", () => {
    it("returns valid RSS 2.0 XML with items pointing to our domain", async () => {
      mockPrisma.blogPost.findMany.mockResolvedValueOnce([
        {
          id: "post-1",
          slug: "cve-sample-post-a1b2c3",
          canonicalUrl: "https://cisa.gov/kev/1",
          title: "Critical Vulnerability in BaaS Component",
          summary: "Summary of the vulnerability.",
          publishedAtSource: new Date("2026-11-02T10:00:00Z"),
          tags: ["database", "supabase"],
          source: {
            name: "CISA KEV",
            homepage: "https://www.cisa.gov",
          },
        },
      ]);

      const res = await request(app).get("/blog/rss.xml");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("application/rss+xml");
      expect(res.text).toContain("<rss version=\"2.0\"");
      expect(res.text).toContain("<title>LeakLens Weekly Security Blog</title>");
      expect(res.text).toContain("<link>http://localhost:8443/blog/cve-sample-post-a1b2c3</link>");
      expect(res.text).toContain("<guid isPermaLink=\"true\">http://localhost:8443/blog/cve-sample-post-a1b2c3</guid>");
      expect(res.text).toContain("<source url=\"https://www.cisa.gov\">CISA KEV</source>");
    });
  });
});

