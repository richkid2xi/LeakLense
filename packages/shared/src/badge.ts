import { z } from "zod";

export const BadgeStyleSchema = z.enum(["light", "dark", "compact"]);
export type BadgeStyle = z.infer<typeof BadgeStyleSchema>;

export const BadgeDisplayModeSchema = z.enum(["neutral", "clean_when_true"]);
export type BadgeDisplayMode = z.infer<typeof BadgeDisplayModeSchema>;

export type BadgeState = "neutral" | "clean" | "expired" | "invalid";

export type PublicBadgeStatus =
  | "active_neutral"
  | "active_clean"
  | "expired"
  | "invalid";

export interface PublicBadgeResponse {
  status: PublicBadgeStatus;
  hostname?: string;
  lastScanDate?: string;
  checkedAt: string;
}

export const FORBIDDEN_BADGE_WORDS = [
  "secure",
  "safe",
  "protected",
  "certified",
  "verified secure",
  "guaranteed",
  "hack-proof",
  "compliant",
] as const;

export const BADGE_ALLOWED_TEXT = {
  neutral: "Scanned by LeakLens",
  clean: "No issues found in the checks we ran",
  expired: "Scan expired",
  invalid: "Badge not valid",
} as const;

export const BADGE_DIMENSIONS: Record<BadgeStyle, { width: number; height: number }> = {
  light: { width: 320, height: 32 },
  dark: { width: 320, height: 32 },
  compact: { width: 180, height: 24 },
};

/**
 * Validates that text contains none of the forbidden security-seal words.
 */
export function findForbiddenWords(text: string): string[] {
  const normalized = text.toLowerCase();
  const found: string[] = [];
  for (const forbidden of FORBIDDEN_BADGE_WORDS) {
    // Word boundary check (e.g. avoid false positives on substring matches like 'unsafe' if checked carelessly,
    // but flag standalone words or exact phrases)
    const regex = new RegExp(`\\b${forbidden.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (regex.test(normalized)) {
      found.push(forbidden);
    }
  }
  return found;
}

export function assertNoForbiddenWords(text: string): void {
  const violations = findForbiddenWords(text);
  if (violations.length > 0) {
    throw new Error(
      `Forbidden wording detected: ${violations.join(", ")}. Badges must never claim a site is secure.`
    );
  }
}

/**
 * Formats date into UTC "Oct 25, 2026" format without user-controlled strings.
 */
export function formatBadgeDate(date: Date | string | number): string {
  const d = new Date(date);
  if (isNaN(d.getTime())) return "Unknown";
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const month = months[d.getUTCMonth()];
  const day = d.getUTCDate();
  const year = d.getUTCFullYear();
  return `${month} ${day}, ${year}`;
}

export interface BadgeStateInput {
  badge: {
    enabled: boolean;
    displayMode: BadgeDisplayMode;
    revokedAt?: Date | null;
  } | null;
  domain: {
    status: string; // 'verified' | 'expired' | etc.
    expiresAt?: Date | null;
    hostname: string;
  } | null;
  latestCompletedScan: {
    id: string;
    finishedAt?: Date | null;
    createdAt: Date;
    openFindingsCount: number;
  } | null;
  now?: Date;
}

export interface BadgeStateResult {
  state: BadgeState;
  publicApiStatus: PublicBadgeStatus;
  hostname?: string;
  lastScanDate?: string;
  checkedAt: string;
  text: string;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Pure state logic function: computes the badge status from live data on every uncached request.
 */
export function computeBadgeState(input: BadgeStateInput): BadgeStateResult {
  const now = input.now ?? new Date();
  const checkedAt = now.toISOString();

  // 1. Invalid: unknown publicId or revoked/disabled badge (identical response for both, so IDs cannot be probed)
  if (
    !input.badge ||
    !input.badge.enabled ||
    input.badge.revokedAt != null ||
    !input.domain ||
    !input.latestCompletedScan
  ) {
    return {
      state: "invalid",
      publicApiStatus: "invalid",
      checkedAt,
      text: BADGE_ALLOWED_TEXT.invalid,
    };
  }

  const { domain, latestCompletedScan, badge } = input;
  const scanDate = latestCompletedScan.finishedAt || latestCompletedScan.createdAt;
  const formattedScanDate = formatBadgeDate(scanDate);

  // 2. Expired: domain verification expired OR latest completed scan is older than 30 days
  const isVerificationActive =
    domain.status === "verified" &&
    domain.expiresAt != null &&
    new Date(domain.expiresAt).getTime() > now.getTime();

  const isScanWithin30Days =
    now.getTime() - new Date(scanDate).getTime() <= THIRTY_DAYS_MS;

  if (!isVerificationActive || !isScanWithin30Days) {
    return {
      state: "expired",
      publicApiStatus: "expired",
      hostname: domain.hostname,
      lastScanDate: formattedScanDate,
      checkedAt,
      text: BADGE_ALLOWED_TEXT.expired,
    };
  }

  // 3. Clean: displayMode is clean_when_true AND latest scan within 30 days AND zero open findings AND verification valid
  if (
    badge.displayMode === "clean_when_true" &&
    latestCompletedScan.openFindingsCount === 0
  ) {
    return {
      state: "clean",
      publicApiStatus: "active_clean",
      hostname: domain.hostname,
      lastScanDate: formattedScanDate,
      checkedAt,
      text: BADGE_ALLOWED_TEXT.clean,
    };
  }

  // 4. Neutral: every other active case. Text: "Scanned by LeakLens" plus the scan date. Reveals nothing about findings.
  return {
    state: "neutral",
    publicApiStatus: "active_neutral",
    hostname: domain.hostname,
    lastScanDate: formattedScanDate,
    checkedAt,
    text: BADGE_ALLOWED_TEXT.neutral,
  };
}

/**
 * XML-escapes text content for safe SVG injection.
 */
export function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Builds a fixed-size SVG per state and style from template strings with no user-controlled text.
 * No external resources, no scripts, no fonts to load, safe system font stack.
 * Colors: Ink and blue tokens only (no shield, padlock, or green imagery).
 */
export function generateBadgeSvg(
  state: BadgeState,
  style: BadgeStyle,
  formattedScanDate?: string
): string {
  const { width, height } = BADGE_DIMENSIONS[style];

  // Palette tokens
  const isDark = style === "dark";
  const bg = isDark
    ? state === "invalid" || state === "expired"
      ? "#0F172A"
      : "#0B0F19"
    : state === "invalid" || state === "expired"
    ? "#F8FAFC"
    : "#FFFFFF";

  const border = isDark
    ? state === "invalid" || state === "expired"
      ? "#334155"
      : "#1E293B"
    : state === "invalid" || state === "expired"
    ? "#CBD5E1"
    : "#E2E8F0";

  const dotFill =
    state === "clean" || state === "neutral"
      ? isDark
        ? "#3B82F6"
        : "#2563EB"
      : "#94A3B8";

  const primaryText = isDark
    ? state === "invalid" || state === "expired"
      ? "#94A3B8"
      : "#F8FAFC"
    : state === "invalid" || state === "expired"
    ? "#64748B"
    : "#0F172A";

  const secondaryText = isDark ? "#94A3B8" : "#64748B";

  const fontStack =
    "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

  if (style === "compact") {
    // Compact: 180x24
    let label = BADGE_ALLOWED_TEXT[state];
    if (state === "clean") {
      label = BADGE_ALLOWED_TEXT.neutral; // In compact mode, show uniform concise label
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" role="img" aria-label="${escapeXml(label)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="4" fill="${bg}" stroke="${border}" />
  <circle cx="12" cy="12" r="3" fill="${dotFill}" />
  <text x="22" y="15.5" font-family="${fontStack}" font-size="11" font-weight="500" fill="${primaryText}">${escapeXml(label)}</text>
</svg>`.trim();
  }

  // Full styles (light & dark): 320x32
  if (state === "invalid" || state === "expired") {
    const label = BADGE_ALLOWED_TEXT[state];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" role="img" aria-label="${escapeXml(label)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="6" fill="${bg}" stroke="${border}" />
  <circle cx="16" cy="16" r="4" fill="${dotFill}" />
  <text x="28" y="20" font-family="${fontStack}" font-size="12" font-weight="600" fill="${primaryText}">${escapeXml(label)}</text>
</svg>`.trim();
  }

  // Active states: neutral or clean
  const label = BADGE_ALLOWED_TEXT[state];
  const dateStr = formattedScanDate ? ` · ${formattedScanDate}` : "";
  const fullLabel = `${label}${dateStr}`;

  if (state === "clean") {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" role="img" aria-label="${escapeXml(fullLabel)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="6" fill="${bg}" stroke="${border}" />
  <circle cx="14" cy="16" r="3.5" fill="${dotFill}" />
  <text x="24" y="20" font-family="${fontStack}" font-size="11" font-weight="600" fill="${primaryText}">${escapeXml(label)}</text>
  <text x="242" y="20" font-family="${fontStack}" font-size="10.5" font-weight="400" fill="${secondaryText}">${escapeXml(dateStr)}</text>
</svg>`.trim();
  }

  // Neutral state
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" role="img" aria-label="${escapeXml(fullLabel)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="6" fill="${bg}" stroke="${border}" />
  <circle cx="16" cy="16" r="4" fill="${dotFill}" />
  <text x="28" y="20" font-family="${fontStack}" font-size="12" font-weight="600" fill="${primaryText}">${escapeXml(label)}</text>
  <text x="160" y="20" font-family="${fontStack}" font-size="11" font-weight="400" fill="${secondaryText}">${escapeXml(dateStr)}</text>
</svg>`.trim();
}

/**
 * Strict parser for verification lookup input (URL, publicId, or hostname).
 * NEVER performs any network request.
 * Length cap: max 255 chars.
 */
export function parseBadgeLookupInput(
  rawInput: string
): { type: "publicId" | "hostname"; value: string } | null {
  if (!rawInput || typeof rawInput !== "string") return null;

  const trimmed = rawInput.trim();
  if (trimmed.length === 0 || trimmed.length > 255) return null;

  // Strict check for disallowed protocols, scripts, path traversal
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.includes("<script") ||
    lower.includes("\0")
  ) {
    return null;
  }

  // 1. Is it a URL?
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsedUrl = new URL(trimmed);
      const path = parsedUrl.pathname;

      // Check if it's a LeakLens badge or verify URL
      const verifyMatch = path.match(/^\/verify\/([A-Za-z0-9_.-]{1,255})$/i);
      if (verifyMatch && verifyMatch[1]) {
        const val = verifyMatch[1];
        if (val.includes(".") || isValidHostname(val)) {
          return { type: "hostname", value: val.toLowerCase() };
        }
        if (/^[A-Za-z0-9_-]{16,64}$/.test(val)) {
          return { type: "publicId", value: val };
        }
      }

      const badgeMatch = path.match(/^\/badge\/([A-Za-z0-9_.-]{1,255})\.svg$/i);
      if (badgeMatch && badgeMatch[1]) {
        const val = badgeMatch[1];
        if (val.includes(".") || isValidHostname(val)) {
          return { type: "hostname", value: val.toLowerCase() };
        }
        if (/^[A-Za-z0-9_-]{16,64}$/.test(val)) {
          return { type: "publicId", value: val };
        }
      }

      // If it's a normal website URL, extract its clean hostname
      const host = parsedUrl.hostname.toLowerCase();
      if (isValidHostname(host)) {
        return { type: "hostname", value: host };
      }
      return null;
    } catch {
      return null;
    }
  }

  // 2. Is it a path? e.g. /verify/<id> or /badge/<id>.svg
  const verifyPathMatch = trimmed.match(/^\/?verify\/([A-Za-z0-9_.-]{1,255})$/i);
  if (verifyPathMatch && verifyPathMatch[1]) {
    const val = verifyPathMatch[1];
    if (val.includes(".") || isValidHostname(val)) {
      return { type: "hostname", value: val.toLowerCase() };
    }
    if (/^[A-Za-z0-9_-]{16,64}$/.test(val)) {
      return { type: "publicId", value: val };
    }
  }

  const badgePathMatch = trimmed.match(/^\/?badge\/([A-Za-z0-9_.-]{1,255})\.svg$/i);
  if (badgePathMatch && badgePathMatch[1]) {
    const val = badgePathMatch[1];
    if (val.includes(".") || isValidHostname(val)) {
      return { type: "hostname", value: val.toLowerCase() };
    }
    if (/^[A-Za-z0-9_-]{16,64}$/.test(val)) {
      return { type: "publicId", value: val };
    }
  }

  // 3. Is it a bare publicId? Base64url 16-64 chars
  if (/^[A-Za-z0-9_-]{16,64}$/.test(trimmed)) {
    // If it contains a dot, it's likely a hostname rather than a base64url ID
    if (!trimmed.includes(".")) {
      return { type: "publicId", value: trimmed };
    }
  }

  // 4. Is it a bare hostname? e.g. my-app.com or sub.example.org
  const cleanHost = trimmed.split(/[/:]/)[0]!.toLowerCase();
  if (isValidHostname(cleanHost)) {
    return { type: "hostname", value: cleanHost };
  }

  return null;
}

function isValidHostname(host: string): boolean {
  if (!host || host.length > 253) return false;
  // Standard DNS hostname regex
  return /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/.test(host);
}

/**
 * Generates embed HTML and Markdown snippets with real dimensions per style.
 */
export function generateBadgeEmbedCode(
  baseUrl: string,
  publicId: string,
  style: BadgeStyle
): { html: string; markdown: string } {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const { width, height } = BADGE_DIMENSIONS[style];
  const badgeUrl = `${cleanBase}/badge/${publicId}.svg`;
  const verifyUrl = `${cleanBase}/verify/${publicId}`;

  const html = `<a href="${verifyUrl}" target="_blank" rel="noopener noreferrer"><img src="${badgeUrl}" alt="Scanned by LeakLens" width="${width}" height="${height}"></a>`;
  const markdown = `[![Scanned by LeakLens](${badgeUrl})](${verifyUrl})`;

  return { html, markdown };
}

/**
 * Plan gating: Free includes basic badge.
 */
export function canUseBadge(_userPlan?: string | null): boolean {
  // Free, pro, pay_per_scan, and agency all have access to basic badge
  return true;
}

