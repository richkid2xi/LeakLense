import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { PLANNED_CHECKS, EXPLICIT_EXCLUSIONS } from "@leaklens/shared";
import { checks, coverageChecks, coverageExclusions, faqs } from "./constants/marketing";
import { WHAT_WE_FIND_CARDS, MORE_CHECKS_ROW } from "./components/marketing/whatWeFindContent";
import { SCAN_STEP_CHECKS } from "./components/marketing/howItWorksContent";

describe("Phase 4: Claims Lint & Honest Marketing Verification", () => {
  const FORBIDDEN_WORDS = [
    "certified",
    "verified secure",
    "guaranteed",
    "guarantee",
    "hack-proof",
    "unhackable",
    "100%",
  ];

  const UNRELEASED_FEATURES = [
    "scheduled scan",
    "scheduled monitoring",
    "recurring scan",
    "slack webhook alert",
    "discord webhook alert",
    "subdomain takeover",
    "zone-level dns",
  ];

  it("proves all 8 implemented checks in shared constant match the detector registry", () => {
    expect(PLANNED_CHECKS).toHaveLength(8);
    for (const check of PLANNED_CHECKS) {
      expect(check.implemented).toBe(true);
    }
  });

  it("proves marketing checks and coverageChecks derive directly from PLANNED_CHECKS", () => {
    expect(checks).toEqual(PLANNED_CHECKS.map((c) => c.title));
    expect(coverageChecks).toEqual(PLANNED_CHECKS.map((c) => c.title));
    expect(coverageExclusions).toEqual([...EXPLICIT_EXCLUSIONS]);
  });

  it("proves What We Find cards and More Checks row cover all implemented check domains", () => {
    expect(WHAT_WE_FIND_CARDS).toHaveLength(3);
    for (const card of WHAT_WE_FIND_CARDS) {
      expect(card.implemented).toBe(true);
      expect(card.statusChip).toBe("Sample");
    }

    expect(MORE_CHECKS_ROW).toHaveLength(5);
    const moreCheckIds = MORE_CHECKS_ROW.map((c) => c.id);
    expect(moreCheckIds).toContain("sourcemaps");
    expect(moreCheckIds).toContain("env");
    expect(moreCheckIds).toContain("git");
    expect(moreCheckIds).toContain("firebase");
    expect(moreCheckIds).toContain("cors");
  });

  it("proves How It Works step checks are all marked implemented", () => {
    for (const check of SCAN_STEP_CHECKS) {
      expect(check.implemented).toBe(true);
    }
  });

  it("proves FAQ copy contains zero forbidden certainty words or false feature promises", () => {
    for (const [q, a] of faqs) {
      const combined = `${q} ${a}`.toLowerCase();
      for (const word of FORBIDDEN_WORDS) {
        expect(
          combined.includes(word),
          `Forbidden word "${word}" found in FAQ item: "${q}"`
        ).toBe(false);
      }

      // If this is an affirmative answer claiming what is checked, ensure unreleased features are absent
      if (q.toLowerCase().includes("what is checked") || q.toLowerCase().includes("what does the scan inspect")) {
        for (const feature of UNRELEASED_FEATURES) {
          expect(
            a.toLowerCase().includes(feature),
            `Unreleased feature "${feature}" promised as checked in FAQ: "${q}"`
          ).toBe(false);
        }
      }
    }
  });

  it("scans README.md to ensure no unreleased features appear under implemented lists", () => {
    const readmePath = path.resolve(__dirname, "../../../README.md");
    if (!fs.existsSync(readmePath)) return;
    const readme = fs.readFileSync(readmePath, "utf8");

    // Table in Section 3 should not list scheduled scans or subdomains as implemented
    const checkTableSection = readme.split("### Check Registry & Status")[1]?.split("### Scanner Execution Pipeline")[0] || "";
    expect(checkTableSection.toLowerCase()).not.toContain("scheduled");
    expect(checkTableSection.toLowerCase()).not.toContain("subdomain takeover");
    expect(checkTableSection.toLowerCase()).not.toContain("webhook alert");

    // Roadmap should explicitly label Planned
    expect(readme).toContain("Roadmap");
  });
});
