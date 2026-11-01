/**
 * BaaS Asset & Config Discovery Module
 *
 * Extracts backend-as-a-service configuration, project URLs, public keys,
 * table names, collections, and bucket references strictly from bundle text (HTML + JS assets).
 *
 * Safety Rules:
 * - Read-only and offline (no network requests made during discovery)
 * - Never guesses table, collection, or bucket names
 * - Enforces limits: max 40 tables, 15 buckets, 15 collections
 * - Separates public anon keys from secret service_role keys
 */

export interface SupabaseDiscovery {
  detected: boolean
  projectUrls: string[]
  anonKeys: string[]
  tableNames: string[]
  rpcFunctions: string[]
  bucketNames: string[]
}

export interface FirebaseDiscovery {
  detected: boolean
  databaseUrls: string[]
  projectIds: string[]
  storageBuckets: string[]
  collectionNames: string[]
}

export interface StorageBucketDiscovery {
  s3Buckets: Array<{ bucketUrl: string; bucketName: string; provider: 's3' }>
  gcsBuckets: Array<{ bucketUrl: string; bucketName: string; provider: 'gcs' }>
}

export interface BaasDiscoveryResult {
  supabase: SupabaseDiscovery
  firebase: FirebaseDiscovery
  storage: StorageBucketDiscovery
}

export const DISCOVERY_LIMITS = {
  maxTables: 40,
  maxBuckets: 15,
  maxCollections: 15,
} as const

function decodeJwtRole(token: string): { role?: string; iss?: string } | null {
  try {
    const parts = token.split('.')
    if (!parts[1]) return null
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return {
      role: typeof payload?.role === 'string' ? payload.role : undefined,
      iss: typeof payload?.iss === 'string' ? payload.iss : undefined,
    }
  } catch {
    return null
  }
}

/**
 * Discovers Supabase project URLs, public keys, table names, and storage buckets.
 */
export function discoverSupabase(haystack: string): SupabaseDiscovery {
  const projectUrls = new Set<string>()
  const anonKeys = new Set<string>()
  const tableNames = new Set<string>()
  const rpcFunctions = new Set<string>()
  const bucketNames = new Set<string>()

  // 1. Project URLs: https://<ref>.supabase.co
  const urlRegex = /https:\/\/([a-z0-9_-]+)\.supabase\.co/gi
  for (const match of haystack.matchAll(urlRegex)) {
    const url = match[0].toLowerCase()
    projectUrls.add(url)
  }

  // 2. Public Anon / Publishable keys
  // A. JWT tokens with role: "anon"
  const jwtRegex = /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
  for (const match of haystack.matchAll(jwtRegex)) {
    const token = match[0]
    const decoded = decodeJwtRole(token)
    if (decoded?.role === 'anon') {
      anonKeys.add(token)
    }
  }

  // B. New Supabase publishable key format (sbp_... or sb_publishable_...)
  const modernPubRegex = /\b(?:sbp_|sb_publishable_)[A-Za-z0-9_-]{20,}\b/g
  for (const match of haystack.matchAll(modernPubRegex)) {
    anonKeys.add(match[0])
  }

  // 3. Table names from supabase.from("...") or .from('...')
  const tableRegex = /(?:\bsupabase\s*\.\s*from|\.from)\s*\(\s*["']([a-zA-Z0-9_.-]+)["']\s*\)/g
  for (const match of haystack.matchAll(tableRegex)) {
    if (tableNames.size >= DISCOVERY_LIMITS.maxTables) break
    const tableName = match[1]?.trim()
    if (tableName && /^[a-zA-Z0-9_.-]+$/.test(tableName)) {
      tableNames.add(tableName)
    }
  }

  // 4. RPC function names from .rpc("...")
  const rpcRegex = /\.rpc\s*\(\s*["']([a-zA-Z0-9_.-]+)["']\s*[,)]/g
  for (const match of haystack.matchAll(rpcRegex)) {
    if (rpcFunctions.size >= DISCOVERY_LIMITS.maxTables) break
    const rpcName = match[1]?.trim()
    if (rpcName && /^[a-zA-Z0-9_.-]+$/.test(rpcName)) {
      rpcFunctions.add(rpcName)
    }
  }

  // 5. Bucket names from storage.from("...") or .storage.from('...')
  const bucketRegex = /(?:\bstorage\s*\.\s*from|\.storage\s*\.\s*from)\s*\(\s*["']([a-zA-Z0-9_.-]+)["']\s*\)/g
  for (const match of haystack.matchAll(bucketRegex)) {
    if (bucketNames.size >= DISCOVERY_LIMITS.maxBuckets) break
    const bucketName = match[1]?.trim()
    if (bucketName && /^[a-zA-Z0-9_.-]+$/.test(bucketName)) {
      bucketNames.add(bucketName)
    }
  }

  const detected =
    projectUrls.size > 0 ||
    anonKeys.size > 0 ||
    haystack.includes('@supabase/') ||
    haystack.includes('createclient(') && haystack.includes('supabase')

  return {
    detected,
    projectUrls: [...projectUrls],
    anonKeys: [...anonKeys],
    tableNames: [...tableNames].slice(0, DISCOVERY_LIMITS.maxTables),
    rpcFunctions: [...rpcFunctions].slice(0, DISCOVERY_LIMITS.maxTables),
    bucketNames: [...bucketNames].slice(0, DISCOVERY_LIMITS.maxBuckets),
  }
}

/**
 * Discovers Firebase project configuration and Firestore collection references.
 */
export function discoverFirebase(haystack: string): FirebaseDiscovery {
  const databaseUrls = new Set<string>()
  const projectIds = new Set<string>()
  const storageBuckets = new Set<string>()
  const collectionNames = new Set<string>()

  // 1. Realtime Database URLs: https://<name>.firebaseio.com or https://<name>.firebasedatabase.app
  const rtdbRegex = /https:\/\/([a-z0-9_-]+)\.(?:firebaseio\.com|firebasedatabase\.app)/gi
  for (const match of haystack.matchAll(rtdbRegex)) {
    databaseUrls.add(match[0].toLowerCase().replace(/\/$/, ''))
  }

  // Also check databaseURL in JSON-like config objects
  const rtdbConfigRegex = /databaseURL\s*:\s*["'](https:\/\/[^"']+)["']/gi
  for (const match of haystack.matchAll(rtdbConfigRegex)) {
    const candidate = match[1]?.trim()
    if (candidate && /(?:firebaseio\.com|firebasedatabase\.app)/i.test(candidate)) {
      databaseUrls.add(candidate.toLowerCase().replace(/\/$/, ''))
    }
  }

  // 2. Project ID from config
  const projectIdRegex = /projectId\s*:\s*["']([a-z0-9-]+)["']/gi
  for (const match of haystack.matchAll(projectIdRegex)) {
    const pid = match[1]?.trim()
    if (pid) projectIds.add(pid)
  }

  // 3. Storage bucket from config
  const storageBucketRegex = /storageBucket\s*:\s*["']([a-z0-9_.-]+)["']/gi
  for (const match of haystack.matchAll(storageBucketRegex)) {
    const sb = match[1]?.trim()
    if (sb) storageBuckets.add(sb)
  }

  // 4. Firestore collections from collection(..., "...")
  const collectionRegex = /\bcollection\s*\(\s*(?:[^,]+,\s*)?["']([a-zA-Z0-9_.-]+)["']\s*\)/g
  for (const match of haystack.matchAll(collectionRegex)) {
    if (collectionNames.size >= DISCOVERY_LIMITS.maxCollections) break
    const colName = match[1]?.trim()
    if (colName && /^[a-zA-Z0-9_.-]+$/.test(colName)) {
      collectionNames.add(colName)
    }
  }

  const detected =
    databaseUrls.size > 0 ||
    projectIds.size > 0 ||
    storageBuckets.size > 0 ||
    haystack.includes('firebaseio.com') ||
    haystack.includes('firebaseapp.com') ||
    haystack.includes('initializeapp(') && haystack.includes('firebase')

  return {
    detected,
    databaseUrls: [...databaseUrls],
    projectIds: [...projectIds],
    storageBuckets: [...storageBuckets],
    collectionNames: [...collectionNames].slice(0, DISCOVERY_LIMITS.maxCollections),
  }
}

/**
 * Discovers Amazon S3 and Google Cloud Storage bucket URLs referenced in bundle assets.
 */
export function discoverStorageBuckets(haystack: string): StorageBucketDiscovery {
  const s3Buckets = new Map<string, { bucketUrl: string; bucketName: string; provider: 's3' }>()
  const gcsBuckets = new Map<string, { bucketUrl: string; bucketName: string; provider: 'gcs' }>()

  // 1. Amazon S3 URLs:
  // Virtual-hosted style: https://<bucket>.s3.<region>.amazonaws.com or https://<bucket>.s3.amazonaws.com
  const s3VirtualRegex = /https:\/\/([a-z0-9.-]+)\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com(?:\/|\b)/gi
  for (const match of haystack.matchAll(s3VirtualRegex)) {
    if (s3Buckets.size >= DISCOVERY_LIMITS.maxBuckets) break
    const bucketName = match[1]?.toLowerCase().trim()
    if (bucketName && !bucketName.includes('..')) {
      const url = `https://${bucketName}.s3.amazonaws.com`
      s3Buckets.set(bucketName, { bucketUrl: url, bucketName, provider: 's3' })
    }
  }

  // Path-style: https://s3.amazonaws.com/<bucket> or https://s3.<region>.amazonaws.com/<bucket>
  const s3PathRegex = /https:\/\/s3(?:\.[a-z0-9-]+)?\.amazonaws\.com\/([a-z0-9.-]+)(?:\/|\b)/gi
  for (const match of haystack.matchAll(s3PathRegex)) {
    if (s3Buckets.size >= DISCOVERY_LIMITS.maxBuckets) break
    const bucketName = match[1]?.toLowerCase().trim()
    if (bucketName && !bucketName.includes('..')) {
      const url = `https://${bucketName}.s3.amazonaws.com`
      s3Buckets.set(bucketName, { bucketUrl: url, bucketName, provider: 's3' })
    }
  }

  // 2. Google Cloud Storage URLs:
  // https://storage.googleapis.com/<bucket>
  const gcsPathRegex = /https:\/\/storage\.googleapis\.com\/([a-z0-9_.-]+)(?:\/|\b)/gi
  for (const match of haystack.matchAll(gcsPathRegex)) {
    if (gcsBuckets.size >= DISCOVERY_LIMITS.maxBuckets) break
    const bucketName = match[1]?.toLowerCase().trim()
    if (bucketName && !bucketName.includes('..')) {
      const url = `https://storage.googleapis.com/${bucketName}`
      gcsBuckets.set(bucketName, { bucketUrl: url, bucketName, provider: 'gcs' })
    }
  }

  // https://<bucket>.storage.googleapis.com
  const gcsVirtualRegex = /https:\/\/([a-z0-9_.-]+)\.storage\.googleapis\.com(?:\/|\b)/gi
  for (const match of haystack.matchAll(gcsVirtualRegex)) {
    if (gcsBuckets.size >= DISCOVERY_LIMITS.maxBuckets) break
    const bucketName = match[1]?.toLowerCase().trim()
    if (bucketName && !bucketName.includes('..')) {
      const url = `https://storage.googleapis.com/${bucketName}`
      gcsBuckets.set(bucketName, { bucketUrl: url, bucketName, provider: 'gcs' })
    }
  }

  return {
    s3Buckets: Array.from(s3Buckets.values()).slice(0, DISCOVERY_LIMITS.maxBuckets),
    gcsBuckets: Array.from(gcsBuckets.values()).slice(0, DISCOVERY_LIMITS.maxBuckets),
  }
}

/**
 * Performs complete passive BaaS discovery over combined HTML and JS bundle bodies.
 */
export function discoverBaas(html?: string, assetBodies: string[] = []): BaasDiscoveryResult {
  const combinedHaystack = `${html || ''}\n${assetBodies.join('\n')}`

  return {
    supabase: discoverSupabase(combinedHaystack),
    firebase: discoverFirebase(combinedHaystack),
    storage: discoverStorageBuckets(combinedHaystack),
  }
}

