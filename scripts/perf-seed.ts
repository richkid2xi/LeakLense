/**
 * LeakLens Performance Test Seeding Script
 * 
 * Generates realistic performance test volume:
 * - 50 Users
 * - 200 Domains (4 per user, with verifications & badges)
 * - 5,000 Scans (25 per domain)
 * - 50,000 Findings (10 per scan)
 * - 20,000 AuditLog entries
 * 
 * SAFETY NOTICE:
 * To protect production databases from unintentional data bloat,
 * this script requires confirmation if pointed at a non-local database,
 * or the environment variable PERF_SEED_CONFIRMED=true.
 */

import { PrismaClient } from '@prisma/client'
import { randomUUID } from 'node:crypto'

const prisma = new PrismaClient()

const TOTAL_USERS = 50
const DOMAINS_PER_USER = 4 // Total 200 domains
const SCANS_PER_DOMAIN = 25 // Total 5,000 scans
const FINDINGS_PER_SCAN = 10 // Total 50,000 findings
const AUDIT_LOGS_TOTAL = 20000

const SEVERITIES = ['critical', 'high', 'medium', 'low'] as const
const FINDING_TYPES = [
  'LL-SECRET-OPENAI',
  'LL-SECRET-STRIPE',
  'LL-SECRET-SUPABASE',
  'LL-SECRET-AWS',
  'LL-EXPOSURE-ENV',
  'LL-EXPOSURE-GIT',
  'LL-EXPOSURE-SOURCEMAP',
  'LL-CORS-WILDCARD',
]

async function seed() {
  const dbUrl = process.env.DATABASE_URL || ''
  const isLocal = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1')

  console.log(`\n=== LeakLens Performance Volume Seeding ===`)
  console.log(`Target database: ${dbUrl.replace(/:[^:@]+@/, ':****@')}`)

  if (!isLocal && process.env.PERF_SEED_CONFIRMED !== 'true') {
    console.error(`\n[ABORTED] Database appears to be non-local/production.`)
    console.error(`To seed a remote staging database, run with PERF_SEED_CONFIRMED=true`)
    console.error(`Example: PERF_SEED_CONFIRMED=true pnpm perf:seed\n`)
    process.exit(1)
  }

  const startTime = Date.now()

  console.log(`1. Seeding ${TOTAL_USERS} users...`)
  const userIds: string[] = []
  for (let i = 0; i < TOTAL_USERS; i++) {
    const id = randomUUID()
    userIds.push(id)
    await prisma.user.upsert({
      where: { email: `perf_user_${i}@example.com` },
      create: {
        id,
        email: `perf_user_${i}@example.com`,
        name: `Performance User ${i}`,
        role: 'user',
      },
      update: {},
    })
  }

  console.log(`2. Seeding ${TOTAL_USERS * DOMAINS_PER_USER} domains with badges...`)
  const domainIds: string[] = []
  for (const userId of userIds) {
    for (let d = 0; d < DOMAINS_PER_USER; d++) {
      const hostname = `perf-site-${userId.slice(0, 6)}-${d}.example.org`
      const domain = await prisma.domain.upsert({
        where: { hostname },
        create: {
          userId,
          hostname,
          status: 'verified',
          verifiedAt: new Date(),
        },
        update: {},
      })
      domainIds.push(domain.id)

      await prisma.badge.upsert({
        where: { domainId: domain.id },
        create: {
          domainId: domain.id,
          publicId: `badge_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
          enabled: true,
          displayMode: 'neutral',
          style: 'light',
        },
        update: {},
      })
    }
  }

  console.log(`3. Seeding ${TOTAL_USERS * DOMAINS_PER_USER * SCANS_PER_DOMAIN} scans in batches...`)
  const scanIds: string[] = []
  const scanBatchSize = 100
  let currentScanBatch: any[] = []

  for (const domainId of domainIds) {
    for (let s = 0; s < SCANS_PER_DOMAIN; s++) {
      const scanId = randomUUID()
      scanIds.push(scanId)
      currentScanBatch.push({
        id: scanId,
        domainId,
        status: 'completed',
        exposureScore: Math.floor(Math.random() * 60) + 40,
        scoreVersion: '1.0.0',
        startedAt: new Date(Date.now() - (s * 3600000)),
        finishedAt: new Date(Date.now() - (s * 3600000) + 12000),
        detectedStack: ['React', 'Next.js', 'Vercel'],
        metrics: { assetsFetched: 15, bytesRead: 1200000, requestsMade: 18 },
      })

      if (currentScanBatch.length >= scanBatchSize) {
        await prisma.scan.createMany({ data: currentScanBatch })
        currentScanBatch = []
      }
    }
  }
  if (currentScanBatch.length > 0) {
    await prisma.scan.createMany({ data: currentScanBatch })
  }

  console.log(`4. Seeding ${scanIds.length * FINDINGS_PER_SCAN} findings in batches...`)
  const findingBatchSize = 500
  let currentFindingBatch: any[] = []

  for (const scanId of scanIds) {
    for (let f = 0; f < FINDINGS_PER_SCAN; f++) {
      const severity = SEVERITIES[f % SEVERITIES.length]!
      const type = FINDING_TYPES[f % FINDING_TYPES.length]!
      currentFindingBatch.push({
        id: randomUUID(),
        scanId,
        type,
        severity,
        status: 'open',
        location: `https://example.org/assets/chunk-${f}.js`,
        fingerprint: `fp_${randomUUID().replace(/-/g, '').slice(0, 24)}`,
        title: `Exposed credential pattern (${type})`,
        meaning: 'Publicly readable token found in production asset bundle.',
        why: 'Exposed credentials permit unauthorized access to backend APIs.',
        maskedEvidence: { match: '••••••••', keyPrefix: 'sk_live' },
        technicalSteps: ['Rotate leaked token', 'Invalidate previous session'],
        verificationSteps: ['Rescan domain', 'Confirm 0 findings'],
      })

      if (currentFindingBatch.length >= findingBatchSize) {
        await prisma.finding.createMany({ data: currentFindingBatch })
        currentFindingBatch = []
      }
    }
  }
  if (currentFindingBatch.length > 0) {
    await prisma.finding.createMany({ data: currentFindingBatch })
  }

  console.log(`5. Seeding ${AUDIT_LOGS_TOTAL} audit log entries in batches...`)
  const auditBatchSize = 1000
  let currentAuditBatch: any[] = []

  for (let a = 0; a < AUDIT_LOGS_TOTAL; a++) {
    const userId = userIds[a % userIds.length]!
    currentAuditBatch.push({
      id: randomUUID(),
      userId,
      action: a % 2 === 0 ? 'scan.completed' : 'domain.verified',
      hostname: `perf-site-${a % 200}.example.org`,
      ip: '127.0.0.1',
      metadata: { durationMs: 1420 },
      timestamp: new Date(Date.now() - (a * 60000)),
    })

    if (currentAuditBatch.length >= auditBatchSize) {
      await prisma.auditLog.createMany({ data: currentAuditBatch })
      currentAuditBatch = []
    }
  }
  if (currentAuditBatch.length > 0) {
    await prisma.auditLog.createMany({ data: currentAuditBatch })
  }

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1)
  console.log(`\n✓ Performance volume seed completed in ${durationSec}s!`)
  console.log(`- Users: ${userIds.length}`)
  console.log(`- Domains: ${domainIds.length}`)
  console.log(`- Scans: ${scanIds.length}`)
  console.log(`- Findings: ${scanIds.length * FINDINGS_PER_SCAN}`)
  console.log(`- Audit Logs: ${AUDIT_LOGS_TOTAL}\n`)
}

seed()
  .catch((err) => {
    console.error('Seed error:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

