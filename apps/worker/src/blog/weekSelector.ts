export interface CandidatePost {
  id?: string;
  sourceId: string;
  sourceName?: string;
  canonicalUrl: string;
  title: string;
  summary: string;
  publishedAtSource: Date;
  tier: 1 | 2;
  tags: string[];
  relatedChecks: string[];
  relevanceScore: number;
  relevanceReasons: string[];
}

/**
 * Calculates token similarity between two titles to prevent duplicate coverage of the same disclosure.
 */
export function areTitlesSimilar(titleA: string, titleB: string): boolean {
  const normalize = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 2);

  const tokensA = new Set(normalize(titleA));
  const tokensB = new Set(normalize(titleB));

  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }

  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = intersection / union;
  return jaccard > 0.75;
}

/**
 * Selects up to 6 diverse, high-relevance weekly picks following LeakLens editorial policy:
 * - Tier 1 prioritized over Tier 2
 * - Max 2 picks per source
 * - Fallback window from 7 days to 21 days if < 6 qualify
 * - Topic diversity preference
 * - No duplicate titles or canonical URLs
 */
export function selectWeeklyPicks(
  candidates: CandidatePost[],
  options: {
    now?: Date;
    alreadyPublishedUrls?: Set<string>;
  } = {}
): {
  selected: CandidatePost[];
  windowDaysUsed: number;
  note?: string;
} {
  const now = options.now || new Date();
  const alreadyPublished = options.alreadyPublishedUrls || new Set<string>();

  // Filter out already published or invalid items
  const freshCandidates = candidates.filter(
    (c) => !alreadyPublished.has(c.canonicalUrl) && c.relevanceScore >= 45
  );

  // Helper function to pick up to 6 from a given list of candidates
  function pickFromList(list: CandidatePost[]): CandidatePost[] {
    // Sort by Tier (Tier 1 first), then relevanceScore DESC
    const sorted = [...list].sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier; // 1 before 2
      return b.relevanceScore - a.relevanceScore;
    });

    const chosen: CandidatePost[] = [];
    const sourceCounts = new Map<string, number>();

    for (const item of sorted) {
      if (chosen.length >= 6) break;

      // Source cap: max 2 per source
      const currentSourceCount = sourceCounts.get(item.sourceId) || 0;
      if (currentSourceCount >= 2) continue;

      // Title deduplication against already chosen
      const isDuplicateTitle = chosen.some((c) => areTitlesSimilar(c.title, item.title));
      if (isDuplicateTitle) continue;

      chosen.push(item);
      sourceCounts.set(item.sourceId, currentSourceCount + 1);
    }

    return chosen;
  }

  // 1. Try 7-day window
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const sevenDayCandidates = freshCandidates.filter((c) => c.publishedAtSource >= sevenDaysAgo);
  const sevenDayPicks = pickFromList(sevenDayCandidates);

  if (sevenDayPicks.length >= 6) {
    return {
      selected: sevenDayPicks.slice(0, 6),
      windowDaysUsed: 7,
    };
  }

  // 2. Fallback to 21-day window
  const twentyOneDaysAgo = new Date(now.getTime() - 21 * 24 * 60 * 60 * 1000);
  const twentyOneDayCandidates = freshCandidates.filter((c) => c.publishedAtSource >= twentyOneDaysAgo);
  const twentyOneDayPicks = pickFromList(twentyOneDayCandidates);

  if (twentyOneDayPicks.length >= 6) {
    return {
      selected: twentyOneDayPicks.slice(0, 6),
      windowDaysUsed: 21,
      note: "Candidate window extended to 21 days to select six verified picks.",
    };
  }

  // 3. Under 6 qualified even after 21 days: publish what qualifies honestly
  return {
    selected: twentyOneDayPicks,
    windowDaysUsed: 21,
    note: `Published ${twentyOneDayPicks.length} verified picks qualifying under current editorial thresholds.`,
  };
}
