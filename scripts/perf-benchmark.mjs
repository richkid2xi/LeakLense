/**
 * LeakLens API Benchmark Script (Zero external dependencies)
 * Measures per-endpoint latency p50, p95, min, max, and requests/sec.
 */

const API_BASE = process.env.API_BASE_URL || 'http://localhost:3001'
const CONCURRENCY = parseInt(process.env.CONCURRENCY || '5', 10)
const REQUESTS_PER_ENDPOINT = parseInt(process.env.REQUESTS || '100', 10)

async function measureEndpoint(name, url, options = {}) {
  const timings = []
  let errorCount = 0

  async function worker(count) {
    for (let i = 0; i < count; i++) {
      const start = performance.now()
      try {
        const res = await fetch(url, options)
        await res.text()
        const duration = performance.now() - start
        if (res.ok || res.status === 404 || res.status === 400) {
          timings.push(duration)
        } else {
          errorCount++
        }
      } catch (err) {
        errorCount++
      }
    }
  }

  const perWorker = Math.floor(REQUESTS_PER_ENDPOINT / CONCURRENCY)
  const startTime = performance.now()
  const workers = []
  for (let w = 0; w < CONCURRENCY; w++) {
    workers.push(worker(perWorker))
  }
  await Promise.all(workers)
  const totalWallTimeMs = performance.now() - startTime

  timings.sort((a, b) => a - b)
  const count = timings.length
  if (count === 0) {
    return { name, p50: 0, p95: 0, min: 0, max: 0, rps: 0, errorCount }
  }

  const p50 = timings[Math.floor(count * 0.5)]
  const p95 = timings[Math.floor(count * 0.95)]
  const min = timings[0]
  const max = timings[count - 1]
  const rps = (count / (totalWallTimeMs / 1000)).toFixed(1)

  return {
    name,
    p50: p50.toFixed(2),
    p95: p95.toFixed(2),
    min: min.toFixed(2),
    max: max.toFixed(2),
    rps,
    samples: count,
    errorCount,
  }
}

async function runBenchmark() {
  console.log(`\n=== LeakLens API Performance Benchmark ===`)
  console.log(`Target: ${API_BASE}`)
  console.log(`Concurrency: ${CONCURRENCY} | Requests per endpoint: ${REQUESTS_PER_ENDPOINT}\n`)

  const endpoints = [
    {
      name: 'Health Check (GET /healthz)',
      url: `${API_BASE}/healthz`,
      options: { method: 'GET' },
    },
    {
      name: 'Readiness with DB Probe (GET /readyz)',
      url: `${API_BASE}/readyz`,
      options: { method: 'GET' },
    },
    {
      name: 'Public Badge Verify (POST /badges/verify)',
      url: `${API_BASE}/badges/verify`,
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: 'example.com' }),
      },
    },
  ]

  const results = []
  for (const ep of endpoints) {
    process.stdout.write(`Benchmarking ${ep.name}... `)
    const res = await measureEndpoint(ep.name, ep.url, ep.options)
    console.log(`done. (p50: ${res.p50}ms, p95: ${res.p95}ms)`)
    results.push(res)
  }

  console.log(`\n--- Results Table ---`)
  console.table(results)
  return results
}

runBenchmark().catch((err) => {
  console.error('Benchmark failed:', err)
  process.exit(1)
})

