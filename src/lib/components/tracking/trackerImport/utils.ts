import type { TrackerLibraryEntry } from "#lib/server-adapters/types.ts";
import type { MessageKey } from "#lib/i18n/index.svelte.ts";
import type { ImportLedger } from "./types";
import { titleSimilarity } from "#lib/core/titles.ts";

export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function statusLabelKey(value: number, anime: boolean): MessageKey {
  switch (value) {
    case 1: return anime ? "trackerImport.statusWatching" : "trackerImport.statusReading";
    case 3: return "trackerImport.statusCompleted";
    case 4: return "trackerImport.statusPaused";
    case 5: return "trackerImport.statusDropped";
    case 6: return anime ? "trackerImport.statusRewatching" : "trackerImport.statusRereading";
    default: return "trackerImport.statusPlanning";
  }
}

export function searchQueries(remote: TrackerLibraryEntry): string[] {
  const out: string[] = [];
  for (const t of [remote.titleEnglish, remote.titleRomaji, remote.title]) {
    const s = (t ?? "").trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function displayTitle(remote: TrackerLibraryEntry): string {
  return (remote.titleEnglish || remote.title || remote.titleRomaji || "Untitled").trim();
}

export function displaySub(remote: TrackerLibraryEntry): string | null {
  const primary = displayTitle(remote);
  const romaji = (remote.titleRomaji ?? "").trim();
  if (romaji && romaji !== primary) return romaji;
  return null;
}

export function scoreHit(remote: TrackerLibraryEntry, resultTitle: string): number {
  let best = 0;
  for (const q of searchQueries(remote)) {
    const s = titleSimilarity(q, resultTitle);
    if (s > best) best = s;
  }
  return best;
}

export function previouslySeenIds(ledger: ImportLedger): Set<string> {
  return new Set(Object.values(ledger.lastSeen).flat());
}
