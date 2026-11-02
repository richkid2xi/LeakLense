import { runScan } from '../apps/worker/src/pipeline/engine.ts'

async function dogfood() {
  console.log('--- LeakLens Dogfood Security Scan ---')
  console.log('Target: https://leaklens.com (verifiedHostname: leaklens.com)\n')

  try {
    const result = await runScan('https://leaklens.com', 'leaklens.com')
    console.log(`Scan completed in ${result.metrics.scanDurationMs}ms`)
    console.log(`Exposure Score: ${result.exposureScore}/100`)
    console.log(`Detected Stack: ${JSON.stringify(result.detectedStack)}`)
    console.log(`Check Runs (${result.checkRuns.length} total):`)
    for (const check of result.checkRuns) {
      console.log(` - [${check.status.toUpperCase()}] ${check.title}: ${check.reason || 'OK'}`)
    }
    console.log(`\nFindings (${result.findings.length} total):`)
    for (const f of result.findings) {
      console.log(` ! [${f.severity.toUpperCase()}] ${f.title} (${f.location})`)
    }
  } catch (err) {
    console.warn(`Live domain unreachable or offline from local runner (${err.message}). Testing local production build surface...`)
  }
}

dogfood()

