import PgBoss from 'pg-boss'
import { getDatabaseSslConfig } from '@leaklens/security'
import { PrismaClient } from '@prisma/client'
import { computeFindingFingerprint } from '@leaklens/shared'
import { runScan as defaultRunScan } from './pipeline/engine'

import { runWeeklyBlogPipeline } from './blog/pipeline'

export const RUN_SCAN_JOB = 'run-scan'
export const BLOG_WEEKLY_JOB = 'blog-weekly-pipeline'

export interface RunScanJobData {
  scanId: string
  domainId: string
  verifiedHostname: string
  targetUrl?: string
}

export async function createWorkerQueue(connectionString?: string): Promise<PgBoss> {
  const conn =
    connectionString || process.env.DATABASE_URL || 'postgres://localhost:5432/leaklens'
  const ssl = getDatabaseSslConfig(conn)
  const isSsl = Boolean(ssl)
  const sanitizedConn = isSsl ? conn.replace(/[?&]sslmode=[^&]+/, '') : conn
  const boss = new PgBoss({
    connectionString: sanitizedConn,
    ssl,
    max: 2,
  })

  boss.on('error', error => {
    console.error('pg-boss worker error:', error)
  })

  return boss
}

/**
 * Processes a single scan job. Re-verifies domain ownership and expiry,
 * executes the scan engine, and persists CheckRuns, Findings, and Metrics to Prisma.
 */
export async function processScanJob(
  jobData: RunScanJobData,
  prisma: PrismaClient,
  scanRunner = defaultRunScan,
): Promise<void> {
  const { scanId, domainId, verifiedHostname, targetUrl } = jobData
  const target = targetUrl || `https://${verifiedHostname}`

  // 0. Ensure scan exists and is not already completed
  if (prisma.scan?.findUnique) {
    const currentScan = await prisma.scan.findUnique({
      where: { id: scanId },
      select: { status: true },
    })
    if (currentScan?.status === 'completed') {
      return
    }
  }

  // 1. Fetch domain and re-validate verification status & 30-day expiry (Amendment e)
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
  })

  if (!domain) {
    await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: 'failed',
        errorMessage: `Domain with ID ${domainId} was not found.`,
      },
    })
    return
  }

  const isVerified = domain.status === 'verified' && Boolean(domain.verifiedAt)
  const isExpired = !domain.expiresAt || domain.expiresAt.getTime() <= Date.now()

  if (!isVerified || isExpired) {
    const reason = !isVerified
      ? `Domain '${domain.hostname}' is not verified. Complete ownership verification before initiating a scan.`
      : `Verification for domain '${domain.hostname}' has expired (30-day limit). Re-verify ownership before scanning.`

    if (isVerified && isExpired) {
      await prisma.domain.update({
        where: { id: domain.id },
        data: { status: 'expired' },
      })
    }

    await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: 'failed',
        errorMessage: reason,
      },
    })
    return
  }

  // 2. Mark scan as running
  await prisma.scan.update({
    where: { id: scanId },
    data: {
      status: 'running',
      startedAt: new Date(),
      errorMessage: null,
    },
  })

  try {
    // 3. Execute scan engine with stage tracking
    const onProgress = async (stage: string, stepIndex: number) => {
      try {
        await prisma.scan.update({
          where: { id: scanId },
          data: {
            metrics: {
              stage,
              stepIndex,
            },
          },
        })
      } catch {
        // Non-blocking progress update
      }
    }

    const result = await scanRunner(target, verifiedHostname, { onProgress })

    // 4. Precompute summary counts to eliminate N+1 reads & joins in dashboards and history
    const severityCounts = {
      critical: result.findings.filter((f) => f.severity.toLowerCase() === 'critical').length,
      high: result.findings.filter((f) => f.severity.toLowerCase() === 'high').length,
      medium: result.findings.filter((f) => f.severity.toLowerCase() === 'medium').length,
      low: result.findings.filter((f) => f.severity.toLowerCase() === 'low').length,
    }
    const checksSummary = {
      total: result.checks.length,
      passed: result.checks.filter((c) => c.status === 'passed').length,
      issue_found: result.checks.filter((c) => c.status === 'issue_found').length,
      could_not_test: result.checks.filter((c) => c.status === 'could_not_test').length,
      not_applicable: result.checks.filter((c) => c.status === 'not_applicable').length,
    }

    // 5. Persist check runs (batch insert where supported)
    if (result.checks.length > 0) {
      if (typeof (prisma.checkRun as any)?.createMany === 'function') {
        await (prisma.checkRun as any).createMany({
          data: result.checks.map((check) => ({
            scanId,
            checkId: check.id ?? check.checkId ?? 'LL-UNKNOWN',
            title: check.label ?? check.title ?? check.id ?? 'Security Check',
            status: check.status,
            reason: check.reason ?? null,
          })),
        })
      } else {
        for (const check of result.checks) {
          await prisma.checkRun.create({
            data: {
              scanId,
              checkId: check.id ?? check.checkId ?? 'LL-UNKNOWN',
              title: check.label ?? check.title ?? check.id ?? 'Security Check',
              status: check.status,
              reason: check.reason ?? null,
            },
          })
        }
      }
    }

    // 6. Persist findings (batch insert where supported)
    if (result.findings.length > 0) {
      if (typeof (prisma.finding as any)?.createMany === 'function') {
        await (prisma.finding as any).createMany({
          data: result.findings.map((finding) => ({
            scanId,
            type: finding.type,
            fingerprint:
              (finding as any).fingerprint ||
              computeFindingFingerprint(verifiedHostname, finding),
            severity: finding.severity,
            status: finding.status,
            location: finding.location,
            title: finding.title,
            meaning: finding.meaning,
            why: finding.why,
            maskedEvidence: finding.maskedEvidence as any,
            technicalSteps: finding.technicalSteps as any,
            verificationSteps: finding.verificationSteps as any,
            references: finding.references as any,
            metadata: (finding.metadata as any) || {},
          })),
        })
      } else {
        for (const finding of result.findings) {
          const fingerprint =
            (finding as any).fingerprint ||
            computeFindingFingerprint(verifiedHostname, finding)

          await prisma.finding.create({
            data: {
              scanId,
              type: finding.type,
              fingerprint,
              severity: finding.severity,
              status: finding.status,
              location: finding.location,
              title: finding.title,
              meaning: finding.meaning,
              why: finding.why,
              maskedEvidence: finding.maskedEvidence as any,
              technicalSteps: finding.technicalSteps as any,
              verificationSteps: finding.verificationSteps as any,
              references: finding.references as any,
              metadata: finding.metadata as any,
            },
          })
        }
      }
    }

    // 7. Complete scan record with precomputed metrics
    await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: 'completed',
        finishedAt: new Date(),
        detectedStack: result.detectedStack,
        exposureScore: result.exposureScore,
        scoreVersion: (result as any).scoreVersion || '1.0.0',
        metrics: {
          ...(result.metrics || {}),
          severityCounts,
          checksSummary,
        },
      },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown scan pipeline error'
    await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: 'failed',
        errorMessage: message,
      },
    })
  }
}

/**
 * Registers the pg-boss scan worker listener.
 */
export async function registerScanWorker(
  boss: PgBoss,
  prismaClient?: PrismaClient,
): Promise<void> {
  const prisma = prismaClient || new PrismaClient()

  await boss.work<RunScanJobData>(RUN_SCAN_JOB, async jobs => {
    const jobList = Array.isArray(jobs) ? jobs : [jobs]
    for (const job of jobList) {
      await processScanJob(job.data, prisma)
    }
  })
}

/**
 * Registers the pg-boss blog weekly pipeline worker and schedules Monday 06:00 UTC execution.
 */
export async function registerBlogWorker(
  boss: PgBoss,
  prismaClient?: PrismaClient,
): Promise<void> {
  const prisma = prismaClient || new PrismaClient()

  try {
    await boss.createQueue(BLOG_WEEKLY_JOB).catch(() => {})
    await boss.schedule(BLOG_WEEKLY_JOB, '0 6 * * 1', {})
  } catch (err: any) {
    console.warn('Notice: pg-boss schedule call for blog weekly job:', err.message)
  }

  await boss.work(BLOG_WEEKLY_JOB, async () => {
    console.log('[pg-boss] Triggering scheduled weekly blog pipeline...')
    await runWeeklyBlogPipeline(prisma)
  })
}
