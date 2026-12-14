import type { MangaPrefs } from "#lib/types/settings.ts";

type Prefs = Record<string, Partial<MangaPrefs>>;
type Links = Record<string, string[]>;

// Titles used to be keyed "extension:sourceId". Moves settings saved under those keys to the media
// id, keeping the media id's values when both exist. Null when nothing needs to move.
export function renameLegacyKeys(
  prefs: Prefs,
  links: Links,
  pairs: ReadonlyArray<readonly [legacy: string, mediaId: string]>,
): { mangaPrefs: Prefs; mangaLinks: Links } | null {
  const rename = new Map(pairs.filter(([legacy, id]) => legacy !== id));
  const linkIds = Object.entries(links).flatMap(([k, v]) => [k, ...v]);
  if (!Object.keys(prefs).some(k => rename.has(k)) && !linkIds.some(id => rename.has(id))) return null;

  const mangaPrefs = { ...prefs };
  for (const [legacy, id] of rename) {
    if (!(legacy in mangaPrefs)) continue;
    mangaPrefs[id] = { ...mangaPrefs[legacy], ...mangaPrefs[id] };
    delete mangaPrefs[legacy];
  }
  const mangaLinks: Links = {};
  for (const [key, ids] of Object.entries(links)) {
    const k = rename.get(key) ?? key;
    const merged = [...new Set([...(mangaLinks[k] ?? []), ...ids.map(id => rename.get(id) ?? id)])].filter(id => id !== k);
    if (merged.length) mangaLinks[k] = merged;
  }
  return { mangaPrefs, mangaLinks };
}
