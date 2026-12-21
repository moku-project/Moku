import type { Manga } from "#lib/types/index.ts";
import type { ContentType } from "#lib/server-adapters/types.ts";
import { CACHE_VER, EMPTY_LEDGER, LEDGER_VER } from "./types";
import { previouslySeenIds } from "./utils";
import type { CachePayload, CachedMatch, EntryResult, ImportLedger } from "./types";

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
  selectedStatuses: string[],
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
    similarity: e.similarity,
    status: e.status === "searching" ? "pending" : e.status,
    sourceId: e.sourceId,
    error: e.error,
    fresh: ledger.lastFetchedAt > 0 && !seen.has(e.remote.remoteId) && e.status !== "already" && e.status !== "imported",
  }));
}

export function hasResumableEntries(entries: EntryResult[]): boolean {
  return entries.some(e =>
    e.status === "pending" || e.status === "searching" || e.status === "no-match" || e.status === "found",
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
    const p = JSON.parse(raw) as CachePayload;
    if (p.v !== CACHE_VER || p.trackerKey !== trackerKey || !Array.isArray(p.entries) || p.entries.length === 0) return null;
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
    const p = JSON.parse(raw) as ImportLedger;
    if (p.v !== LEDGER_VER) return { ...EMPTY_LEDGER };
    return {
      v: LEDGER_VER,
      lastStatuses: Array.isArray(p.lastStatuses) && p.lastStatuses.length ? p.lastStatuses : ["CURRENT"],
      lastSeen: p.lastSeen && typeof p.lastSeen === "object" ? p.lastSeen : {},
      lastFetchedAt: typeof p.lastFetchedAt === "number" ? p.lastFetchedAt : 0,
    };
  } catch {
    return { ...EMPTY_LEDGER };
  }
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
