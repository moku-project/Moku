import type { Manga, Chapter }                      from '#lib/types/index.ts'
import type { BookmarkEntry } from '#lib/types/history.ts'
import type { MangaPrefs } from '#lib/types/settings.ts'
import { DEFAULT_MANGA_PREFS }                            from '#lib/types/settings.ts'
import { settingsState, updateSettings }              from '#lib/state/settings.svelte.ts'
import { tsunagu }                                    from '#lib/server-adapters/tsunagu/index.ts'
import type { LibraryEntry, Chapter as TsunaguChapter, MangaInfo, ReadingProgress } from '#lib/server-adapters/types.ts'
import { buildChapterList }                           from '#lib/components/series/lib/chapterList.ts'
import { clearPageCache }                             from '#lib/core/cache/pageCache.ts'
import { sourceErrorInfo }                            from '#lib/core/sourceErrors.ts'
import { goto }                                       from '$app/navigation'
import { t }                                          from '#lib/i18n/index.svelte.ts'

export type { BookmarkEntry } from '#lib/types/history.ts'
export type { MangaPrefs }                              from '#lib/types/settings.ts'
export { DEFAULT_MANGA_PREFS }                           from '#lib/types/settings.ts'


const CHAPTER_TTL_MS = 2 * 60 * 1000

export function seriesHref(m: {
  extensionId?: string; sourceEntryId?: string; mediaId?: string; libraryEntryId?: string | null; id?: string
}): string {
  const mid = m.mediaId ?? m.libraryEntryId ?? (m.id && /^\d+$/.test(m.id) ? m.id : '')
  const ext = m.extensionId ?? ''
  const src = m.sourceEntryId ?? ''
  if (!ext || !src) {
    return mid ? `/series/_/_?mid=${encodeURIComponent(mid)}` : '/library'
  }
  const base = `/series/${encodeURIComponent(ext)}/${encodeURIComponent(src)}`
  return mid ? `${base}?mid=${encodeURIComponent(mid)}` : base
}

type SeriesIds = Pick<Manga, 'id' | 'prefsKey' | 'extensionId' | 'sourceEntryId' | 'mediaId' | 'libraryEntryId'>

export function seriesKey(m: SeriesIds | null | undefined): string {
  if (!m) return ''
  return m.mediaId ?? m.libraryEntryId
    ?? (m.prefsKey && /^\d+$/.test(m.prefsKey) ? m.prefsKey : null)
    ?? (/^\d+$/.test(m.id) ? m.id : null)
    ?? m.prefsKey
    ?? (m.id.includes(':') ? m.id : null)
    ?? (m.extensionId && m.sourceEntryId ? `${m.extensionId}:${m.sourceEntryId}` : null)
    ?? m.id
}

export function seriesAliases(m: SeriesIds | null | undefined): string[] {
  if (!m) return []
  const ids = [seriesKey(m), m.id, m.mediaId, m.libraryEntryId].filter((v): v is string => !!v)
  return [...new Set(ids)]
}

export async function resolveMediaId(raw: string): Promise<string> {
  if (/^\d+$/.test(raw)) return raw
  const sep = raw.indexOf(':')
  if (sep < 0) return raw
  const m = await tsunagu.mangaInfo(raw.slice(0, sep), raw.slice(sep + 1), false)
  return m.id ?? raw
}

function mapManga(entry: LibraryEntry): Manga {
	return {
		id: entry.id,
		title: entry.title,
		thumbnailUrl: entry.thumbnailUrl ?? '',
		inLibrary: true,
		description: entry.description,
		status: entry.status,
		extensionId:    entry.source?.id,
		sourceName:     entry.sourceName ?? entry.extensionName ?? null,
		source:         entry.source
			? { id: entry.source.id, name: entry.source.name, displayName: entry.source.displayName, isNsfw: entry.source.isNsfw, iconUrl: entry.source.iconUrl }
			: null,
		sourceEntryId:  entry.externalId,
		libraryEntryId: entry.id,
	}
}

export function mapMangaInfo(info: MangaInfo, key: string): Manga {
	return {
		id: key,
		title: info.title,
		thumbnailUrl: info.thumbnailUrl ?? '',
		inLibrary: info.inLibrary,
		description: info.description,
		status: info.status,
		author: info.author,
		artist: info.artist,
		genre: info.genres,
		tags: info.tags,
		unreadCount: info.unreadCount,
		downloadCount: info.downloadCount,
		extensionId: info.extensionId ?? undefined,
		sourceEntryId: info.externalId,
		mediaId: info.id ?? undefined,
		libraryEntryId: info.inLibrary ? info.id : null,
	}
}

export function deriveChapterNumber(backendNumber: number | null | undefined, title: string): number {
	if (typeof backendNumber === 'number' && Number.isFinite(backendNumber) && backendNumber > 0) {
		return backendNumber
	}
	if (!title) return -1
	const tagged = title.match(/(?:chapter|chap|episode|\bch|\bep|#)[\s._-]*([0-9]+(?:\.[0-9]+)?)/i)
	if (tagged) return parseFloat(tagged[1])
	const bare = title.match(/(?:^|[\s([])([0-9]+(?:\.[0-9]+)?)(?:$|[\s):.\-–—])/)
	if (bare) return parseFloat(bare[1])
	return -1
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
		bookmarked: false,
		pageCount: c.pageCount ?? 0,
		pdfSource: c.pdfSource ?? false,
		pages: [],
		mangaId,
		uploadDate: c.uploadedAt,
		scanlator: c.scanlator ?? null,
	}
}

// Pages read come from the server, so an unfinished chapter shows where it stopped on any device.
function applyProgress(chapters: Chapter[], progress: ReadingProgress[] | undefined): Chapter[] {
	if (!progress?.length) return chapters
	const byChapter = new Map(progress.map(p => [p.chapterId, p]))
	return chapters.map(c => {
		const p = byChapter.get(c.id)
		if (!p || p.completed || p.progress <= 0 || !c.pageCount) return c
		return { ...c, lastPageRead: Math.max(1, Math.round(p.progress * c.pageCount)) }
	})
}

class SeriesStore {
  activeManga         = $state<Manga | null>(null)
  previewManga        = $state<Manga | null>(null)
  activeChapter       = $state<Chapter | null>(null)
  bookmarks           = $state<BookmarkEntry[]>([])
  acknowledgedUpdates = $state<Set<string>>(new Set())

  #rawChapters = $state<Map<string, Chapter[]>>(new Map())
  #fetchedAt   = new Map<string, number>()
  #abortCtrls  = new Map<string, AbortController>()
  #loading     = $state<Set<string>>(new Set())
  #errors      = $state<Map<string, string>>(new Map())
  #alias       = $state<Record<string, string>>({})

  keyFor(key: string): string { return this.#alias[key] ?? key }

  link(key: string, mediaId: string | null | undefined) {
    if (!mediaId || key === mediaId || this.#alias[key] === mediaId) return
    this.#alias = { ...this.#alias, [key]: mediaId }
    const raw = this.#rawChapters.get(key)
    if (raw) {
      const next = new Map(this.#rawChapters)
      next.delete(key)
      if (!next.has(mediaId)) {
        next.set(mediaId, raw)
        this.#fetchedAt.set(mediaId, this.#fetchedAt.get(key) ?? 0)
      }
      this.#rawChapters = next
    }
    this.#fetchedAt.delete(key)
  }

  prefsOf(key: string): Partial<MangaPrefs> {
    const all = settingsState.settings.mangaPrefs ?? {}
    const canon = this.keyFor(key)
    return { ...(all[key] ?? {}), ...(all[canon] ?? {}) }
  }

  linksOf(key: string): string[] {
    const all = settingsState.settings.mangaLinks ?? {}
    return [...new Set([...(all[key] ?? []), ...(all[this.keyFor(key)] ?? [])])]
  }

  readonly activeChapterList = $derived.by(() => {
    const id = this.activeManga?.id
    if (id == null) return []
    const raw     = this.#rawChapters.get(this.keyFor(id)) ?? []
    const prefs   = this.prefsOf(seriesKey(this.activeManga))
    const globals = settingsState.settings
    return buildChapterList(raw, {
      sortMode:           globals.chapterSortMode,
      sortDir:            globals.chapterSortDir,
      preferredScanlator: (prefs.preferredScanlator  ?? DEFAULT_MANGA_PREFS.preferredScanlator),
      scanlatorFilter:    (prefs.scanlatorFilter     ?? DEFAULT_MANGA_PREFS.scanlatorFilter),
      scanlatorBlacklist: (prefs.scanlatorBlacklist  ?? DEFAULT_MANGA_PREFS.scanlatorBlacklist),
      scanlatorForce:     (prefs.scanlatorForce      ?? DEFAULT_MANGA_PREFS.scanlatorForce),
    })
  })

  readonly readerChapterList = $derived.by(() => {
    const id = this.activeManga?.id
    if (id == null) return []
    const raw   = this.#rawChapters.get(this.keyFor(id)) ?? []
    const prefs = this.prefsOf(seriesKey(this.activeManga))
    return buildChapterList(raw, {
      sortMode:           'source',
      sortDir:            'asc',
      preferredScanlator: (prefs.preferredScanlator  ?? DEFAULT_MANGA_PREFS.preferredScanlator),
      scanlatorFilter:    (prefs.scanlatorFilter     ?? DEFAULT_MANGA_PREFS.scanlatorFilter),
      scanlatorBlacklist: (prefs.scanlatorBlacklist  ?? DEFAULT_MANGA_PREFS.scanlatorBlacklist),
      scanlatorForce:     (prefs.scanlatorForce      ?? DEFAULT_MANGA_PREFS.scanlatorForce),
    })
  })

  chaptersFor(mangaId: string): Chapter[] { return this.#rawChapters.get(this.keyFor(mangaId)) ?? [] }
  isLoadingChapters(mangaId: string)      { return this.#loading.has(this.keyFor(mangaId)) }
  chapterError(mangaId: string)           { return this.#errors.get(this.keyFor(mangaId)) ?? null }

  async loadChapters(
    rawKey: string,
    opts: { force?: boolean; mediaId?: string | null } = {}
  ): Promise<void> {
    const { force = false, mediaId } = opts
    this.link(rawKey, mediaId)
    const key = this.keyFor(rawKey)
    const now    = Date.now()
    const stalest = this.#fetchedAt.get(key) ?? 0
    const fresh  = !force && this.#rawChapters.has(key) && now - stalest < CHAPTER_TTL_MS

    if (fresh) return
    if (!mediaId) { this.#errors = new Map(this.#errors).set(key, `loadChapters: no mediaId for ${key}`); return }

    this.#abortCtrls.get(key)?.abort()
    const ctrl = new AbortController()
    this.#abortCtrls.set(key, ctrl)

    this.#loading = new Set([...this.#loading, key])
    this.#errors  = new Map(this.#errors)
    this.#errors.delete(key)

    try {
      const entry = await tsunagu.libraryEntry(mediaId)
      if (ctrl.signal.aborted) return
      if (!entry) throw new Error(`Media ${mediaId} not found`)

      const nodes = applyProgress(entry.chapters.map((c, i) => mapChapter(c, key, i)), entry.readingProgress)
      this.#rawChapters = new Map(this.#rawChapters).set(key, nodes)
      this.#fetchedAt.set(key, Date.now())
      void this.#loadResumePoint(key, mediaId, entry)
    } catch (e: unknown) {
      if ((e as { name?: string }).name === 'AbortError') return
      const info = sourceErrorInfo(e)
      const msg = info
        ? (info.cloudflare ? t('series.errors.cloudflare') : `${info.label} — ${info.message}`)
        : (e instanceof Error ? e.message : String(e))
      this.#errors = new Map(this.#errors).set(key, msg)
    } finally {
      if (!ctrl.signal.aborted) {
        const next = new Set(this.#loading)
        next.delete(key)
        this.#loading = next
      }
    }
  }

  // The server's resume point holds the exact page, which progress alone can't give.
  async #loadResumePoint(key: string, mediaId: string, entry: LibraryEntry) {
    const rp = await tsunagu.resumePoint(mediaId).catch(() => null)
    if (!rp) return
    const chapter = this.#rawChapters.get(key)?.find(c => c.id === rp.chapterId)
    if (!chapter) return
    const page = rp.page ?? chapter.lastPageRead ?? 0
    if (rp.page && !rp.completed) {
      this.patchChapters(key, cs => cs.map(c => c.id === rp.chapterId ? { ...c, lastPageRead: rp.page! } : c))
    }
    const savedAt = Date.parse(rp.updatedAt) || 0
    const current = this.findBookmark([key, mediaId])
    if (page <= 0 || (current && current.savedAt >= savedAt)) return
    this.bookmarks = [
      { mangaId: key, mangaTitle: entry.title, thumbnailUrl: entry.thumbnailUrl ?? '', chapterId: chapter.id, chapterName: chapter.name, pageNumber: page, savedAt },
      ...this.bookmarks.filter(b => this.keyFor(b.mangaId) !== key),
    ]
  }

  reset() {
    for (const c of this.#abortCtrls.values()) c.abort()
    this.#abortCtrls.clear()
    this.#rawChapters = new Map()
    this.#alias = {}
    this.#fetchedAt.clear()
    this.bookmarks = []
    this.acknowledgedUpdates = new Set()
    this.activeManga = null
    this.previewManga = null
    this.activeChapter = null
  }

  invalidateChapters(mangaId: string) {
    this.#fetchedAt.delete(this.keyFor(mangaId))
  }

  invalidateAllChapters() {
    this.#fetchedAt.clear()
  }

  ingestEntry(rawKey: string, entry: LibraryEntry) {
    this.link(rawKey, entry.id)
    const mangaId = this.keyFor(rawKey)
    if (this.#rawChapters.has(mangaId) && (Date.now() - (this.#fetchedAt.get(mangaId) ?? 0)) < CHAPTER_TTL_MS) return
    const nodes = applyProgress(entry.chapters.map((c, i) => mapChapter(c, mangaId, i)), entry.readingProgress)
    this.#rawChapters = new Map(this.#rawChapters).set(mangaId, nodes)
    this.#fetchedAt.set(mangaId, Date.now())
  }

  ingestMangaInfo(rawKey: string, info: MangaInfo) {
    this.link(rawKey, info.id)
    const key = this.keyFor(rawKey)
    if (this.#rawChapters.has(key) && (Date.now() - (this.#fetchedAt.get(key) ?? 0)) < CHAPTER_TTL_MS) return
    if (!info.chapters) return
    const nodes = info.chapters.map((c, i) => mapChapter(c, key, i))
    this.#rawChapters = new Map(this.#rawChapters).set(key, nodes)
    this.#fetchedAt.set(key, Date.now())
  }

  patchChapters(rawKey: string, updater: (chapters: Chapter[]) => Chapter[]) {
    const mangaId = this.keyFor(rawKey)
    const current = this.#rawChapters.get(mangaId)
    if (!current) return
    this.#rawChapters = new Map(this.#rawChapters).set(mangaId, updater(current))
  }

  reconcileDownloadsCompleted(doneIds: Set<string>) {
    if (doneIds.size === 0) return
    let next: Map<string, Chapter[]> | null = null
    for (const [mangaId, list] of this.#rawChapters) {
      if (!list.some(c => doneIds.has(c.id) && !c.downloaded)) continue
      const patched = list.map(c => {
        if (!doneIds.has(c.id) || c.downloaded) return c
        clearPageCache(c.id)
        return { ...c, downloaded: true }
      })
      next ??= new Map(this.#rawChapters)
      next.set(mangaId, patched)
      this.#fetchedAt.delete(mangaId)
    }
    if (next) this.#rawChapters = next
  }

  markChaptersDeleted(mangaId: string, chapterIds: string[]) {
    if (!chapterIds.length) return
    const ids = new Set(chapterIds)
    ids.forEach(clearPageCache)
    this.patchChapters(mangaId, list =>
      list.map(c => ids.has(c.id) ? { ...c, downloaded: false, pageCount: 0, pages: [] } : c))
    this.#fetchedAt.delete(this.keyFor(mangaId))
  }

  setActiveManga(manga: Manga | null)  { this.activeManga  = manga }
  setPreviewManga(manga: Manga | null) { this.previewManga = manga }

  openReaderForChapter(chapter: Chapter, manga?: Manga | null) {
    if (manga !== undefined) this.activeManga = manga
    const cacheKey = this.activeManga?.id
    if (!cacheKey) return

    // Download-ahead is the server's automation now (it queues on read).
    const realMediaId = this.activeManga?.mediaId ?? this.activeManga?.libraryEntryId ?? cacheKey

    this.activeChapter = chapter
    goto(`/media/${encodeURIComponent(realMediaId)}/${encodeURIComponent(chapter.id)}`)
  }

  closeReader() {
    this.activeChapter = null
  }

  acknowledgeUpdate(mangaId: string) {
    if (this.acknowledgedUpdates.has(mangaId)) return
    this.acknowledgedUpdates = new Set([...this.acknowledgedUpdates, mangaId])
  }

  getPref<K extends keyof MangaPrefs>(mangaId: string, key: K): MangaPrefs[K] {
    return (this.prefsOf(mangaId)[key] ?? DEFAULT_MANGA_PREFS[key]) as MangaPrefs[K]
  }

  setPref<K extends keyof MangaPrefs>(mangaId: string, key: K, value: MangaPrefs[K]) {
    const canon = this.keyFor(mangaId)
    const next = { ...settingsState.settings.mangaPrefs, [canon]: { ...this.prefsOf(mangaId), [key]: value } }
    if (canon !== mangaId) delete next[mangaId]
    updateSettings({ mangaPrefs: next })
  }

  #canonIds(ids: string[]): Set<string> {
    return new Set(ids.flatMap(id => [id, this.keyFor(id)]))
  }

  setBookmark(entry: Omit<BookmarkEntry, 'savedAt'>, aliases: string[] = []) {
    const ids = this.#canonIds([entry.mangaId, ...aliases])
    this.bookmarks = [
      { ...entry, mangaId: this.keyFor(entry.mangaId), savedAt: Date.now() },
      ...this.bookmarks.filter(b => !ids.has(this.keyFor(b.mangaId))),
    ].slice(0, 200)
  }

  findBookmark(ids: string[], chapterId?: string): BookmarkEntry | undefined {
    const wanted = this.#canonIds(ids)
    let best: BookmarkEntry | undefined
    for (const b of this.bookmarks) {
      if (!wanted.has(this.keyFor(b.mangaId)) || (chapterId && b.chapterId !== chapterId)) continue
      if (!best || b.savedAt > best.savedAt) best = b
    }
    return best
  }

  removeBookmark(mangaId: string | string[]) {
    const ids = this.#canonIds(Array.isArray(mangaId) ? mangaId : [mangaId])
    this.bookmarks = this.bookmarks.filter(b => !ids.has(this.keyFor(b.mangaId)))
  }
  clearBookmarks()                { this.bookmarks = [] }

  get settings() { return settingsState.settings }
}

export const seriesState = new SeriesStore()

export function setActiveManga(next: Manga | null)                                                  { seriesState.setActiveManga(next) }
export function setPreviewManga(next: Manga | null)                                                 { seriesState.setPreviewManga(next) }
export function openReaderForChapter(ch: Chapter, manga?: Manga | null)                             { seriesState.openReaderForChapter(ch, manga) }
export function closeReader()                                                                        { seriesState.closeReader() }
export function acknowledgeUpdate(mangaId: string)                                                  { seriesState.acknowledgeUpdate(mangaId) }
export function setBookmark(entry: Omit<BookmarkEntry, 'savedAt'>, aliases?: string[])              { seriesState.setBookmark(entry, aliases) }
export function removeBookmark(mangaId: string | string[])                                          { seriesState.removeBookmark(mangaId) }
export function clearBookmarks()                                                                     { seriesState.clearBookmarks() }
export function getPref<K extends keyof MangaPrefs>(mangaId: string, key: K): MangaPrefs[K]         { return seriesState.getPref(mangaId, key) }
export function setPref<K extends keyof MangaPrefs>(mangaId: string, key: K, v: MangaPrefs[K])      { seriesState.setPref(mangaId, key, v) }
