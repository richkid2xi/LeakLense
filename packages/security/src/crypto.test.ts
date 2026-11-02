import { describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { encryptSecret, decryptSecret, getDatabaseSslConfig } from './crypto'

describe('Security: Data Protection & Crypto Hardening', () => {
  const testKey = randomBytes(32).toString('hex')
  const secondaryKey = randomBytes(32).toString('hex')

  it('encrypts and decrypts secret string round-trip using AES-256-GCM', () => {
    const secret = 'https://discord.com/api/webhooks/123456/tokenABC'
    const encrypted = encryptSecret(secret, testKey)

    expect(encrypted.ciphertext).toBeDefined()
    expect(encrypted.ciphertext).not.toContain('discord')
    expect(encrypted.iv).toBeDefined()
    expect(encrypted.tag).toBeDefined()
    expect(encrypted.version).toBe(1)

    const decrypted = decryptSecret(encrypted, testKey)
    expect(decrypted).toBe(secret)
  })

  it('fails decryption if ciphertext or tag is tampered with', () => {
    const secret = 'my-sensitive-token'
    const encrypted = encryptSecret(secret, testKey)

    // Corrupt ciphertext
    const tampered = { ...encrypted, ciphertext: 'AAAA' + encrypted.ciphertext.slice(4) }
    expect(() => decryptSecret(tampered, testKey)).toThrow()

    // Corrupt tag
    const tamperedTag = { ...encrypted, tag: 'AAAA' + encrypted.tag.slice(4) }
    expect(() => decryptSecret(tamperedTag, testKey)).toThrow()
  })

  it('supports key rotation with key ring lookup', () => {
    const secret = 'rotate-me'
    const encrypted = encryptSecret(secret, testKey)

    const keyRing = {
      1: testKey,
      2: secondaryKey,
    }

    const decrypted = decryptSecret(encrypted, undefined, keyRing)
    expect(decrypted).toBe(secret)
  })

  it('evaluates database SSL configuration securely based on environment', () => {
    const originalEnv = { ...process.env }

    try {
      // Non-ssl URL
      expect(getDatabaseSslConfig('postgres://localhost:5432/db')).toBeUndefined()

      // Production defaults to strict CA verification
      process.env.NODE_ENV = 'production'
      delete process.env.DATABASE_SSL_CA
      delete process.env.DATABASE_SSL_REJECT_UNAUTHORIZED
      expect(getDatabaseSslConfig('postgres://aws.supabase.com:5432/db?sslmode=require')).toEqual({
        rejectUnauthorized: true,
      })

      // CA provided via env
      process.env.DATABASE_SSL_CA = '-----BEGIN CERTIFICATE-----\nMOCK\n-----END CERTIFICATE-----'
      expect(getDatabaseSslConfig('postgres://aws.supabase.com:5432/db?sslmode=require')).toEqual({
        rejectUnauthorized: true,
        ca: process.env.DATABASE_SSL_CA,
      })
    } finally {
      process.env = originalEnv
    }
  })
})

