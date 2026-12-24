import type { Manga, Chapter }                      from '#lib/types/index.ts'
import { errorMessage } from '#lib/core/util.ts'
import type { BookmarkEntry } from '#lib/types/history.ts'
import type { MangaPrefs } from '#lib/types/settings.ts'
import { DEFAULT_MANGA_PREFS }                            from '#lib/types/settings.ts'
import { settingsState, updateSettings }              from '#lib/state/settings.svelte.ts'
import { tsunagu }                                    from '#lib/server-adapters/tsunagu/index.ts'
import type { LibraryEntry, Chapter as TsunaguChapter, ReadingProgress } from '#lib/server-adapters/types.ts'
import { buildChapterList, deriveChapterNumber, lastRead } from '#lib/core/chapterList.ts'
import { clearPageCache }                             from '#lib/core/cache/pageCache.ts'
import { cache, CACHE_KEYS }                         from '#lib/core/cache/queryCache.ts'
import { mapEntryToManga }                          from '#lib/core/manga.ts'
import { adoptLegacyKeys }                          from '#lib/state/library.svelte.ts'
import { sourceErrorInfo }                            from '#lib/core/sourceErrors.ts'
import { loadBookmarks, saveBookmarks }           from '#lib/core/persistence/persist.ts'
import { goto }                                       from '$app/navigation'
import { t }                                          from '#lib/i18n/index.svelte.ts'
import { addToast }                                   from '#lib/state/notifications.svelte.ts'
import { evictable }                                  from '#lib/core/evict.ts'

const CHAPTER_TTL_MS = 2 * 60 * 1000
const SERIES_TTL_MS  = 5 * 60 * 1000
// Chapter lists kept for titles opened lately; the one on screen is never dropped.
const CHAPTER_CACHE_LIMIT = 50

export function seriesHref(m: { id: string; extensionId?: string; sourceEntryId?: string }): string {
  const mid = encodeURIComponent(m.id)
  if (!m.extensionId || !m.sourceEntryId) return `/series/_/_?mid=${mid}`
  return `/series/${encodeURIComponent(m.extensionId)}/${encodeURIComponent(m.sourceEntryId)}?mid=${mid}`
}

// Old links and bookmarks name a title as "extension:sourceId"; the server knows its media id.
export async function resolveMediaId(raw: string): Promise<string> {
  const sep = raw.indexOf(':')
  if (sep < 0) return raw
  return (await tsunagu.mangaInfo(raw.slice(0, sep), raw.slice(sep + 1), false)).id
}

function mapChapter(
	c: TsunaguChapter,
	mangaId: string,
	fallbackOrder: number,
): Chapter {
	return {
		id: c.id,
		name: c.title ?? '',
		chapterNumber: deriveChapterNumber(c.number, c.title ?? ''),
		sourceOrder: c.sourceOrder ?? fallbackOrder,
		read: c.completed ?? false,
		downloaded: c.downloaded ?? (c.download?.status === 'DONE'),
		bookmarked: c.bookmarked ?? false,
		pageCount: c.pageCount ?? 0,
		pdfSource: c.pdfSource ?? false,
		pages: [],
		mangaId,
		uploadDate: c.uploadedAt,
		scanlator: c.scanlator ?? null,
	}
}

// Progress comes from the server, so an unfinished chapter or episode shows where it stopped on any device.
function applyProgress(chapters: Chapter[], progress: ReadingProgress[] | undefined): Chapter[] {
	if (!progress?.length) return chapters
	const byChapter = new Map(progress.map(p => [p.chapterId, p]))
	return chapters.map(c => {
		const p = byChapter.get(c.id)
		if (!p || p.completed || p.progress <= 0) return c
		const saved = { fraction: p.progress, positionSeconds: p.positionSeconds, durationSeconds: p.durationSeconds }
		return c.pageCount ? { ...c, saved, lastPageRead: Math.max(1, Math.round(p.progress * c.pageCount)) } : { ...c, saved }
	})
}

export interface ResumePoint { chapterId: string; pageNumber: number; offset: number; savedAt: number; finished: boolean }

class SeriesStore {
  activeManga         = $state<Manga | null>(null)
  previewManga        = $state<Manga | null>(null)
  activeChapter       = $state<Chapter | null>(null)
  bookmarks           = $state<BookmarkEntry[]>([])

  #resume      = $state<Map<string, ResumePoint>>(new Map())
  #rawChapters = $state<Map<string, Chapter[]>>(new Map())
  #fetchedAt   = new Map<string, number>()
  #abortCtrls  = new Map<string, AbortController>()
  #loading     = $state<Set<string>>(new Set())
  #errors      = $state<Map<string, string>>(new Map())
  // Off when the stored bookmarks couldn't be read, so an empty list can't replace them.
  #bookmarksSaving = true
  // One save at a time, each writing the newest list, so an older list can't land last.
  #bookmarkSave: Promise<void> = Promise.resolve()

  readonly activeChapterList = $derived.by(() => {
    const id = this.activeManga?.id
    if (id == null) return []
    const globals = settingsState.settings
    return buildChapterList(this.chaptersFor(id), { ...scanlatorPrefs(this.prefsFor(id)), sortMode: globals.chapterSortMode, sortDir: globals.chapterSortDir })
  })

  readonly readerChapterList = $derived.by(() => {
    const id = this.activeManga?.id
    if (id == null) return []
    return buildChapterList(this.chaptersFor(id), { ...scanlatorPrefs(this.prefsFor(id)), sortMode: 'source', sortDir: 'asc' })
  })

  chaptersFor(mediaId: string): Chapter[] { return this.#rawChapters.get(mediaId) ?? [] }
  isLoadingChapters(mediaId: string)      { return this.#loading.has(mediaId) }
  chapterError(mediaId: string)           { return this.#errors.get(mediaId) ?? null }

  async loadChapters(mediaId: string, force = false): Promise<void> {
    if (!force && this.#isFresh(mediaId)) return

    this.#abortCtrls.get(mediaId)?.abort()
    const ctrl = new AbortController()
    this.#abortCtrls.set(mediaId, ctrl)

    this.#loading = new Set([...this.#loading, mediaId])
    this.#errors  = new Map(this.#errors)
    this.#errors.delete(mediaId)

    try {
      const entry = await tsunagu.libraryEntry(mediaId)
      if (ctrl.signal.aborted) return
      if (!entry) throw new Error(`Media ${mediaId} not found`)

      this.#setChapters(mediaId, applyProgress(entry.chapters.map((c, i) => mapChapter(c, mediaId, i)), entry.readingProgress))
      this.#takeLastRead(mediaId, entry.readingProgress)
      void this.#loadResumePoint(mediaId)
    } catch (e: unknown) {
      if ((e as { name?: string }).name === 'AbortError') return
      const info = sourceErrorInfo(e)
      const msg = info
        ? (info.cloudflare ? t('series.errors.cloudflare') : `${info.label} — ${info.message}`)
        : (errorMessage(e))
      this.#errors = new Map(this.#errors).set(mediaId, msg)
    } finally {
      if (this.#abortCtrls.get(mediaId) === ctrl) this.#abortCtrls.delete(mediaId)
      if (!ctrl.signal.aborted) {
        const next = new Set(this.#loading)
        next.delete(mediaId)
        this.#loading = next
      }
    }
  }

  #setChapters(mediaId: string, chapters: Chapter[]) {
    const next = new Map(this.#rawChapters)
    next.delete(mediaId)
    next.set(mediaId, chapters)
    const stale = evictable(next.keys(), CHAPTER_CACHE_LIMIT, id => this.#inUse(id))
    if (stale.length) {
      const resume = new Map(this.#resume)
      for (const id of stale) { next.delete(id); this.#fetchedAt.delete(id); resume.delete(id) }
      this.#resume = resume
    }
    this.#rawChapters = next
    this.#fetchedAt.set(mediaId, Date.now())
  }

  #inUse(mediaId: string): boolean {
    return mediaId === this.activeManga?.id || mediaId === this.previewManga?.id || mediaId === this.activeChapter?.mangaId
  }

  #isFresh(mediaId: string): boolean {
    return this.#rawChapters.has(mediaId) && Date.now() - (this.#fetchedAt.get(mediaId) ?? 0) < CHAPTER_TTL_MS
  }

  // Progress rows include other devices' reads; a newer local position still wins.
  #takeLastRead(mediaId: string, rows: ReadingProgress[] | undefined) {
    const last = lastRead(rows ?? [])
    if (!last) return
    const cur = this.#resume.get(mediaId)
    if (cur && cur.savedAt >= last.at) return
    if (last.kind === 'marked') {
      // Marked on since, so carry on from the first unread chapter instead.
      if (cur) { const next = new Map(this.#resume); next.delete(mediaId); this.#resume = next }
      return
    }
    const chapter = this.chaptersFor(mediaId).find(c => c.id === last.chapterId)
    if (!chapter) return
    const pageNumber = last.finished ? 0 : chapter.lastPageRead ?? 0
    this.#resume = new Map(this.#resume).set(mediaId, { chapterId: last.chapterId, pageNumber, offset: 0, savedAt: last.at, finished: last.finished })
  }

  // Progress rows lack the exact page and offset; the server's resume point has them.
  async #loadResumePoint(mediaId: string) {
    const rp = await tsunagu.resumePoint(mediaId).catch(() => null)
    const page = rp?.page
    if (!rp || !page) return
    const cur = this.#resume.get(mediaId)
    // Only refines the position progress gave, never one this device has moved past.
    if (!cur || cur.finished || cur.chapterId !== rp.chapterId || cur.savedAt > (Date.parse(rp.updatedAt) || 0)) return
    const chapter = this.chaptersFor(mediaId).find(c => c.id === rp.chapterId)
    if (!chapter) return
    this.patchChapters(mediaId, cs => cs.map(c => c.id === rp.chapterId ? { ...c, lastPageRead: page } : c))
    // Progress carries how far into the page you were; older apps sent page / total, which decodes to a whole page.
    const into = chapter.pageCount ? rp.progress * chapter.pageCount - (page - 1) : 0
    const offset = into > 0 && into < 0.995 ? into : 0
    this.#resume = new Map(this.#resume).set(mediaId, { ...cur, pageNumber: page, offset })
  }

  resumeFor(mediaId: string): ResumePoint | undefined {
    return this.#resume.get(mediaId)
  }

  setResume(mediaId: string, chapterId: string, pageNumber: number, offset = 0) {
    const cur = this.#resume.get(mediaId)
    if (cur && !cur.finished && cur.chapterId === chapterId && cur.pageNumber === pageNumber && Math.abs(cur.offset - offset) < 0.01) return
    this.#resume = new Map(this.#resume).set(mediaId, { chapterId, pageNumber, offset, savedAt: Date.now(), finished: false })
  }

  // Kept, not cleared, so resume moves on and an older position from another device can't win.
  finishResume(mediaId: string, chapterId: string) {
    this.#resume = new Map(this.#resume).set(mediaId, { chapterId, pageNumber: 0, offset: 0, savedAt: Date.now(), finished: true })
  }

  reset() {
    for (const c of this.#abortCtrls.values()) c.abort()
    this.#abortCtrls.clear()
    this.#rawChapters = new Map()
    this.#loading = new Set()
    this.#errors = new Map()
    this.#fetchedAt.clear()
    this.#resume = new Map()
    this.activeManga = null
    this.previewManga = null
    this.activeChapter = null
  }

  invalidateChapters(mediaId: string) {
    this.#fetchedAt.delete(mediaId)
  }

  invalidateAllChapters() {
    this.#fetchedAt.clear()
  }

  ingestEntry(entry: LibraryEntry) {
    if (this.#isFresh(entry.id)) return
    this.#setChapters(entry.id, applyProgress(entry.chapters.map((c, i) => mapChapter(c, entry.id, i)), entry.readingProgress))
    this.#takeLastRead(entry.id, entry.readingProgress)
    void this.#loadResumePoint(entry.id)
  }

  patchChapters(mediaId: string, updater: (chapters: Chapter[]) => Chapter[]) {
    const current = this.#rawChapters.get(mediaId)
    if (!current) return
    this.#rawChapters = new Map(this.#rawChapters).set(mediaId, updater(current))
  }

  reconcileDownloadsCompleted(doneIds: Set<string>) {
    if (doneIds.size === 0) return
    let next: Map<string, Chapter[]> | null = null
    for (const [mediaId, list] of this.#rawChapters) {
      if (!list.some(c => doneIds.has(c.id) && !c.downloaded)) continue
      const patched = list.map(c => {
        if (!doneIds.has(c.id) || c.downloaded) return c
        clearPageCache(c.id)
        return { ...c, downloaded: true }
      })
      next ??= new Map(this.#rawChapters)
      next.set(mediaId, patched)
      this.#fetchedAt.delete(mediaId)
    }
    if (next) this.#rawChapters = next
  }

  markChaptersDeleted(mediaId: string, chapterIds: string[]) {
    if (!chapterIds.length) return
    const ids = new Set(chapterIds)
    ids.forEach(clearPageCache)
    this.patchChapters(mediaId, list =>
      list.map(c => ids.has(c.id) ? { ...c, downloaded: false, pageCount: 0, pages: [] } : c))
    this.#fetchedAt.delete(mediaId)
  }

  openReaderForChapter(chapter: Chapter, manga?: Manga | null) {
    if (manga !== undefined) this.activeManga = manga
    if (!this.activeManga) return
    this.activeChapter = chapter
    goto(`/media/${encodeURIComponent(this.activeManga.id)}/${encodeURIComponent(chapter.id)}`)
  }

  prefsFor(mediaId: string): Partial<MangaPrefs> {
    return settingsState.settings.mangaPrefs?.[mediaId] ?? {}
  }

  getPref<K extends keyof MangaPrefs>(mediaId: string, key: K): MangaPrefs[K] {
    return (this.prefsFor(mediaId)[key] ?? DEFAULT_MANGA_PREFS[key]) as MangaPrefs[K]
  }

  setPref<K extends keyof MangaPrefs>(mediaId: string, key: K, value: MangaPrefs[K]) {
    updateSettings({ mangaPrefs: { ...settingsState.settings.mangaPrefs, [mediaId]: { ...this.prefsFor(mediaId), [key]: value } } })
  }

  async loadBookmarks() {
    try {
      this.bookmarks = await loadBookmarks()
    } catch (e) {
      this.#bookmarksSaving = false
      addToast({ kind: 'error', title: t('notices.storage.bookmarksUnreadable'), body: t('notices.storage.notSaving', { error: errorMessage(e) }), duration: 10000 })
    }
  }

  setBookmarks(list: BookmarkEntry[]) {
    this.bookmarks = list
    if (!this.#bookmarksSaving) return
    this.#bookmarkSave = this.#bookmarkSave.then(() => saveBookmarks($state.snapshot(this.bookmarks))).catch(console.error)
  }

  isBookmarked(mediaId: string, chapterId: string, pageNumber: number): boolean {
    return this.bookmarks.some(b => b.mangaId === mediaId && b.chapterId === chapterId && b.pageNumber === pageNumber)
  }

  addBookmark(entry: Omit<BookmarkEntry, 'savedAt'>) {
    this.setBookmarks([{ ...entry, savedAt: Date.now() }, ...this.bookmarks])
  }

  removeBookmarks(mediaId: string, chapterId: string, pages: number[]) {
    this.setBookmarks(this.bookmarks.filter(b => !(b.mangaId === mediaId && b.chapterId === chapterId && pages.includes(b.pageNumber))))
  }
}

export function scanlatorPrefs(prefs: Partial<MangaPrefs>) {
  return {
    preferredScanlator: prefs.preferredScanlator ?? DEFAULT_MANGA_PREFS.preferredScanlator,
    scanlatorFilter:    prefs.scanlatorFilter    ?? DEFAULT_MANGA_PREFS.scanlatorFilter,
    scanlatorBlacklist: prefs.scanlatorBlacklist ?? DEFAULT_MANGA_PREFS.scanlatorBlacklist,
    scanlatorForce:     prefs.scanlatorForce     ?? DEFAULT_MANGA_PREFS.scanlatorForce,
  }
}

export const seriesState = new SeriesStore()

type SeriesRef = Pick<Manga, 'id' | 'extensionId' | 'sourceEntryId'> & { inLibrary?: boolean }

// The series page, the preview and the reader load a title the same way and share one cached copy.
export async function loadSeries(m: SeriesRef, force = false): Promise<Manga> {
  const key = CACHE_KEYS.MANGA(m.id)
  if (force) cache.clear(key)
  const manga = await cache.get(key, async () => {
    // A browsed title has no chapters until its source is read once; the stored copy still opens if the source is down.
    if (m.inLibrary === false && m.extensionId && m.sourceEntryId) {
      await tsunagu.mangaInfo(m.extensionId, m.sourceEntryId, true).catch(e => console.warn('series: source sync failed', e))
    }
    const entry = await tsunagu.libraryEntry(m.id)
    if (!entry) throw new Error(`Media ${m.id} not found`)
    if (entry.extensionId) adoptLegacyKeys([[`${entry.extensionId}:${entry.externalId}`, entry.id]])
    if (force) seriesState.invalidateChapters(m.id)
    seriesState.ingestEntry(entry)
    return mapEntryToManga(entry)
  }, SERIES_TTL_MS)
  // The title can come from the cache after its chapters were marked stale, as by a library update.
  await seriesState.loadChapters(m.id)
  return manga
}
