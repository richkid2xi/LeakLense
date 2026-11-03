import { describe, it, expect, vi } from "vitest";
import {
  BUILD_NOTES,
  getBuildNoteForDate,
  getBuildNoteIndex,
  getUtcDayIndex,
} from "./buildNotes";

describe("Build Notes Content Contract", () => {
  it("contains at least 90 original build note entries", () => {
    expect(BUILD_NOTES.length).toBeGreaterThanOrEqual(90);
    expect(BUILD_NOTES.length).toBe(100);
  });

  it("ensures there are no duplicate entries", () => {
    const unique = new Set(BUILD_NOTES);
    expect(unique.size).toBe(BUILD_NOTES.length);
  });

  it("enforces that every entry is exactly one complete sentence ending with a period", () => {
    for (const note of BUILD_NOTES) {
      // Must start with an uppercase letter
      expect(note).toMatch(/^[A-Z]/);
      // Must end with a single period
      expect(note.endsWith(".")).toBe(true);
      // Must not end with multiple periods (ellipsis)
      expect(note.endsWith("..")).toBe(false);

      // Must be exactly one sentence: removing the trailing period leaves no other periods
      const withoutTrailingDot = note.slice(0, -1);
      expect(
        withoutTrailingDot.includes("."),
        `Note should have exactly one sentence with no internal periods: "${note}"`
      ).toBe(false);
    }
  });

  it("enforces that every entry is 140 characters or fewer", () => {
    for (const note of BUILD_NOTES) {
      expect(
        note.length,
        `Note exceeds 140 characters (${note.length}): "${note}"`
      ).toBeLessThanOrEqual(140);
    }
  });

  it("enforces that no entry contains questions or exclamation marks", () => {
    for (const note of BUILD_NOTES) {
      expect(note.includes("?")).toBe(false);
      expect(note.includes("!")).toBe(false);
    }
  });

  it("enforces strict absence of forbidden words across all entries", () => {
    const forbiddenPatterns = [
      /\bsecure/i,
      /\bsafe/i,
      /\bprotect/i,
      /\bcertif/i,
      /\bguarantee/i,
      /\bhack-proof/i,
      /100%/i,
    ];

    for (const note of BUILD_NOTES) {
      for (const pattern of forbiddenPatterns) {
        expect(
          pattern.test(note),
          `Note contains forbidden pattern ${pattern}: "${note}"`
        ).toBe(false);
      }
    }
  });

  it("enforces that no entry makes claims about LeakLens", () => {
    for (const note of BUILD_NOTES) {
      expect(note.toLowerCase().includes("leaklens")).toBe(false);
    }
  });
});

describe("Build Notes Deterministic Daily Rotation", () => {
  it("returns the exact same note for any time of day within the same UTC calendar day", () => {
    // 2026-11-02 at various times
    const midnight = new Date(Date.UTC(2026, 10, 2, 0, 0, 0, 0));
    const morning = new Date(Date.UTC(2026, 10, 2, 9, 30, 0, 0));
    const evening = new Date(Date.UTC(2026, 10, 2, 23, 59, 59, 999));

    const noteMidnight = getBuildNoteForDate(midnight);
    const noteMorning = getBuildNoteForDate(morning);
    const noteEvening = getBuildNoteForDate(evening);

    expect(noteMidnight).toBe(noteMorning);
    expect(noteMorning).toBe(noteEvening);

    // Verify day index helper matches
    expect(getUtcDayIndex(midnight)).toBe(getUtcDayIndex(evening));
  });

  it("advances to a different note at 00:00:00 UTC", () => {
    const beforeMidnight = new Date(Date.UTC(2026, 10, 2, 23, 59, 59, 999));
    const atMidnight = new Date(Date.UTC(2026, 10, 3, 0, 0, 0, 0));

    expect(getBuildNoteForDate(beforeMidnight)).not.toBe(
      getBuildNoteForDate(atMidnight)
    );
  });

  it("rotates deterministically across a full 365-day year with no immediate repeats and cycles through all entries", () => {
    const startDate = new Date(Date.UTC(2026, 0, 1, 12, 0, 0));
    const visitedIndices = new Set<number>();
    let previousNote = "";

    for (let dayOffset = 0; dayOffset < 365; dayOffset++) {
      const currentDate = new Date(startDate.getTime() + dayOffset * 86400000);
      const note = getBuildNoteForDate(currentDate);
      const index = getBuildNoteIndex(currentDate);

      // 1. Must never repeat on consecutive days
      if (dayOffset > 0) {
        expect(
          note,
          `Immediate repeat on day ${dayOffset} (${currentDate.toISOString()})`
        ).not.toBe(previousNote);
      }

      visitedIndices.add(index);
      previousNote = note;
    }

    // 2. Over 365 days, all entries in the collection must be visited
    expect(visitedIndices.size).toBe(BUILD_NOTES.length);
  });

  it("handles simulated system clock jumps and mock timer transitions cleanly", () => {
    vi.useFakeTimers();

    try {
      // Set to 2026-06-15 10:00:00 UTC
      vi.setSystemTime(new Date(Date.UTC(2026, 5, 15, 10, 0, 0)));
      const noteDay1 = getBuildNoteForDate();

      // Advance by 12 hours (same UTC day)
      vi.advanceTimersByTime(12 * 3600 * 1000);
      expect(getBuildNoteForDate()).toBe(noteDay1);

      // Advance by 3 hours (next UTC day: 2026-06-16 01:00:00 UTC)
      vi.advanceTimersByTime(3 * 3600 * 1000);
      const noteDay2 = getBuildNoteForDate();
      expect(noteDay2).not.toBe(noteDay1);
    } finally {
      vi.useRealTimers();
    }
  });
});
