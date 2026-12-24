import type { Manga } from "#lib/types/index.ts";
import type { ContentType } from "#lib/server-adapters/types.ts";
import { legacyStatusValue } from "#lib/core/trackerStatus.ts";
import { CACHE_VER, DEFAULT_STATUSES, EMPTY_LEDGER, LEDGER_VER } from "./types.ts";
import { previouslySeenIds } from "./utils.ts";
import type { CachePayload, CachedMatch, EntryResult, ImportLedger } from "./types.ts";

function cacheKey(trackerKey: string, importKind: ContentType) {
  return `moku:tracker-import:${trackerKey}:${importKind}`;
}

function ledgerKey(trackerKey: string, importKind: ContentType) {
  return `moku:tracker-import-ledger:${trackerKey}:${importKind}`;
}

function legacyCacheKey(trackerKey: string) {
  return `moku:tracker-import:${trackerKey}`;
}

function legacyLedgerKey(trackerKey: string) {
  return `moku:tracker-import-ledger:${trackerKey}`;
}

function toCachedMatch(m: Manga | null): CachedMatch | null {
  if (!m?.sourceEntryId) return null;
  return {
    title: m.title,
    thumbnailUrl: m.thumbnailUrl,
    sourceEntryId: m.sourceEntryId,
    extensionId: m.extensionId ?? "",
    inLibrary: m.inLibrary,
  };
}

function fromCachedMatch(m: CachedMatch | null): Manga | null {
  if (!m) return null;
  return {
    id: `${m.extensionId}-${m.sourceEntryId}`,
    title: m.title,
    thumbnailUrl: m.thumbnailUrl,
    inLibrary: m.inLibrary,
    sourceEntryId: m.sourceEntryId,
    extensionId: m.extensionId,
    sourceId: m.extensionId,
  };
}

export function buildCachePayload(
  trackerKey: string,
  importKind: ContentType,
  targetSourceId: string,
  selectedStatuses: number[],
  entries: EntryResult[],
  searchDone: number,
  searchTotal: number,
): CachePayload {
  return {
    v: CACHE_VER,
    trackerKey,
    contentType: importKind,
    sourceId: targetSourceId,
    statuses: [...selectedStatuses],
    entries: entries.map(e => ({
      remote: e.remote,
      match: toCachedMatch(e.match),
      libraryMatch: e.libraryMatch ?? null,
      similarity: e.similarity,
      status: e.status === "searching" ? "pending" : e.status,
      sourceId: e.sourceId,
      error: e.error,
    })),
    searchDone,
    searchTotal,
  };
}

export function entriesFromCache(p: CachePayload, ledger: ImportLedger): EntryResult[] {
  const seen = previouslySeenIds(ledger);
  return p.entries.map(e => ({
    remote: e.remote,
    match: fromCachedMatch(e.match),
    libraryMatch: e.libraryMatch ?? null,
    similarity: e.similarity,
    status: e.status === "searching" ? "pending" : e.status,
    sourceId: e.sourceId,
    error: e.error,
    fresh: ledger.lastFetchedAt > 0 && !seen.has(e.remote.remoteId) && e.status !== "already" && e.status !== "imported",
  }));
}

export function hasResumableEntries(entries: EntryResult[]): boolean {
  return entries.some(e =>
    e.status === "pending" || e.status === "searching" || e.status === "no-match" || e.status === "found" || e.status === "link",
  );
}

function isQuotaError(e: unknown): boolean {
  return e instanceof DOMException && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22);
}

export function writeCache(trackerKey: string, importKind: ContentType, payload: CachePayload): "saved" | "quota" | "failed" {
  if (typeof localStorage === "undefined") return "failed";
  try {
    localStorage.setItem(cacheKey(trackerKey, importKind), JSON.stringify(payload));
    return "saved";
  } catch (e) {
    return isQuotaError(e) ? "quota" : "failed";
  }
}

export function clearCacheStorage(trackerKey: string, importKind: ContentType) {
  try {
    localStorage.removeItem(cacheKey(trackerKey, importKind));
    if (importKind === "MANGA") localStorage.removeItem(legacyCacheKey(trackerKey));
  } catch {}
}

export function readCache(trackerKey: string, importKind: ContentType): CachePayload | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(cacheKey(trackerKey, importKind))
      ?? (importKind === "MANGA" ? localStorage.getItem(legacyCacheKey(trackerKey)) : null);
    if (!raw) return null;
    const p = upgradeCache(JSON.parse(raw));
    if (!p || p.v !== CACHE_VER || p.trackerKey !== trackerKey || !Array.isArray(p.entries) || p.entries.length === 0) return null;
    if (p.contentType && p.contentType !== importKind) return null;
    return p;
  } catch {
    return null;
  }
}

export function readLedger(trackerKey: string, importKind: ContentType): ImportLedger {
  if (typeof localStorage === "undefined") return { ...EMPTY_LEDGER };
  try {
    const raw = localStorage.getItem(ledgerKey(trackerKey, importKind))
      ?? (importKind === "MANGA" ? localStorage.getItem(legacyLedgerKey(trackerKey)) : null);
    if (!raw) return { ...EMPTY_LEDGER };
    const p = upgradeLedger(JSON.parse(raw));
    if (!p) return { ...EMPTY_LEDGER };
    return {
      v: LEDGER_VER,
      lastStatuses: Array.isArray(p.lastStatuses) && p.lastStatuses.length ? p.lastStatuses : DEFAULT_STATUSES,
      lastSeen: p.lastSeen && typeof p.lastSeen === "object" ? p.lastSeen : {},
      lastFetchedAt: typeof p.lastFetchedAt === "number" ? p.lastFetchedAt : 0,
    };
  } catch {
    return { ...EMPTY_LEDGER };
  }
}

// Version 1 was AniList-only, with statuses in AniList's words.
type V1Entry = Omit<CachePayload["entries"][number], "remote"> & { remote: Omit<CachePayload["entries"][number]["remote"], "statusValue"> & { status?: string } };

export function upgradeCache(p: unknown): CachePayload | null {
  if (!p || typeof p !== "object") return null;
  const c = p as { v?: number; statuses?: unknown; entries?: unknown };
  if (c.v === CACHE_VER) return p as CachePayload;
  if (c.v !== 1 || !Array.isArray(c.statuses) || !Array.isArray(c.entries)) return null;
  const v1 = p as Omit<CachePayload, "v" | "statuses" | "entries"> & { statuses: string[]; entries: V1Entry[] };
  return {
    ...v1,
    v: CACHE_VER,
    statuses: v1.statuses.map(legacyStatusValue),
    entries: v1.entries.map(({ remote: { status, ...remote }, ...e }) => ({ ...e, remote: { ...remote, statusValue: legacyStatusValue(status) } })),
  };
}

export function upgradeLedger(p: unknown): ImportLedger | null {
  if (!p || typeof p !== "object") return null;
  const l = p as { v?: number; lastStatuses?: unknown; lastSeen?: unknown };
  if (l.v === LEDGER_VER) return p as ImportLedger;
  if (l.v !== 1) return null;
  const lastSeen: Record<string, string[]> = {};
  if (l.lastSeen && typeof l.lastSeen === "object") {
    for (const [word, ids] of Object.entries(l.lastSeen as Record<string, string[]>)) lastSeen[legacyStatusValue(word)] = ids;
  }
  return {
    ...(p as ImportLedger),
    v: LEDGER_VER,
    lastStatuses: Array.isArray(l.lastStatuses) ? (l.lastStatuses as string[]).map(legacyStatusValue) : DEFAULT_STATUSES,
    lastSeen,
  };
}

export function writeLedger(trackerKey: string, importKind: ContentType, ledger: ImportLedger): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    localStorage.setItem(ledgerKey(trackerKey, importKind), JSON.stringify(ledger));
    return true;
  } catch {
    return false;
  }
}
