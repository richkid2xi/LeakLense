import { z } from "zod";

export const EvidenceKindSchema = z.enum(["key", "table", "bucket", "file", "network"]);
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;

export const MaskedEvidenceSchema = z.object({
  kind: EvidenceKindSchema.default("key"),
  maskedValue: z.string().optional(),
  location: z.string(), // e.g. /assets/index-a81c.js or /.env
  summary: z.string().optional(),
  snippet: z.string().optional(),
  columnNames: z.array(z.string()).optional(), // Only schema metadata, never row data
  httpStatus: z.number().int().optional(),
});

export type MaskedEvidence = z.infer<typeof MaskedEvidenceSchema>;

/**
 * Mask a secret string strictly according to the LeakLens security rules:
 * - Keep prefix (e.g. "sk_live_" or "sk-proj-")
 * - Mask all middle characters with bullets
 * - Keep only the last 4 characters
 * - For JWTs, show only the role claim (e.g. "jwt:role=service_role")
 * - For database URLs, mask only the password portion
 * - Never return, log, or store raw secrets
 */
export function maskSecret(secret: string): string {
  if (!secret) {
    return "••••••••";
  }

  // 1. JWT handling: "for JWTs show only the role claim"
  if (/^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(secret)) {
    try {
      const parts = secret.split(".");
      if (parts[1]) {
        const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
        const role = payload?.role ?? "unknown";
        return `jwt:role=${role}`;
      }
    } catch {
      // Fall through to standard masking
    }
  }

  // 2. Database connection strings: mask only the password portion
  const dbMatch = secret.match(/^([a-z]+:\/\/[^:\s@]+:)([^@\s]+)(@[^:\s]+.*)$/i);
  if (dbMatch && dbMatch[1] && dbMatch[2] && dbMatch[3]) {
    const pwd = dbMatch[2];
    const maskedPwd = pwd.length > 8 ? `${pwd.slice(0, 2)}••••••••${pwd.slice(-2)}` : "••••••••";
    return `${dbMatch[1]}${maskedPwd}${dbMatch[3]}`;
  }

  // 3. Webhook URLs (Discord, Slack): mask the secret token segment
  const slackWebhook = secret.match(/^(https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9_]+\/B[A-Za-z0-9_]+\/)[A-Za-z0-9_]+$/);
  if (slackWebhook && slackWebhook[1]) {
    return `${slackWebhook[1]}••••••••${secret.slice(-4)}`;
  }
  const discordWebhook = secret.match(/^(https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]+\/)[A-Za-z0-9_-]+$/);
  if (discordWebhook && discordWebhook[1]) {
    return `${discordWebhook[1]}••••••••${secret.slice(-4)}`;
  }

  if (secret.length <= 8) {
    return "••••••••";
  }

  const prefixMatch = secret.match(/^([a-zA-Z0-9_-]{3,16}_|[a-zA-Z0-9_-]{2,12}-|sk\.|pk\.)/);
  const prefix = prefixMatch ? prefixMatch[1] : secret.slice(0, Math.min(7, secret.length - 4));
  const suffix = secret.slice(-4);

  return `${prefix}••••••••••••${suffix}`;
}
