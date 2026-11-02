import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'

export interface EncryptedPayload {
  ciphertext: string
  iv: string
  tag: string
  version: number
}

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12 // 96 bits for GCM
const CURRENT_KEY_VERSION = 1

/**
 * Encrypts a sensitive plaintext string (e.g., webhook URL, integration token)
 * using AES-256-GCM with a random initialization vector and authentication tag.
 *
 * @param plaintext The sensitive string to encrypt
 * @param keyHex 32-byte hexadecimal key (64 hex characters) or falls back to process.env.ENCRYPTION_KEY
 */
export function encryptSecret(plaintext: string, keyHex?: string): EncryptedPayload {
  const hexKey = keyHex || process.env.ENCRYPTION_KEY
  if (!hexKey || hexKey.length !== 64) {
    throw new Error('Encryption requires a 32-byte hex key (64 characters).')
  }

  const key = Buffer.from(hexKey, 'hex')
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)

  let ciphertext = cipher.update(plaintext, 'utf8', 'base64')
  ciphertext += cipher.final('base64')
  const tag = cipher.getAuthTag().toString('base64')

  return {
    ciphertext,
    iv: iv.toString('base64'),
    tag,
    version: CURRENT_KEY_VERSION,
  }
}

/**
 * Decrypts an AES-256-GCM encrypted payload, verifying authenticity with the auth tag.
 * Supports key rotation via versioned key lookup.
 */
export function decryptSecret(
  payload: EncryptedPayload,
  keyHex?: string,
  keyRing?: Record<number, string>,
): string {
  let selectedKeyHex = keyHex || process.env.ENCRYPTION_KEY

  // If key version specified and present in key ring, use rotated key
  if (keyRing && payload.version && keyRing[payload.version]) {
    selectedKeyHex = keyRing[payload.version]
  }

  if (!selectedKeyHex || selectedKeyHex.length !== 64) {
    throw new Error('Decryption requires a 32-byte hex key (64 characters).')
  }

  const key = Buffer.from(selectedKeyHex, 'hex')
  const iv = Buffer.from(payload.iv, 'base64')
  const tag = Buffer.from(payload.tag, 'base64')

  const decipher = createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(tag)

  let plaintext = decipher.update(payload.ciphertext, 'base64', 'utf8')
  plaintext += decipher.final('utf8')

  return plaintext
}

export interface DatabaseSslOptions {
  rejectUnauthorized: boolean
  ca?: string
}

/**
 * Computes secure SSL options for database clients (pg-boss, pg).
 * Enforces proper CA validation and eliminates unverified TLS in production.
 */
export function getDatabaseSslConfig(connectionUrl: string): DatabaseSslOptions | undefined {
  const isSsl = connectionUrl.includes('sslmode=require') || connectionUrl.includes('supabase.com')
  if (!isSsl) return undefined

  // 1. Explicit CA certificate provided via env
  if (process.env.DATABASE_SSL_CA) {
    return {
      rejectUnauthorized: true,
      ca: process.env.DATABASE_SSL_CA,
    }
  }

  // 2. Explicit override in env (e.g. for testing or controlled proxies)
  if (process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== undefined) {
    return {
      rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true',
    }
  }

  // 3. In production, default to strict verification
  if (process.env.NODE_ENV === 'production') {
    return {
      rejectUnauthorized: true,
    }
  }

  // 4. In development, default to permissive only if no CA was provided
  return {
    rejectUnauthorized: false,
  }
}

