import dotenv from "dotenv";
dotenv.config();

import PgBoss from "pg-boss";
import { getDatabaseSslConfig } from "@leaklens/security";
import { createApp } from "./app";
import { getPrismaClient } from "./db";
import { registerScanWorker, processScanJob } from "@leaklens/worker";

const port = process.env.PORT || 3001;

async function bootstrap() {
  const prisma = getPrismaClient();

  // Direct execution fallback if pg-boss is unavailable or to guarantee immediate scanning
  let scanEnqueuer = async (data: { scanId: string; domainId: string; verifiedHostname: string }) => {
    setImmediate(async () => {
      try {
        console.log(`[Scan Engine] Running scan directly for ${data.verifiedHostname} (scanId: ${data.scanId})`);
        await processScanJob(data, prisma);
      } catch (err) {
        console.error(`[Scan Engine] Scan failed for ${data.verifiedHostname}:`, err);
      }
    });
  };

  if (process.env.DATABASE_URL) {
    try {
      const ssl = getDatabaseSslConfig(process.env.DATABASE_URL);
      const isSsl = Boolean(ssl);
      const sanitizedConn = isSsl ? process.env.DATABASE_URL.replace(/[?&]sslmode=[^&]+/, '') : process.env.DATABASE_URL;
      const boss = new PgBoss({
        connectionString: sanitizedConn,
        ssl,
        max: 2,
      });
      boss.on("error", (error) => console.error("pg-boss queue error:", error));
      await boss.start();
      console.log("pg-boss connected to scan queue.");

      // Register worker inside the API server so scans run reliably without requiring a separate process
      await registerScanWorker(boss, prisma);
      console.log("pg-boss scan worker registered in API server.");

      scanEnqueuer = async (data: { scanId: string; domainId: string; verifiedHostname: string }) => {
        // Run immediately in background to guarantee real-time progress and zero delay
        setImmediate(async () => {
          try {
            console.log(`[Scan Engine] Initiating scan for ${data.verifiedHostname} (scanId: ${data.scanId})`);
            await processScanJob(data, prisma);
          } catch (err) {
            console.error(`[Scan Engine] Scan direct execution failed for ${data.verifiedHostname}:`, err);
          }
        });
        // Also send to pg-boss for persistent audit/queue logging
        try {
          await boss.send("run-scan", data);
        } catch (e) {
          console.warn("[Scan Engine] Could not persist to pg-boss queue, direct execution running:", e);
        }
      };
    } catch (err) {
      console.warn("Could not connect pg-boss queue, proceeding with direct background execution:", err);
    }
  }

  // Auto-resume any stalled or pending scans on startup
  try {
    const stalledScans = await prisma.scan.findMany({
      where: {
        status: { in: ["pending", "running"] },
      },
      include: { domain: true },
    });
    for (const stalled of stalledScans) {
      if (stalled.domain) {
        console.log(`[Startup Recovery] Resuming stalled scan ${stalled.id} (${stalled.domain.hostname})`);
        setImmediate(() =>
          processScanJob(
            {
              scanId: stalled.id,
              domainId: stalled.domain!.id,
              verifiedHostname: stalled.domain!.hostname,
            },
            prisma
          ).catch((e) => console.error(`[Startup Recovery] Failed for ${stalled.id}:`, e))
        );
      }
    }
  } catch (err) {
    console.warn("[Startup Recovery] Could not check stalled scans:", err);
  }

  const app = createApp({ prisma, scanEnqueuer });

  const server = app.listen(port, () => {
    console.log(`LeakLens API server running on port ${port}`);
  });

  // Guard against slowloris and stalled connections
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
}

bootstrap().catch((err) => {
  console.error("Failed to start LeakLens API:", err);
  process.exit(1);
});
