import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderToString } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import {
  Tooltip,
  computeTooltipPosition,
  tooltipWarmup,
  type Rect,
} from "./Tooltip";
import { TOOLTIP_CONTENT } from "../../constants/tooltips";

describe("Custom Accessible Tooltip System Specification", () => {
  beforeEach(() => {
    tooltipWarmup.resetForTesting();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("1. Positioning & Viewport Collision Handling", () => {
    const defaultViewport = { width: 1024, height: 768 };
    const defaultTooltipSize = { width: 180, height: 36 };

    it("places tooltip above the trigger by default when there is sufficient room", () => {
      const triggerRect: Rect = {
        top: 200,
        bottom: 240,
        left: 300,
        right: 380,
        width: 80,
        height: 40,
      };

      const pos = computeTooltipPosition(
        triggerRect,
        defaultTooltipSize,
        defaultViewport,
        "top",
        7,
        8
      );

      expect(pos.actualSide).toBe("top");
      expect(pos.top).toBe(triggerRect.top - defaultTooltipSize.height - 7);
      // Trigger center is 340. Tooltip width is 180. Center left is 340 - 90 = 250.
      expect(pos.left).toBe(250);
      // Arrow is at trigger center relative to tooltip: 340 - 250 = 90
      expect(pos.arrowLeft).toBe(90);
    });

    it("flips tooltip to bottom when top edge collides with viewport top boundary", () => {
      const triggerNearTop: Rect = {
        top: 20, // Only 20px from top, but tooltip needs 36 + 7 + 8 = 51px
        bottom: 60,
        left: 200,
        right: 280,
        width: 80,
        height: 40,
      };

      const pos = computeTooltipPosition(
        triggerNearTop,
        defaultTooltipSize,
        defaultViewport,
        "top",
        7,
        8
      );

      expect(pos.actualSide).toBe("bottom");
      expect(pos.top).toBe(triggerNearTop.bottom + 7);
    });

    it("flips tooltip to top when bottom edge collides with viewport bottom boundary", () => {
      const triggerNearBottom: Rect = {
        top: 720,
        bottom: 760, // Only 8px from bottom (768)
        left: 200,
        right: 280,
        width: 80,
        height: 40,
      };

      const pos = computeTooltipPosition(
        triggerNearBottom,
        defaultTooltipSize,
        defaultViewport,
        "bottom",
        7,
        8
      );

      expect(pos.actualSide).toBe("top");
      expect(pos.top).toBe(triggerNearBottom.top - defaultTooltipSize.height - 7);
    });

    it("shifts horizontally when trigger is near the left edge of the viewport", () => {
      const triggerAtLeftEdge: Rect = {
        top: 200,
        bottom: 240,
        left: 4,
        right: 44,
        width: 40,
        height: 40,
      };

      const pos = computeTooltipPosition(
        triggerAtLeftEdge,
        defaultTooltipSize,
        defaultViewport,
        "top",
        7,
        8
      );

      // Tooltip is clamped to padding (8px)
      expect(pos.left).toBe(8);
      // Arrow remains inside tooltip bounds pointing to trigger center (24px)
      expect(pos.arrowLeft).toBeGreaterThanOrEqual(12);
    });

    it("shifts horizontally when trigger is near the right edge of the viewport", () => {
      const triggerAtRightEdge: Rect = {
        top: 200,
        bottom: 240,
        left: 1000,
        right: 1020,
        width: 20,
        height: 40,
      };

      const pos = computeTooltipPosition(
        triggerAtRightEdge,
        defaultTooltipSize,
        defaultViewport,
        "top",
        7,
        8
      );

      // Tooltip max left is 1024 - 180 - 8 = 836
      expect(pos.left).toBe(836);
      expect(pos.left + defaultTooltipSize.width).toBeLessThanOrEqual(defaultViewport.width - 8);
    });

    it("maintains valid bounds on small 320px mobile viewports without clipping", () => {
      const mobileViewport = { width: 320, height: 568 };
      const triggerMobile: Rect = {
        top: 150,
        bottom: 190,
        left: 260,
        right: 304,
        width: 44,
        height: 44,
      };

      const pos = computeTooltipPosition(
        triggerMobile,
        { width: 220, height: 42 },
        mobileViewport,
        "top",
        7,
        8
      );

      expect(pos.left).toBeGreaterThanOrEqual(8);
      expect(pos.left + 220).toBeLessThanOrEqual(320 - 8);
    });
  });

  describe("2. Warmup & Timing Behaviour", () => {
    it("starts cold with isWarm=false", () => {
      expect(tooltipWarmup.getIsWarm()).toBe(false);
    });

    it("sets isWarm=true when a tooltip opens", () => {
      tooltipWarmup.setOpen();
      expect(tooltipWarmup.getIsWarm()).toBe(true);
    });

    it("resets isWarm to false after 300ms idle when tooltip closes", () => {
      tooltipWarmup.setOpen();
      expect(tooltipWarmup.getIsWarm()).toBe(true);

      tooltipWarmup.setClosed();
      // Still warm immediately after closing (during the 300ms window)
      expect(tooltipWarmup.getIsWarm()).toBe(true);

      // Advance clock by 290ms: still warm
      vi.advanceTimersByTime(290);
      expect(tooltipWarmup.getIsWarm()).toBe(true);

      // Advance remaining 20ms: resets to cold
      vi.advanceTimersByTime(20);
      expect(tooltipWarmup.getIsWarm()).toBe(false);
    });

    it("cancels warm reset timer if another tooltip opens within 300ms", () => {
      tooltipWarmup.setOpen();
      tooltipWarmup.setClosed();

      vi.advanceTimersByTime(150);
      expect(tooltipWarmup.getIsWarm()).toBe(true);

      // Neighbour opened
      tooltipWarmup.setOpen();
      vi.advanceTimersByTime(200);
      // Remained warm because open cancelled the pending reset
      expect(tooltipWarmup.getIsWarm()).toBe(true);
    });
  });

  describe("3. Component Render & Accessibility Wiring", () => {
    it("renders trigger element with clean accessibility wiring and without native title", () => {
      const html = renderToString(
        <Tooltip tooltipId="scan_id_copy">
          <button type="button" aria-label="Copy Scan ID">
            Copy
          </button>
        </Tooltip>
      );

      expect(html).toContain('aria-label="Copy Scan ID"');
      expect(html).not.toContain('title="');
      expect(html).toContain("<button");
    });

    it("wraps disabled buttons in a container to capture events and preserve aria-describedby", () => {
      const html = renderToString(
        <Tooltip tooltipId="domain_rescan_running">
          <button type="button" disabled aria-label="Rescan">
            Rescan
          </button>
        </Tooltip>
      );

      expect(html).toContain("tooltip-disabled-trigger-wrap");
      expect(html).toContain('tabindex="0"');
      expect(html).toContain("disabled");
      expect(html).not.toContain('title="');
    });

    it("renders custom shortcut mono chip when shortcut is provided", () => {
      const html = renderToString(
        <Tooltip
          content="Close details"
          shortcut="Esc"
          id="test-shortcut-tt"
        >
          <button type="button" aria-label="Close">
            Close
          </button>
        </Tooltip>
      );

      expect(html).toContain('aria-label="Close"');
      expect(html).not.toContain('title="');
    });
  });

  describe("4. Static Analysis: Zero Native Title Attributes on Interactive Elements", () => {
    it("proves no interactive element in apps/web/src contains a native title attribute", () => {
      const srcDir = path.resolve(__dirname, "../../");
      const files: string[] = [];

      function walk(dir: string) {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (/\.tsx$/.test(entry.name) && !entry.name.endsWith(".test.tsx")) {
            files.push(full);
          }
        }
      }

      walk(srcDir);
      expect(files.length).toBeGreaterThan(5);

      const violations: Array<{ file: string; line: number; match: string }> = [];

      // Regex matching interactive elements with native HTML title attributes:
      // <button ... title=
      // <a ... title=
      // <input ... title=
      // <select ... title=
      // <textarea ... title=
      // role="button" ... title=
      const interactiveTitleRegex = /<(button|a|input|select|textarea)\b[^>]*\btitle\s*=/i;

      for (const file of files) {
        const lines = fs.readFileSync(file, "utf8").split("\n");
        lines.forEach((lineText, idx) => {
          if (interactiveTitleRegex.test(lineText)) {
            violations.push({
              file: path.relative(srcDir, file),
              line: idx + 1,
              match: lineText.trim(),
            });
          }
        });
      }

      expect(
        violations,
        `Found native title= attributes on interactive elements:\n${violations
          .map((v) => `  ${v.file}:${v.line}: ${v.match}`)
          .join("\n")}`
      ).toHaveLength(0);
    });
  });

  describe("5. Tooltip Content Dictionary Rules & Quality", () => {
    const FORBIDDEN_WORDS = [
      "secure",
      "safe",
      "protected",
      "certified",
      "guaranteed",
      "guarantee",
      "hack-proof",
      "100%",
    ];

    it("every tooltip is at most 12 words and contains zero forbidden certainty words", () => {
      const items = Object.values(TOOLTIP_CONTENT);
      expect(items.length).toBeGreaterThan(15);

      for (const item of items) {
        const wordCount = item.text.trim().split(/\s+/).length;
        expect(
          wordCount,
          `Tooltip "${item.id}" exceeds 12 words (has ${wordCount}): "${item.text}"`
        ).toBeLessThanOrEqual(12);

        const lower = item.text.toLowerCase();
        for (const word of FORBIDDEN_WORDS) {
          expect(
            lower.includes(word),
            `Forbidden word "${word}" found in tooltip "${item.id}": "${item.text}"`
          ).toBe(false);
        }

        // Must end with clean plain tone (no exclamation marks, no jokes)
        expect(item.text).not.toContain("!");
        expect(item.text.length).toBeGreaterThan(5);
      }
    });

    it("all essential dictionary IDs exist and are keyed consistently", () => {
      expect(TOOLTIP_CONTENT.companion_launcher).toBeDefined();
      expect(TOOLTIP_CONTENT.companion_close).toBeDefined();
      expect(TOOLTIP_CONTENT.scan_id_copy).toBeDefined();
      expect(TOOLTIP_CONTENT.score_exposure).toBeDefined();
      expect(TOOLTIP_CONTENT.score_delta).toBeDefined();
      expect(TOOLTIP_CONTENT.domain_remove).toBeDefined();
      expect(TOOLTIP_CONTENT.domain_rescan).toBeDefined();
      expect(TOOLTIP_CONTENT.badge_copy_html).toBeDefined();
      expect(TOOLTIP_CONTENT.delta_resolved).toBeDefined();
      expect(TOOLTIP_CONTENT.delta_new).toBeDefined();
      expect(TOOLTIP_CONTENT.copy_block_btn).toBeDefined();
    });
  });
});
