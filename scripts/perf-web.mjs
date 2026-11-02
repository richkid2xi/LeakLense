/**
 * LeakLens Frontend Bundle Performance Analyzer
 * Inspects dist/ assets, computes uncompressed and gzip sizes per chunk.
 */

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const DIST_DIR = path.resolve('apps/web/dist')

async function analyze() {
  console.log(`\n=== LeakLens Frontend Bundle Analysis ===`)
  if (!fs.existsSync(DIST_DIR)) {
    console.error(`Dist directory ${DIST_DIR} not found. Run 'pnpm --filter @leaklens/web build' first.`)
    process.exit(1)
  }

  const assetsDir = path.join(DIST_DIR, 'assets')
  const files = fs.readdirSync(assetsDir)

  const rows = []
  let totalRaw = 0
  let totalGzip = 0

  for (const file of files) {
    const fullPath = path.join(assetsDir, file)
    const stat = fs.statSync(fullPath)
    if (!stat.isFile()) continue

    const content = fs.readFileSync(fullPath)
    const gzipSize = zlib.gzipSync(content).length

    totalRaw += stat.size
    totalGzip += gzipSize

    rows.push({
      file,
      rawKb: (stat.size / 1024).toFixed(2),
      gzipKb: (gzipSize / 1024).toFixed(2),
      type: file.endsWith('.js') ? 'JavaScript' : file.endsWith('.css') ? 'CSS' : 'Asset',
    })
  }

  rows.sort((a, b) => parseFloat(b.rawKb) - parseFloat(a.rawKb))
  console.table(rows)

  console.log(`Total Assets Size: ${(totalRaw / 1024).toFixed(2)} KB`)
  console.log(`Total Gzip Wire Size: ${(totalGzip / 1024).toFixed(2)} KB\n`)

  const jsRows = rows.filter((r) => r.type === 'JavaScript')
  const largestJs = jsRows[0]
  if (largestJs && parseFloat(largestJs.rawKb) > 500) {
    console.warn(`[WARNING] Largest JS chunk is ${largestJs.rawKb} KB (> 500 KB limit). Code-splitting required!`)
  }

  return { totalRaw, totalGzip, rows }
}

analyze().catch((err) => {
  console.error('Bundle analysis failed:', err)
  process.exit(1)
})

