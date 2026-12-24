import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { addToast, errorToast } from "#lib/state/notifications.svelte.ts";
import { extensionsState } from "#lib/state/extensions.svelte.ts";
import { loadLibrary, setInLibrary } from "#lib/state/library.svelte.ts";
import type { Manga, Source } from "#lib/types/index.ts";
import { ALL_CONTENT_TYPES, type ContentType, type TrackerLibraryEntry } from "#lib/server-adapters/types.ts";
import { trackerState } from "#lib/state/trackers.svelte.ts";
import { toBrowseManga, toSource } from "#lib/core/browse.ts";
import { sourceErrorLabel } from "#lib/core/sourceErrors.ts";
import { t } from "#lib/i18n/index.svelte.ts";
import { mediaMode } from "#lib/core/mediaUnits.ts";
import { CONTENT_TYPES } from "#lib/components/shared/contentTypes.ts";
import { errorMessage } from "#lib/core/util.ts";
import {
  ALL_STATUSES, DEFAULT_STATUSES, EMPTY_LEDGER, LEDGER_VER,
  SEARCH_GAP_MS, SEARCH_QUERY_GAP_MS, TRACKER_GAP_MS, SNAPSHOT_TTL_MS, MATCH_THRESHOLD, GOOD_ENOUGH,
} from "./types";
import type { Phase, EntryResult, CachePayload, ImportLedger } from "./types";
import { sleep, searchQueries, displayTitle, scoreHit, previouslySeenIds } from "./utils";
import {
  entriesFromCache, buildCachePayload, hasResumableEntries,
  writeCache, clearCacheStorage, readCache, readLedger, writeLedger,
} from "./storage";
import { libraryMatches, librarySourceMatch, type LocalTitle } from "./libraryMatch.ts";

// Throttled: saving stringifies every entry.
const PERSIST_EVERY_MS = 2000;

export class TrackerImportSession {
  phase            = $state<Phase>("pick-target");
  importKind       = $state<ContentType>("MANGA");
  targetSource     = $state<Source | null>(null);
  selectedStatuses = $state<number[]>(DEFAULT_STATUSES);
  dryRun           = $state(false);
  stubImport       = $state(false);
  massSourceId     = $state("");
  selectedIds      = $state<string[]>([]);
  draft            = $state<CachePayload | null>(null);
  ledger           = $state<ImportLedger>({ ...EMPTY_LEDGER });
  listSnapshot     = $state<TrackerLibraryEntry[]>([]);
  snapshotLoading  = $state(false);
  pulledIds        = $state<string[]>([]);
  entries          = $state<EntryResult[]>([]);
  searchProgress   = $state({ done: 0, total: 0 });
  importProgress   = $state({ done: 0, total: 0, failed: 0 });
  retryingIds      = $state<string[]>([]);

  private cancelled = false;
  private halt = false;
  private snapshotAt = 0;
  private snapshotTask: Promise<void> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private quotaWarned = false;
  private localTitles = $state.raw<LocalTitle[] | null>(null);

  readonly mode = $derived(mediaMode(this.importKind));
  readonly tracker = $derived(trackerState.byKey(this.trackerKey));
  readonly kinds = $derived(CONTENT_TYPES.filter(c => (this.tracker?.contentTypes ?? ALL_CONTENT_TYPES).includes(c.id)));
  readonly trackerName = $derived(this.tracker?.name ?? this.trackerKey);
  readonly username = $derived(this.tracker?.username ?? null);
  readonly statuses = $derived.by((): readonly number[] => {
    const opts = this.tracker?.statusOptions;
    return opts?.length ? opts.map(s => s.value) : ALL_STATUSES;
  });
  readonly allSources = $derived(extensionsState.installed.filter(e => e.installed && e.contentType === this.importKind).map(toSource));
  readonly foundCount = $derived(this.entries.filter(e => e.status === "found").length);
  readonly noMatchCount = $derived(this.entries.filter(e => e.status === "no-match").length);
  readonly alreadyCount = $derived(this.entries.filter(e => e.status === "already").length);
  readonly linkCount = $derived(this.entries.filter(e => e.status === "link").length);
  // What the import button will do: import found titles and link library ones.
  readonly readyCount = $derived(this.foundCount + this.linkCount);
  readonly linkedCount = $derived(this.entries.filter(e => e.status === "imported" && e.libraryMatch).length);
  readonly importedCount = $derived(this.entries.filter(e => e.status === "imported").length);
  readonly failedCount = $derived(this.entries.filter(e => e.status === "failed").length);
  readonly skippedCount = $derived(this.entries.filter(e => e.status === "skipped").length);
  readonly missingEntries = $derived(this.entries.filter(e => e.status === "no-match" || e.status === "searching" || e.status === "pending"));
  readonly missingIds = $derived(this.missingEntries.map(e => e.remote.remoteId));
  readonly pendingCount = $derived(this.entries.filter(e => e.status === "pending").length);
  readonly pulledSet = $derived(new Set(this.pulledIds));
  // Entries import would link to a library title rather than add.
  readonly linkableSet = $derived(this.localTitles ? new Set(libraryMatches(this.listSnapshot, this.localTitles, this.trackerKey).keys()) : new Set<string>());
  readonly allMissingSelected = $derived(this.missingIds.length > 0 && this.missingIds.every(id => this.selectedIds.includes(id)));
  readonly selectedMissing = $derived(this.selectedIds.filter(id => this.missingIds.includes(id)).length);

  private readonly key: () => string;

  constructor(key: () => string) {
    this.key = key;
  }

  get trackerKey(): string {
    return this.key();
  }

  sourceById(id: string | null): Source | null {
    if (!id) return this.targetSource;
    return this.allSources.find(s => s.id === id) ?? this.targetSource;
  }

  private persistCache() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => { this.persistTimer = null; this.persistCacheNow(); }, PERSIST_EVERY_MS);
  }

  private persistCacheNow() {
    if (this.persistTimer) { clearTimeout(this.persistTimer); this.persistTimer = null; }
    if (this.entries.length === 0) return;
    if (!hasResumableEntries(this.entries)) {
      this.clearCache();
      return;
    }
    const payload = buildCachePayload(
      this.trackerKey, this.importKind, this.targetSource?.id ?? "", $state.snapshot(this.selectedStatuses),
      $state.snapshot(this.entries) as EntryResult[], this.searchProgress.done, this.searchProgress.total,
    );
    const saved = writeCache(this.trackerKey, this.importKind, payload);
    if (saved === "saved") this.draft = payload;
    else if (saved === "quota" && !this.quotaWarned) {
      this.quotaWarned = true;
      addToast({ kind: "error", title: t("trackerImport.storageFullTitle"), body: t("trackerImport.storageFullBody") });
    }
  }

  clearCache() {
    if (this.persistTimer) { clearTimeout(this.persistTimer); this.persistTimer = null; }
    clearCacheStorage(this.trackerKey, this.importKind);
    this.draft = null;
  }

  private persistLedger(patch: Partial<ImportLedger>) {
    this.ledger = { ...this.ledger, ...patch, v: LEDGER_VER };
    writeLedger(this.trackerKey, this.importKind, this.ledger);
  }

  private rememberSeen(rows: TrackerLibraryEntry[], statuses: readonly number[]) {
    const lastSeen = { ...this.ledger.lastSeen };
    for (const value of statuses) {
      lastSeen[value] = rows.filter(e => e.statusValue === value).map(e => e.remoteId);
    }
    this.persistLedger({ lastSeen, lastFetchedAt: Date.now(), lastStatuses: [...this.selectedStatuses] });
  }

  async refreshSnapshot() {
    const kind = this.importKind;
    this.snapshotLoading = true;
    const run = (async () => {
      try {
        this.localTitles = null;
        const [remote, local] = await Promise.all([
          tsunagu.trackerLibrary(this.trackerKey, kind, [...this.statuses]),
          this.loadLocalTitles(),
        ]);
        if (this.cancelled || this.importKind !== kind) return;
        this.listSnapshot = remote;
        this.snapshotAt = Date.now();
        this.pulledIds = local.flatMap(m => (m.trackLinks ?? []).filter(l => l.trackerKey === this.trackerKey).map(l => l.remoteId));
      } catch {
        if (this.cancelled || this.importKind !== kind) return;
        this.listSnapshot = [];
        this.snapshotAt = 0;
      } finally {
        if (this.importKind === kind) this.snapshotLoading = false;
      }
    })();
    this.snapshotTask = run;
    await run;
  }

  private async loadRemoteList(): Promise<{ rows: TrackerLibraryEntry[]; fromCache: boolean }> {
    const kind = this.importKind;
    if (this.snapshotTask) await this.snapshotTask;
    if (this.cancelled || this.importKind !== kind) return { rows: [], fromCache: true };
    if (this.snapshotAt > 0 && Date.now() - this.snapshotAt < SNAPSHOT_TTL_MS) {
      const wanted = new Set(this.selectedStatuses);
      return { rows: this.listSnapshot.filter(e => wanted.has(e.statusValue)), fromCache: true };
    }
    const remote = await tsunagu.trackerLibrary(this.trackerKey, kind, this.selectedStatuses);
    if (this.cancelled || this.importKind !== kind) return { rows: remote, fromCache: false };
    const byId = new Map(this.listSnapshot.map(e => [e.remoteId, e]));
    for (const r of remote) byId.set(r.remoteId, r);
    this.listSnapshot = [...byId.values()];
    this.snapshotAt = Date.now();
    return { rows: remote, fromCache: false };
  }

  stopWork() {
    this.halt = true;
  }

  goBack() {
    this.halt = true;
    this.cancelled = false;
    this.persistCacheNow();
    if (this.listSnapshot.length) this.rememberSeen(this.listSnapshot, this.statuses);
    this.phase = "pick-target";
  }

  close() {
    this.halt = true;
    this.cancelled = true;
    this.persistCacheNow();
    if (this.listSnapshot.length) this.rememberSeen(this.listSnapshot, this.statuses);
    this.persistLedger({ lastStatuses: [...this.selectedStatuses] });
  }

  destroy() {
    if (this.persistTimer) this.persistCacheNow();
    this.halt = true;
    this.cancelled = true;
  }

  toggleStatus(value: number) {
    if (this.selectedStatuses.includes(value)) {
      if (this.selectedStatuses.length === 1) return;
      this.selectedStatuses = this.selectedStatuses.filter(s => s !== value);
    } else {
      this.selectedStatuses = [...this.selectedStatuses, value];
    }
    this.persistLedger({ lastStatuses: [...this.selectedStatuses] });
  }

  // Starts on manga, or on the first kind the tracker offers when it has no manga.
  open() {
    if (!this.kinds.some(k => k.id === this.importKind) && this.kinds.length) this.importKind = this.kinds[0].id;
    this.applyKindChrome();
    void this.refreshSnapshot();
  }

  applyKindChrome() {
    this.targetSource = null;
    this.massSourceId = "";
    this.listSnapshot = [];
    this.snapshotAt = 0;
    this.pulledIds = [];
    this.localTitles = null;
    this.snapshotTask = null;
    this.draft = readCache(this.trackerKey, this.importKind);
    this.ledger = readLedger(this.trackerKey, this.importKind);
    this.selectedStatuses = (!this.draft && this.ledger.lastStatuses.length) ? [...this.ledger.lastStatuses] : DEFAULT_STATUSES;
    if (this.draft?.statuses.length) this.selectedStatuses = [...this.draft.statuses];
  }

  setImportKind(kind: ContentType) {
    if (kind === this.importKind || this.phase !== "pick-target") return;
    this.importKind = kind;
    this.applyKindChrome();
    void this.refreshSnapshot();
  }

  private patchEntry(remoteId: string, patch: Partial<EntryResult>) {
    this.entries = this.entries.map(e => e.remote.remoteId === remoteId ? { ...e, ...patch } : e);
  }

  private async loadLocalTitles(): Promise<LocalTitle[]> {
    this.localTitles ??= await tsunagu.libraryTitles(this.importKind).catch(() => []);
    return this.localTitles;
  }

  private async matchOnSource(source: Source, remote: TrackerLibraryEntry): Promise<Pick<EntryResult, "match" | "libraryMatch" | "similarity" | "status" | "error">> {
    let best: { manga: Manga; similarity: number } | null = null;
    try {
      const queries = searchQueries(remote, source.lang);
      for (let qi = 0; qi < queries.length; qi++) {
        const q = queries[qi];
        if (qi > 0) await sleep(SEARCH_QUERY_GAP_MS);
        const resp = await tsunagu.search(source.id, q, 1);
        for (const r of resp.results) {
          const similarity = scoreHit(remote, r.title);
          const manga = toBrowseManga(r, source.id);
          if (!best || similarity > best.similarity) best = { manga, similarity };
        }
        if (best && best.similarity >= GOOD_ENOUGH) break;
      }
    } catch (e) {
      return { match: null, libraryMatch: null, similarity: 0, status: "no-match", error: errorMessage(e) };
    }

    if (best && best.manga.inLibrary) {
      // Link a hit already in the library, unless another entry on this tracker has it.
      const local = await this.loadLocalTitles();
      const sourceEntryId = best.manga.sourceEntryId;
      const lib = sourceEntryId ? librarySourceMatch(local, this.trackerKey, remote.remoteId, source.id, sourceEntryId) : null;
      const claimed = lib && this.entries.some(e => e.remote.remoteId !== remote.remoteId && e.libraryMatch?.id === lib.id);
      return lib && !claimed
        ? { match: best.manga, libraryMatch: lib, similarity: best.similarity, status: "link" }
        : { match: best.manga, libraryMatch: null, similarity: best.similarity, status: "already" };
    }
    if (best && best.similarity > MATCH_THRESHOLD) {
      return { match: best.manga, libraryMatch: null, similarity: best.similarity, status: "found" };
    }
    return { match: null, libraryMatch: null, similarity: best?.similarity ?? 0, status: "no-match" };
  }

  async startMatchRun(mode: "search" | "stub", target?: Source) {
    this.halt = false;
    this.stubImport = mode === "stub";
    this.targetSource = mode === "search" ? target ?? null : null;
    this.massSourceId = mode === "search" ? target?.id ?? "" : "";
    this.selectedIds = [];
    this.phase = "matching";
    this.entries = [];
    this.searchProgress = { done: 0, total: 0 };

    let remote: TrackerLibraryEntry[];
    let fromCache = false;
    try {
      const loaded = await this.loadRemoteList();
      remote = loaded.rows;
      fromCache = loaded.fromCache;
    } catch (e) {
      this.phase = "pick-target";
      errorToast(t("trackerImport.fetchListFailedToast", { tracker: this.trackerName }), e);
      return;
    }
    if (this.cancelled || this.halt) return;

    this.localTitles = null;
    const local = await this.loadLocalTitles();
    const inLibrary = libraryMatches(remote, local, this.trackerKey);
    const alreadyByRemote = new Set(
      local.flatMap(m => (m.trackLinks ?? []).filter(l => l.trackerKey === this.trackerKey).map(l => l.remoteId)),
    );
    this.pulledIds = [...alreadyByRemote];
    const seen = previouslySeenIds(this.ledger);
    const hasHistory = this.ledger.lastFetchedAt > 0;

    this.entries = remote.map(r => ({
      remote: r,
      match: null,
      libraryMatch: inLibrary.get(r.remoteId) ?? null,
      similarity: mode === "stub" || inLibrary.has(r.remoteId) ? 1 : 0,
      status: alreadyByRemote.has(r.remoteId) ? "already" : inLibrary.has(r.remoteId) ? "link" : mode === "stub" ? "found" : "pending",
      sourceId: mode === "search" ? target?.id ?? null : null,
      fresh: hasHistory && !seen.has(r.remoteId) && !alreadyByRemote.has(r.remoteId),
    }));
    this.entries.sort((a, b) => {
      if (a.status === "already" && b.status !== "already") return 1;
      if (b.status === "already" && a.status !== "already") return -1;
      if (a.fresh && !b.fresh) return -1;
      if (b.fresh && !a.fresh) return 1;
      return 0;
    });
    this.searchProgress = mode === "stub"
      ? { done: this.entries.length, total: this.entries.length }
      : { done: 0, total: this.entries.length };
    if (!fromCache) this.rememberSeen(remote, this.selectedStatuses);
    this.persistCache();

    if (mode === "search") {
      await this.continueMatching();
      return;
    }
    if (this.cancelled || this.halt) return;
    if (this.entries.every(e => e.status === "already")) {
      this.phase = "done";
      return;
    }
    this.phase = "assign";
  }

  async resumeFromDraft() {
    const draft = this.draft;
    if (!draft) return;
    this.halt = false;
    this.cancelled = false;
    this.stubImport = !draft.sourceId;
    this.selectedStatuses = draft.statuses.length ? [...draft.statuses] : this.selectedStatuses;
    this.targetSource = this.sourceById(draft.sourceId);
    this.massSourceId = draft.sourceId;
    this.entries = entriesFromCache(draft, this.ledger);
    this.searchProgress = { done: draft.searchDone, total: draft.searchTotal || draft.entries.length };
    this.selectedIds = [];
    if (!this.stubImport && !this.targetSource) {
      addToast({ kind: "error", title: t("trackerImport.sourceGoneToast") });
      return;
    }
    if (!this.stubImport && this.pendingCount > 0) {
      await this.continueMatching();
      return;
    }
    this.phase = this.readyCount > 0 || this.noMatchCount > 0 || this.pendingCount > 0 ? "assign" : "done";
  }

  async continueMatching() {
    const target = this.targetSource;
    if (!target) return;
    this.halt = false;
    this.phase = "matching";

    for (let i = 0; i < this.entries.length; i++) {
      if (this.cancelled) return;
      if (this.halt) break;
      if (this.entries[i].status !== "pending") continue;
      this.entries[i] = { ...this.entries[i], status: "searching" };
      const result = await this.matchOnSource(target, this.entries[i].remote);
      if (this.cancelled) return;
      this.entries[i] = { ...this.entries[i], ...result, sourceId: target.id };
      this.searchProgress = {
        done: this.entries.filter(e => e.status !== "pending" && e.status !== "searching").length,
        total: this.entries.length,
      };
      this.persistCache();
      if (i + 1 < this.entries.length && !this.cancelled && !this.halt) await sleep(SEARCH_GAP_MS);
    }
    if (this.cancelled) return;
    this.persistCache();
    if (this.halt) {
      this.halt = false;
      this.phase = "assign";
      return;
    }
    if (this.entries.every(e => e.status !== "no-match" && e.status !== "pending")) {
      await this.startImport();
      return;
    }
    this.phase = "assign";
  }

  async searchRow(remoteId: string, sourceId: string) {
    const source = this.sourceById(sourceId);
    const entry = this.entries.find(e => e.remote.remoteId === remoteId);
    if (!source || !entry) return;
    this.patchEntry(remoteId, { status: "searching", sourceId, match: null, error: undefined });
    const result = await this.matchOnSource(source, entry.remote);
    if (this.cancelled) return;
    this.patchEntry(remoteId, { ...result, sourceId });
    this.persistCache();
    if (result.status !== "no-match") {
      this.selectedIds = this.selectedIds.filter(id => id !== remoteId);
    }
  }

  async searchSelected() {
    this.halt = false;
    this.cancelled = false;
    const source = this.sourceById(this.massSourceId) ?? this.targetSource;
    const ids = this.selectedIds.filter(id => this.missingIds.includes(id));
    if (!source || ids.length === 0) return;
    for (let i = 0; i < ids.length; i++) {
      if (this.cancelled || this.halt) return;
      await this.searchRow(ids[i], source.id);
      if (i + 1 < ids.length && !this.cancelled && !this.halt) await sleep(SEARCH_GAP_MS);
    }
  }

  toggleRow(remoteId: string) {
    this.selectedIds = this.selectedIds.includes(remoteId)
      ? this.selectedIds.filter(id => id !== remoteId)
      : [...this.selectedIds, remoteId];
  }

  toggleAllMissing() {
    this.selectedIds = this.allMissingSelected ? [] : [...this.missingIds];
  }

  setDefaultSource(id: string) {
    const src = this.sourceById(id);
    if (!src) return;
    this.targetSource = src;
    this.massSourceId = src.id;
    this.entries = this.entries.map(e =>
      e.status === "no-match" || e.status === "pending" ? { ...e, sourceId: src.id } : e,
    );
    this.persistCache();
  }

  excludeEntry(idx: number) {
    const id = this.entries[idx].remote.remoteId;
    this.entries[idx] = { ...this.entries[idx], status: "skipped", match: null, libraryMatch: null };
    this.selectedIds = this.selectedIds.filter(x => x !== id);
    this.persistCache();
  }

  private markPulled(remoteId: string) {
    if (!this.pulledIds.includes(remoteId)) this.pulledIds = [...this.pulledIds, remoteId];
  }

  // Must be idempotent: an entry may have partly imported before.
  private async importOne(entry: EntryResult) {
    if (entry.libraryMatch) {
      // Only bind: the server pushes local progress if ahead; updating here would undo that.
      const mediaId = entry.libraryMatch.id;
      const existing = (await tsunagu.libraryEntry(mediaId).catch(() => null))?.trackLinks
        ?.find(l => l.trackerKey === this.trackerKey && l.remoteId === entry.remote.remoteId);
      if (!existing) await tsunagu.bindTrack(mediaId, this.trackerKey, entry.remote.remoteId);
      this.markPulled(entry.remote.remoteId);
      return;
    }
    if (!entry.sourceId) {
      if (this.pulledSet.has(entry.remote.remoteId)) return;
      await tsunagu.createTrackerStub(
        this.trackerKey,
        entry.remote.remoteId,
        this.importKind,
        displayTitle(entry.remote),
        entry.remote.coverUrl,
      );
      this.markPulled(entry.remote.remoteId);
      return;
    }
    const src = this.sourceById(entry.sourceId);
    if (!src) throw new Error(t("trackerImport.noSourceError"));
    if (!entry.match?.sourceEntryId) throw new Error(t("trackerImport.noMatchError"));
    const info = await tsunagu.mangaInfo(src.id, entry.match.sourceEntryId, true);
    const mediaId = info.id;
    if (!info.inLibrary) await setInLibrary(mediaId, true);
    const existing = info.inLibrary
      ? (await tsunagu.libraryEntry(mediaId).catch(() => null))?.trackLinks
          ?.find(l => l.trackerKey === this.trackerKey && l.remoteId === entry.remote.remoteId)
      : undefined;
    const link = existing ?? await tsunagu.bindTrack(mediaId, this.trackerKey, entry.remote.remoteId);
    if (!existing) await sleep(TRACKER_GAP_MS);
    await tsunagu.updateTrack(link.id, {
      status: entry.remote.statusValue,
      score: entry.remote.score,
      lastChapterRead: entry.remote.progress,
    });
    this.markPulled(entry.remote.remoteId);
  }

  async retryImport(remoteId: string) {
    const idx = this.entries.findIndex(e => e.remote.remoteId === remoteId);
    if (idx < 0 || this.retryingIds.includes(remoteId)) return;
    const entry = this.entries[idx];
    if (entry.sourceId && !entry.match && !entry.libraryMatch) {
      const src = this.sourceById(entry.sourceId);
      if (src) await this.searchRow(remoteId, src.id);
      return;
    }
    this.halt = false;
    this.cancelled = false;
    this.retryingIds = [...this.retryingIds, remoteId];
    try {
      if (this.dryRun) {
        this.entries[idx] = { ...this.entries[idx], status: "imported", error: undefined };
      } else {
        await this.importOne(entry);
        this.entries[idx] = { ...this.entries[idx], status: "imported", error: undefined };
        await loadLibrary(true);
      }
      this.persistCache();
    } catch (e: unknown) {
      this.entries[idx] = { ...this.entries[idx], status: "failed", error: sourceErrorLabel(e) };
      this.persistCache();
    } finally {
      this.retryingIds = this.retryingIds.filter(id => id !== remoteId);
    }
  }

  async startImport() {
    const toImport = this.entries.filter(e => (e.status === "found" && (e.match || !e.sourceId)) || e.status === "link");
    if (toImport.length === 0) {
      this.phase = (this.noMatchCount > 0 || this.pendingCount > 0 || this.failedCount > 0) ? "assign" : "done";
      return;
    }
    this.importProgress = { done: 0, total: toImport.length, failed: 0 };
    this.phase = "importing";

    for (const entry of toImport) {
      if (this.cancelled) return;
      if (this.halt) break;
      const idx = this.entries.findIndex(e => e.remote.remoteId === entry.remote.remoteId);
      if (idx < 0) continue;
      try {
        if (this.dryRun) {
          this.entries[idx] = { ...this.entries[idx], status: "imported" };
        } else {
          await this.importOne(entry);
          this.entries[idx] = { ...this.entries[idx], status: "imported" };
        }
        this.importProgress = { ...this.importProgress, done: this.importProgress.done + 1 };
      } catch (e: unknown) {
        this.entries[idx] = { ...this.entries[idx], status: "failed", error: sourceErrorLabel(e) };
        this.importProgress = { ...this.importProgress, done: this.importProgress.done + 1, failed: this.importProgress.failed + 1 };
      }
      this.persistCache();
      if (!this.dryRun && (entry.sourceId || entry.libraryMatch)) await sleep(TRACKER_GAP_MS);
    }

    if (!this.dryRun) {
      await loadLibrary(true);
    }

    if (this.halt) {
      this.halt = false;
      this.phase = "assign";
      return;
    }

    const imported = this.importProgress.done - this.importProgress.failed;
    if (this.entries.some(e => e.status === "no-match" || e.status === "pending" || e.status === "found" || e.status === "failed")) {
      this.persistCache();
      this.phase = "assign";
      addToast({
        kind: "success",
        title: this.dryRun ? t("trackerImport.dryRunCompleteToast") : this.stubImport ? t("trackerImport.importedStubsToast") : t("trackerImport.importedMatchedToast"),
        body: t("trackerImport.importedUnmatchedBody", { imported, unmatched: this.noMatchCount + this.pendingCount }),
      });
      return;
    }

    this.clearCache();
    this.phase = "done";
    addToast({
      kind: "success",
      title: this.dryRun ? t("trackerImport.dryRunCompleteToast") : t("trackerImport.importCompleteToast"),
      body: t("trackerImport.importedFailedBody", { imported, failed: this.importProgress.failed }),
    });
  }

  exportFailed() {
    const rows = this.entries
      .filter(e => e.status === "failed" || e.status === "no-match" || e.status === "skipped")
      .map(e => ({
        remoteId: e.remote.remoteId,
        title: displayTitle(e.remote),
        titleEnglish: e.remote.titleEnglish,
        titleRomaji: e.remote.titleRomaji,
        titleNative: e.remote.titleNative ?? null,
        url: e.remote.url,
        result: e.status,
        error: e.error ?? null,
        matchedTitle: e.match?.title ?? null,
      }));
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tracker-import-${this.trackerKey}-${this.importKind}-failed.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
