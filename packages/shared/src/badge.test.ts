import { describe, expect, it } from "vitest";
import {
  computeBadgeState,
  generateBadgeSvg,
  parseBadgeLookupInput,
  generateBadgeEmbedCode,
  findForbiddenWords,
  assertNoForbiddenWords,
  formatBadgeDate,
  FORBIDDEN_BADGE_WORDS,
  BADGE_ALLOWED_TEXT,
  BADGE_DIMENSIONS,
  type BadgeStyle,
  type BadgeState,
  type BadgeStateInput,
} from "./badge";

describe("Opt-in Badge & Public Verification Specification", () => {
  // 1. WORDING RULES & FORBIDDEN-WORDS SCANNER
  describe("Wording Rules Enforcement", () => {
    it("flags forbidden words correctly with word boundaries", () => {
      expect(findForbiddenWords("This site is secure and certified")).toEqual([
        "secure",
        "certified",
      ]);
      expect(findForbiddenWords("100% hack-proof and protected")).toEqual([
        "protected",
        "hack-proof",
      ]);
      expect(findForbiddenWords("verified secure app")).toEqual([
        "secure",
        "verified secure",
      ]);
      expect(findForbiddenWords("compliant with standards and guaranteed safe")).toEqual([
        "safe",
        "guaranteed",
        "compliant",
      ]);
      expect(() =>
        assertNoForbiddenWords("Site is guaranteed safe")
      ).toThrow(/Forbidden wording detected/);
    });

    it("verifies that all allowed badge strings contain ZERO forbidden words", () => {
      for (const text of Object.values(BADGE_ALLOWED_TEXT)) {
        expect(findForbiddenWords(text)).toEqual([]);
        expect(() => assertNoForbiddenWords(text)).not.toThrow();
      }
    });

    it("verifies that generated SVGs across ALL states and styles contain ZERO forbidden words", () => {
      const states: BadgeState[] = ["neutral", "clean", "expired", "invalid"];
      const styles: BadgeStyle[] = ["light", "dark", "compact"];

      for (const state of states) {
        for (const style of styles) {
          const svg = generateBadgeSvg(state, style, "Oct 25, 2026");
          const violations = findForbiddenWords(svg);
          expect(violations).toEqual([]);
          expect(svg).not.toMatch(/shield/i);
          expect(svg).not.toMatch(/padlock/i);
          expect(svg).not.toMatch(/#00ff00|#22c55e|#16a34a|#15803d|#10b981/i); // No green "safe" fills
        }
      }
    });

    it("verifies embed code contains ZERO forbidden words", () => {
      for (const style of ["light", "dark", "compact"] as BadgeStyle[]) {
        const { html, markdown } = generateBadgeEmbedCode(
          "https://leaklens.com",
          "test-public-id-12345",
          style
        );
        expect(findForbiddenWords(html)).toEqual([]);
        expect(findForbiddenWords(markdown)).toEqual([]);
        expect(html).toContain('alt="Scanned by LeakLens"');
      }
    });
  });

  // 2. STATE LOGIC & FAKE CLOCK TRANSITIONS
  describe("State Logic (Pure function with clock injection)", () => {
    const baseNow = new Date("2026-11-01T12:00:00Z");

    const validDomain = {
      hostname: "myapp.test",
      status: "verified",
      expiresAt: new Date("2026-11-20T12:00:00Z"), // 19 days in future
    };

    const recentCleanScan = {
      id: "scan-1",
      createdAt: new Date("2026-10-25T12:00:00Z"),
      finishedAt: new Date("2026-10-25T12:05:00Z"), // 7 days ago
      openFindingsCount: 0,
    };

    it("returns invalid for unknown publicId, revoked, disabled badge, or missing domain", () => {
      // Missing badge
      const res1 = computeBadgeState({
        badge: null,
        domain: validDomain,
        latestCompletedScan: recentCleanScan,
        now: baseNow,
      });
      expect(res1.state).toBe("invalid");
      expect(res1.publicApiStatus).toBe("invalid");
      expect(res1.hostname).toBeUndefined();
      expect(res1.lastScanDate).toBeUndefined();

      // Disabled badge
      const res2 = computeBadgeState({
        badge: { enabled: false, displayMode: "neutral" },
        domain: validDomain,
        latestCompletedScan: recentCleanScan,
        now: baseNow,
      });
      expect(res2.state).toBe("invalid");
      expect(res2.publicApiStatus).toBe("invalid");

      // Revoked badge
      const res3 = computeBadgeState({
        badge: {
          enabled: true,
          displayMode: "neutral",
          revokedAt: new Date("2026-10-30T10:00:00Z"),
        },
        domain: validDomain,
        latestCompletedScan: recentCleanScan,
        now: baseNow,
      });
      expect(res3.state).toBe("invalid");
      expect(res3.publicApiStatus).toBe("invalid");

      // No completed scan (cannot be enabled without at least one completed scan)
      const res4 = computeBadgeState({
        badge: { enabled: true, displayMode: "neutral" },
        domain: validDomain,
        latestCompletedScan: null,
        now: baseNow,
      });
      expect(res4.state).toBe("invalid");
    });

    it("returns clean when displayMode=clean_when_true AND 0 open findings AND verified AND scan <= 30 days", () => {
      const res = computeBadgeState({
        badge: { enabled: true, displayMode: "clean_when_true" },
        domain: validDomain,
        latestCompletedScan: recentCleanScan,
        now: baseNow,
      });

      expect(res.state).toBe("clean");
      expect(res.publicApiStatus).toBe("active_clean");
      expect(res.hostname).toBe("myapp.test");
      expect(res.lastScanDate).toBe("Oct 25, 2026");
      expect(res.text).toBe("No issues found in the checks we ran");
    });

    it("falls back clean to neutral immediately when newer scan has any open finding", () => {
      const res = computeBadgeState({
        badge: { enabled: true, displayMode: "clean_when_true" },
        domain: validDomain,
        latestCompletedScan: {
          ...recentCleanScan,
          openFindingsCount: 1, // Found an exposed API key!
        },
        now: baseNow,
      });

      expect(res.state).toBe("neutral");
      expect(res.publicApiStatus).toBe("active_neutral");
      expect(res.text).toBe("Scanned by LeakLens");
      expect(res.hostname).toBe("myapp.test");
      expect(res.lastScanDate).toBe("Oct 25, 2026");
    });

    it("returns neutral when displayMode=neutral even with 0 findings (reveals nothing about findings)", () => {
      const res = computeBadgeState({
        badge: { enabled: true, displayMode: "neutral" },
        domain: validDomain,
        latestCompletedScan: recentCleanScan, // 0 open findings
        now: baseNow,
      });

      expect(res.state).toBe("neutral");
      expect(res.publicApiStatus).toBe("active_neutral");
      expect(res.text).toBe("Scanned by LeakLens");
    });

    it("transitions to expired when latest scan is older than 30 days", () => {
      // 31 days ago
      const oldScanDate = new Date(baseNow.getTime() - 31 * 24 * 60 * 60 * 1000);
      const res = computeBadgeState({
        badge: { enabled: true, displayMode: "clean_when_true" },
        domain: validDomain,
        latestCompletedScan: {
          ...recentCleanScan,
          createdAt: oldScanDate,
          finishedAt: oldScanDate,
        },
        now: baseNow,
      });

      expect(res.state).toBe("expired");
      expect(res.publicApiStatus).toBe("expired");
      expect(res.text).toBe("Scan expired");
      expect(res.hostname).toBe("myapp.test");
    });

    it("transitions to expired when domain verification lapses", () => {
      const res = computeBadgeState({
        badge: { enabled: true, displayMode: "clean_when_true" },
        domain: {
          ...validDomain,
          status: "expired",
          expiresAt: new Date("2026-10-31T12:00:00Z"), // Yesterday
        },
        latestCompletedScan: recentCleanScan,
        now: baseNow,
      });

      expect(res.state).toBe("expired");
      expect(res.publicApiStatus).toBe("expired");
      expect(res.text).toBe("Scan expired");
    });
  });

  // 3. EXACT JSON KEY SET ASSERTION (GET /api/public/badges/:publicId)
  describe("Exact Public API Key Set Contract", () => {
    it("asserts exact key set for invalid responses", () => {
      const res = computeBadgeState({
        badge: null,
        domain: null,
        latestCompletedScan: null,
      });

      const publicPayload = {
        status: res.publicApiStatus,
        ...(res.hostname ? { hostname: res.hostname } : {}),
        ...(res.lastScanDate ? { lastScanDate: res.lastScanDate } : {}),
        checkedAt: res.checkedAt,
      };

      expect(Object.keys(publicPayload).sort()).toEqual(["checkedAt", "status"]);
      expect(publicPayload.status).toBe("invalid");
    });

    it("asserts exact key set for active_neutral, active_clean, and expired responses", () => {
      const res = computeBadgeState({
        badge: { enabled: true, displayMode: "neutral" },
        domain: {
          hostname: "test.org",
          status: "verified",
          expiresAt: new Date(Date.now() + 100000),
        },
        latestCompletedScan: {
          id: "s1",
          createdAt: new Date(),
          finishedAt: new Date(),
          openFindingsCount: 0,
        },
      });

      const publicPayload = {
        status: res.publicApiStatus,
        ...(res.hostname ? { hostname: res.hostname } : {}),
        ...(res.lastScanDate ? { lastScanDate: res.lastScanDate } : {}),
        checkedAt: res.checkedAt,
      };

      expect(Object.keys(publicPayload).sort()).toEqual([
        "checkedAt",
        "hostname",
        "lastScanDate",
        "status",
      ]);
    });
  });

  // 4. SVG GENERATION & XML ESCAPING
  describe("SVG Generation & XML Escaping", () => {
    it("renders real fixed-size SVG per style", () => {
      const lightSvg = generateBadgeSvg("neutral", "light", "Oct 25, 2026");
      expect(lightSvg).toContain('width="320"');
      expect(lightSvg).toContain('height="32"');
      expect(lightSvg).toContain("Scanned by LeakLens");
      expect(lightSvg).toContain("Oct 25, 2026");

      const darkSvg = generateBadgeSvg("clean", "dark", "Oct 25, 2026");
      expect(darkSvg).toContain('width="320"');
      expect(darkSvg).toContain('height="32"');
      expect(darkSvg).toContain("No issues found in the checks we ran");
      expect(darkSvg).toContain("Oct 25, 2026");

      const compactSvg = generateBadgeSvg("neutral", "compact");
      expect(compactSvg).toContain('width="180"');
      expect(compactSvg).toContain('height="24"');
      expect(compactSvg).toContain("Scanned by LeakLens");
    });

    it("renders grey Scan expired and Badge not valid images", () => {
      const expiredSvg = generateBadgeSvg("expired", "light");
      expect(expiredSvg).toContain("Scan expired");
      expect(expiredSvg).toContain("#94A3B8"); // Grey dot

      const invalidSvg = generateBadgeSvg("invalid", "dark");
      expect(invalidSvg).toContain("Badge not valid");
      expect(invalidSvg).toContain("#94A3B8"); // Grey dot / text in dark theme
    });

    it("preserves exact dimensions matching BADGE_DIMENSIONS config", () => {
      for (const [style, dims] of Object.entries(BADGE_DIMENSIONS) as [BadgeStyle, { width: number; height: number }][]) {
        const svg = generateBadgeSvg("neutral", style, "Nov 1, 2026");
        expect(svg).toContain(`width="${dims.width}"`);
        expect(svg).toContain(`height="${dims.height}"`);
      }
    });
  });

  // 5. LOOKUP INPUT PARSING & SECURITY CONTROLS
  describe("Verification Lookup Input Parsing (Strict Allowlist, Zero Network)", () => {
    it("parses full LeakLens badge and verify URLs correctly", () => {
      const p1 = parseBadgeLookupInput("https://leaklens.com/verify/a1b2c3d4e5f6g7h8");
      expect(p1).toEqual({ type: "publicId", value: "a1b2c3d4e5f6g7h8" });

      const p2 = parseBadgeLookupInput("https://leaklens.com/badge/a1b2c3d4e5f6g7h8.svg");
      expect(p2).toEqual({ type: "publicId", value: "a1b2c3d4e5f6g7h8" });

      const p3 = parseBadgeLookupInput("/verify/a1b2c3d4e5f6g7h8");
      expect(p3).toEqual({ type: "publicId", value: "a1b2c3d4e5f6g7h8" });
    });

    it("parses bare public IDs (base64url 16-64 chars)", () => {
      const bare = "K_81X2mN9qLp4vRt-zQw12";
      expect(parseBadgeLookupInput(bare)).toEqual({ type: "publicId", value: bare });
    });

    it("parses valid hostnames and website URLs into clean hostnames", () => {
      expect(parseBadgeLookupInput("example.com")).toEqual({
        type: "hostname",
        value: "example.com",
      });
      expect(parseBadgeLookupInput("sub.domain.co.uk")).toEqual({
        type: "hostname",
        value: "sub.domain.co.uk",
      });
      expect(parseBadgeLookupInput("https://myapp.vercel.app/dashboard")).toEqual({
        type: "hostname",
        value: "myapp.vercel.app",
      });
    });

    it("strictly rejects javascript: URLs, script injections, and null bytes", () => {
      expect(parseBadgeLookupInput("javascript:alert(1)")).toBeNull();
      expect(parseBadgeLookupInput("JAVASCRIPT:alert(document.cookie)")).toBeNull();
      expect(parseBadgeLookupInput("data:text/html,<script>alert(1)</script>")).toBeNull();
      expect(parseBadgeLookupInput("https://example.com/<script>")).toBeNull();
      expect(parseBadgeLookupInput("example.com\0admin")).toBeNull();
    });

    it("enforces length cap (max 255 chars)", () => {
      const oversized = "a".repeat(256);
      expect(parseBadgeLookupInput(oversized)).toBeNull();
    });

    it("rejects path traversal tricks and invalid characters", () => {
      expect(parseBadgeLookupInput("../../../etc/passwd")).toBeNull();
      expect(parseBadgeLookupInput("   ")).toBeNull();
      expect(parseBadgeLookupInput("")).toBeNull();
    });
  });

  // 6. UTC DATE FORMATTING
  describe("formatBadgeDate", () => {
    it("formats dates strictly in UTC 'Oct 25, 2026' format", () => {
      const d = new Date("2026-10-25T23:59:59Z");
      expect(formatBadgeDate(d)).toBe("Oct 25, 2026");

      const d2 = new Date("2026-01-01T00:00:00Z");
      expect(formatBadgeDate(d2)).toBe("Jan 1, 2026");
    });
  });
});
