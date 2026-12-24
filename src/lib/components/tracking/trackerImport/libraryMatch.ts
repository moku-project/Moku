import type { LibraryEntry, TrackerLibraryEntry } from "#lib/server-adapters/types.ts";
import { normalizeTitle } from "#lib/core/titles.ts";
import { remoteNames } from "./utils.ts";

// A library title an import entry will be linked to instead of being imported again.
export interface LibraryTitle {
  id: string;
  title: string;
  thumbnailUrl: string | null;
}

export type LocalTitle = Pick<LibraryEntry, "id" | "title" | "thumbnailUrl" | "extensionId" | "externalId" | "trackLinks" | "names">;

function linkedTo(m: LocalTitle, trackerKey: string): string | null {
  return m.trackLinks?.find(l => l.trackerKey === trackerKey)?.remoteId ?? null;
}

function toLibraryTitle(m: LocalTitle): LibraryTitle {
  return { id: m.id, title: m.title, thumbnailUrl: m.thumbnailUrl };
}

// Exact names only (close ones are often another season), one-to-one, and not linked yet.
export function libraryMatches(remote: TrackerLibraryEntry[], local: LocalTitle[], trackerKey: string): Map<string, LibraryTitle> {
  const linked = new Set(local.map(m => linkedTo(m, trackerKey)).filter(Boolean));
  const byName = new Map<string, Set<LocalTitle>>();
  for (const m of local) {
    for (const name of [m.title, ...(m.names ?? []).map(n => n.name)]) {
      const key = normalizeTitle(name);
      if (!key) continue;
      let set = byName.get(key);
      if (!set) byName.set(key, (set = new Set()));
      set.add(m);
    }
  }

  const wanted = new Map<string, LocalTitle>();
  const claims = new Map<string, number>();
  for (const r of remote) {
    if (linked.has(r.remoteId)) continue;
    const hits = new Set<LocalTitle>();
    for (const name of remoteNames(r)) {
      for (const m of byName.get(normalizeTitle(name)) ?? []) hits.add(m);
    }
    if (hits.size !== 1) continue;
    const [m] = hits;
    if (linkedTo(m, trackerKey)) continue;
    wanted.set(r.remoteId, m);
    claims.set(m.id, (claims.get(m.id) ?? 0) + 1);
  }

  const out = new Map<string, LibraryTitle>();
  for (const [remoteId, m] of wanted) {
    if (claims.get(m.id) === 1) out.set(remoteId, toLibraryTitle(m));
  }
  return out;
}

// The library title a source hit belongs to, if it can be linked to this entry.
export function librarySourceMatch(
  local: LocalTitle[],
  trackerKey: string,
  remoteId: string,
  extensionId: string,
  externalId: string,
): LibraryTitle | null {
  const m = local.find(x => x.extensionId === extensionId && x.externalId === externalId);
  if (!m) return null;
  const current = linkedTo(m, trackerKey);
  return current && current !== remoteId ? null : toLibraryTitle(m);
}
