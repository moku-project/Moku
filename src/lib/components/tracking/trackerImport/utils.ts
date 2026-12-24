import type { TrackerLibraryEntry } from "#lib/server-adapters/types.ts";
import type { ImportLedger } from "./types";
import { titleSimilarity } from "#lib/core/titles.ts";

export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}


function uniqueNames(names: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const t of names) {
    const s = (t ?? "").trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

// Rows saved before the server sent native titles and synonyms have neither.
function synonymsOf(remote: TrackerLibraryEntry): string[] {
  return remote.synonyms ?? [];
}

// Each search is a request, so only a few synonyms are searched; all count for scoring.
const SEARCHED_SYNONYMS = 2;

// Sources in these languages use the original script, so search the native title first.
const NATIVE_FIRST_LANGS = new Set(["ja", "zh", "zh-hans", "zh-hant", "ko"]);

// Names to search a source with, most likely to hit first.
export function searchQueries(remote: TrackerLibraryEntry, sourceLang = ""): string[] {
  const latin = [remote.titleEnglish, remote.titleRomaji, remote.title, ...synonymsOf(remote).slice(0, SEARCHED_SYNONYMS)];
  return NATIVE_FIRST_LANGS.has(sourceLang.toLowerCase())
    ? uniqueNames([remote.titleNative, ...latin])
    : uniqueNames([...latin, remote.titleNative]);
}

// Every name the tracker gives the title.
export function remoteNames(remote: TrackerLibraryEntry): string[] {
  return uniqueNames([remote.titleEnglish, remote.titleRomaji, remote.title, remote.titleNative, ...synonymsOf(remote)]);
}

export function displayTitle(remote: TrackerLibraryEntry): string {
  return (remote.titleEnglish || remote.title || remote.titleRomaji || "Untitled").trim();
}

export function displaySub(remote: TrackerLibraryEntry): string | null {
  const primary = displayTitle(remote);
  const romaji = (remote.titleRomaji ?? "").trim();
  if (romaji && romaji !== primary) return romaji;
  const native = (remote.titleNative ?? "").trim();
  if (native && native !== primary) return native;
  return null;
}

export function scoreHit(remote: TrackerLibraryEntry, resultTitle: string): number {
  let best = 0;
  for (const q of remoteNames(remote)) {
    const s = titleSimilarity(q, resultTitle);
    if (s > best) best = s;
  }
  return best;
}

export function previouslySeenIds(ledger: ImportLedger): Set<string> {
  return new Set(Object.values(ledger.lastSeen).flat());
}
