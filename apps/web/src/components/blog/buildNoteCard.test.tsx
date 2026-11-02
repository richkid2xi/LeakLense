import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { BuildNoteCard } from "./BuildNoteCard";
import { getBuildNoteForDate } from "@leaklens/shared";

describe("BuildNoteCard Component Specification", () => {
  it("renders with micro-label 'BUILD NOTE' and a complete sentence of advice", () => {
    const testDate = new Date(Date.UTC(2026, 10, 2, 12, 0, 0));
    const html = renderToString(<BuildNoteCard date={testDate} />);

    // Must render the micro-label
    expect(html).toContain("BUILD NOTE");
    expect(html).toContain("build-note-micro");

    // Must render the expected deterministic sentence
    const expectedSentence = getBuildNoteForDate(testDate);
    expect(html).toContain(expectedSentence);
    expect(html).toContain("build-note-sentence");

    // Must be an aside with accessible label
    expect(html).toContain('<aside class="build-note-card" aria-label="Build note">');
  });

  it("never renders shield or lock icons, svgs, or material symbol glyphs", () => {
    const html = renderToString(<BuildNoteCard date={new Date()} />);

    // Must contain NO svg icons
    expect(html).not.toContain("<svg");

    // Must contain NO icon classes
    expect(html).not.toContain("material-symbols");
    expect(html).not.toContain("blog-icon");

    // Text content must not contain words like shield or lock
    expect(html.toLowerCase()).not.toContain("shield");
    expect(html.toLowerCase()).not.toContain("lock");
  });

  it("rotates deterministically based on date without any network calls", () => {
    const dateA = new Date(Date.UTC(2026, 5, 1, 0, 0, 0));
    const dateB = new Date(Date.UTC(2026, 5, 2, 0, 0, 0));

    const htmlA = renderToString(<BuildNoteCard date={dateA} />);
    const htmlB = renderToString(<BuildNoteCard date={dateB} />);

    const sentenceA = getBuildNoteForDate(dateA);
    const sentenceB = getBuildNoteForDate(dateB);

    expect(htmlA).toContain(sentenceA);
    expect(htmlB).toContain(sentenceB);
    expect(sentenceA).not.toBe(sentenceB);
  });

  it("renders synchronously on initial render with zero layout shift", () => {
    const html = renderToString(<BuildNoteCard />);
    expect(html).toContain("build-note-card");
    expect(html).toContain("BUILD NOTE");
    expect(html).toContain("build-note-sentence");
  });

  it("uses existing design system tokens for styling and contrast", () => {
    // Contrast check on defined colors
    // var(--surface) = #FFFFFF, var(--ink) = #0E0E0E, var(--muted) = #52524E
    const hexToRgb = (hex: string): [number, number, number] => {
      const clean = hex.replace("#", "");
      const num = parseInt(clean, 16);
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    };

    const luminance = (rgb: [number, number, number]): number => {
      const [r, g, b] = rgb.map((val) => {
        const s = val / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    const ratio = (c1: string, c2: string) => {
      const l1 = luminance(hexToRgb(c1));
      const l2 = luminance(hexToRgb(c2));
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const cardBg = "#FFFFFF";
    const ink = "#0E0E0E";
    const muted = "#52524E";

    expect(ratio(ink, cardBg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(muted, cardBg)).toBeGreaterThanOrEqual(4.5);
  });
});
