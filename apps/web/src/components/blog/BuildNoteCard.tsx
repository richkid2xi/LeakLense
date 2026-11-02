import { useMemo } from "react";
import { getBuildNoteForDate } from "@leaklens/shared";

export interface BuildNoteCardProps {
  date?: Date;
  className?: string;
}

/**
 * A quiet card near the top of the blog showing a single complete sentence of engineering advice.
 * Deterministic for the UTC day, with no API call, no shield/lock icons, and no layout shift.
 */
export function BuildNoteCard({ date, className = "" }: BuildNoteCardProps) {
  const note = useMemo(() => getBuildNoteForDate(date), [date]);

  return (
    <aside
      className={`build-note-card ${className}`.trim()}
      aria-label="Build note"
    >
      <div className="build-note-header">
        <p className="micro build-note-micro">BUILD NOTE</p>
      </div>
      <p className="build-note-sentence">{note}</p>
    </aside>
  );
}
