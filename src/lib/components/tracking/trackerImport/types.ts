import type { Manga } from "#lib/types/index.ts";
import type { ContentType, TrackerLibraryEntry } from "#lib/server-adapters/types.ts";
import type { LibraryTitle } from "./libraryMatch.ts";

// Canonical TrackStatus values, so import isn't tied to AniList's status words.
export const ALL_STATUSES = [1, 2, 3, 4, 5, 6] as const;
export const DEFAULT_STATUSES = [1];

export type Phase = "pick-target" | "matching" | "assign" | "importing" | "done";
export type EntryStatus = "pending" | "searching" | "found" | "no-match" | "already" | "link" | "skipped" | "imported" | "failed";

export interface EntryResult {
  remote: TrackerLibraryEntry;
  match: Manga | null;
  // Set when the title is already in the library and import links it there instead.
  libraryMatch?: LibraryTitle | null;
  similarity: number;
  status: EntryStatus;
  sourceId: string | null;
  error?: string;
  fresh?: boolean;
}

export interface CachedMatch {
  title: string;
  thumbnailUrl: string;
  sourceEntryId: string;
  extensionId: string;
  inLibrary: boolean;
}

export interface CachePayload {
  v: number;
  trackerKey: string;
  contentType?: ContentType;
  sourceId: string;
  statuses: number[];
  entries: Array<{
    remote: TrackerLibraryEntry;
    match: CachedMatch | null;
    libraryMatch?: LibraryTitle | null;
    similarity: number;
    status: EntryStatus;
    sourceId: string | null;
    error?: string;
  }>;
  searchDone: number;
  searchTotal: number;
}

export interface ImportLedger {
  v: number;
  lastStatuses: number[];
  lastSeen: Record<string, string[]>;
  lastFetchedAt: number;
}

export const CACHE_VER = 2;
export const LEDGER_VER = 2;

export const EMPTY_LEDGER: ImportLedger = { v: LEDGER_VER, lastStatuses: DEFAULT_STATUSES, lastSeen: {}, lastFetchedAt: 0 };

export const SEARCH_GAP_MS = 2000;
export const SEARCH_QUERY_GAP_MS = 500;
export const TRACKER_GAP_MS = 1200;
export const SNAPSHOT_TTL_MS = 15 * 60 * 1000;
export const MATCH_THRESHOLD = 0.3;
export const GOOD_ENOUGH = 0.55;
