/**
 * LeakLens Scan Precomputed Counts Backfill Script
 * 
 * Scans historical completed scans and updates the metrics field
 * with precomputed severityCounts and checksSummary.
 */

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function backfill() {
  console.log(`\n=== LeakLens Scan Summary Backfill ===`)
  const startTime = Date.now()

  const completedScans = await prisma.scan.findMany({
    where: { status: 'completed' },
    select: {
      id: true,
      metrics: true,
      findings: {
        select: { severity: true },
      },
      checkRuns: {
        select: { status: true },
      },
    },
  })

  console.log(`Found ${completedScans.length} completed scans to inspect/backfill.`)
  let updatedCount = 0

  for (const scan of completedScans) {
    const existingMetrics = (scan.metrics as any) || {}
    if (existingMetrics.severityCounts && existingMetrics.checksSummary) {
      continue // Already backfilled
    }

    const severityCounts = {
      critical: scan.findings.filter((f) => f.severity.toLowerCase() === 'critical').length,
      high: scan.findings.filter((f) => f.severity.toLowerCase() === 'high').length,
      medium: scan.findings.filter((f) => f.severity.toLowerCase() === 'medium').length,
      low: scan.findings.filter((f) => f.severity.toLowerCase() === 'low').length,
    }

    const checksSummary = {
      total: scan.checkRuns.length,
      passed: scan.checkRuns.filter((c) => c.status === 'passed').length,
      issue_found: scan.checkRuns.filter((c) => c.status === 'issue_found').length,
      could_not_test: scan.checkRuns.filter((c) => c.status.toLowerCase().replace(/['\s_-]/g, '') === 'couldnottest').length,
      not_applicable: scan.checkRuns.filter((c) => c.status === 'not_applicable').length,
    }

    await prisma.scan.update({
      where: { id: scan.id },
      data: {
        metrics: {
          ...existingMetrics,
          severityCounts,
          checksSummary,
        },
      },
    })
    updatedCount++
  }

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1)
  console.log(`✓ Backfill complete: ${updatedCount} scans updated in ${durationSec}s!\n`)
}

backfill()
  .catch((err) => {
    console.error('Backfill error:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

