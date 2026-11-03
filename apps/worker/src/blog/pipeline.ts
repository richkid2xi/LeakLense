import type { PrismaClient } from "@prisma/client";
import { fetchFeed } from "./feedClient";
import { scoreRelevance } from "./relevanceScorer";
import { selectWeeklyPicks, type CandidatePost } from "./weekSelector";
import { generateDeterministicSummary, generateLlmSummary } from "./summarizer";
import { getWeekStart, createBlogPostSlug } from "@leaklens/shared";
import crypto from "node:crypto";

export interface PipelineOptions {
  now?: Date;
  force?: boolean;
  requireReview?: boolean;
  mockFetch?: typeof fetch;
}

export interface PipelineRunResult {
  weekStart: string;
  sourcesProcessed: number;
  sourcesFailed: number;
  candidatesIngested: number;
  postsPublished: number;
  note?: string;
}

/**
 * Executes the weekly blog pipeline.
 * Idempotent by week key (Monday 06:00 UTC).
 */
export async function runWeeklyBlogPipeline(
  prisma: PrismaClient,
  options: PipelineOptions = {}
): Promise<PipelineRunResult> {
  const now = options.now || new Date();
  const weekStart = getWeekStart(now);
  const requireReview =
    options.requireReview ?? (process.env.BLOG_REQUIRE_REVIEW === "true");

  console.log(`[Blog Pipeline] Running weekly blog pipeline for week: ${weekStart}`);

  // 1. Check idempotency: if week already has published posts and not forced, return early
  const existingPublishedCount = await prisma.blogPost.count({
    where: {
      weekStart,
      status: "published",
    },
  });

  if (existingPublishedCount >= 6 && !options.force) {
    console.log(`[Blog Pipeline] Week ${weekStart} already has ${existingPublishedCount} published picks. Skipping.`);
    return {
      weekStart,
      sourcesProcessed: 0,
      sourcesFailed: 0,
      candidatesIngested: 0,
      postsPublished: existingPublishedCount,
      note: "Week already published (idempotent).",
    };
  }

  // 2. Fetch and ingest feeds from all enabled BlogSources
  const sources = await prisma.blogSource.findMany({
    where: { enabled: true },
  });

  let sourcesProcessed = 0;
  let sourcesFailed = 0;
  let candidatesIngested = 0;

  for (const source of sources) {
    try {
      const fetchRes = await fetchFeed(source.feedUrl, {
        etag: source.etag,
        lastModified: source.lastModified,
        mockFetch: options.mockFetch,
      });

      sourcesProcessed++;

      // Update source status
      try {
        await prisma.blogSource.update({
          where: { id: source.id },
          data: {
            lastFetchedAt: now,
            lastStatus: String(fetchRes.statusCode),
            failureCount: 0,
            etag: fetchRes.etag || source.etag,
            lastModified: fetchRes.lastModified || source.lastModified,
          },
        });
      } catch (statusErr: any) {
        console.warn(`[Blog Pipeline] Could not update source status for ${source.name}:`, statusErr.message);
      }

      if (fetchRes.notModified || !fetchRes.feed?.items || fetchRes.feed.items.length === 0) {
        continue;
      }

      // Process only the latest 30 items per feed to avoid iterating through historical archives
      const itemsToProcess = fetchRes.feed.items.slice(0, 30);
      const existingRecords = await prisma.blogPost.findMany({
        where: {
          canonicalUrl: { in: itemsToProcess.map((item) => item.canonicalUrl) },
        },
        select: { canonicalUrl: true },
      });
      const existingUrls = new Set(existingRecords.map((r) => r.canonicalUrl));

      for (const item of itemsToProcess) {
        if (existingUrls.has(item.canonicalUrl)) {
          continue;
        }

        // Deterministic relevance scoring
        const relevance = scoreRelevance(item.title, item.summary || item.content, item.categories);

        const hash = crypto.createHash("sha256").update(item.canonicalUrl).digest("hex").slice(0, 6);
        const slug = createBlogPostSlug(item.title, hash);

        await prisma.blogPost.create({
          data: {
            sourceId: source.id,
            canonicalUrl: item.canonicalUrl,
            slug,
            title: item.title,
            excerpt: (item.summary || item.title).slice(0, 500),
            publishedAt: item.publishedAt,
            publishedAtSource: item.publishedAt,
            tier: source.tier,
            tags: relevance.tags,
            relatedChecks: relevance.relatedChecks,
            relevanceScore: relevance.score,
            relevanceReasons: relevance.reasons,
            status: relevance.accepted ? "draft" : "rejected",
            weekStart: "",
          },
        });
        candidatesIngested++;
      }
    } catch (err: any) {
      sourcesFailed++;
      console.warn(`[Blog Pipeline] Source fetch failed for ${source.name} (${source.feedUrl}):`, err.message);
      try {
        const newFailures = source.failureCount + 1;
        await prisma.blogSource.update({
          where: { id: source.id },
          data: {
            failureCount: newFailures,
            enabled: newFailures < 5, // auto-disable after 5 consecutive failures
            lastStatus: "FAILED",
          },
        });
      } catch (dbErr: any) {
        console.warn(`[Blog Pipeline] Could not update failure status for ${source.name}:`, dbErr.message);
      }
    }
  }

  // 3. Selection of up to SIX picks
  // Gather all previously published URLs to avoid repeats
  const allPublished = await prisma.blogPost.findMany({
    where: {
      status: "published",
      weekStart: { not: weekStart },
    },
    select: { canonicalUrl: true },
  });
  const alreadyPublishedUrls = new Set(allPublished.map((p) => p.canonicalUrl));

  // Fetch available candidates (status != 'rejected', not already ranked in another week)
  const availableCandidates = await prisma.blogPost.findMany({
    where: {
      status: { in: ["draft", "published"] },
      OR: [
        { weekStart: "" },
        { weekStart },
      ],
    },
    include: { source: true },
  });

  const candidateInputs: CandidatePost[] = availableCandidates.map((c) => ({
    id: c.id,
    sourceId: c.sourceId,
    sourceName: c.source.name,
    canonicalUrl: c.canonicalUrl,
    title: c.title,
    summary: c.summary || c.excerpt || "",
    publishedAtSource: c.publishedAtSource || c.publishedAt || new Date(),
    tier: c.tier as 1 | 2,
    tags: Array.isArray(c.tags) ? (c.tags as string[]) : [],
    relatedChecks: Array.isArray(c.relatedChecks) ? (c.relatedChecks as string[]) : [],
    relevanceScore: c.relevanceScore,
    relevanceReasons: Array.isArray(c.relevanceReasons) ? (c.relevanceReasons as string[]) : [],
  }));

  const selection = selectWeeklyPicks(candidateInputs, { now, alreadyPublishedUrls });
  console.log(`[Blog Pipeline] Selected ${selection.selected.length} picks (window used: ${selection.windowDaysUsed} days).`);

  let postsPublished = 0;

  for (let i = 0; i < selection.selected.length; i++) {
    const pick = selection.selected[i]!;
    const rank = i + 1;

    let postRecord = availableCandidates.find((c) => c.id === pick.id);
    if (!postRecord) continue;

    // Generate summary if missing or incomplete
    let summary = postRecord.summary;
    let takeaways = Array.isArray(postRecord.takeaways) ? (postRecord.takeaways as string[]) : [];
    let whyItMatters = postRecord.whyItMatters;
    let generatedBy = postRecord.generatedBy as "deterministic" | "llm";

    if (!summary || summary.length < 50 || takeaways.length !== 3) {
      if (postRecord.source.name.includes("CISA") || postRecord.source.name.includes("Advisory")) {
        const generated = generateDeterministicSummary({
          title: postRecord.title,
          summary: postRecord.title,
          canonicalUrl: postRecord.canonicalUrl,
          sourceName: postRecord.source.name,
        });
        summary = generated.summary;
        takeaways = generated.takeaways;
        whyItMatters = generated.whyItMatters;
        generatedBy = "deterministic";
      } else {
        const generated = await generateLlmSummary(
          {
            title: postRecord.title,
            content: postRecord.title,
            canonicalUrl: postRecord.canonicalUrl,
            sourceHomepage: postRecord.source.homepage,
            sourceName: postRecord.source.name,
          },
          { mockFetch: options.mockFetch }
        );

        if (generated) {
          summary = generated.summary;
          takeaways = generated.takeaways;
          whyItMatters = generated.whyItMatters;
          generatedBy = generated.generatedBy;
        } else {
          // Fallback to deterministic if LLM failed
          const det = generateDeterministicSummary({
            title: postRecord.title,
            summary: postRecord.title,
            canonicalUrl: postRecord.canonicalUrl,
            sourceName: postRecord.source.name,
          });
          summary = det.summary;
          takeaways = det.takeaways;
          whyItMatters = det.whyItMatters;
          generatedBy = "deterministic";
        }
      }
    }

    // Never publish if a valid summary cannot be generated
    if (!summary || summary.trim().length === 0 || takeaways.length !== 3) {
      console.warn(`[Blog Pipeline] Skipping pick ${postRecord.id} (${postRecord.title}): valid summary could not be generated.`);
      await prisma.blogPost.update({
        where: { id: postRecord.id },
        data: { status: "draft" },
      });
      continue;
    }

    await prisma.blogPost.update({
      where: { id: postRecord.id },
      data: {
        weekStart,
        rank,
        summary,
        takeaways,
        whyItMatters,
        generatedBy,
        status: requireReview ? "draft" : "published",
      },
    });

    postsPublished++;
  }

  return {
    weekStart,
    sourcesProcessed,
    sourcesFailed,
    candidatesIngested,
    postsPublished,
    note: selection.note,
  };
}

/**
 * Kill switch: Unpublishes a post by slug.
 */
export async function unpublishBlogPost(slug: string, prisma: PrismaClient): Promise<boolean> {
  const post = await prisma.blogPost.findUnique({
    where: { slug },
  });

  if (!post) {
    return false;
  }

  await prisma.blogPost.update({
    where: { id: post.id },
    data: {
      status: "unpublished",
      rank: null,
    },
  });

  return true;
}
