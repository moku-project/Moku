import type { Manga }  from "#lib/types/index.ts";
import { errorMessage } from "#lib/core/util.ts";
import type { ContentType, Folder, LibraryUpdateStatus } from "#lib/server-adapters/types.ts";
import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";
import { untrack } from "svelte";
import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { cache, CACHE_KEYS } from "#lib/core/cache/queryCache.ts";
import { mapEntryToManga } from "#lib/core/manga.ts";
import { renameLegacyKeys } from "#lib/core/legacyIds.ts";
import { runBulk, reportBulkFailures, type BulkResult } from "#lib/core/runBulk.ts";
import { addToast, errorToast } from "#lib/state/notifications.svelte.ts";
import { askConfirm } from "#lib/state/ask.svelte.ts";
import { t, type MessageKey } from "#lib/i18n/index.svelte.ts";
import { seriesState } from "#lib/state/series.svelte.ts";
import { KeyRange, idsBetween } from "#lib/core/selection.ts";
import { defaultSortDir, type LibrarySortOption, type LibrarySortDir } from "#lib/core/librarySort.ts";

const titleCollator = new Intl.Collator();

export type LibraryContentFilter = "unread" | "started" | "downloaded" | "bookmarked" | "tracked";

export type LibraryViewMode = "grid" | "list";

export type LibraryStatusFilter =
  | "ALL"
  | "ONGOING"
  | "COMPLETED"
  | "ON_HIATUS"
  | "CANCELLED"
  | "PUBLISHING_FINISHED";

export type LibraryTrackerStatusFilter = "ALL" | number;

class LibraryState {
  items   = $state.raw<Manga[]>([]);
  membership = $state.raw<Record<string, boolean>>({});
  folders = $state.raw<Folder[]>([]);
  folderMembership = $state.raw<Record<string, Manga[]>>({});
  loading    = $state(false);
  error      = $state<string | null>(null);
  refreshing = $state(false);

  tab = $state<string>("library");

  tabSort    = $state<Record<string, { mode: LibrarySortOption; dir: LibrarySortDir }>>({});
  tabStatus  = $state<Record<string, LibraryStatusFilter>>({});
  tabTrackerStatus = $state<Record<string, LibraryTrackerStatusFilter>>({});
  tabFilters = $state<Record<string, Partial<Record<LibraryContentFilter, boolean>>>>({});

  hiddenTabs            = $state<Set<string>>(new Set());
  pinnedTabOrder        = $state<string[]>([]);
  defaultFolderId       = $state<string | null>(null);
  showAllInSaved        = $state(true);
  hideCompletedInSaved  = $state(false);
  folderFrecency        = $state<Record<string, number>>({});
  viewMode              = $state<LibraryViewMode>("grid");

  filter = $state({ query: "" });
  #nameMatches = $state<{ query: string; ids: Set<string> } | null>(null);

  selected   = $state(new Set<string>());
  selectMode = $state(false);
  // Where a Shift-click range starts: the title last picked on its own.
  selectAnchor: string | null = null;
  #keyRange = new KeyRange();

  // The server runs one library update at a time; this is the last word on it.
  updateStatus = $state<LibraryUpdateStatus | null>(null);

  refreshingMangaId  = $state<string | null>(null);
  refreshingFolderId = $state<string | null>(null);

  private tabInitialized = false;

  // A new server's default folder tab applies on its first load.
  resetTab() {
    this.tabInitialized = false;
    this.tab = "library";
  }

  readonly COMPLETED_NAME = "Completed";

  completedFolderId = $derived(this.folders.find(f => f.name === this.COMPLETED_NAME)?.id ?? null);

  folderMangaMap = $derived.by(() => {
    const map = new Map<string, Manga[]>();
    for (const folder of this.folders) {
      map.set(folder.id, this.folderMembership[folder.id] ?? []);
    }
    return map;
  });

  uncategorizedManga = $derived.by(() => {
    const inAnyFolder = new Set<string>();
    for (const mangas of Object.values(this.folderMembership)) {
      for (const m of mangas) inAnyFolder.add(m.id);
    }
    return this.items.filter(m => m.inLibrary && !inAnyFolder.has(m.id));
  });

  // A folder with no designated content types shows under every type.
  folderMatchesType = (f: Folder): boolean => {
    const ct = settingsState.settings.contentTypeFilter;
    return !ct || ct === "all" || !f.contentTypes?.length || f.contentTypes.includes(ct);
  };

  allTabIds = $derived.by(() => {
    const folderIds = this.folders.filter(this.folderMatchesType).map(f => f.id);
    const BUILTIN    = ["library", "downloaded"];
    const known      = new Set([...BUILTIN, ...folderIds]);
    const ordered: string[] = [];
    const inOrder = new Set<string>();
    for (const id of this.pinnedTabOrder) {
      if (known.has(id) && !inOrder.has(id)) { ordered.push(id); inOrder.add(id); }
    }
    for (const id of [...BUILTIN, ...folderIds]) {
      if (!inOrder.has(id)) { ordered.push(id); inOrder.add(id); }
    }
    return ordered;
  });

  visibleTabIds = $derived(this.allTabIds.filter(id => !this.hiddenTabs.has(id)));

  visibleFolders = $derived.by(() => {
    const pinned   = this.pinnedTabOrder;
    const defId    = this.defaultFolderId;
    const folders  = this.folders.filter(f => !this.hiddenTabs.has(f.id) && this.folderMatchesType(f));
    const pinOrder = (id: string) => { const i = pinned.indexOf(id); return i === -1 ? Infinity : i; };
    return [...folders].sort((a, b) => {
      if (a.id === defId) return -1;
      if (b.id === defId) return  1;
      const pd = pinOrder(a.id) - pinOrder(b.id);
      return pd !== 0 ? pd : a.sortOrder - b.sortOrder;
    });
  });

  private matchesContentType = (m: Manga): boolean => {
    const ct = settingsState.settings.contentTypeFilter;
    return !ct || ct === "all" || m.contentType === ct;
  };

  counts = $derived.by(() => {
    const inType = (arr: Manga[]) => arr.filter(this.matchesContentType);
    const m: Record<string, number> = {
      library:    this.showAllInSaved
        ? inType(this.items.filter(x => x.inLibrary)).length
        : inType(this.uncategorizedManga).length,
      downloaded: inType(this.items.filter(x => (x.downloadCount ?? 0) > 0)).length,
    };
    for (const folder of this.visibleFolders) {
      m[folder.id] = inType(this.folderMangaMap.get(folder.id) ?? []).length;
    }
    return m;
  });

  filteredItems = $derived.by(() => {
    const tab = this.tab;

    let items: Manga[];
    if (tab === "library") {
      items = this.showAllInSaved
        ? this.items.filter(m => m.inLibrary)
        : this.uncategorizedManga;

      const completedId = this.completedFolderId;
      if (this.showAllInSaved && this.hideCompletedInSaved && completedId) {
        const completedIds = new Set((this.folderMembership[completedId] ?? []).map(m => m.id));
        items = items.filter(m => !completedIds.has(m.id));
      }
    } else if (tab === "downloaded") {
      items = this.items.filter(m => (m.downloadCount ?? 0) > 0);
    } else {
      items = this.folderMangaMap.get(tab) ?? [];
    }

    const ct = settingsState.settings.contentTypeFilter;
    if (ct && ct !== "all") items = items.filter(m => m.contentType === ct);

    const q = this.filter.query.trim();
    if (q) {
      const lower = q.toLowerCase();
      const byName = this.#nameMatches?.query === q ? this.#nameMatches.ids : null;
      items = items.filter(m => m.title.toLowerCase().includes(lower) || byName?.has(m.id));
    }

    const status = this.tabStatus[tab] ?? "ALL";
    if (status !== "ALL") {
      items = items.filter(m => {
        const s = m.status?.toUpperCase().replace(/\s+/g, "_") ?? "UNKNOWN";
        return s === status;
      });
    }

    const f = this.tabFilters[tab] ?? {};
    if (f.unread)     items = items.filter(m => (m.unreadCount ?? 0) > 0);
    if (f.started)    items = items.filter(m => (m.unreadCount ?? 0) > 0 && (m.chapters?.totalCount ?? 0) > (m.unreadCount ?? 0));
    if (f.downloaded) items = items.filter(m => (m.downloadCount ?? 0) > 0);
    if (f.bookmarked) items = items.filter(m => (m.bookmarkCount ?? 0) > 0);
    if (f.tracked)    items = items.filter(m => (m.trackLinks?.length ?? 0) > 0);

    const trackerStatus = this.tabTrackerStatus[tab] ?? "ALL";
    if (trackerStatus !== "ALL") {
      items = items.filter(m => (m.trackLinks ?? []).some(l => l.status === trackerStatus));
    }

    const { mode, dir } = this.tabSort[tab] ?? { mode: "az" as LibrarySortOption, dir: "asc" as LibrarySortDir };

    const sign = dir === "desc" ? -1 : 1;
    return [...items].sort((a, b) => {
      let d: number;
      switch (mode) {
        case "unreadCount":    d = (a.unreadCount ?? 0) - (b.unreadCount ?? 0); break;
        case "lastRead":       d = (a.lastReadAt ?? 0) - (b.lastReadAt ?? 0); break;
        case "dateAdded":      d = (a.addedAt ?? 0) - (b.addedAt ?? 0); break;
        case "totalChapters":  d = (a.chapters?.totalCount ?? 0) - (b.chapters?.totalCount ?? 0); break;
        case "latestFetched":  d = (a.latestChapterSeenAt ?? 0) - (b.latestChapterSeenAt ?? 0); break;
        case "latestUploaded": d = Number(a.latestUploadedChapter?.uploadDate ?? 0) - Number(b.latestUploadedChapter?.uploadDate ?? 0); break;
        default:               return sign * titleCollator.compare(a.title, b.title);
      }
      // Ties read A-Z whichever way the sort runs, so the order is the same every load.
      return d ? sign * d : titleCollator.compare(a.title, b.title);
    });
  });

  get hasActiveFilters(): boolean {
    const tab     = this.tab;
    const status  = this.tabStatus[tab]  ?? "ALL";
    const filters = this.tabFilters[tab] ?? {};
    const tracker = this.tabTrackerStatus[tab] ?? "ALL";
    return status !== "ALL" || tracker !== "ALL" || Object.values(filters).some(Boolean);
  }

  setTabSort(tab: string, mode: LibrarySortOption, dir?: LibrarySortDir) {
    const prev   = this.tabSort[tab];
    const newDir = dir ?? (prev?.mode === mode ? prev.dir : defaultSortDir(mode));
    this.tabSort = { ...this.tabSort, [tab]: { mode, dir: newDir } };
    updateSettings({ libraryTabSort: this.tabSort });
  }

  toggleTabSortDir(tab: string) {
    const prev = this.tabSort[tab];
    const mode = prev?.mode ?? "az";
    const dir  = prev?.dir  === "asc" ? "desc" : "asc";
    this.setTabSort(tab, mode, dir);
  }

  setTabStatus(tab: string, status: LibraryStatusFilter) {
    this.tabStatus = { ...this.tabStatus, [tab]: status };
    updateSettings({ libraryTabStatus: this.tabStatus });
  }

  setTabTrackerStatus(tab: string, status: LibraryTrackerStatusFilter) {
    this.tabTrackerStatus = { ...this.tabTrackerStatus, [tab]: status };
    updateSettings({ libraryTabTrackerStatus: this.tabTrackerStatus });
  }

  // The title matches at once; other names follow when the server answers.
  setQuery(query: string) {
    this.filter.query = query;
    const q = query.trim();
    if (!q) { this.#nameMatches = null; return; }
    tsunagu.libraryIdsMatching(q)
      .then(ids => { if (this.filter.query.trim() === q) this.#nameMatches = { query: q, ids: new Set(ids) }; })
      .catch(e => console.warn("library name search failed", e));
  }

  toggleTabFilter(tab: string, filter: LibraryContentFilter) {
    const current = this.tabFilters[tab] ?? {};
    this.tabFilters = { ...this.tabFilters, [tab]: { ...current, [filter]: !current[filter] } };
    updateSettings({ libraryTabFilters: this.tabFilters });
  }

  clearTabFilters(tab: string) {
    this.tabStatus        = { ...this.tabStatus,        [tab]: "ALL" };
    this.tabTrackerStatus = { ...this.tabTrackerStatus, [tab]: "ALL" };
    this.tabFilters       = { ...this.tabFilters,       [tab]: {} };
    updateSettings({ libraryTabStatus: this.tabStatus, libraryTabTrackerStatus: this.tabTrackerStatus, libraryTabFilters: this.tabFilters });
  }

  syncFromSettings(s: {
    hiddenLibraryTabs?:          string[];
    libraryPinnedTabOrder?:      string[];
    defaultLibraryCategoryId?:   string | null;
    libraryShowAllInSaved?:      boolean;
    libraryHideCompletedInSaved?: boolean;
    libraryViewMode?:            LibraryViewMode;
    libraryTabSort?:             Record<string, { mode: LibrarySortOption; dir: LibrarySortDir }>;
    libraryTabStatus?:           Record<string, LibraryStatusFilter>;
    libraryTabTrackerStatus?:    Record<string, LibraryTrackerStatusFilter>;
    libraryTabFilters?:          Record<string, Partial<Record<LibraryContentFilter, boolean>>>;
  }) {
    // The library writes these settings itself; assigning the same values back would rerun every tab and filter.
    const same = (cur: () => unknown, next: unknown) => untrack(() => JSON.stringify(cur()) === JSON.stringify(next));
    if (s.hiddenLibraryTabs && !same(() => [...this.hiddenTabs], s.hiddenLibraryTabs)) this.hiddenTabs = new Set(s.hiddenLibraryTabs);
    if (s.libraryPinnedTabOrder && !same(() => this.pinnedTabOrder, s.libraryPinnedTabOrder)) this.pinnedTabOrder = s.libraryPinnedTabOrder;
    if (s.defaultLibraryCategoryId !== undefined)   this.defaultFolderId    = s.defaultLibraryCategoryId ?? null;
    if (s.libraryShowAllInSaved !== undefined)       this.showAllInSaved      = s.libraryShowAllInSaved;
    if (s.libraryHideCompletedInSaved !== undefined) this.hideCompletedInSaved = s.libraryHideCompletedInSaved;
    if (s.libraryViewMode !== undefined)             this.viewMode            = s.libraryViewMode;
    if (s.libraryTabSort && !same(() => this.tabSort, s.libraryTabSort)) this.tabSort = s.libraryTabSort;
    if (s.libraryTabStatus && !same(() => this.tabStatus, s.libraryTabStatus)) this.tabStatus = s.libraryTabStatus;
    if (s.libraryTabTrackerStatus !== undefined && !same(() => this.tabTrackerStatus, s.libraryTabTrackerStatus)) this.tabTrackerStatus = s.libraryTabTrackerStatus;
    if (s.libraryTabFilters && !same(() => this.tabFilters, s.libraryTabFilters)) this.tabFilters = s.libraryTabFilters;
  }

  setViewMode(mode: LibraryViewMode) {
    this.viewMode = mode;
    updateSettings({ libraryViewMode: mode });
  }

  setFolders(folders: Folder[]) {
    this.folders = folders;
    if (!this.tabInitialized) {
      this.tabInitialized = true;
      if (this.defaultFolderId !== null && folders.some(f => f.id === this.defaultFolderId)) {
        this.tab = this.defaultFolderId;
      }
    }
  }

  addFolder(folder: Folder) {
    this.folders = [...this.folders, folder];
    this.folderMembership = { ...this.folderMembership, [folder.id]: [] };
  }

  setFolderMembership(membership: Record<string, Manga[]>) {
    this.folderMembership = membership;
  }

  bumpFolderFrecency(folderId: string) {
    this.folderFrecency = { ...this.folderFrecency, [folderId]: (this.folderFrecency[folderId] ?? 0) + 1 };
  }

  // Folder tabs hold the same objects as the main list, so both swap together.
  patchItem(mediaId: string, patch: (m: Manga) => Partial<Manga>) {
    const cur = this.items.find(m => m.id === mediaId);
    if (!cur) return;
    const next = { ...cur, ...patch(cur) };
    const swap = (list: Manga[]) => list.map(m => m === cur ? next : m);
    this.items = swap(this.items);
    const membership: Record<string, Manga[]> = {};
    for (const [id, list] of Object.entries(this.folderMembership)) membership[id] = list.includes(cur) ? swap(list) : list;
    this.folderMembership = membership;
  }

  patchUnreadCount(mediaId: string, delta: number) {
    this.patchItem(mediaId, m => ({ unreadCount: Math.max(0, (m.unreadCount ?? 0) + delta) }));
  }

  patchDownloadCount(mediaId: string, delta: number) {
    this.patchItem(mediaId, m => ({ downloadCount: Math.max(0, (m.downloadCount ?? 0) + delta) }));
  }

  enterSelect(id?: string) {
    this.selectMode = true;
    if (id !== undefined) { this.selected = new Set([id]); this.selectAnchor = id; }
  }

  exitSelect() {
    this.selectMode = false;
    this.selected   = new Set();
  }

  toggleSelect(id: string) {
    const next = new Set(this.selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    this.selected = next;
    this.selectAnchor = id;
    if (next.size === 0) this.exitSelect();
  }

  // Shift with a move key from one title to another, starting select mode if needed.
  extendTo(order: readonly string[], from: string, to: string) {
    if (!this.selectMode) this.enterSelect(from);
    this.selected = this.#keyRange.extend(this.selected, order, from, to);
  }

  selectRange(order: readonly string[], id: string) {
    this.selected = new Set([...this.selected, ...idsBetween(order, this.selectAnchor, id)]);
    this.selectAnchor = id;
  }

  selectAll(ids: string[]) {
    this.selected = new Set(ids);
  }

  // Unlike exitSelect, stays in select mode.
  clearSelection() {
    this.selected = new Set();
  }

  guardTab() {
    if (this.tab === "library" || this.tab === "downloaded") return;
    if (!this.folders.some(f => f.id === this.tab && this.folderMatchesType(f))) this.tab = "library";
  }
}

export const libraryState = new LibraryState();

const LIBRARY_TTL_MS = 20_000;
const UPDATE_POLL_MS = 1_500;
let lastLibraryLoad = 0;
let inFlight: Promise<void> | null = null;
let loadSeq = 0;
let updateGen = 0;
let following: Promise<LibraryUpdateStatus | null> | null = null;
// Whether anyone asked for this run; an app-open update only speaks up when it finds something.
let asked = false;

export function resetLibrary(): void {
  loadSeq++;
  updateGen++;
  following = null;
  asked = false;
  libraryState.updateStatus = null;
  libraryState.refreshing = false;
  inFlight = null;
  lastLibraryLoad = 0;
  libraryState.items = [];
  libraryState.folders = [];
  libraryState.folderMembership = {};
  libraryState.membership = {};
  libraryState.resetTab();
  libraryState.setQuery(libraryState.filter.query);
  libraryState.loading = false;
  libraryState.error = null;
}

export async function loadLibrary(force = false) {
  if (!force && inFlight) return inFlight;
  if (!force && libraryState.items.length && Date.now() - lastLibraryLoad < LIBRARY_TTL_MS) return;

  libraryState.loading = libraryState.items.length === 0;
  libraryState.error   = null;

  const seq = ++loadSeq;
  const run = (async () => {
    try {
      const [entries, orphans, folders] = await Promise.all([
        tsunagu.library(),
        tsunagu.orphanedDownloads().catch(() => [] as Awaited<ReturnType<typeof tsunagu.orphanedDownloads>>),
        tsunagu.folders(),
      ]);
      if (seq !== loadSeq) return;
      adoptLegacyKeys(entries.filter(e => e.extensionId).map(e => [`${e.extensionId}:${e.externalId}`, e.id] as const));
      const items = entries.map(mapEntryToManga);

      const seen = new Set(items.map(m => m.id));
      for (const o of orphans) {
        if (!seen.has(o.id)) items.push(mapEntryToManga(o));
      }
      // Unchanged titles keep their object, so a reload only rerenders the cards that changed.
      const prev = new Map(libraryState.items.map(m => [m.id, m]));
      for (let i = 0; i < items.length; i++) {
        const old = prev.get(items[i].id);
        if (old && JSON.stringify(old) === JSON.stringify(items[i])) items[i] = old;
      }
      libraryState.items = items;
      const inLibrary: Record<string, boolean> = {};
      for (const id of Object.keys(libraryState.membership)) inLibrary[id] = false;
      for (const m of items) inLibrary[m.id] = m.inLibrary;
      libraryState.membership = inLibrary;

      const byId = new Map(items.map(m => [m.id, m]));
      const membership: Record<string, Manga[]> = {};
      for (const f of folders) membership[f.id] = [];
      for (const e of entries) {
        for (const f of e.folders ?? []) (membership[f.id] ??= []).push(byId.get(e.id)!);
      }
      libraryState.setFolders(folders);
      libraryState.setFolderMembership(membership);

      lastLibraryLoad = Date.now();
    } catch (e) {
      if (seq === loadSeq) libraryState.error = errorMessage(e);
    } finally {
      if (seq === loadSeq) {
        libraryState.loading = false;
        inFlight = null;
      }
    }
  })();
  inFlight = run;
  return run;
}



function follow(byUser: boolean): Promise<LibraryUpdateStatus | null> {
  asked ||= byUser;
  if (!following) {
    const run = trackUpdate().finally(() => { if (following === run) { following = null; asked = false; } });
    following = run;
  }
  return following;
}

// One poll at a time, held by the app rather than a page, so it ends once whichever views are open.
async function trackUpdate(): Promise<LibraryUpdateStatus | null> {
  const gen = updateGen;
  libraryState.refreshing = true;
  try {
    let status = await tsunagu.libraryUpdateStatus();
    while (gen === updateGen) {
      libraryState.updateStatus = status;
      if (!status.running) break;
      await new Promise(r => setTimeout(r, UPDATE_POLL_MS));
      status = await tsunagu.libraryUpdateStatus();
    }
    if (gen !== updateGen) return null;
    cache.clear(CACHE_KEYS.RECENT_UPDATES);
    seriesState.invalidateAllChapters();
    await loadLibrary(true);
    announceUpdate(status);
    return status;
  } catch (e) {
    if (asked) errorToast(t("library.toast.updateFailed"), e);
    else console.error("library update:", e);
    return null;
  } finally {
    if (gen === updateGen) libraryState.refreshing = false;
  }
}

function announceUpdate(status: LibraryUpdateStatus) {
  const n = status.newChapterCount;
  if (!asked && n === 0) return;
  addToast({
    kind:  n > 0 ? "success" : "info",
    title: t("library.toast.updateComplete"),
    body:  n > 0 ? t("library.toast.newChapters", { count: n }) : t("library.toast.noNewChapters"),
  });
  if (asked && status.failedTitles.length) {
    addToast({ kind: "error", title: t("library.toast.seriesFailedToUpdate", { count: status.failedTitles.length }), body: status.failedTitles.slice(0, 3).join(", ") });
  }
}

// Joins the update already running, here or started elsewhere, and resolves with how it ended.
export async function followLibraryUpdate(byUser = true): Promise<LibraryUpdateStatus | null> {
  if (following) return follow(byUser);
  const status = await tsunagu.libraryUpdateStatus().catch(() => null);
  if (status) libraryState.updateStatus = status;
  return status?.running ? follow(byUser) : null;
}

export async function runLibraryUpdate(): Promise<LibraryUpdateStatus | null> {
  if (following) return follow(true);
  try {
    if (!(await tsunagu.startLibraryUpdate()) && !(await tsunagu.libraryUpdateStatus()).running) {
      addToast({ kind: "info", title: t("library.toast.nothingToUpdate"), body: t("library.toast.nothingToUpdateBody") });
      return null;
    }
  } catch (e) {
    errorToast(t("library.toast.updateFailed"), e);
    return null;
  }
  return follow(true);
}

export function isInLibrary(m: Pick<Manga, "id" | "inLibrary">): boolean {
  return libraryState.membership[m.id] ?? m.inLibrary;
}

export function foldersOf(mediaId: string): Folder[] {
  return libraryState.folders.filter(f => libraryState.folderMembership[f.id]?.some(m => m.id === mediaId));
}

export async function setManyInLibrary(mediaIds: readonly string[], inLibrary: boolean): Promise<BulkResult<string>> {
  const result = await runBulk(mediaIds, id => tsunagu.setInLibrary(id, inLibrary));
  markMembership(result.ok, inLibrary);
  return result;
}

export async function setInLibrary(mediaId: string, inLibrary: boolean): Promise<void> {
  throwFirst(await setManyInLibrary([mediaId], inLibrary));
}

// Filing a title in a folder adds it to the library on the server.
export async function setManyInFolder(mediaIds: readonly string[], folderId: string, inFolder: boolean): Promise<BulkResult<string>> {
  const result = await runBulk(mediaIds, id => inFolder ? tsunagu.addEntryToFolder(id, folderId) : tsunagu.removeEntryFromFolder(id, folderId));
  patchFolder(folderId, result.ok, inFolder);
  if (!inFolder) { afterWrite(result.ok); return result; }
  if (result.ok.length) libraryState.bumpFolderFrecency(folderId);
  markMembership(result.ok, true);
  return result;
}

export async function setInFolder(mediaId: string, folderId: string, inFolder: boolean): Promise<void> {
  throwFirst(await setManyInFolder([mediaId], folderId, inFolder));
}

export async function createFolder(name: string): Promise<Folder> {
  const folder = await tsunagu.createFolder(name);
  libraryState.addFolder(folder);
  return folder;
}

function folderWriteFailed(title: MessageKey, e: unknown) {
  errorToast(t(title), e);
}

function patchFolderById(id: string, patch: Partial<Folder>) {
  libraryState.setFolders(libraryState.folders.map(f => f.id === id ? { ...f, ...patch } : f));
}

export async function renameFolder(folder: Folder, name: string): Promise<void> {
  try {
    patchFolderById(folder.id, await tsunagu.renameFolder(folder.id, name));
  } catch (e) { folderWriteFailed("settings.folders.renameFailed", e); }
}

export async function deleteFolder(folder: Folder): Promise<void> {
  const ok = await askConfirm({
    title:  t("library.menu.deleteFolder"),
    body:   t("library.confirm.deleteFolder", { name: folder.name }),
    action: t("common.delete"),
  });
  if (!ok) return;
  try {
    await tsunagu.deleteFolder(folder.id);
  } catch (e) { folderWriteFailed("settings.folders.deleteFailed", e); return; }
  libraryState.setFolders(libraryState.folders.filter(f => f.id !== folder.id));
  const { [folder.id]: _, ...membership } = libraryState.folderMembership;
  libraryState.setFolderMembership(membership);
  if (libraryState.tab === folder.id) libraryState.tab = "library";
}

export async function toggleFolderFlag(folder: Folder, flag: "includeInUpdate" | "includeInDownload"): Promise<void> {
  const next = !folder[flag];
  patchFolderById(folder.id, { [flag]: next });
  try {
    await tsunagu.updateFolderFlags(folder.id, { [flag]: next });
  } catch (e) {
    patchFolderById(folder.id, { [flag]: !next });
    folderWriteFailed("settings.folders.updateFailed", e);
  }
}

export async function setFolderContentTypes(folder: Folder, types: ContentType[]): Promise<void> {
  const prev = folder.contentTypes ?? [];
  patchFolderById(folder.id, { contentTypes: types });
  try {
    await tsunagu.setFolderContentTypes(folder.id, types);
  } catch (e) {
    patchFolderById(folder.id, { contentTypes: prev });
    folderWriteFailed("settings.folders.updateFailed", e);
  }
}

const BUILTIN_TABS = new Set(["library", "downloaded"]);

// Folders take the tab order as their server order, so every client lists them the same; folders not among the tabs go last.
export async function reorderTabs(tabs: string[]): Promise<void> {
  libraryState.pinnedTabOrder = tabs;
  updateSettings({ libraryPinnedTabOrder: tabs });
  const listed = tabs.filter(id => !BUILTIN_TABS.has(id));
  const rest   = libraryState.folders.filter(f => !listed.includes(f.id)).sort((a, b) => a.sortOrder - b.sortOrder).map(f => f.id);
  const order  = new Map([...listed, ...rest].map((id, i) => [id, i]));
  const moved  = libraryState.folders.filter(f => order.has(f.id) && f.sortOrder !== order.get(f.id));
  if (!moved.length) return;
  libraryState.setFolders(libraryState.folders
    .map(f => order.has(f.id) ? { ...f, sortOrder: order.get(f.id)! } : f)
    .sort((a, b) => a.sortOrder - b.sortOrder));
  const result = await runBulk(moved, f => tsunagu.reorderFolder(f.id, order.get(f.id)!));
  if (!reportBulkFailures(result, t("settings.folders.reorderFailed"))) void loadLibrary(true);
}

function markMembership(mediaIds: readonly string[], inLibrary: boolean) {
  if (!mediaIds.length) return;
  const next = { ...libraryState.membership };
  for (const id of mediaIds) next[id] = inLibrary;
  libraryState.membership = next;
  for (const id of mediaIds) libraryState.patchItem(id, () => ({ inLibrary }));
  afterWrite(mediaIds);
}

function patchFolder(folderId: string, mediaIds: readonly string[], inFolder: boolean) {
  if (!mediaIds.length) return;
  const ids = new Set(mediaIds);
  const current = libraryState.folderMembership[folderId] ?? [];
  const next = inFolder
    ? [...current, ...libraryState.items.filter(m => ids.has(m.id) && !current.some(c => c.id === m.id))]
    : current.filter(m => !ids.has(m.id));
  libraryState.setFolderMembership({ ...libraryState.folderMembership, [folderId]: next });
}

let reloadTimer: ReturnType<typeof setTimeout> | null = null;

// Reloads once after a run of writes, as in a bulk import, instead of once per write.
export function scheduleLibraryReload() {
  if (reloadTimer) clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => { reloadTimer = null; void loadLibrary(true); }, 300);
}

export async function refreshTitle(m: Manga) {
  if (libraryState.refreshingMangaId !== null) return;
  libraryState.refreshingMangaId = m.id;
  try {
    await tsunagu.refreshMetadata(m.id);
    await tsunagu.syncChapters(m.id);
    cache.clear(CACHE_KEYS.MANGA(m.id));
    await loadLibrary(true);
    addToast({ kind: "success", title: t("library.toast.refreshed"), body: m.title });
  } catch (e) {
    errorToast(t("library.toast.refreshFailed"), e);
  } finally {
    libraryState.refreshingMangaId = null;
  }
}

// The views update at once; the library catches up with the server after.
function afterWrite(mediaIds: readonly string[]) {
  if (!mediaIds.length) return;
  for (const id of mediaIds) cache.clear(CACHE_KEYS.MANGA(id));
  scheduleLibraryReload();
}

function throwFirst(result: BulkResult<unknown>) {
  if (result.failed.length) throw result.failed[0].error;
}

export function adoptLegacyKeys(pairs: ReadonlyArray<readonly [legacy: string, mediaId: string]>) {
  const { mangaPrefs, mangaReaderSettings, mangaLinks } = settingsState.settings;
  const renamed = renameLegacyKeys({ mangaPrefs: mangaPrefs ?? {}, mangaReaderSettings: mangaReaderSettings ?? {}, mangaLinks: mangaLinks ?? {} }, pairs);
  if (renamed) updateSettings(renamed);
}
