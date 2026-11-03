import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../apps/api/.env") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "apps/api/.env") });

import { getPrismaClient } from "../apps/api/src/db";
import { runWeeklyBlogPipeline } from "../apps/worker/src/blog/pipeline";
import { scoreRelevance } from "../apps/worker/src/blog/relevanceScorer";
import { getWeekStart } from "../packages/shared/src/index";

async function main() {
  const targetWeek = process.argv[2] || getWeekStart(new Date());
  console.log(`[Reprocess] Starting blog week reprocess for week: ${targetWeek}`);

  const prisma = getPrismaClient();

  try {
    // 1. Fetch all posts to re-score according to updated relevance rules
    const allPosts = await prisma.blogPost.findMany();
    console.log(`[Reprocess] Re-evaluating ${allPosts.length} posts against tightened relevance gate...`);

    let rejectedCount = 0;
    let retainedCount = 0;

    // Filter to only posts that actually require an update
    const updates: Array<() => Promise<any>> = [];

    for (const post of allPosts) {
      // Score based on real title and real feed excerpt (do NOT pass derived post.tags as categories!)
      const rel = scoreRelevance(
        post.title,
        post.excerpt || post.title,
        []
      );

      const isCurrentWeek = post.weekStart === targetWeek;
      const hasOldTemplate = post.summary?.includes("The cybersecurity advisory regarding");
      const targetStatus = rel.accepted ? (isCurrentWeek ? "draft" : post.status) : "rejected";
      const targetRank = isCurrentWeek ? null : post.rank;
      const targetWeekStart = isCurrentWeek ? "" : post.weekStart;

      if (!rel.accepted) {
        rejectedCount++;
      } else {
        retainedCount++;
      }

      // Only update if changed or old template detected
      const hasChanged =
        post.relevanceScore !== rel.score ||
        post.status !== targetStatus ||
        post.rank !== targetRank ||
        post.weekStart !== targetWeekStart ||
        hasOldTemplate;

      if (hasChanged) {
        updates.push(() =>
          prisma.blogPost.update({
            where: { id: post.id },
            data: {
              relevanceScore: rel.score,
              relevanceReasons: rel.reasons,
              tags: rel.tags,
              relatedChecks: rel.relatedChecks,
              status: targetStatus,
              rank: targetRank,
              weekStart: targetWeekStart,
              ...(hasOldTemplate ? { summary: "", takeaways: [] } : {}),
            },
          })
        );
      }
    }

    console.log(`[Reprocess] Scored ${allPosts.length} posts: ${retainedCount} qualified, ${rejectedCount} rejected (${updates.length} require DB update).`);

    // Execute updates sequentially to respect Supabase session connection limits
    let done = 0;
    for (const fn of updates) {
      await fn();
      done++;
      if (done % 25 === 0 || done === updates.length) {
        console.log(`[Reprocess] Applied ${done} / ${updates.length} updates...`);
      }
    }

    // 2. Re-run the weekly pipeline for the target week
    const targetDate = new Date(`${targetWeek}T06:00:00Z`);
    console.log(`[Reprocess] Re-running weekly pipeline for week ${targetWeek}...`);

    const result = await runWeeklyBlogPipeline(prisma, {
      force: true,
      now: targetDate,
    });

    console.log("[Reprocess Result]", result);

    // 3. Print the active picks for this week
    const activePicks = await prisma.blogPost.findMany({
      where: {
        weekStart: targetWeek,
        status: "published",
      },
      orderBy: { rank: "asc" },
      include: { source: true },
    });

    console.log(`\n=== Published Picks for Week ${targetWeek} (${activePicks.length}) ===`);
    activePicks.forEach((p) => {
      console.log(`[Rank ${p.rank}] ${p.title} (${p.source.name}, Score: ${p.relevanceScore})`);
      console.log(`         Teaser: ${p.summary?.match(/^.+?\.(?=\s|$)/)?.[0] || p.summary?.slice(0, 100)}...`);
    });
  } catch (err: any) {
    console.error("[Reprocess Failed]:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
