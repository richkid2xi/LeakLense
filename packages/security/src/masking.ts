import { maskSecret as sharedMaskSecret } from "@leaklens/shared";

/**
 * Masks a secret string keeping prefix and last 4 chars, replacing middle with bullets.
 * Guarantees that the raw credential is never returned, stored, or logged.
 * For JWTs, displays the role claim.
 */
export function maskSecret(secret: string): string {
  return sharedMaskSecret(secret);
}

/**
 * Asserts that an object or string contains no unmasked secrets matching a known pattern.
 */
export function containsRawSecret(target: unknown, rawSecret: string): boolean {
  if (!rawSecret || rawSecret.length < 8) return false;
  const serialized = typeof target === "string" ? target : JSON.stringify(target);
  return serialized.includes(rawSecret);
}
