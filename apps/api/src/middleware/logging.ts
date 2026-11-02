import { randomUUID } from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'
import { maskSecret } from '@leaklens/security'

declare global {
  namespace Express {
    interface Request {
      id?: string
    }
  }
}

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'apikey',
  'x-test-user-id',
  'x-api-key',
  'token',
])

const SECRET_PATTERNS: RegExp[] = [
  /sk[-_](?:live|proj|test)?[a-zA-Z0-9_\-]{20,}/g, // Stripe, OpenAI, Paystack keys
  /AKIA[0-9A-Z]{16}/g, // AWS Access Key
  /gh[pousr]_[0-9a-zA-Z]{36}/g, // GitHub tokens
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWTs
  /sbp_[a-f0-9]{40}/g, // Supabase service keys
]

/**
 * Scrubs and masks any secret-shaped string or sensitive header key from log outputs.
 */
export function scrubLogValue(val: unknown): unknown {
  if (val === null || val === undefined) return val

  if (typeof val === 'string') {
    let result = val
    // Check against secret patterns
    for (const pattern of SECRET_PATTERNS) {
      pattern.lastIndex = 0
      result = result.replace(pattern, (match) => maskSecret(match))
    }
    return result
  }

  if (Array.isArray(val)) {
    return val.map((item) => scrubLogValue(item))
  }

  if (typeof val === 'object') {
    const scrubbed: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (SENSITIVE_HEADER_KEYS.has(k.toLowerCase())) {
        scrubbed[k] = '[REDACTED]'
      } else {
        scrubbed[k] = scrubLogValue(v)
      }
    }
    return scrubbed
  }

  return val
}

export type LogSink = (entry: Record<string, unknown>) => void

let currentSink: LogSink = (entry) => {
  if (process.env.NODE_ENV !== 'test') {
    console.log(JSON.stringify(entry))
  }
}

export function setLogSink(sink: LogSink): void {
  currentSink = sink
}

export function logStructured(level: 'info' | 'warn' | 'error', message: string, meta: Record<string, unknown> = {}): void {
  const scrubbedMeta = scrubLogValue(meta) as Record<string, unknown>
  const scrubbedMsg = scrubLogValue(message) as string
  currentSink({
    timestamp: new Date().toISOString(),
    level,
    message: scrubbedMsg,
    ...scrubbedMeta,
  })
}

/**
 * Express middleware providing structured logging, request ID propagation,
 * and automatic redaction of sensitive credentials and headers.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = (req.headers['x-request-id'] as string) || randomUUID()
  req.id = requestId
  res.setHeader('X-Request-Id', requestId)

  const startTime = Date.now()

  res.on('finish', () => {
    const durationMs = Date.now() - startTime
    // Never log raw request bodies from scan targets or client payloads
    const meta: Record<string, unknown> = {
      requestId,
      method: req.method,
      url: req.originalUrl || req.url,
      statusCode: res.statusCode,
      durationMs,
      ip: req.ip || '127.0.0.1',
      headers: scrubLogValue(req.headers),
    }

    if (req.user?.id) {
      meta.userId = req.user.id
    }

    logStructured('info', `${req.method} ${req.originalUrl || req.url} ${res.statusCode} (${durationMs}ms)`, meta)
  })

  next()
}
