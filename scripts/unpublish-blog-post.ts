import dotenv from "dotenv";
dotenv.config({ path: "apps/api/.env" });
dotenv.config();

import { getPrismaClient } from "../apps/api/src/db";
import { unpublishBlogPost } from "../apps/worker/src/blog/pipeline";

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error("Usage: pnpm blog:unpublish <slug>");
    process.exit(1);
  }

  const prisma = getPrismaClient();
  try {
    const success = await unpublishBlogPost(slug, prisma);
    if (success) {
      console.log(`Successfully unpublished blog post with slug: "${slug}"`);
    } else {
      console.error(`Blog post with slug "${slug}" not found.`);
      process.exit(1);
    }
  } catch (err: any) {
    console.error(`Failed to unpublish post:`, err.message);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
