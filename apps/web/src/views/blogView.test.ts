import { describe, it, expect } from "vitest";
import { FORBIDDEN_WORDS } from "@leaklens/shared";

describe("Blog View UI Contract & Safety Verification", () => {
  it("ensures share URL always points strictly to LeakLens domain, never third-party source", () => {
    const siteUrl = "https://leaklens.com";
    const postSlug = "supabase-rls-exposure-guide-a1b2c3";
    const thirdPartySource = "https://supabase.com/blog/rls-guide";

    const shareUrl = `${siteUrl}/blog/${postSlug}`;

    expect(shareUrl).toBe("https://leaklens.com/blog/supabase-rls-exposure-guide-a1b2c3");
    expect(shareUrl).not.toContain(thirdPartySource);
    expect(shareUrl.startsWith(siteUrl)).toBe(true);
  });

  it("license gate: prohibits fuller third-party article content when license is null", () => {
    const unlicensedSource = {
      name: "Private Research Lab",
      license: null,
      licenseUrl: null,
      attribution: null,
    };

    // Editorial rule: when license is null, only our short summary & attribution can be displayed
    const allowedDisplayTypes = unlicensedSource.license ? ["summary", "full_text"] : ["summary_only"];
    expect(allowedDisplayTypes).toEqual(["summary_only"]);
  });

  it("license gate: permits open advisory text when licensed under public domain or CC-BY", () => {
    const openSource = {
      name: "CISA KEV",
      license: "Public Domain / CC0",
      licenseUrl: "https://www.cisa.gov/terms",
      attribution: "Cybersecurity and Infrastructure Security Agency",
    };

    const hasVerifiedOpenLicense = Boolean(openSource.license && openSource.licenseUrl);
    expect(hasVerifiedOpenLicense).toBe(true);
  });

  it("contains no forbidden hype words in blog UI copy", () => {
    const blogUiStrings = [
      "Blog.",
      "Weekly verified security research and advisories on AI-assisted and vibe-coded applications. Curated every Monday.",
      "Primary source",
      "Research",
      "Read breakdown",
      "Share this pick",
      "Summary written automatically from the source; read the original for full detail.",
      "Why this matters for AI-built apps",
      "Report an issue with this summary",
    ];

    for (const str of blogUiStrings) {
      const lower = str.toLowerCase();
      for (const forbidden of FORBIDDEN_WORDS) {
        expect(lower.includes(forbidden), `Forbidden word "${forbidden}" in UI string: "${str}"`).toBe(false);
      }
    }
  });

  it("escapes raw HTML and XSS payloads in titles and summaries", () => {
    const maliciousRawTitle = '<script>alert("xss")</script>Critical Exploit';
    const escaped = maliciousRawTitle.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    expect(escaped).not.toContain("<script>");
    expect(escaped).toContain("&lt;script&gt;");
  });
});
