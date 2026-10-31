import { z } from "zod";

export const BlogTierSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type BlogTier = z.infer<typeof BlogTierSchema>;

export const BlogPostStatusSchema = z.enum(["draft", "published", "rejected"]);
export type BlogPostStatus = z.infer<typeof BlogPostStatusSchema>;

export const BlogReactionsSchema = z.object({
  helpful: z.number().default(0),
  insightful: z.number().default(0),
  warning: z.number().default(0),
});
export type BlogReactions = z.infer<typeof BlogReactionsSchema>;

export const BlogSourceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  homepage: z.string().url(),
  feedUrl: z.string().url(),
  tier: BlogTierSchema,
  enabled: z.boolean().default(true),
  trustNote: z.string(),
  etag: z.string().nullable().optional(),
  lastModified: z.string().nullable().optional(),
  lastStatus: z.string().nullable().optional(),
  failureCount: z.number().default(0),
  lastFetchedAt: z.coerce.date().nullable().optional(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type BlogSource = z.infer<typeof BlogSourceSchema>;

export const BlogPostSchema = z.object({
  id: z.string().uuid(),
  sourceId: z.string().uuid(),
  canonicalUrl: z.string().url(),
  slug: z.string().min(1),
  title: z.string().min(1),
  excerpt: z.string().max(160),
  publishedAt: z.coerce.date(),
  fetchedAt: z.coerce.date(),
  tier: BlogTierSchema,
  tags: z.array(z.string()),
  relatedChecks: z.array(z.string()),
  relevanceScore: z.number(),
  relevanceReasons: z.array(z.string()),
  status: BlogPostStatusSchema,
  reactions: BlogReactionsSchema.default({ helpful: 0, insightful: 0, warning: 0 }),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  source: BlogSourceSchema.optional(),
});
export type BlogPost = z.infer<typeof BlogPostSchema>;

export const BlogFilterTypeSchema = z.enum(["all", "advisory", "research", "news"]);
export type BlogFilterType = z.infer<typeof BlogFilterTypeSchema>;

export const BlogFilterTopicSchema = z.enum([
  "all",
  "secrets",
  "database",
  "storage",
  "configuration",
  "network",
]);
export type BlogFilterTopic = z.infer<typeof BlogFilterTopicSchema>;

export const BlogQuerySchema = z.object({
  type: BlogFilterTypeSchema.default("all"),
  topic: BlogFilterTopicSchema.default("all"),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
});
export type BlogQuery = z.infer<typeof BlogQuerySchema>;

/**
 * Mapping between blog tags and LeakLens security check categories and check IDs.
 */
export const TAG_CHECK_MAPPINGS: Record<string, { checkId: string; category: string }> = {
  "api-keys": { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  "exposed-secrets": { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  "token-leak": { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  "credentials": { checkId: "LL-CHECK-KEYS", category: "Secrets" },
  "supabase": { checkId: "LL-CHECK-SUPA-ANON", category: "Database" },
  "supabase-rls": { checkId: "LL-CHECK-SUPA-RLS", category: "Database" },
  "firebase": { checkId: "LL-CHECK-FIREBASE", category: "Database" },
  "firestore": { checkId: "LL-CHECK-FIREBASE", category: "Database" },
  "s3-bucket": { checkId: "LL-CHECK-STORAGE", category: "Storage" },
  "cloud-storage": { checkId: "LL-CHECK-STORAGE", category: "Storage" },
  "env-file": { checkId: "LL-CHECK-ENV", category: "Configuration" },
  "git-metadata": { checkId: "LL-CHECK-GIT", category: "Configuration" },
  "source-maps": { checkId: "LL-CHECK-SOURCEMAPS", category: "Configuration" },
  "cors": { checkId: "LL-CHECK-CORS", category: "Network" },
};
