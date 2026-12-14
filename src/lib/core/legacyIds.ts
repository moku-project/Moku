import type { MangaPrefs, ReaderSettings } from "#lib/types/settings.ts";

export interface KeyedSettings {
  mangaPrefs:          Record<string, Partial<MangaPrefs>>;
  mangaReaderSettings: Record<string, ReaderSettings>;
  mangaLinks:          Record<string, string[]>;
}

// Titles used to be keyed "extension:sourceId". Moves settings saved under those keys to the media
// id, keeping the media id's values when both exist. Null when nothing needs to move.
export function renameLegacyKeys(
  s: KeyedSettings,
  pairs: ReadonlyArray<readonly [legacy: string, mediaId: string]>,
): KeyedSettings | null {
  const rename = new Map(pairs.filter(([legacy, id]) => legacy !== id));
  const used = [
    ...Object.keys(s.mangaPrefs), ...Object.keys(s.mangaReaderSettings),
    ...Object.entries(s.mangaLinks).flatMap(([k, v]) => [k, ...v]),
  ];
  if (!used.some(id => rename.has(id))) return null;

  const mangaLinks: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(s.mangaLinks)) {
    const k = rename.get(key) ?? key;
    const merged = [...new Set([...(mangaLinks[k] ?? []), ...ids.map(id => rename.get(id) ?? id)])].filter(id => id !== k);
    if (merged.length) mangaLinks[k] = merged;
  }
  return {
    mangaPrefs:          moveKeys(s.mangaPrefs, rename),
    mangaReaderSettings: moveKeys(s.mangaReaderSettings, rename),
    mangaLinks,
  };
}

function moveKeys<T extends object>(rec: Record<string, T>, rename: Map<string, string>): Record<string, T> {
  const out = { ...rec };
  for (const [legacy, id] of rename) {
    if (!(legacy in out)) continue;
    out[id] = { ...out[legacy], ...out[id] };
    delete out[legacy];
  }
  return out;
}
