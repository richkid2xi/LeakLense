import { KbEntry, KbEntrySchema } from './schema'
import { LL_KEY_001 } from './entries/LL-KEY-001'
import { LL_KEY_002 } from './entries/LL-KEY-002'
import { LL_SUPA_001 } from './entries/LL-SUPA-001'
import { LL_SUPA_002 } from './entries/LL-SUPA-002'
import { LL_FIRE_001 } from './entries/LL-FIRE-001'
import { LL_FIRE_002 } from './entries/LL-FIRE-002'
import { LL_FIRE_003 } from './entries/LL-FIRE-003'
import { LL_STOR_001 } from './entries/LL-STOR-001'
import {
  LL_SECRET_PAYSTACK,
  LL_SECRET_FLUTTERWAVE,
  LL_SECRET_ANTHROPIC,
  LL_SECRET_OPENAI,
  LL_SECRET_GEMINI,
  LL_SECRET_TWILIO,
  LL_SECRET_SENDGRID,
  LL_SECRET_RESEND,
  LL_SECRET_MAILGUN,
  LL_SECRET_SLACK,
  LL_SECRET_DISCORD,
  LL_SECRET_GITHUB,
  LL_SECRET_NPM,
  LL_SECRET_HUGGINGFACE,
  LL_SECRET_REPLICATE,
  LL_SECRET_MAPBOX,
  LL_SECRET_DATABASE,
  LL_SECRET_GENERIC_LIVE,
} from './entries/secrets'
import { LL_ENV_NAME_001 } from './entries/envNames'
import { LL_GENERIC_ENTROPY } from './entries/entropy'

export * from './schema'
export * from './generator'
export * from './entries/LL-KEY-001'
export * from './entries/LL-KEY-002'
export * from './entries/LL-SUPA-001'
export * from './entries/LL-SUPA-002'
export * from './entries/LL-FIRE-001'
export * from './entries/LL-FIRE-002'
export * from './entries/LL-FIRE-003'
export * from './entries/LL-STOR-001'
export * from './entries/secrets'
export * from './entries/envNames'
export * from './entries/entropy'

const RAW_ENTRIES: KbEntry[] = [
  LL_KEY_001,
  LL_KEY_002,
  LL_SUPA_001,
  LL_SUPA_002,
  LL_FIRE_001,
  LL_FIRE_002,
  LL_FIRE_003,
  LL_STOR_001,
  LL_SECRET_PAYSTACK,
  LL_SECRET_FLUTTERWAVE,
  LL_SECRET_ANTHROPIC,
  LL_SECRET_OPENAI,
  LL_SECRET_GEMINI,
  LL_SECRET_TWILIO,
  LL_SECRET_SENDGRID,
  LL_SECRET_RESEND,
  LL_SECRET_MAILGUN,
  LL_SECRET_SLACK,
  LL_SECRET_DISCORD,
  LL_SECRET_GITHUB,
  LL_SECRET_NPM,
  LL_SECRET_HUGGINGFACE,
  LL_SECRET_REPLICATE,
  LL_SECRET_MAPBOX,
  LL_SECRET_DATABASE,
  LL_SECRET_GENERIC_LIVE,
  LL_ENV_NAME_001,
  LL_GENERIC_ENTROPY,
]

// Curated entries catalog
export const KB_ENTRIES: Record<string, KbEntry> = Object.fromEntries(
  RAW_ENTRIES.map(entry => [entry.id, KbEntrySchema.parse(entry)]),
)

export function getKbEntry(id: string): KbEntry | undefined {
  if (KB_ENTRIES[id]) return KB_ENTRIES[id]
  // Fallback for any other secret key finding types to the generic secret key KB entry
  if (id.startsWith('LL-SECRET-')) {
    return KB_ENTRIES['LL-KEY-001']
  }
  return undefined
}

export function listKbEntries(): KbEntry[] {
  return Object.values(KB_ENTRIES)
}
