import { Router, Request, Response, NextFunction } from "express";
import { PrismaClient } from "@prisma/client";
import { formatWeekHeader } from "@leaklens/shared";

export function createBlogRouter(prismaClient?: PrismaClient): Router {
  const router = Router();
  const prisma = prismaClient || new PrismaClient();

  // Public caching header helper
  const setPublicCacheHeaders = (res: Response, maxAgeSec = 300, sMaxAgeSec = 3600) => {
    res.setHeader(
      "Cache-Control",
      `public, max-age=${maxAgeSec}, s-maxage=${sMaxAgeSec}, stale-while-revalidate=86400`
    );
    // Explicitly do not send Set-Cookie on public cached endpoints
    res.removeHeader("Set-Cookie");
  };

  /**
   * GET /api/blog/weeks
   * Returns list of weeks with published post counts.
   */
  router.get("/weeks", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      setPublicCacheHeaders(res);

      const publishedWeeks = await prisma.blogPost.groupBy({
        by: ["weekStart"],
        where: {
          status: "published",
          weekStart: { not: "" },
          rank: { not: null },
        },
        _count: { id: true },
        orderBy: { weekStart: "desc" },
      });

      const weeks = publishedWeeks
        .filter((w): w is typeof w & { weekStart: string } => Boolean(w.weekStart))
        .map((w) => ({
          weekStart: w.weekStart,
          formattedWeek: formatWeekHeader(w.weekStart),
          postCount: w._count.id,
        }));

      res.json({ weeks });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/blog/weeks/:weekStart
   * Returns up to 6 published posts for the specified week, sorted by rank ascending.
   */
  router.get("/weeks/:weekStart", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawWeekStart = req.params.weekStart;
      const weekStart = Array.isArray(rawWeekStart) ? rawWeekStart[0] : rawWeekStart;
      if (!weekStart || typeof weekStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
        res.status(400).json({ error: "Invalid weekStart format. Expected YYYY-MM-DD." });
        return;
      }

      setPublicCacheHeaders(res);

      const posts = await prisma.blogPost.findMany({
        where: {
          weekStart,
          status: "published",
          rank: { not: null },
        },
        orderBy: { rank: "asc" },
        include: {
          source: {
            select: {
              id: true,
              name: true,
              homepage: true,
              tier: true,
              license: true,
              licenseUrl: true,
              attribution: true,
              trustNote: true,
            },
          },
        },
      });

      if (posts.length === 0) {
        res.status(404).json({ error: `No published posts found for week ${weekStart}.` });
        return;
      }

      const formattedPosts = posts.map((p) => ({
        id: p.id,
        slug: p.slug,
        canonicalUrl: p.canonicalUrl,
        title: p.title,
        summary: p.summary,
        takeaways: Array.isArray(p.takeaways) ? p.takeaways : [],
        whyItMatters: p.whyItMatters,
        publishedAtSource: p.publishedAtSource,
        weekStart: p.weekStart,
        rank: p.rank,
        tier: p.tier,
        tags: Array.isArray(p.tags) ? p.tags : [],
        relatedChecks: Array.isArray(p.relatedChecks) ? p.relatedChecks : [],
        generatedBy: p.generatedBy,
        source: p.source,
      }));

      res.json({
        weekStart,
        formattedWeek: formatWeekHeader(weekStart),
        posts: formattedPosts,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/blog/posts
   * Returns latest published blog posts (for static pre-rendering, sitemaps, and feeds).
   */
  router.get("/posts", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      setPublicCacheHeaders(res);
      const posts = await prisma.blogPost.findMany({
        where: {
          status: "published",
          rank: { not: null },
        },
        orderBy: [{ weekStart: "desc" }, { rank: "asc" }],
        take: 30,
        include: {
          source: {
            select: {
              id: true,
              name: true,
              homepage: true,
              tier: true,
              license: true,
              licenseUrl: true,
              attribution: true,
            },
          },
        },
      });
      res.json(posts);
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/blog/posts/:slug
   * Returns a single published post with source attribution.
   */
  router.get("/posts/:slug", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawSlug = req.params.slug;
      const slug = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug;
      if (!slug || typeof slug !== "string") {
        res.status(400).json({ error: "Invalid slug parameter." });
        return;
      }

      setPublicCacheHeaders(res);

      const post = await prisma.blogPost.findFirst({
        where: {
          slug,
          status: "published",
        },
        include: {
          source: {
            select: {
              id: true,
              name: true,
              homepage: true,
              tier: true,
              license: true,
              licenseUrl: true,
              attribution: true,
              trustNote: true,
            },
          },
        },
      });

      if (!post) {
        res.status(404).json({ error: `Blog post "${slug}" not found.` });
        return;
      }

      res.json({
        post: {
          id: post.id,
          slug: post.slug,
          canonicalUrl: post.canonicalUrl,
          title: post.title,
          summary: post.summary,
          takeaways: Array.isArray(post.takeaways) ? post.takeaways : [],
          whyItMatters: post.whyItMatters,
          publishedAtSource: post.publishedAtSource,
          weekStart: post.weekStart,
          rank: post.rank,
          tier: post.tier,
          tags: Array.isArray(post.tags) ? post.tags : [],
          relatedChecks: Array.isArray(post.relatedChecks) ? post.relatedChecks : [],
          generatedBy: post.generatedBy,
          source: post.source,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/blog/rss.xml
   * Serves RSS 2.0 XML feed linking to LeakLens /blog/:slug pages.
   */
  router.get("/rss.xml", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      setPublicCacheHeaders(res, 600, 3600);
      const siteUrl = (process.env.SITE_URL || "http://localhost:8443").replace(/\/+$/, "");

      const posts = await prisma.blogPost.findMany({
        where: {
          status: "published",
          rank: { not: null },
        },
        orderBy: [{ weekStart: "desc" }, { rank: "asc" }],
        take: 30,
        include: {
          source: {
            select: { name: true, homepage: true },
          },
        },
      });

      const itemsXml = posts
        .map((p) => {
          const itemUrl = `${siteUrl}/blog/${p.slug}`;
          const pubDate = new Date(p.publishedAtSource ?? p.publishedAt).toUTCString();
          const tags = Array.isArray(p.tags) ? (p.tags as string[]) : [];
          const categoryTags = tags.map((t) => `<category>${escapeXml(t)}</category>`).join("");

          return `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(itemUrl)}</link>
      <guid isPermaLink="true">${escapeXml(itemUrl)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description><![CDATA[${p.summary}]]></description>
      <source url="${escapeXml(p.source.homepage)}">${escapeXml(p.source.name)}</source>
      ${categoryTags}
    </item>`;
        })
        .join("\n");

      const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>LeakLens Weekly Security Blog</title>
    <link>${siteUrl}/blog</link>
    <description>Weekly verified security research and advisories on AI-assisted and vibe-coded applications.</description>
    <language>en-us</language>
    <atom:link href="${siteUrl}/blog/rss.xml" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;

      res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
      res.send(rssXml);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

function escapeXml(unsafe: string): string {
  if (!unsafe) return "";
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
