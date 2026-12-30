// Scanlator copies of one chapter, shown as one entry.
import type { Chapter } from "#lib/types/index.ts";

export interface ChapterGroup {
  // Chapter number, or its id when unnumbered, so those never merge.
  key:      string
  primary:  Chapter
  versions: Chapter[]
  read:     boolean
}

const groupKey = (c: Chapter) => (c.chapterNumber >= 0 ? `n:${c.chapterNumber}` : `id:${c.id}`);

// Preferred scanlator first, then a copy in progress, then a read one.
function pickPrimary(versions: Chapter[], prefer: readonly string[]): Chapter {
  const rank = (c: Chapter) => {
    const p = prefer.indexOf(c.scanlator ?? "");
    return p >= 0 ? p : prefer.length;
  };
  const best = Math.min(...versions.map(rank));
  const pool = versions.filter(c => rank(c) === best);
  return pool.find(c => !c.read && ((c.lastPageRead ?? 0) > 0 || (c.saved?.fraction ?? 0) > 0))
    ?? pool.find(c => c.read)
    ?? pool[0];
}

// Keeps the list's sort order.
export function groupVersions(list: readonly Chapter[], prefer: readonly string[] = []): ChapterGroup[] {
  const byKey = new Map<string, Chapter[]>();
  for (const c of list) {
    const k = groupKey(c);
    const g = byKey.get(k);
    if (g) g.push(c); else byKey.set(k, [c]);
  }
  return [...byKey].map(([key, versions]) => ({
    key,
    primary:  versions.length > 1 ? pickPrimary(versions, prefer) : versions[0],
    versions,
    read:     versions.some(c => c.read),
  }));
}

export interface ChapterRow {
  ch:     Chapter
  group:  ChapterGroup
  // 0 for the group's entry, 1 for another copy shown beneath it.
  depth:  0 | 1
}

export function chapterRows(groups: readonly ChapterGroup[], expanded: ReadonlySet<string>): ChapterRow[] {
  const rows: ChapterRow[] = [];
  for (const group of groups) {
    rows.push({ ch: group.primary, group, depth: 0 });
    if (group.versions.length > 1 && expanded.has(group.key)) {
      for (const ch of group.versions) if (ch !== group.primary) rows.push({ ch, group, depth: 1 });
    }
  }
  return rows;
}
