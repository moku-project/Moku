// Older servers and saved imports use AniList's status words, not canonical values.
const ANILIST_STATUS_WORDS = ["", "CURRENT", "PLANNING", "COMPLETED", "PAUSED", "DROPPED", "REPEATING"];

export function legacyStatusValue(word: string | null | undefined): number {
  const i = ANILIST_STATUS_WORDS.indexOf((word ?? "").trim().toUpperCase());
  return i > 0 ? i : 2;
}

export function legacyStatusWord(value: number): string {
  return ANILIST_STATUS_WORDS[value] || "PLANNING";
}
