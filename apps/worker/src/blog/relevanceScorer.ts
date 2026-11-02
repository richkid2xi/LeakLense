import { TAG_CHECK_MAPPINGS } from "@leaklens/shared";

export interface RelevanceScoreResult {
  score: number;
  reasons: string[];
  tags: string[];
  relatedChecks: string[];
  accepted: boolean;
}

interface Rule {
  name: string;
  points: number;
  regex: RegExp;
  tag?: string;
  checkId?: string;
}

// AI context signals provide domain relevance, but do NOT qualify as security disclosures on their own.
const AI_BUILDER_SIGNALS: Rule[] = [
  {
    name: "Cursor AI or Rules File",
    points: 35,
    regex: /\b(cursor|cursorrules|\.cursor\/rules|cursor[\s-]agent)\b/i,
    tag: "ai-agents",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "AI Coding Assistant or Builder",
    points: 35,
    regex: /\b(v0|bolt\.new|lovable|replit|copilot|vibe[\s-]cod(?:ing|er|ers)?|ai[\s-]builders?|ai[\s-]apps?|ai[\s-]coding(?:[\s-]assistants?)?|ai[\s-]generated[\s-]code|coding[\s-]agents?|ai[\s-]agents?|llms?)\b/i,
    tag: "ai-builder",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "MCP Server or Agent Tools",
    points: 30,
    regex: /\b(mcp[_\s-]servers?|model[_\s-]context[_\s-]protocol|agent[_\s-]tools?)\b/i,
    tag: "prompt-injection",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Package Hallucination or AI Supply Chain",
    points: 45,
    regex: /\b(hallucinat(?:ed|ion)[\s-]packages?|slopsquatting|typosquatting[\s-]ai)\b/i,
    tag: "supply-chain",
    checkId: "LL-CHECK-KEYS",
  },
];

// Active Exposures and Leaks (Signals describing actual exposed secrets, tokens, or data)
const EXPOSURE_SIGNALS: Rule[] = [
  {
    name: "Exposed API Keys or Secret Tokens",
    points: 50,
    regex: /\b(leaked\s+api\s+keys?|expose\s+secrets|leaking\s+.*secrets|exposed\s+supabase\s+service_role|secret\s+token\s+leak|openai\s+secret\s+key|api\s+key\s+exposed|hardcoded\s+api\s+tokens|hardcoded\s+service_role|secrets?\s+leak(?:ed|ing|age)?|api[_\s-]keys?\s+leak(?:ed|ing|age)?|tokens?[_\s-]leaks?|expos(?:ed?|ing)\s+(?:credentials?|secrets?|tokens?)|hardcoded[_\s-](?:secrets?|tokens?|keys?)|leaked[_\s-]keys?|token\s+exposure)\b/i,
    tag: "exposed-secrets",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Supabase or PostgREST RLS Vulnerability / Exposure",
    points: 50,
    regex: /\b(?:(?:missing|without|bypass(?:ing)?|forget|forgot|broken|misconfigured?|unsecured?|leak(?:age)?|expos(?:ed?|ing)|flaw(?:ed)?)\s+[\w\s-]{0,25}(?:rls|row[_\s-]level[_\s-]security)|(?:rls|row[_\s-]level[_\s-]security)\s+[\w\s-]{0,25}(?:bypass(?:ing)?|leak(?:age)?|expos(?:ed?|ing|ure)|flaw|vulnerability|misconfiguration|broken|issue)|postgrest\s+(?:anon\s+key|table|integration|flaw|vulnerability|bypass)|unsecured\s+postgrest|supabase\s+service_role)\b/i,
    tag: "supabase-rls",
    checkId: "LL-CHECK-SUPA-RLS",
  },
  {
    name: "Firebase or Firestore Security Rules",
    points: 50,
    regex: /\b(firestore\s+(?:security\s+)?rules|firebase\s+security\s+rules|unsecured\s+database)\b/i,
    tag: "firebase",
    checkId: "LL-CHECK-FIREBASE",
  },
  {
    name: "Public Cloud Bucket Exposure",
    points: 50,
    regex: /\b(s3\s+buckets?|cloud\s+storage|public\s+buckets?|misconfigured\s+buckets?|blob\s+exposure|r2\s+storage|r2\s+bucket)\b/i,
    tag: "cloud-storage",
    checkId: "LL-CHECK-STORAGE",
  },
  {
    name: "Source Maps or Configuration Exposure",
    points: 50,
    regex: /\b(source[\s-]maps?|git[\s-]metadata|\.git|bundle[\s-]leakages?)\b|(?:\.env\b)|(?:(?:leak(?:age|ed|ing)?|expos(?:ed?|ing|ure))\s+[\w\s-]{0,25}(?:environment[\s-]variables?|\.env))|(?:(?:environment[\s-]variables?|\.env)\s+[\w\s-]{0,25}(?:leak(?:age|ed|ing)?|expos(?:ed?|ing|ure)))/i,
    tag: "source-maps",
    checkId: "LL-CHECK-SOURCEMAPS",
  },
  {
    name: "CORS or Client-Side Cross-Origin Bypass",
    points: 50,
    regex: /\b(cors\s+misconfigurations?|cross[\s-]origin\s+(?:token\s+)?leak|access-control-allow-origin)\b/i,
    tag: "cors",
    checkId: "LL-CHECK-CORS",
  },
];

// Vulnerabilities, Exploits, and Security Incidents
const VULN_SIGNALS: Rule[] = [
  {
    name: "Critical Vulnerability or Exploit",
    points: 40,
    regex: /\b(cve-\d{4}-\d+|zero[\s-]day|remote[\s-]code[\s-]execution|\brce\b|vulnerabilit(?:y|ies)|takeover|shell[\s-]commands?|arbitrary[\s-]code|security[\s-]advisory|prompt[\s-]injection|malicious\s+package|typosquatting\s+attack|slopsquatting|attacking\s+developer)\b/i,
    tag: "vulnerability",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Authentication Bypass or Unauthorized Access",
    points: 35,
    regex: /\b(unauthenticated[\s-]access|auth(?:entication)?[\s-]bypass|bypass[\s-]authentication|without[\s-]access[\s-]controls?|accessible[\s-]to[\s-]anyone|missing[\s-]authorization|publicly[\s-]writable|allow[\s-]any[\s-]client|flawed\s+authentication)\b/i,
    tag: "vulnerability",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Client Exposure / Data Exfiltration",
    points: 25,
    regex: /\b(browser[\s-]side\s+exposure|client[\s-]side[\s-]exposure|sensitive[\s-]data[\s-]exposure|information[\s-]disclosure|data[\s-]exfiltration|directory[\s-]listing|source[\s-]code[\s-](?:leak|repository)|scrapers?)\b/i,
    tag: "client-exposure",
    checkId: "LL-CHECK-KEYS",
  },
];

// Negative Rules: Penalize off-topic, promotional, or non-security items
const NEGATIVE_RULES: { name: string; penalty: number; regex: RegExp }[] = [
  {
    name: "Recruitment / Hiring Notice",
    penalty: -60,
    regex: /\b(we(?:'re| are) hiring|job opening|careers at|welcome to the team|joined our board|summer .* interns)\b/i,
  },
  {
    name: "Webinar / Event / Podcast Fluff",
    penalty: -50,
    regex: /\b(join our webinar|register now|register today|watch the recording|podcast episode|listen now|upcoming conference|rsa conference)\b/i,
  },
  {
    name: "Sales / Funding / Marketing Promotion",
    penalty: -50,
    regex: /\b(series [a-e] funding|funding round|discount code|black friday|cyber monday|promo code|q[1-4] (?:results|financial|revenue)|earnings call|poster contest)\b/i,
  },
  {
    name: "Irrelevant Cloud / OS Infrastructure",
    penalty: -40,
    regex: /\b(linux kernel|bare[\s-]metal|firmware (?:update|patch)|bios (?:patch|update)|mainframe|iot sensor|bluetooth|scada|water treatment|401\(k\)|cryptography from caesar|quantum computing|iso 27001|smartphone camera|mechanical keyboard|office furniture|coffee breaks)\b/i,
  },
];

// Product Feature / Changelog rule (unless directly describing a security vulnerability or CVE)
const FEATURE_CHANGELOG_REGEX = /\b(announcing|introduced?|introducing|now available|release notes|changelog|getting started|how to use|quickstart|now reads|now supports?|without sharing)\b/i;
const DIRECT_VULN_REGEX = /\b(cve-\d{4}-\d+|vulnerabilit(?:y|ies)|security\s+advisory|zero[\s-]day|exploit(?:ed|ing)?\s+in\s+the\s+wild|rls\s+bypass)\b/i;

export function scoreRelevance(
  title: string,
  summaryOrContent: string,
  categories: string[] = []
): RelevanceScoreResult {
  const combined = `${title}\n${summaryOrContent}\n${categories.join(" ")}`;
  let score = 0;
  const reasons: string[] = [];
  const tags = new Set<string>();
  const relatedChecks = new Set<string>();

  let hasAiBuilderSignal = false;
  let hasExposureSignal = false;
  let hasVulnSignal = false;

  // 1. Check AI Builder signals
  for (const rule of AI_BUILDER_SIGNALS) {
    if (rule.regex.test(combined)) {
      score += rule.points;
      reasons.push(rule.name);
      hasAiBuilderSignal = true;
      if (rule.tag) tags.add(rule.tag);
      if (rule.checkId) relatedChecks.add(rule.checkId);
    }
  }

  // 2. Check Client-side Exposure signals (real exposures only)
  for (const rule of EXPOSURE_SIGNALS) {
    if (rule.regex.test(combined)) {
      score += rule.points;
      reasons.push(rule.name);
      hasExposureSignal = true;
      if (rule.tag) tags.add(rule.tag);
      if (rule.checkId) relatedChecks.add(rule.checkId);
    }
  }

  // 3. Check General Vuln signals
  for (const rule of VULN_SIGNALS) {
    if (rule.regex.test(combined)) {
      score += rule.points;
      reasons.push(rule.name);
      hasVulnSignal = true;
      if (rule.tag) tags.add(rule.tag);
      if (rule.checkId) relatedChecks.add(rule.checkId);
    }
  }

  // Synergy bonus: both AI Builder AND (Exposure OR Vuln) matched
  if (hasAiBuilderSignal && (hasExposureSignal || hasVulnSignal)) {
    score += 20;
    reasons.push("Strong Synergy: Combines AI Builder Context with Direct Vulnerability or Exposure");
  }

  // 4. Apply Standard Negative rules
  for (const neg of NEGATIVE_RULES) {
    if (neg.regex.test(combined)) {
      score += neg.penalty;
      reasons.push(`Negative Signal: ${neg.name} (${neg.penalty})`);
    }
  }

  // 5. Product Feature Announcement / Changelog penalty (unless direct CVE/vulnerability)
  if (FEATURE_CHANGELOG_REGEX.test(combined) && !DIRECT_VULN_REGEX.test(combined)) {
    score -= 60;
    reasons.push("Negative Signal: Product Feature / Changelog / Tutorial (-60)");
  }

  // Check category tags against TAG_CHECK_MAPPINGS
  for (const tag of tags) {
    const mapping = TAG_CHECK_MAPPINGS[tag];
    if (mapping) {
      relatedChecks.add(mapping.checkId);
    }
  }

  // CRITICAL RELEVANCE GATE:
  // The central subject MUST be a vulnerability, security incident, credential exposure, or auth bypass.
  // Mere mentions of AI tools or credentials without an actual exposure or flaw cannot qualify.
  const hasSecuritySubject = hasExposureSignal || hasVulnSignal;

  const accepted = hasSecuritySubject && score >= 45;

  return {
    score: Math.max(0, score),
    reasons,
    tags: Array.from(tags),
    relatedChecks: Array.from(relatedChecks),
    accepted,
  };
}
