interface CacheEntry<T> {
  data: T
  expiresAt: number
}

const store = new Map<string, CacheEntry<unknown>>()

export function getBadgeCache<T>(key: string): T | null {
  const entry = store.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    store.delete(key)
    return null
  }
  return entry.data as T
}

export function setBadgeCache<T>(key: string, data: T, ttlMs: number = 60 * 1000): void {
  store.set(key, { data, expiresAt: Date.now() + ttlMs })
}

export function invalidateBadgeCache(key: string): void {
  store.delete(key)
}

export function clearBadgeCache(): void {
  store.clear()
}

