import { describe, expect, it } from 'vitest'
import { createHmac, generateKeyPairSync } from 'node:crypto'
import { verifySupabaseJwt } from './jwt'

describe('JWT Security Hardening', () => {
  const jwtSecret = 'super-secret-test-key-minimum-32-bytes-long-1234567890'

  function makeToken(
    header: Record<string, any>,
    payload: Record<string, any>,
    signFn: (input: string) => string,
  ): string {
    const h = Buffer.from(JSON.stringify(header)).toString('base64url')
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url')
    const sig = signFn(`${h}.${p}`)
    return `${h}.${p}.${sig}`
  }

  it('rejects tokens with alg: "none"', async () => {
    const token = makeToken(
      { alg: 'none', typ: 'JWT' },
      { sub: 'user-1', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 },
      () => '',
    )

    await expect(verifySupabaseJwt(token, { jwtSecret })).rejects.toThrow(/Forbidden JWT algorithm: "none"/)
  })

  it('rejects unsupported algorithms (e.g., HS512 or PS256)', async () => {
    const token = makeToken(
      { alg: 'HS512', typ: 'JWT' },
      { sub: 'user-1', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 },
      () => 'invalidsig',
    )

    await expect(verifySupabaseJwt(token, { jwtSecret })).rejects.toThrow(/Forbidden JWT algorithm/)
  })

  it('verifies valid HS256 JWT signatures and extracts user claims', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const token = makeToken(
      { alg: 'HS256', typ: 'JWT' },
      {
        sub: 'user-123',
        email: 'user@example.com',
        aud: 'authenticated',
        iss: 'https://test.supabase.co/auth/v1',
        exp,
      },
      (input) => {
        return createHmac('sha256', jwtSecret).update(input).digest('base64url')
      },
    )

    const result = await verifySupabaseJwt(token, {
      jwtSecret,
      supabaseUrl: 'https://test.supabase.co',
    })

    expect(result.payload.sub).toBe('user-123')
    expect(result.payload.email).toBe('user@example.com')
  })

  it('rejects HS256 tokens signed with wrong secret or tampered payload', async () => {
    const token = makeToken(
      { alg: 'HS256', typ: 'JWT' },
      { sub: 'user-123', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 },
      (input) => {
        return createHmac('sha256', 'wrong-secret-key-12345678901234567890').update(input).digest('base64url')
      },
    )

    await expect(verifySupabaseJwt(token, { jwtSecret })).rejects.toThrow(/Invalid JWT signature: HMAC mismatch/)
  })

  it('rejects expired tokens beyond allowable clock skew', async () => {
    const pastExp = Math.floor(Date.now() / 1000) - 120 // 2 minutes ago
    const token = makeToken(
      { alg: 'HS256', typ: 'JWT' },
      { sub: 'user-123', aud: 'authenticated', exp: pastExp },
      (input) => {
        return createHmac('sha256', jwtSecret).update(input).digest('base64url')
      },
    )

    await expect(verifySupabaseJwt(token, { jwtSecret, clockSkewSeconds: 30 })).rejects.toThrow(/JWT has expired/)
  })

  it('verifies valid RS256 JWT using RSA JWKS key', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })

    const jwk = publicKey.export({ format: 'jwk' })
    jwk.kid = 'test-rsa-key-1'
    jwk.alg = 'RS256'

    const exp = Math.floor(Date.now() / 1000) + 3600
    const { createSign } = await import('node:crypto')

    const token = makeToken(
      { alg: 'RS256', typ: 'JWT', kid: 'test-rsa-key-1' },
      {
        sub: 'user-rsa',
        email: 'rsa@example.com',
        aud: 'authenticated',
        iss: 'https://test.supabase.co/auth/v1',
        exp,
      },
      (input) => {
        const sign = createSign('RSA-SHA256')
        sign.update(input)
        return sign.sign(privateKey, 'base64url')
      },
    )

    const result = await verifySupabaseJwt(token, {
      jwksKeys: [jwk as any],
      supabaseUrl: 'https://test.supabase.co',
    })

    expect(result.payload.sub).toBe('user-rsa')
  })

  it('verifies valid ES256 JWT using ECDSA P-256 JWKS key', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
    })

    const jwk = publicKey.export({ format: 'jwk' })
    jwk.kid = 'test-es256-key-1'
    jwk.alg = 'ES256'

    const exp = Math.floor(Date.now() / 1000) + 3600
    const { createSign } = await import('node:crypto')

    const token = makeToken(
      { alg: 'ES256', typ: 'JWT', kid: 'test-es256-key-1' },
      {
        sub: 'user-es256',
        email: 'es256@example.com',
        aud: 'authenticated',
        iss: 'https://test.supabase.co/auth/v1',
        exp,
      },
      (input) => {
        const sign = createSign('SHA256')
        sign.update(input)
        return sign.sign({ key: privateKey, dsaEncoding: 'ieee-p1363' }, 'base64url')
      },
    )

    const result = await verifySupabaseJwt(token, {
      jwksKeys: [jwk as any],
      supabaseUrl: 'https://test.supabase.co',
    })

    expect(result.payload.sub).toBe('user-es256')
    expect(result.payload.email).toBe('es256@example.com')
  })
})
