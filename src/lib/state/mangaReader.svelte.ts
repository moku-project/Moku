import type { Manga, Chapter }      from "#lib/types/index.ts";
import type { MangaPrefs, ReaderSettings, ReaderPreset } from "#lib/types/settings.ts";
import { settingsState, updateSettings }                 from "#lib/state/settings.svelte.ts";
import { seriesState } from "#lib/state/series.svelte.ts";
import { chromeState } from "#lib/state/chrome.svelte.ts";
import { DEFAULT_MANGA_PREFS } from "#lib/types/settings.ts";
import { goto }                                          from "$app/navigation";

export const PAGE_STYLES   = ["single", "double", "auto", "longstrip"] as const;
export type  PageStyle     = typeof PAGE_STYLES[number];

export const TRANSITIONS   = ["none", "fade", "slide", "flip"] as const;
export type  PageTransition = typeof TRANSITIONS[number];

export const ZOOM_STEP = 0.05;
export const ZOOM_MIN  = 0.1;
export const ZOOM_MAX  = 1.0;

export type { BookmarkEntry } from "#lib/types/history.ts";
export type { MangaPrefs, ReaderSettings, ReaderPreset } from "#lib/types/settings.ts";

export interface StripChapter {
  chapterId:   string;
  chapterName: string;
  urls:        string[];
}

class ReaderState {
  get activeManga()                   { return seriesState.activeManga; }
  set activeManga(v: Manga | null)    { seriesState.activeManga = v; }

  get activeChapter()                 { return seriesState.activeChapter; }
  set activeChapter(v: Chapter | null){ seriesState.activeChapter = v; }

  pageUrls          = $state<string[]>([]);
  pageNumber        = $state(1);
  boundaryPrevSrc   = $state<string | null>(null);
  boundaryNextSrc   = $state<string | null>(null);
  boundaryFading    = $state(false);

  loading          = $state(true);
  error            = $state<string | null>(null);
  pageReady        = $state(false);
  pageGroups       = $state<number[][]>([]);
  stripChapters    = $state<StripChapter[]>([]);
  visibleChapterId = $state<string | null>(null);

  uiVisible        = $state(true);
  isFullscreen     = $state(false);

  dlOpen             = $state(false);
  zoomOpen           = $state(false);
  winOpen            = $state(false);
  presetOpen         = $state(false);
  actionsOpen        = $state(false);
  chapterPickerOpen  = $state(false);
  pageInputFocused   = $state(false);

  readonly holdUi = $derived(
    this.chapterPickerOpen || this.pageInputFocused || this.winOpen ||
    this.zoomOpen || this.actionsOpen || this.dlOpen || this.presetOpen ||
    chromeState.titlebarRevealed
  );
  nextN            = $state(5);
  dlBusy           = $state(false);

  turning          = $state(false);
  turnDir          = $state<1 | -1>(1);

  resumePage       = $state(0);
  resumeDismissed  = $state(false);
  resumeFading     = $state(false);
  resumeVisible    = $state(false);
  stripResumeReady = $state(false);

  inspectScale     = $state(1);
  inspectPanX      = $state(0);
  inspectPanY      = $state(0);

  containerWidth   = $state(0);
  containerHeight  = $state(0);

  readonly activeChapterList = $derived(seriesState.readerChapterList);

  get settings() { return settingsState.settings; }

  openReader(chapter: Chapter, manga?: Manga | null) {
    const isChapterNav = this.activeChapter !== null;
    this.activeChapter = chapter;
    if (manga !== undefined) this.activeManga = manga;
    goto(`/media/${encodeURIComponent(this.activeManga!.id)}/${encodeURIComponent(chapter.id)}`, { replace: isChapterNav });
  }

  closeReader() {
    this.activeChapter = null;
    history.back();
  }

  resetForChapter() {
    this.loading          = true;
    this.error            = null;
    this.pageReady        = false;
    this.pageGroups       = [];
    this.stripChapters    = [];
    this.visibleChapterId = null;
    this.turning           = false;
    this.boundaryPrevSrc   = null;
    this.boundaryNextSrc   = null;
    this.boundaryFading    = false;
  }

  resetResume() {
    this.resumePage       = 0;
    this.resumeDismissed  = false;
    this.resumeVisible    = false;
    this.stripResumeReady = false;
  }

  resetInspect() {
    this.inspectScale = 1;
    this.inspectPanX  = 0;
    this.inspectPanY  = 0;
  }

  closeAllPopovers(): boolean {
    if (this.chapterPickerOpen) { this.chapterPickerOpen = false; return true; }
    if (this.zoomOpen)          { this.zoomOpen          = false; return true; }
    if (this.dlOpen)            { this.dlOpen            = false; return true; }
    if (this.winOpen)           { this.winOpen           = false; return true; }
    if (this.presetOpen)        { this.presetOpen        = false; return true; }
    if (this.actionsOpen)       { this.actionsOpen       = false; return true; }
    return false;
  }

  getMangaPrefs(mangaId: string): MangaPrefs {
    const prefs = settingsState.settings.mangaPrefs?.[mangaId] ?? {};
    return { ...DEFAULT_MANGA_PREFS, ...prefs };
  }

  setMangaReaderSettings(mangaId: string, patch: Partial<ReaderSettings>) {
    updateSettings({
      mangaReaderSettings: {
        ...settingsState.settings.mangaReaderSettings,
        [mangaId]: { ...(settingsState.settings.mangaReaderSettings?.[mangaId] ?? {}), ...patch } as ReaderSettings,
      },
    });
  }

  clearMangaReaderSettings(mangaId: string) {
    const next = { ...settingsState.settings.mangaReaderSettings };
    delete next[mangaId];
    updateSettings({ mangaReaderSettings: next });
  }

  saveReaderPreset(name: string, settings: ReaderSettings) {
    const preset: ReaderPreset = { id: Math.random().toString(36).slice(2), name, settings };
    updateSettings({ readerPresets: [...(settingsState.settings.readerPresets ?? []), preset] });
  }

  updateReaderPreset(id: string, patch: Partial<Pick<ReaderPreset, "name" | "settings">>) {
    updateSettings({
      readerPresets: (settingsState.settings.readerPresets ?? []).map(p =>
        p.id === id ? { ...p, ...patch } : p
      ),
    });
  }

  deleteReaderPreset(id: string) {
    updateSettings({ readerPresets: (settingsState.settings.readerPresets ?? []).filter(p => p.id !== id) });
  }
}

export const readerState = new ReaderState();

export function openReader(ch: Chapter, manga?: Manga | null)  { readerState.openReader(ch, manga); }
export function closeReader()                                   { readerState.closeReader(); }
