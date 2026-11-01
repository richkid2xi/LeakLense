import type { Detector } from './types'
import { secretsDetector } from './secrets'
import { envDetector, gitDetector, sourceMapsDetector } from './sensitiveFiles'
import { corsDetector } from './cors'
import { supabaseDetector, firebaseDetector, storageDetector } from './baas'

export { supabaseDetector, firebaseDetector, storageDetector }
export const supabaseAnonDetector = supabaseDetector
export const supabaseRlsDetector = supabaseDetector

/**
 * Ordered list of all registered detectors (8 total).
 * 'Supabase tables readable without login' and 'Missing row-level security' are merged into LL-CHECK-SUPA-ANON.
 */
export const ALL_DETECTORS: Detector[] = [
  secretsDetector,
  envDetector,
  gitDetector,
  sourceMapsDetector,
  corsDetector,
  supabaseDetector,
  storageDetector,
  firebaseDetector,
]

export function getDetector(id: string): Detector | undefined {
  return ALL_DETECTORS.find(d => d.id === id)
}
