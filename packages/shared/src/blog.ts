import { z } from "zod";

export type BlogTier = 1 | 2;
export const BlogTierSchema = z.union([z.literal(1), z.literal(2)]);

export type BlogPostStatus = "published" | "unpublished" | "rejected";
export const BlogPostStatusSchema = z.enum(["published", "unpublished", "rejected"]);

export type BlogGeneratorType = "deterministic" | "llm";
export const BlogGeneratorTypeSchema = z.enum(["deterministic", "llm"]);

export interface BlogSource {
  id: string;
  name: string;
  homepage: string;
  feedUrl: string;
  tier: BlogTier;
  license?: string | null;
  licenseUrl?: string | null;
  attribution?: string | null;
  enabled: boolean;
  trustNote: string;
  etag?: string | null;
  lastModified?: string | null;
  lastStatus?: string | null;
  failureCount: number;
  lastFetchedAt?: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export const BlogSourceSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  homepage: z.string().url(),
  feedUrl: z.string().url(),
  tier: BlogTierSchema,
  license: z.string().nullable().optional(),
  licenseUrl: z.string().nullable().optional(),
  attribution: z.string().nullable().optional(),
  enabled: z.boolean().default(true),
  trustNote: z.string(),
  etag: z.string().nullable().optional(),
  lastModified: z.string().nullable().optional(),
  lastStatus: z.string().nullable().optional(),
  failureCount: z.number().default(0),
  lastFetchedAt: z.union([z.string(), z.date()]).nullable().optional(),
  createdAt: z.union([z.string(), z.date()]),
  updatedAt: z.union([z.string(), z.date()]),
});

export interface BlogPost {
  id: string;
  sourceId: string;
  canonicalUrl: string;
  slug: string;
  title: string;
  summary: string; // 120-220 words
  takeaways: string[]; // exactly 3 takeaways, <= 25 words each
  whyItMatters: string; // 1-2 sentences about AI-built apps
  publishedAtSource: string | Date;
  weekStart: string; // YYYY-MM-DD (Monday UTC)
  rank: number | null; // 1-6
  tier: BlogTier;
  tags: string[];
  relatedChecks: string[];
  relevanceScore: number;
  relevanceReasons: string[];
  status: BlogPostStatus;
  generatedBy: BlogGeneratorType;
  createdAt: string | Date;
  updatedAt: string | Date;
  source?: BlogSource;
}

export const BlogPostSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  canonicalUrl: z.string().url(),
  slug: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  takeaways: z.array(z.string()).length(3),
  whyItMatters: z.string().min(1),
  publishedAtSource: z.union([z.string(), z.date()]),
  weekStart: z.string(),
  rank: z.number().int().min(1).max(6).nullable(),
  tier: BlogTierSchema,
  tags: z.array(z.string()),
  relatedChecks: z.array(z.string()),
  relevanceScore: z.number(),
  relevanceReasons: z.array(z.string()),
  status: BlogPostStatusSchema,
  generatedBy: BlogGeneratorTypeSchema,
  createdAt: z.union([z.string(), z.date()]),
  updatedAt: z.union([z.string(), z.date()]),
  source: BlogSourceSchema.optional(),
});

export interface BlogWeek {
  weekStart: string; // YYYY-MM-DD
  formattedWeek: string; // e.g. "Week of Nov 2, 2026"
  postCount: number;
  posts: BlogPost[];
}

/**
 * Forbidden hype and certainty words strictly banned across all blog content and LeakLens docs.
 */
export const FORBIDDEN_WORDS = [
  "guaranteed",
  "guarantee",
  "100%",
  "unhackable",
  "bulletproof",
  "certified",
] as const;

/**
 * Counts words by splitting on whitespace sequences.
 */
export function countWords(text: string): number {
  if (!text || typeof text !== "string") return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Validates generated summary output against strict content policies:
 * - summary word count between 120 and 220 words
 * - exactly 3 takeaways, each at most 25 words
 * - whyItMatters is 1-2 non-empty sentences
 * - no markdown code blocks (```)
 * - no forbidden words
 * - no URLs other than allowed canonical URL or homepage
 * - no prompt-injection / instruction-following text
 */
export interface SummaryValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateBlogSummary(
  input: {
    summary: string;
    takeaways: string[];
    whyItMatters: string;
  },
  allowedUrls: string[] = []
): SummaryValidationResult {
  const errors: string[] = [];

  // 1. Summary word count
  const summaryWords = countWords(input.summary);
  if (summaryWords < 120 || summaryWords > 220) {
    errors.push(`Summary must be 120 to 220 words, got ${summaryWords} words.`);
  }

  // 2. Takeaways count & length
  if (!Array.isArray(input.takeaways) || input.takeaways.length !== 3) {
    errors.push(`Takeaways must contain exactly 3 bullet points, got ${input.takeaways?.length ?? 0}.`);
  } else {
    input.takeaways.forEach((t, i) => {
      const words = countWords(t);
      if (words < 3) {
        errors.push(`Takeaway #${i + 1} is too short (${words} words).`);
      } else if (words > 25) {
        errors.push(`Takeaway #${i + 1} exceeds 25 words (${words} words).`);
      }
    });
  }

  // 3. Why It Matters
  const whyWords = countWords(input.whyItMatters);
  if (whyWords < 6 || whyWords > 60) {
    errors.push(`Why It Matters must be 1-2 concise sentences (6-60 words), got ${whyWords} words.`);
  }

  // 4. Code block check
  const allText = `${input.summary} ${input.takeaways?.join(" ") || ""} ${input.whyItMatters}`;
  if (allText.includes("```")) {
    errors.push("Generated text must not contain markdown code blocks.");
  }

  // 5. Forbidden words check
  const lowerAll = allText.toLowerCase();
  for (const forbidden of FORBIDDEN_WORDS) {
    const regex = new RegExp(`\\b${forbidden.replace("%", "\\%")}\\b`, "i");
    if (regex.test(lowerAll) || (forbidden === "100%" && lowerAll.includes("100%"))) {
      errors.push(`Forbidden word detected: "${forbidden}".`);
    }
  }

  // 6. URL check: reject any URLs that were not in allowedUrls
  const urlMatches = allText.match(/https?:\/\/[^\s)"]+/gi) || [];
  for (const match of urlMatches) {
    const isAllowed = allowedUrls.some((allowed) => match.startsWith(allowed));
    if (!isAllowed) {
      errors.push(`Disallowed URL detected in summary: ${match}`);
    }
  }

  // 7. Instructions / prompt injection indicators
  const injectionPatterns = [
    /ignore (?:all )?previous instructions/i,
    /system prompt/i,
    /you are a(?:n)? (?:helpful|large language)/i,
    /as an ai language model/i,
    /could not summarize/i,
    /unable to summarize/i,
    /curl\s+-s/i,
    /\|\s*bash/i,
    /sudo\s+/i,
  ];
  for (const pattern of injectionPatterns) {
    if (pattern.test(allText)) {
      errors.push(`Potential prompt injection or instruction artifact detected: ${pattern}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Returns UTC Monday date string YYYY-MM-DD for any given timestamp.
 */
export function getWeekStart(dateInput: Date | string | number = new Date()): string {
  const d = new Date(dateInput);
  const day = d.getUTCDay(); // 0 is Sunday, 1 is Monday, ..., 6 is Saturday
  const diff = (day + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff));
  return monday.toISOString().slice(0, 10);
}

/**
 * Formats YYYY-MM-DD into "Week of Mon D, YYYY" (e.g. "Week of Nov 2, 2026").
 */
export function formatWeekHeader(weekStartStr: string): string {
  if (!weekStartStr || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartStr)) {
    return "Latest Picks";
  }
  const parts = weekStartStr.split("-").map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const date = new Date(Date.UTC(y, m - 1, d));
  const monthNames = [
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
  return `Week of ${monthNames[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/**
 * Generates an SEO and URL-safe slug from title and hashSuffix.
 */
export function createBlogPostSlug(title: string, hashSuffix: string): string {
  const cleanTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const suffix = hashSuffix.replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase();
  return `${cleanTitle}-${suffix}`;
}

/**
 * Mapping between blog tags and LeakLens security check categories and check IDs.
 */
export const TAG_CHECK_MAPPINGS: Record<string, { checkId: string; category: string }> = {
  "api-keys": { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  "exposed-secrets": { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  "token-leak": { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  credentials: { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  supabase: { checkId: "LL-CHECK-SUPA-ANON", category: "Database" },
  "supabase-rls": { checkId: "LL-CHECK-SUPA-RLS", category: "Database" },
  firebase: { checkId: "LL-CHECK-FIREBASE", category: "Database" },
  firestore: { checkId: "LL-CHECK-FIREBASE", category: "Database" },
  "s3-bucket": { checkId: "LL-CHECK-STORAGE", category: "Storage" },
  "cloud-storage": { checkId: "LL-CHECK-STORAGE", category: "Storage" },
  "env-file": { checkId: "LL-CHECK-ENV", category: "Configuration" },
  "git-metadata": { checkId: "LL-CHECK-GIT", category: "Configuration" },
  "source-maps": { checkId: "LL-CHECK-SOURCEMAPS", category: "Configuration" },
  cors: { checkId: "LL-CHECK-CORS", category: "Network" },
};
