import dotenv from "dotenv";
dotenv.config({ path: "apps/api/.env" });
dotenv.config();

import { getPrismaClient } from "../apps/api/src/db";
import { runWeeklyBlogPipeline } from "../apps/worker/src/blog/pipeline";

async function main() {
  const force = process.argv.includes("--force");
  const prisma = getPrismaClient();

  try {
    const result = await runWeeklyBlogPipeline(prisma, { force });
    console.log("[Pipeline Run Result]", result);
  } catch (err: any) {
    console.error("Pipeline failed:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
