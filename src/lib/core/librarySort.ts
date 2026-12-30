export type LibrarySortOption =
  | "az"
  | "unreadCount"
  | "lastRead"
  | "dateAdded"
  | "totalChapters"
  | "latestFetched"
  | "latestUploaded";

export type LibrarySortDir = "asc" | "desc";

export const LIBRARY_SORT_VERSION = 2;

// A-Z ascends; other sorts default to biggest or newest first.
export function defaultSortDir(mode: LibrarySortOption): LibrarySortDir {
  return mode === "az" ? "asc" : "desc";
}

// Before v2, asc on number sorts meant biggest first, so saved choices flip.
export function migrateLibrarySort(saved: Record<string, unknown>): Record<string, unknown> {
  if (saved.librarySortVersion === LIBRARY_SORT_VERSION) return saved;
  const sorts = saved.libraryTabSort;
  const out: Record<string, unknown> = { ...saved, librarySortVersion: LIBRARY_SORT_VERSION };
  if (sorts && typeof sorts === "object" && !Array.isArray(sorts)) {
    out.libraryTabSort = Object.fromEntries(
      Object.entries(sorts).map(([tab, v]) => {
        const s = v as { mode?: unknown; dir?: unknown } | null;
        if (!s || typeof s.mode !== "string" || s.mode === "az") return [tab, v];
        return [tab, { ...s, dir: s.dir === "desc" ? "asc" : "desc" }];
      }),
    );
  }
  return out;
}
