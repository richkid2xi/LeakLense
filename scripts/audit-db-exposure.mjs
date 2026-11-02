import fs from 'fs'
import path from 'path'

function loadEnv() {
  const envFiles = ['.env', 'apps/api/.env']
  const env = {}
  for (const rel of envFiles) {
    const full = path.resolve(rel)
    if (fs.existsSync(full)) {
      const lines = fs.readFileSync(full, 'utf8').split('\n')
      for (const line of lines) {
        const trimmed = line.trim()
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
          const idx = trimmed.indexOf('=')
          const key = trimmed.slice(0, idx).trim()
          let val = trimmed.slice(idx + 1).trim()
          if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1)
          }
          if (!env[key]) env[key] = val
        }
      }
    }
  }
  return env
}

const env = loadEnv()
const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY

if (!url || !anon) {
  console.error('Missing Supabase URL or Anon Key')
  process.exit(1)
}

const tables = [
  'users',
  'domains',
  'verifications',
  'scans',
  'check_runs',
  'findings',
  'audit_logs',
  'subscriptions',
  'badges',
  'blog_posts',
  'blog_sources',
]

async function probeSupabaseDataApi() {
  console.log(`Auditing Supabase Data API (PostgREST) Exposure at: ${url}`)
  let exposedCount = 0

  for (const table of tables) {
    try {
      const endpoint = `${url}/rest/v1/${table}?select=*&limit=1`
      const res = await fetch(endpoint, {
        headers: {
          apikey: anon,
          Authorization: `Bearer ${anon}`,
          Prefer: 'count=exact',
        },
      })

      const status = res.status
      let body = null
      try {
        body = await res.json()
      } catch {
        body = null
      }

      // If status is 200, check if rows were returned
      if (status >= 200 && status < 300) {
        if (Array.isArray(body) && body.length > 0) {
          console.warn(`[EXPOSED] Table: ${table.padEnd(16)} returned HTTP ${status} with accessible rows!`)
          exposedCount++
        } else if (Array.isArray(body) && body.length === 0) {
          console.log(`[EMPTY/RLS] Table: ${table.padEnd(16)} returned HTTP ${status} with 0 rows (RLS filtered or table empty)`)
        } else {
          console.log(`[STATUS ${status}] Table: ${table.padEnd(16)}: ${JSON.stringify(body)}`)
        }
      } else {
        console.log(`[DENIED] Table: ${table.padEnd(16)} returned HTTP ${status} (${body?.message || body?.code || 'Forbidden/Not Found'})`)
      }
    } catch (err) {
      console.error(`[ERROR] Table: ${table}: ${err.message}`)
    }
  }

  // Also probe RPC and Storage
  console.log('\nAuditing Storage Buckets Exposure:')
  try {
    const res = await fetch(`${url}/storage/v1/bucket`, {
      headers: {
        apikey: anon,
        Authorization: `Bearer ${anon}`,
      },
    })
    const buckets = await res.json()
    console.log(`Storage buckets response HTTP ${res.status}: ${JSON.stringify(buckets)}`)
  } catch (err) {
    console.error(`Storage bucket audit error: ${err.message}`)
  }

  console.log('\n--- Exposure Summary ---')
  if (exposedCount > 0) {
    console.warn(`WARNING: ${exposedCount} tables are readable via the anonymous Data API!`)
  } else {
    console.log('PASS: No table data leaked via anonymous Data API.')
  }
}

probeSupabaseDataApi()

