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

const AI_BUILDER_SIGNALS: Rule[] = [
  {
    name: "Cursor AI or Rules File",
    points: 50,
    regex: /\b(cursor|cursorrules|\.cursor\/rules|cursor[\s-]agent)\b/i,
    tag: "ai-agents",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "AI Coding Assistant or Builder",
    points: 50,
    regex: /\b(v0|bolt\.new|lovable|replit|copilot|vibe[\s-]cod(?:ing|er|ers)?|ai[\s-]builders?|ai[\s-]apps?|ai[\s-]coding(?:[\s-]assistants?)?|ai[\s-]generated[\s-]code|coding[\s-]agents?|ai[\s-]agents?|llms?)\b/i,
    tag: "ai-builder",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "MCP Server or Agent Tools",
    points: 50,
    regex: /\b(mcp[_\s-]servers?|model[_\s-]context[_\s-]protocol|agent[_\s-]tools?|prompt[_\s-]injections?|prompt[_\s-]workflows?)\b/i,
    tag: "prompt-injection",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Package Hallucination or AI Supply Chain",
    points: 50,
    regex: /\b(hallucinat(?:ed|ion)[\s-]packages?|slopsquatting|typosquatting[\s-]ai)\b/i,
    tag: "supply-chain",
    checkId: "LL-CHECK-KEYS",
  },
];

const EXPOSURE_SIGNALS: Rule[] = [
  {
    name: "Exposed API Keys or Secret Tokens",
    points: 50,
    regex: /\b(api[_\s-]keys?|secret[_\s-]leaks?|tokens?[_\s-]leaks?|expos(?:ed?|ing)[_\s-](?:credentials?|secrets?|tokens?)|hardcoded[_\s-](?:secrets?|tokens?|keys?|api)|leaked[_\s-]keys?|openai[_\s-]keys?|anon[_\s-]keys?|service[_\s-]role|stripe[_\s-]secret|secrets?|credentials?|tokens?)\b/i,
    tag: "exposed-secrets",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Supabase or PostgREST Exposure / RLS",
    points: 50,
    regex: /\b(supabase|row[_\s-]level[_\s-]security|\brls\b|postgrest|anon[_\s-]keys?)\b/i,
    tag: "supabase-rls",
    checkId: "LL-CHECK-SUPA-RLS",
  },
  {
    name: "Firebase or Firestore Rule Exposure",
    points: 50,
    regex: /\b(firebase|firestore[\s-]rules|security[\s-]rules|unsecured[\s-]database)\b/i,
    tag: "firebase",
    checkId: "LL-CHECK-FIREBASE",
  },
  {
    name: "Public Cloud Bucket Exposure",
    points: 50,
    regex: /\b(s3[\s-]buckets?|cloud[\s-]storage|public[\s-]buckets?|misconfigured[\s-]buckets?|blob[\s-]exposure|r2[\s-]storage|r2[\s-]bucket)\b/i,
    tag: "cloud-storage",
    checkId: "LL-CHECK-STORAGE",
  },
  {
    name: "Source Maps or Configuration Exposure",
    points: 50,
    regex: /\b(source[\s-]maps?|\.env(?:[\s-]files?)?|env(?:ironment)?[\s-]variables?|\.env\.local|git[\s-]metadata|\.git[\s-](?:folder|config)|client[\s-]bundles?)\b/i,
    tag: "source-maps",
    checkId: "LL-CHECK-SOURCEMAPS",
  },
  {
    name: "CORS or Client-Side Cross-Origin Bypass",
    points: 50,
    regex: /\b(cors[\s-]misconfigurations?|cross[\s-]origin[\s-]leaks?|access-control-allow-origin|cross[\s-]origin[\s-]token)\b/i,
    tag: "cors",
    checkId: "LL-CHECK-CORS",
  },
];

const VULN_SIGNALS: Rule[] = [
  {
    name: "Critical Vulnerability or Exploit",
    points: 30,
    regex: /\b(cve-\d{4}-\d+|zero[\s-]day|remote[\s-]code[\s-]execution|\brce\b|vulnerabilit(?:y|ies)|takeover|shell[\s-]commands?|arbitrary[\s-]code)\b/i,
    tag: "vulnerability",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Authentication Bypass or Unauthorized Access",
    points: 25,
    regex: /\b(unauthenticated[\s-]access|auth(?:entication)?[\s-]bypass|bypass[\s-]authentication|without[\s-]access[\s-]controls?|accessible[\s-]to[\s-]anyone|missing[\s-]authorization|publicly[\s-]writable|allow[\s-]any[\s-]client)\b/i,
    tag: "vulnerability",
    checkId: "LL-CHECK-KEYS",
  },
  {
    name: "Client Exposure / Frontend Vulnerability",
    points: 20,
    regex: /\b(browser[\s-]side|client[\s-]side[\s-]exposure|sensitive[\s-]data[\s-]exposure|information[\s-]disclosure|data[\s-]exfiltration|directory[\s-]listing|unauthorized[\s-]access|source[\s-]code[\s-](?:leak|repository)|scrapers?)\b/i,
    tag: "client-exposure",
    checkId: "LL-CHECK-KEYS",
  },
];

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

  // 2. Check Client-side Exposure signals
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

  // Synergy bonus: both AI Builder AND Client Exposure matched!
  if (hasAiBuilderSignal && hasExposureSignal) {
    score += 20;
    reasons.push("Strong Synergy: Combines AI Builder Context with Direct Client Exposure");
  }

  // 4. Apply Negative rules
  for (const neg of NEGATIVE_RULES) {
    if (neg.regex.test(combined)) {
      score += neg.penalty;
      reasons.push(`Negative Signal: ${neg.name} (${neg.penalty})`);
    }
  }

  // Check category tags against TAG_CHECK_MAPPINGS
  for (const tag of tags) {
    const mapping = TAG_CHECK_MAPPINGS[tag];
    if (mapping) {
      relatedChecks.add(mapping.checkId);
    }
  }

  // An article is accepted ONLY IF:
  // 1. Score >= 45
  // 2. Contains either AI Builder Signal OR Client Exposure Signal OR Vuln Signal
  // 3. Net score after negative penalties is positive
  const accepted = score >= 45 && (hasAiBuilderSignal || hasExposureSignal || hasVulnSignal);

  return {
    score: Math.max(0, score),
    reasons,
    tags: Array.from(tags),
    relatedChecks: Array.from(relatedChecks),
    accepted,
  };
}
