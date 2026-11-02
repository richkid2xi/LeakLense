import { createHmac, createPublicKey, createVerify, timingSafeEqual } from 'node:crypto'

export interface JwtHeader {
  alg: string
  typ?: string
  kid?: string
}

export interface JwtPayload {
  sub: string
  email?: string
  email_confirmed_at?: string
  role?: string
  aud?: string | string[]
  iss?: string
  exp?: number
  nbf?: number
  user_metadata?: Record<string, any>
  app_metadata?: Record<string, any>
  [key: string]: any
}

export interface VerifiedJwt {
  header: JwtHeader
  payload: JwtPayload
}

interface JwkKey {
  kid: string
  kty: string
  alg?: string
  use?: string
  n?: string
  e?: string
  [key: string]: any
}

// Allowed algorithms only — NEVER 'none'
export const ALLOWED_ALGORITHMS = ['RS256', 'ES256', 'HS256']

// In-memory cache for Supabase JWKS
let jwksCache: { keys: JwkKey[]; expiresAt: number } | null = null

export function clearJwksCache(): void {
  jwksCache = null
}

export async function fetchJwks(supabaseUrl: string): Promise<JwkKey[]> {
  const now = Date.now()
  if (jwksCache && jwksCache.expiresAt > now) {
    return jwksCache.keys
  }

  try {
    const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`, {
      headers: {
        apikey: process.env.SUPABASE_ANON_KEY || '',
      },
    })
    if (!res.ok) {
      throw new Error(`JWKS fetch failed with status ${res.status}`)
    }
    const data = await res.json()
    const keys = Array.isArray(data?.keys) ? data.keys : []
    // Cache for 1 hour
    jwksCache = {
      keys,
      expiresAt: now + 60 * 60 * 1000,
    }
    return keys
  } catch (err) {
    // If cache has stale keys, fallback to them
    if (jwksCache?.keys?.length) {
      return jwksCache.keys
    }
    throw err
  }
}

/**
 * Validates and decodes a Supabase JWT according to strict security requirements:
 * 1. Checks algorithm allowlist (never 'none').
 * 2. Validates cryptographic signature against Supabase JWKS (RS256) or JWT secret (HS256).
 * 3. Enforces issuer, audience ('authenticated'), and expiration with clock skew.
 */
export async function verifySupabaseJwt(
  token: string,
  options: {
    supabaseUrl?: string
    jwtSecret?: string
    clockSkewSeconds?: number
    jwksKeys?: JwkKey[] // Allow test injection
  } = {},
): Promise<VerifiedJwt> {
  const parts = token.split('.')
  if (parts.length !== 3) {
    throw new Error('Malformed JWT: must have 3 parts separated by dots.')
  }

  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string]

  // 1. Decode header
  let header: JwtHeader
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'))
  } catch {
    throw new Error('Invalid JWT header: base64url decode failed.')
  }

  // 2. Algorithm allowlist
  if (!header.alg || !ALLOWED_ALGORITHMS.includes(header.alg)) {
    throw new Error(`Forbidden JWT algorithm: "${header.alg}". Must be one of [${ALLOWED_ALGORITHMS.join(', ')}].`)
  }

  // 3. Decode payload
  let payload: JwtPayload
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  } catch {
    throw new Error('Invalid JWT payload: base64url decode failed.')
  }

  const signingInput = `${headerB64}.${payloadB64}`
  const signature = Buffer.from(signatureB64, 'base64url')

  // 4. Verify signature
  if (header.alg === 'HS256') {
    const secret = options.jwtSecret || process.env.SUPABASE_JWT_SECRET
    if (!secret) {
      throw new Error('HS256 verification failed: SUPABASE_JWT_SECRET is not configured.')
    }
    const hmac = createHmac('sha256', secret)
    hmac.update(signingInput)
    const expectedSig = hmac.digest()
    if (signature.length !== expectedSig.length || !timingSafeEqual(signature, expectedSig)) {
      throw new Error('Invalid JWT signature: HMAC mismatch.')
    }
  } else if (header.alg === 'RS256' || header.alg === 'ES256') {
    const supabaseUrl = options.supabaseUrl || process.env.SUPABASE_URL
    if (!supabaseUrl && !options.jwksKeys) {
      throw new Error(`${header.alg} verification failed: SUPABASE_URL is not configured.`)
    }

    const keys = options.jwksKeys || (supabaseUrl ? await fetchJwks(supabaseUrl) : [])
    let matchingKey = header.kid ? keys.find((k) => k.kid === header.kid) : keys[0]

    if (!matchingKey) {
      // Invalidate cache and retry once if kid not found
      if (supabaseUrl && !options.jwksKeys) {
        clearJwksCache()
        const refreshedKeys = await fetchJwks(supabaseUrl)
        matchingKey = header.kid ? refreshedKeys.find((k) => k.kid === header.kid) : refreshedKeys[0]
      }
    }

    if (!matchingKey) {
      throw new Error(`Signing key not found in JWKS for kid: ${header.kid || 'default'}`)
    }

    // Convert JWK to Node crypto PublicKeyObject
    const publicKey = createPublicKey({ key: matchingKey as any, format: 'jwk' })

    if (header.alg === 'RS256') {
      const verifier = createVerify('RSA-SHA256')
      verifier.update(signingInput)
      const valid = verifier.verify(publicKey, signature)
      if (!valid) {
        throw new Error('Invalid JWT signature: RSA verification failed.')
      }
    } else if (header.alg === 'ES256') {
      let valid = false
      try {
        const verifier = createVerify('SHA256')
        verifier.update(signingInput)
        valid = verifier.verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)
      } catch {
        // Fallback to DER format if IEEE P1363 parsing throws
        try {
          const fallbackVerifier = createVerify('SHA256')
          fallbackVerifier.update(signingInput)
          valid = fallbackVerifier.verify(publicKey, signature)
        } catch {
          valid = false
        }
      }
      if (!valid) {
        throw new Error('Invalid JWT signature: ECDSA ES256 verification failed.')
      }
    }
  }

  // 5. Enforce Standard Claims
  const now = Math.floor(Date.now() / 1000)
  const skew = options.clockSkewSeconds ?? 60

  // Expiration
  if (typeof payload.exp === 'number') {
    if (payload.exp + skew < now) {
      throw new Error(`JWT has expired at ${payload.exp} (current time: ${now}).`)
    }
  }

  // Not before
  if (typeof payload.nbf === 'number') {
    if (payload.nbf - skew > now) {
      throw new Error(`JWT not valid before ${payload.nbf} (current time: ${now}).`)
    }
  }

  // Audience
  if (payload.aud) {
    const audArray = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
    if (!audArray.includes('authenticated')) {
      throw new Error(`Invalid audience: expected "authenticated", got ${JSON.stringify(payload.aud)}`)
    }
  }

  // Issuer (when SUPABASE_URL is present)
  const expectedIss = options.supabaseUrl || process.env.SUPABASE_URL
  if (expectedIss && payload.iss) {
    const cleanExpected = expectedIss.replace(/\/$/, '')
    const cleanActual = payload.iss.replace(/\/$/, '')
    if (!cleanActual.startsWith(cleanExpected)) {
      throw new Error(`Invalid issuer: expected ${cleanExpected}, got ${payload.iss}`)
    }
  }

  return { header, payload }
}

