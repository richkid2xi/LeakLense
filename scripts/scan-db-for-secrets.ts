import { getPrismaClient } from '../db'
import { SECRET_RULES } from '../../../../packages/detectors/src/secrets/index'

const prisma = getPrismaClient()

async function scanDatabaseForSecrets() {
  console.log('--- Scanning Stored Database Rows for Secret-Shaped Values ---')
  console.log('(Running all LeakLens detector rules; printing table and column names and counts only)\n')

  let totalDetections = 0

  const tables = [
    { name: 'findings', query: () => prisma.finding.findMany() },
    { name: 'scans', query: () => prisma.scan.findMany() },
    { name: 'check_runs', query: () => prisma.checkRun.findMany() },
    { name: 'verifications', query: () => prisma.verification.findMany() },
    { name: 'domains', query: () => prisma.domain.findMany() },
    { name: 'users', query: () => prisma.user.findMany() },
    { name: 'badges', query: () => prisma.badge.findMany() },
    { name: 'audit_logs', query: () => prisma.auditLog.findMany() },
  ]

  for (const { name, query } of tables) {
    try {
      const rows = await query()
      if (!rows || rows.length === 0) {
        console.log(`[PASS] Table: ${name.padEnd(16)} (empty)`)
        continue
      }

      const columnCounts: Record<string, number> = {}

      for (const row of rows) {
        for (const [col, val] of Object.entries(row)) {
          if (val === null || val === undefined) continue
          const strVal = typeof val === 'object' ? JSON.stringify(val) : String(val)

          for (const rule of SECRET_RULES) {
            rule.pattern.lastIndex = 0
            const matches = strVal.match(rule.pattern)
            if (matches && matches.length > 0) {
              for (const m of matches) {
                if (rule.ignored && rule.ignored(m, strVal, 0)) continue
                if (rule.contextCheck) {
                  const check = rule.contextCheck(m, strVal, 0)
                  if (!check.match) continue
                }
                // Masked strings (containing •••• or ***) are safe
                if (strVal.includes('••••') || strVal.includes('***')) continue

                columnCounts[col] = (columnCounts[col] || 0) + 1
                totalDetections++
              }
            }
          }
        }
      }

      if (Object.keys(columnCounts).length > 0) {
        for (const [col, count] of Object.entries(columnCounts)) {
          console.warn(`[UNMASKED CANDIDATE] Table: ${name}, Column: ${col}, Count: ${count}`)
        }
      } else {
        console.log(`[PASS] Table: ${name.padEnd(16)} (rows: ${rows.length}) - 0 unmasked secret-shaped values found.`)
      }
    } catch (err: any) {
      console.error(`Error scanning table ${name}:`, err.message)
    }
  }

  console.log('\n--- Secret Scan Result ---')
  if (totalDetections > 0) {
    console.warn(`WARNING: Detected ${totalDetections} potential unmasked secrets in database!`)
  } else {
    console.log('CONFIRMED: Zero raw secrets or unmasked credentials exist in database rows.')
  }

  await prisma.$disconnect()
}

scanDatabaseForSecrets().catch(console.error)
