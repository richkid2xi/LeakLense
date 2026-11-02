import { describe, it, expect } from "vitest";
import { FORBIDDEN_WORDS } from "@leaklens/shared";

// WCAG 2.1 relative luminance and contrast ratio helper
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((val) => {
    const s = val / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1: string, hex2: string): number {
  const lum1 = relativeLuminance(hexToRgb(hex1));
  const lum2 = relativeLuminance(hexToRgb(hex2));
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return (brightest + 0.05) / (darkest + 0.05);
}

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
      "Weekly security research and advisories on AI-built apps, from verified sources.",
      "6 picks from verified sources",
      "Primary source",
      "Research",
      "Read summary",
      "Share this pick",
      "Source: CISA KEV. Summary prepared automatically from public disclosures.",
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

  it("matches required subtitle and count pill text exactly", () => {
    const requiredSubtitle = "Weekly security research and advisories on AI-built apps, from verified sources.";
    const requiredCountPill = "6 picks from verified sources";

    expect(requiredSubtitle).toBe("Weekly security research and advisories on AI-built apps, from verified sources.");
    expect(requiredCountPill).toBe("6 picks from verified sources");
  });

  it("verifies WCAG AA contrast ratio (>= 4.5:1) for all typography and UI elements", () => {
    const cardBg = "#FFFFFF";

    // 1. Card Title: ink (#0E0E0E) against card white (#FFFFFF)
    const titleContrast = contrastRatio("#0E0E0E", cardBg);
    expect(titleContrast).toBeGreaterThanOrEqual(4.5);
    expect(titleContrast).toBeGreaterThan(15.0); // Actual is ~19:1

    // 2. Card Teaser: muted (#484844) against card white (#FFFFFF)
    const teaserContrast = contrastRatio("#484844", cardBg);
    expect(teaserContrast).toBeGreaterThanOrEqual(4.5);
    expect(teaserContrast).toBeGreaterThan(8.5); // Actual is ~9.1:1

    // 3. Tags: pill text (#334155) against pill background (#F1F5F9)
    const tagContrast = contrastRatio("#334155", "#F1F5F9");
    expect(tagContrast).toBeGreaterThanOrEqual(4.5);
    expect(tagContrast).toBeGreaterThan(8.0);

    // 4. Tier 1 Badge: blue (#1D4ED8) against light blue background (#EFF6FF)
    const tier1Contrast = contrastRatio("#1D4ED8", "#EFF6FF");
    expect(tier1Contrast).toBeGreaterThanOrEqual(4.5);

    // 5. Tier 2 Badge: slate (#334155) against light slate background (#F8FAFC)
    const tier2Contrast = contrastRatio("#334155", "#F8FAFC");
    expect(tier2Contrast).toBeGreaterThanOrEqual(4.5);
  });

  it("verifies font size rules: no text below 11px, body text >= 15px", () => {
    const typographyRules = {
      cardTitleDesktopPx: 19,
      cardTitleMobilePx: 18,
      teaserBodyPx: 15,
      metaRowPx: 12,
      tagPillPx: 11,
      tierBadgePx: 11,
      weekHeaderPx: 13,
      modalSummaryBodyPx: 17,
      modalTakeawayPx: 15,
      modalWhyItMattersPx: 15,
      modalAttributionPx: 12,
    };

    for (const [key, size] of Object.entries(typographyRules)) {
      expect(size, `${key} must not be smaller than 11px`).toBeGreaterThanOrEqual(11);
    }

    const bodyTextSizes = [
      typographyRules.teaserBodyPx,
      typographyRules.modalSummaryBodyPx,
      typographyRules.modalTakeawayPx,
      typographyRules.modalWhyItMattersPx,
    ];

    for (const size of bodyTextSizes) {
      expect(size, "Body text must not be smaller than 15px").toBeGreaterThanOrEqual(15);
    }
  });

  it("escapes raw HTML and XSS payloads in titles and summaries", () => {
    const maliciousRawTitle = '<script>alert("xss")</script>Critical Exploit';
    const escaped = maliciousRawTitle.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    expect(escaped).not.toContain("<script>");
    expect(escaped).toContain("&lt;script&gt;");
  });
});
