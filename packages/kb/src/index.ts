import { KbEntry, KbEntrySchema } from "./schema";
import { LL_KEY_001 } from "./entries/LL-KEY-001";
import { LL_KEY_002 } from "./entries/LL-KEY-002";
import { LL_SUPA_001 } from "./entries/LL-SUPA-001";
import { LL_SUPA_002 } from "./entries/LL-SUPA-002";
import { LL_FIRE_001 } from "./entries/LL-FIRE-001";
import { LL_FIRE_002 } from "./entries/LL-FIRE-002";
import { LL_FIRE_003 } from "./entries/LL-FIRE-003";
import { LL_STOR_001 } from "./entries/LL-STOR-001";

export * from "./schema";
export * from "./generator";
export * from "./entries/LL-KEY-001";
export * from "./entries/LL-KEY-002";
export * from "./entries/LL-SUPA-001";
export * from "./entries/LL-SUPA-002";
export * from "./entries/LL-FIRE-001";
export * from "./entries/LL-FIRE-002";
export * from "./entries/LL-FIRE-003";
export * from "./entries/LL-STOR-001";

// Curated entries catalog
export const KB_ENTRIES: Record<string, KbEntry> = {
  [LL_KEY_001.id]: KbEntrySchema.parse(LL_KEY_001),
  [LL_KEY_002.id]: KbEntrySchema.parse(LL_KEY_002),
  [LL_SUPA_001.id]: KbEntrySchema.parse(LL_SUPA_001),
  [LL_SUPA_002.id]: KbEntrySchema.parse(LL_SUPA_002),
  [LL_FIRE_001.id]: KbEntrySchema.parse(LL_FIRE_001),
  [LL_FIRE_002.id]: KbEntrySchema.parse(LL_FIRE_002),
  [LL_FIRE_003.id]: KbEntrySchema.parse(LL_FIRE_003),
  [LL_STOR_001.id]: KbEntrySchema.parse(LL_STOR_001),
};

export function getKbEntry(id: string): KbEntry | undefined {
  return KB_ENTRIES[id];
}

export function listKbEntries(): KbEntry[] {
  return Object.values(KB_ENTRIES);
}
