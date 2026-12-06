<script lang="ts">
  import { untrack }      from 'svelte'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { goto }         from '$app/navigation'
  import SeriesHeader     from '#lib/components/series/SeriesHeader.svelte'
  import SeriesActions    from '#lib/components/series/SeriesActions.svelte'
  import ChapterList      from '#lib/components/series/ChapterList.svelte'
  import {
    CheckCircle, Circle, ArrowFatLinesUp, ArrowFatLinesDown,
    ArrowFatLineUp, ArrowFatLineDown, Download, Trash, DownloadSimple, CheckSquare,
  } from 'phosphor-svelte'

  type MenuSeparator = { separator: true }
  type MenuItem     = { label: string; icon?: any; onClick: () => void; danger?: boolean; disabled?: boolean; separator?: never; children?: MenuEntry[] }
  type MenuEntry    = MenuItem | MenuSeparator
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { downloadStore }             from '#lib/state/downloads.svelte.ts'
  import { saveScroll, getScroll }     from '#lib/state/app.svelte.ts'
  import { seriesState, openReaderForChapter, acknowledgeUpdate, setBookmark, seriesHref } from '#lib/state/series.svelte.ts'
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { libraryState, loadLibrary } from '#lib/state/library.svelte.ts'
  import { cache, CACHE_KEYS }         from '#lib/core/cache/queryCache.ts'
  import { DEFAULT_MANGA_PREFS }       from '#lib/state/series.svelte.ts'
  import type { MangaPrefs }           from '#lib/types/settings.ts'
  import { addToast }                  from '#lib/state/notifications.svelte.ts'
  import { trackingState }             from '#lib/state/tracking.svelte.ts'
  import { getPref, setPref }          from '#lib/state/series.svelte.ts'
  import { hasOverrides, loadMediaAutomation, readTriggersAutomation } from '#lib/state/automation.svelte.ts'
  import { errorMessage }              from '#lib/core/runBulk.ts'
  import { openMangaFolder }           from '#lib/core/filesystem.ts'
  import type { Manga, Chapter } from '#lib/types/index.ts'
  import type { Folder, TrackLink } from '#lib/server-adapters/types.ts'
  import AutomationPanel  from '#lib/components/series/panels/AutomationPanel.svelte'
  import CoverPickerPanel from '#lib/components/series/panels/CoverPickerPanel.svelte'
  import TrackerPanel     from '#lib/components/series/panels/TrackerPanel.svelte'
  import MetadataMatchPanel from '#lib/components/series/panels/MetadataMatchPanel.svelte'
  import MigrateModal     from '#lib/components/shared/manga/MigrateModal.svelte'
  import SeriesLinkPanel  from '#lib/components/shared/manga/SeriesLinkPanel.svelte'
  import SourcesPanel     from '#lib/components/series/panels/SourcesPanel.svelte'

  interface Props { extensionId: string; sourceEntryId: string; mid?: string }
  let { extensionId, sourceEntryId, mid }: Props = $props()

  const mangaId = $derived(
    extensionId === '_' && mid ? mid : `${extensionId}:${sourceEntryId}`
  )

  let manga = $state<Manga | null>(null)

  const realMediaId = $derived(manga?.mediaId ?? manga?.libraryEntryId ?? '')
  const isLocal = $derived(manga != null && !manga.extensionId)

  const MANGA_TTL_MS  = 5 * 60 * 1000
  const mangaCache: Map<string, { data: Manga; fetchedAt: number }> = new Map()

  let loadingManga:    boolean      = $state(false)
  let enqueueing:      Set<string>  = $state(new Set())
  let togglingLibrary: boolean      = $state(false)
  const viewMode = $derived(settingsState.settings.chapterViewMode ?? 'list')
  let deletingAll:     boolean      = $state(false)
  let refreshing:      boolean      = $state(false)
  let selectedIds:     Set<string>  = $state(new Set())
  let migrateOpen:     boolean      = $state(false)
  let sourcesOpen:     boolean      = $state(false)
  let addSourceOpen:   boolean      = $state(false)
  let autoOpen:        boolean      = $state(false)

  // The title's sources changed (switched, reordered, added, removed or split off): its details and
  // chapter list come from them, so both are reloaded.
  async function reloadAfterSourceChange() {
    mangaCache.delete(mangaId)
    const m = await loadMangaData(mangaId)
    await seriesState.loadChapters(mangaId, { force: true, mediaId: m?.mediaId ?? m?.libraryEntryId ?? null })
    loadLibrary(true)
  }
  // Merging titles on the server, for the merge dialog: the server's duplicate suggestions, dismissing
  // one, and the merge itself, which the server refuses for titles matched to different works unless forced.
  function titleMerge(mediaId: string) {
    return {
      suggest: () => tsunagu.duplicateTitles(mediaId),
      dismiss: (otherId: string) => tsunagu.dismissDuplicate(mediaId, otherId),
      merge:   async (otherId: string, force: boolean) => {
        await tsunagu.mergeMedia(mediaId, otherId, force)
        addToast({ kind: 'success', title: t('series.sources.merged') })
        await reloadAfterSourceChange()
      },
    }
  }
  let linkPickerOpen:  boolean      = $state(false)
  let coverPickerOpen: boolean      = $state(false)
  let allMangaForLink: Manga[]      = $state([])
  let loadingLinkList: boolean      = $state(false)
  let mangaFolders:    Folder[]     = $state([])
  let allFolders:      Folder[]     = $state([])
  let catsLoading:     boolean      = $state(false)
  let trackLinks:      TrackLink[]  = $state([])
  let trackerOpen:     boolean      = $state(false)
  let metadataOpen:    boolean      = $state(false)
  let chapterListEl:   HTMLDivElement | null = $state(null)
  let chapterListRef:  ChapterList | undefined = $state(undefined)

  let mangaAbort:  AbortController | null = null
  let prevMangaId: string | null = null

  const get = <K extends keyof MangaPrefs>(key: K) => getPref(mangaId, key)
  const set = <K extends keyof MangaPrefs>(key: K, value: MangaPrefs[K]) => setPref(mangaId, key, value)

  const chapters        = $derived(seriesState.chaptersFor(mangaId))
  const loadingChapters = $derived(seriesState.isLoadingChapters(mangaId))

  const sortedChapters  = $derived(seriesState.activeChapterList)
  const hasSelection    = $derived(selectedIds.size > 0)

  const availableScanlators = $derived(
    [...new Set(chapters.map(c => c.scanlator).filter((s): s is string => !!s?.trim()))]
      .sort((a, b) => a.localeCompare(b))
  )

  const scanlatorFilter    = $derived(get('scanlatorFilter')    as string[])
  const scanlatorBlacklist = $derived(get('scanlatorBlacklist') as string[])
  const scanlatorForce     = $derived(get('scanlatorForce')     as boolean)

  const readCount       = $derived(sortedChapters.filter(c => c.read).length)
  const totalCount      = $derived(sortedChapters.length)
  const progressPct     = $derived(totalCount > 0 ? (readCount / totalCount) * 100 : 0)
  const downloadedCount = $derived(chapters.filter(c => c.downloaded).length)

  const continueChapter = $derived((() => {
    const asc = seriesState.readerChapterList
    if (!asc.length) return null
    const anyRead  = asc.some(c => c.read)
    const bookmark = seriesState.findBookmark([mangaId, realMediaId].filter(Boolean))
    const bookmarkedCh = bookmark ? asc.find(c => c.id === bookmark.chapterId) : null
    if (bookmarkedCh && !bookmarkedCh.read)
      return { chapter: bookmarkedCh, type: (anyRead ? 'continue' : 'start') as 'continue' | 'start', resumePage: bookmark!.pageNumber }
    const inProgress  = asc.find(c => !c.read && (c.lastPageRead ?? 0) > 0)
    const firstUnread = asc.find(c => !c.read)
    const target      = inProgress ?? firstUnread
    if (target) return { chapter: target, type: (anyRead ? 'continue' : 'start') as 'continue' | 'start', resumePage: null }
    return { chapter: asc[0], type: 'reread' as const, resumePage: null }
  })())

  const hasAnyAutomation = $derived(
    (!!realMediaId && hasOverrides(realMediaId)) ||
    !!(get('preferredScanlator') as string)
  )

  $effect(() => { if (realMediaId) untrack(() => loadMediaAutomation(realMediaId)) })

  const linkedIds = $derived(seriesState.settings.mangaLinks?.[mangaId] ?? [])

  function clearSelection() { selectedIds = new Set() }

  function toggleSelect(id: string, e: MouseEvent | KeyboardEvent) {
    e.stopPropagation()
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id); else next.add(id)
    selectedIds = next
  }

  async function loadFolders(id: string) {
    catsLoading = true
    try {
      const [all, entry] = await Promise.all([tsunagu.folders(), tsunagu.libraryEntry(id)])
      allFolders   = all
      mangaFolders = entry?.folders ?? []
      trackLinks   = entry?.trackLinks ?? []
    } catch (e) {
      console.error(e)
    } finally {
      catsLoading = false
    }
    maybePullTracker(id)
  }

  let pulledMediaId: string | null = null
  async function maybePullTracker(id: string) {
    if (!id || pulledMediaId === id || trackLinks.length === 0) return
    pulledMediaId = id
    try {
      trackLinks = await tsunagu.pullTracker(id)
      await seriesState.loadChapters(mangaId, { force: true, mediaId: id })
    } catch (e) {
      console.error('pullTracker', e)
    }
  }

  async function checkAndMarkCompleted(_id: string, _chaps: Chapter[]) {}

  function mapEntryToManga(entry: Awaited<ReturnType<typeof tsunagu.libraryEntry>>, key: string): Manga | null {
    if (!entry) return null
    return {
      id: key,
      title: entry.title,
      thumbnailUrl: entry.thumbnailUrl ?? '',
      hasCoverOverride: entry.hasCoverOverride,
      downloadFolderPath: entry.downloadFolderPath,
      inLibrary: entry.inLibrary ?? false,
      contentType: entry.contentType,
      description: entry.description,
      status: entry.status,
      author: entry.author,
      artist: entry.artist,
      genre: entry.genres,
      tags: entry.tags,
      unreadCount: entry.unreadCount,
      downloadCount: entry.downloadCount,
      extensionId:    entry.extensionId ?? entry.source?.id,
      sourceName:     entry.sourceName ?? entry.extensionName ?? null,
      source:         entry.source
        ? { id: entry.source.id, name: entry.source.name, displayName: entry.source.displayName, isNsfw: entry.source.isNsfw, iconUrl: entry.source.iconUrl }
        : null,
      sourceEntryId:  entry.externalId,
      mediaId:        entry.id,
      libraryEntryId: entry.inLibrary ? entry.id : null,
      metadata:       entry.metadata ?? null,
      sources:        entry.sources,
      names:          entry.names,
    }
  }

  function knownMediaId(): string | null {
    if (mid && /^\d+$/.test(mid)) return mid
    const lib = libraryState.items.find(m =>
      m.sourceEntryId === sourceEntryId &&
      String(m.extensionId ?? '') === String(extensionId))
    return lib?.mediaId ?? lib?.libraryEntryId ?? null
  }

  async function resolveViaSource(signal: AbortSignal): Promise<string | null> {
    const info = await tsunagu.mangaInfo(extensionId, sourceEntryId, false)
    return signal.aborted ? null : (info?.id ?? null)
  }

  async function resolveOpenId(signal: AbortSignal): Promise<string | null> {
    return knownMediaId() ?? await resolveViaSource(signal)
  }

  function loadMangaData(id: string): Promise<Manga | null> {
    mangaAbort?.abort()
    const ctrl = new AbortController()
    mangaAbort = ctrl

    const cached = mangaCache.get(id)
    if (cached) {
      manga = cached.data
      loadingManga = false
      seriesState.setActiveManga(cached.data)
      if (Date.now() - cached.fetchedAt < MANGA_TTL_MS) return Promise.resolve(cached.data)
    } else {
      manga = null
      seriesState.setActiveManga(null)
      loadingManga = true
    }

    return (async () => {
      try {
        let realId = cached?.data.mediaId ?? cached?.data.libraryEntryId ?? await resolveOpenId(ctrl.signal)
        if (ctrl.signal.aborted) return cached?.data ?? null
        if (!realId) throw new Error('Could not resolve a media id for this entry')

        let entry = await tsunagu.libraryEntry(realId)
        if (ctrl.signal.aborted) return cached?.data ?? null
        if (!entry) {
          realId = await resolveViaSource(ctrl.signal)
          if (ctrl.signal.aborted) return cached?.data ?? null
          entry = realId ? await tsunagu.libraryEntry(realId) : null
        }
        if (!entry) throw new Error(`Media ${realId} not found`)

        const m = mapEntryToManga(entry, id)
        if (!m) return cached?.data ?? null
        mangaCache.set(id, { data: m, fetchedAt: Date.now() })
        manga = m
        seriesState.setActiveManga(m)
        seriesState.ingestEntry(id, entry)
        return m
      } catch (e: any) {
        if (e?.name === 'AbortError') return cached?.data ?? null
        console.error(`loadMangaData: failed to load ${id}`, e)
        if (!cached) addToast({ kind: 'error', title: t('series.detail.loadFailed'), body: e?.message ?? t('series.detail.unknownError') })
        return cached?.data ?? null
      } finally {
        if (!ctrl.signal.aborted) loadingManga = false
      }
    })()
  }

  async function openFolderFresh() {
    if (!manga) return
    mangaCache.delete(mangaId)
    const fresh = await loadMangaData(mangaId)
    if (fresh) await openMangaFolder(fresh)
  }

  $effect(() => {
    const id             = mangaId
    const extId          = extensionId
    const srcId          = sourceEntryId
    const shouldAutoLink = seriesState.settings.autoLinkOnOpen
    untrack(() => {
      acknowledgeUpdate(id)
      loadMangaData(id).then(m => {
        seriesState.loadChapters(id, {
          mediaId: m?.mediaId ?? m?.libraryEntryId ?? null,
        }).then(() => {
          checkAndMarkCompleted(id, seriesState.chaptersFor(id))
        })
        if (m?.libraryEntryId) loadFolders(m.libraryEntryId)
      })
      if (shouldAutoLink) {
        console.warn('autoLinkOnOpen: not wired to tsunagu yet, skipping')
      }
    })
  })

  let hadChapterOpen = false
  $effect(() => {
    const isOpen = seriesState.activeChapter !== null
    if (hadChapterOpen && !isOpen) {
      untrack(() => seriesState.loadChapters(mangaId, { force: true, mediaId: realMediaId }))
    }
    hadChapterOpen = isOpen
  })

  $effect(() => {
    const id = mangaId
    if (id === prevMangaId) return
    if (chapterListEl && prevMangaId !== null) saveScroll(`series:${prevMangaId}`, chapterListEl.scrollTop)
    prevMangaId = id
    if (chapterListEl) chapterListEl.scrollTo({ top: getScroll(`series:${id}`) })
  })

  $effect(() => () => { mangaAbort?.abort() })

  async function toggleLibrary() {
    if (!manga || !realMediaId || togglingLibrary) return
    const next = !manga.inLibrary
    if (!next && mangaFolders.length && !confirm(
      mangaFolders.length === 1
        ? t('series.detail.confirmRemoveInFolder', { folder: mangaFolders[0].name })
        : t('series.detail.confirmRemoveInFolders', { count: mangaFolders.length })
    )) return
    togglingLibrary = true
    try {
      await tsunagu.setInLibrary(realMediaId, next)
      manga.inLibrary = next
      if (next) {
        manga.libraryEntryId = realMediaId
        loadFolders(realMediaId)
      } else {
        manga.libraryEntryId = null
        mangaFolders = []
      }
      mangaCache.delete(mangaId)
      cache.clear(CACHE_KEYS.MANGA(mangaId))
      cache.clear(CACHE_KEYS.MANGA(realMediaId))
      await loadLibrary(true)
      addToast({ kind: 'success', title: next ? t('series.detail.addedToLibrary') : t('series.detail.removedFromLibrary') })
    } catch (e) {
      addToast({ kind: 'error', title: next ? t('series.detail.addFailed') : t('series.detail.removeFailed'), body: String(e) })
    } finally {
      togglingLibrary = false
    }
  }

  async function enqueue(ch: Chapter, e: MouseEvent) {
    e.stopPropagation()
    enqueueing = new Set(enqueueing).add(ch.id)
    const allowed = await downloadStore.enqueue(ch.id, realMediaId)
    if (allowed) addToast({ kind: 'download', title: t('series.detail.downloadQueued'), body: ch.name })
    enqueueing.delete(ch.id); enqueueing = new Set(enqueueing)
    seriesState.loadChapters(mangaId, { force: true, mediaId: realMediaId })
  }

  async function enqueueMultiple(chapterIds: string[]) {
    if (!chapterIds.length) return
    if (!(await downloadStore.enqueueMany(chapterIds, realMediaId))) return
    addToast({ kind: 'download', title: t('series.detail.downloadQueued'), body: t('series.detail.chaptersAdded', { count: chapterIds.length }) })
    seriesState.loadChapters(mangaId, { force: true, mediaId: realMediaId })
  }

  async function pushTrackerProgress() {
    if (trackLinks.length === 0) return
    const chaps   = seriesState.chaptersFor(mangaId)
    const highest = chaps.reduce((m, c) => (c.read && c.chapterNumber > m ? c.chapterNumber : m), 0)
    if (highest <= 0) return

    const updated = await Promise.all(
      trackLinks.map(async (l) => {
        if (highest <= l.lastChapterRead) return l
        try { return await tsunagu.updateTrack(l.id, { lastChapterRead: highest }) }
        catch { return l }
      }),
    )
    trackLinks = updated
    trackingState.loadAll(true).catch(() => {})
  }

  function markRead(chapterId: string, isRead: boolean) {
    return markBulk([chapterId], isRead)
  }

  // Delete-after-read, download-ahead and max-kept rules run on the server
  // (see automation.svelte.ts), so marking read only records it, then pushes
  // tracker progress and refetches download state once the server has acted.
  async function markBulk(ids: string[], isRead: boolean) {
    if (!ids.length) return
    const mediaId = realMediaId
    if (!mediaId) { console.warn('markBulk: no media id'); return }
    try {
      await tsunagu.markChaptersRead(mediaId, ids, isRead)
    } catch (e) {
      addToast({ kind: 'error', title: t(isRead ? 'series.detail.markReadFailed' : 'series.detail.markUnreadFailed'), body: errorMessage(e) })
      return
    }
    const key = mangaId
    const idSet = new Set(ids)
    seriesState.patchChapters(key, chaps => chaps.map(c => idSet.has(c.id) ? { ...c, read: isRead } : c))
    checkAndMarkCompleted(key, seriesState.chaptersFor(key))
    if (!isRead) return
    pushTrackerProgress().catch(console.error)
    if (readTriggersAutomation(mediaId)) {
      setTimeout(() => {
        seriesState.loadChapters(key, { force: true, mediaId }).catch(console.error)
        loadLibrary(true).catch(console.error)
      }, 1500)
    }
  }

  async function deleteChapterDownloads(ids: string[]): Promise<boolean> {
    if (!ids.length) return true
    const mediaId = realMediaId
    const key = mangaId
    try {
      await tsunagu.deleteDownloads(mediaId, ids)
    } catch (e) {
      addToast({ kind: 'error', title: t('series.detail.deleteFailed', { count: ids.length }), body: errorMessage(e) })
      // Some may have gone before the failure; the server's chapter list says which.
      seriesState.loadChapters(key, { force: true, mediaId }).catch(console.error)
      loadLibrary(true).catch(console.error)
      return false
    }
    seriesState.markChaptersDeleted(key, ids)
    libraryState.patchDownloadCount(mediaId, -ids.length)
    return true
  }

  async function deleteSelected() {
    const ids = [...selectedIds].filter(id => seriesState.chaptersFor(mangaId).find(c => c.id === id)?.downloaded)
    await deleteChapterDownloads(ids)
    clearSelection()
  }

  async function downloadSelected() {
    await enqueueMultiple([...selectedIds].filter(id => !seriesState.chaptersFor(mangaId).find(c => c.id === id)?.downloaded))
    clearSelection()
  }

  async function markSelectedRead(isRead: boolean) {
    await markBulk([...selectedIds], isRead)
    clearSelection()
  }

  const markAboveRead   = (i: number) => markBulk(sortedChapters.slice(0, i + 1).filter(c => !c.read).map(c => c.id), true)
  const markBelowRead   = (i: number) => markBulk(sortedChapters.slice(i).filter(c => !c.read).map(c => c.id), true)
  const markAboveUnread = (i: number) => markBulk(sortedChapters.slice(0, i + 1).filter(c => c.read).map(c => c.id), false)
  const markBelowUnread = (i: number) => markBulk(sortedChapters.slice(i).filter(c => c.read).map(c => c.id), false)

  async function deleteDownloaded(chapterId: string) {
    await deleteChapterDownloads([chapterId])
  }

  async function deleteAllDownloads() {
    const ids = seriesState.chaptersFor(mangaId).filter(c => c.downloaded).map(c => c.id)
    if (!ids.length) return
    deletingAll = true
    try { await deleteChapterDownloads(ids) }
    finally { deletingAll = false }
  }

  async function refreshChapters() {
    if (refreshing || isLocal) return
    if (!manga?.libraryEntryId) { addToast({ kind: 'error', title: t('series.detail.addToLibraryFirst'), body: t('series.detail.refreshNotInLibrary') }); return }
    refreshing = true
    seriesState.invalidateChapters(mangaId)
    tsunagu.syncChapters(manga.libraryEntryId)
      .then(() => seriesState.loadChapters(mangaId, { force: true, mediaId: realMediaId }))
      .then(() => {
        const count = seriesState.chaptersFor(mangaId).length
        addToast({ kind: 'success', title: t('series.detail.chaptersRefreshed'), body: t('series.detail.chaptersAvailable', { count }) })
      })
      .catch(e => addToast({ kind: 'error', title: t('series.detail.refreshFailed'), body: e?.message }))
      .finally(() => { refreshing = false })
  }

  function buildCtxItems(ch: Chapter, idx: number): MenuEntry[] {
    const above = sortedChapters.slice(0, idx + 1)
    const below = sortedChapters.slice(idx)
    const last  = sortedChapters.length - 1
    const anime  = manga?.contentType === 'ANIME'
    const items: MenuEntry[] = [
      { label: ch.read ? t(anime ? 'series.menu.markUnwatched' : 'series.menu.markUnread') : t(anime ? 'series.menu.markWatched' : 'series.menu.markRead'), icon: ch.read ? Circle : CheckCircle, onClick: () => markRead(ch.id, !ch.read) },
      { label: t('series.menu.select'), icon: CheckSquare, onClick: () => { const next = new Set(selectedIds); next.add(ch.id); selectedIds = next } },
      { separator: true },
      { label: t(anime ? 'series.menu.markAboveWatched' : 'series.menu.markAboveRead'),   icon: ArrowFatLinesUp,   onClick: () => markAboveRead(idx),   disabled: above.filter(c => !c.read).length === 0 },
      { label: t(anime ? 'series.menu.markAboveUnwatched' : 'series.menu.markAboveUnread'), icon: ArrowFatLineUp,    onClick: () => markAboveUnread(idx), disabled: above.filter(c => c.read).length === 0 },
      { separator: true },
      { label: t(anime ? 'series.menu.markBelowWatched' : 'series.menu.markBelowRead'),   icon: ArrowFatLinesDown, onClick: () => markBelowRead(idx),   disabled: idx === last || below.filter(c => !c.read).length === 0 },
      { label: t(anime ? 'series.menu.markBelowUnwatched' : 'series.menu.markBelowUnread'), icon: ArrowFatLineDown,  onClick: () => markBelowUnread(idx), disabled: idx === last || below.filter(c => c.read).length === 0 },
    ]
    if (!isLocal) {
      items.push(
        { separator: true },
        { label: ch.downloaded ? t('series.menu.deleteDownload') : t('series.menu.download'), icon: ch.downloaded ? Trash : Download, danger: ch.downloaded, onClick: () => ch.downloaded ? deleteDownloaded(ch.id) : downloadStore.enqueue(ch.id, realMediaId) },
        { separator: true },
        { label: t('series.menu.downloadNext5'), icon: DownloadSimple, onClick: () => enqueueMultiple(sortedChapters.slice(idx, idx + 5).filter(c => !c.downloaded).map(c => c.id)) },
        { label: t('series.menu.downloadAllFromHere'),    icon: DownloadSimple, onClick: () => enqueueMultiple(sortedChapters.slice(idx).filter(c => !c.downloaded).map(c => c.id)) },
      )
    }
    return items
  }

  function enqueueNext(n: number) {
    if (!continueChapter) return
    const idx = sortedChapters.indexOf(continueChapter.chapter)
    if (idx < 0) return
    enqueueMultiple(sortedChapters.slice(idx, idx + n).filter(c => !c.downloaded).map(c => c.id))
  }

  function openReaderWithAhead(ch: Chapter, inProgress: boolean) {
    if (inProgress && ch.lastPageRead && ch.lastPageRead > 1) {
      setBookmark({
        mangaId,
        mangaTitle:   manga!.title,
        thumbnailUrl: manga!.thumbnailUrl,
        chapterId:    ch.id,
        chapterName:  ch.name,
        pageNumber:   ch.lastPageRead,
      }, [realMediaId].filter(Boolean))
    }
    openReaderForChapter(ch, manga)
  }

  interface ContinueChapter { chapter: Chapter; type: 'start' | 'continue' | 'reread'; resumePage: number | null }
  function handleContinue(cc: ContinueChapter) {
    openReaderForChapter(cc.chapter, manga)
  }

  async function ensureMangaList() {
    if (allMangaForLink.length) return
    loadingLinkList = true
    try {
      if (!libraryState.items.length) await loadLibrary()
      allMangaForLink = libraryState.items
    } finally {
      loadingLinkList = false
    }
  }

  async function openLinkPicker() {
    linkPickerOpen = true
    ensureMangaList()
  }

  async function openCoverPicker() {
    coverPickerOpen = true
    ensureMangaList()
  }

  async function toggleFolder(folder: Folder) {
    if (!manga?.libraryEntryId) { addToast({ kind: 'error', title: t('series.detail.addToLibraryFirst'), body: t('series.detail.foldersNeedLibrary') }); return }
    const inFolder = mangaFolders.some(f => f.id === folder.id)
    try {
      if (inFolder) await tsunagu.removeEntryFromFolder(manga.libraryEntryId, folder.id)
      else          await tsunagu.addEntryToFolder(manga.libraryEntryId, folder.id)
      mangaFolders = inFolder ? mangaFolders.filter(f => f.id !== folder.id) : [...mangaFolders, folder]
      cache.clear(CACHE_KEYS.MANGA(mangaId))
      cache.clear(CACHE_KEYS.MANGA(manga.libraryEntryId))
      void loadLibrary(true)
    } catch (e) { console.error(e) }
  }

  async function createNewFolder(name: string) {
    if (!name) return
    if (!manga?.libraryEntryId) { addToast({ kind: 'error', title: t('series.detail.addToLibraryFirst'), body: t('series.detail.foldersNeedLibrary') }); return }
    try {
      const folder = await tsunagu.createFolder(name)
      await tsunagu.addEntryToFolder(manga.libraryEntryId, folder.id)
      allFolders   = [...allFolders, folder]
      mangaFolders = [...mangaFolders, folder]
      cache.clear(CACHE_KEYS.MANGA(mangaId))
      cache.clear(CACHE_KEYS.MANGA(manga.libraryEntryId))
      void loadLibrary(true)
    } catch (e) { console.error(e) }
  }
</script>

<div class="root" role="presentation">

  <SeriesHeader
    {isLocal}
    {manga}
    {loadingManga}
    {totalCount}
    {readCount}
    {progressPct}
    {downloadedCount}
    {deletingAll}
    {continueChapter}
    {hasAnyAutomation}
    {linkedIds}
    {allMangaForLink}
    {loadingLinkList}
    {mangaFolders}
    {togglingLibrary}
    trackLinkCount={trackLinks.length}
    onRead={(ch) => handleContinue(ch)}
    onToggleLibrary={toggleLibrary}
    onDeleteAll={deleteAllDownloads}
    onMigrateOpen={() => migrateOpen = true}
    onSourcesOpen={() => sourcesOpen = true}
    onAutoOpen={() => autoOpen = true}
    onTrackerOpen={() => trackerOpen = true}
    onMetadataOpen={() => metadataOpen = true}
    onLinkPickerOpen={openLinkPicker}
    onCoverPickerOpen={openCoverPicker}
    onGenreClick={(genre) => goto(`/browse?genre=${encodeURIComponent(genre)}`)}
  />

  <div class="list-wrap" bind:this={chapterListEl}>
    <SeriesActions
      {isLocal}
      {chapters}
      {sortedChapters}
      sortMode={seriesState.settings.chapterSortMode}
      sortDir={seriesState.settings.chapterSortDir}
      {viewMode}
      {downloadedCount}
      {totalCount}
      {deletingAll}
      {hasSelection}
      selectedCount={selectedIds.size}
      {continueChapter}
      {availableScanlators}
      {scanlatorFilter}
      {scanlatorBlacklist}
      {scanlatorForce}
      {allFolders}
      {mangaFolders}
      {catsLoading}
      {refreshing}
      onViewModeToggle={() => updateSettings({ chapterViewMode: viewMode === 'list' ? 'grid' : 'list' })}
      onDownloadSelected={downloadSelected}
      onDeleteSelected={deleteSelected}
      onMarkSelectedRead={markSelectedRead}
      onClearSelection={clearSelection}
      onEnqueueNext={enqueueNext}
      onEnqueueMultiple={enqueueMultiple}
      onDeleteAll={deleteAllDownloads}
      onRefresh={refreshChapters}
      onToggleFolder={toggleFolder}
      onCreateFolder={createNewFolder}
      onSetScanlatorFilter={(v) => set('scanlatorFilter', v)}
      onSetScanlatorBlacklist={(v) => set('scanlatorBlacklist', v)}
      onSetScanlatorForce={(v) => set('scanlatorForce', v)}
      onSortModeChange={(v) => updateSettings({ chapterSortMode: v })}
      onSortDirChange={(v) => updateSettings({ chapterSortDir: v })}
      onOpenFolder={openFolderFresh}
      onJumpToChapter={(id) => chapterListRef?.scrollToChapter(id)}
    />

    <ChapterList
      bind:this={chapterListRef}
      {sortedChapters}
      {viewMode}
      {loadingChapters}
      {selectedIds}
      {enqueueing}
      {isLocal}
      onOpen={openReaderWithAhead}
      onToggleSelect={toggleSelect}
      onEnqueue={enqueue}
      onDeleteDownload={deleteDownloaded}
      {buildCtxItems}
    />
  </div>
</div>

{#if autoOpen && manga}
  <AutomationPanel mangaId={manga.id} mediaId={realMediaId} {manga} onClose={() => autoOpen = false} />
{/if}

{#if trackerOpen && manga && realMediaId}
  <TrackerPanel
    mediaId={realMediaId}
    {manga}
    links={trackLinks}
    onChanged={() => { if (realMediaId) loadFolders(realMediaId) }}
    onClose={() => trackerOpen = false}
  />
{/if}


{#if metadataOpen && manga && realMediaId}
  <MetadataMatchPanel
    {manga}
    mediaId={realMediaId}
    metadata={(manga.metadata ?? null) as import("#lib/server-adapters/types.ts").MediaMetadata | null}
    onChanged={(m) => { if (manga) manga.metadata = m; mangaCache.delete(mangaId) }}
    onClose={() => metadataOpen = false}
  />
{/if}

{#if linkPickerOpen && manga}
  <div class="modal-overlay" role="presentation" onclick={() => linkPickerOpen = false}>
    <div class="modal-dialog" role="presentation" onclick={(e) => e.stopPropagation()}>
      <SeriesLinkPanel {manga} allManga={allMangaForLink} onClose={() => linkPickerOpen = false}
        merge={manga.sources && realMediaId ? titleMerge(realMediaId) : undefined} />
    </div>
  </div>
{/if}

{#if coverPickerOpen && manga}
  <div class="modal-overlay" role="presentation" onclick={() => coverPickerOpen = false}>
    <div class="modal-dialog" role="presentation" onclick={(e) => e.stopPropagation()}>
      <CoverPickerPanel
        {manga}
        mediaId={realMediaId}
        allManga={allMangaForLink}
        anilistCoverUrl={manga.metadata?.coverUrl ?? null}
        sourceCovers={(manga.sources ?? []).filter(s => !s.active && s.coverUrl).map(s => ({ url: s.coverUrl as string, label: s.extensionName }))}
        onApplied={(url) => { if (manga) manga.thumbnailUrl = url ?? manga.thumbnailUrl; mangaCache.delete(mangaId); loadLibrary(true) }}
        onClose={() => coverPickerOpen = false}
      />
    </div>
  </div>
{/if}

{#if migrateOpen && manga}
  <MigrateModal
    {manga}
    currentChapters={seriesState.chaptersFor(manga.id)}
    onClose={() => migrateOpen = false}
    onMigrated={(newManga) => { migrateOpen = false; goto(seriesHref(newManga), { replace: true, refreshAll: true }) }}
  />
{/if}

{#if sourcesOpen && manga && manga.sources && realMediaId}
  <SourcesPanel
    mediaId={realMediaId}
    title={manga.title}
    sources={manga.sources}
    onChanged={reloadAfterSourceChange}
    onAddSource={() => addSourceOpen = true}
    onSplit={() => addToast({ kind: 'success', title: t('series.sources.splitDone'), body: t('series.sources.splitDoneBody') })}
    onClose={() => sourcesOpen = false}
  />
{/if}

{#if addSourceOpen && manga}
  <MigrateModal
    {manga}
    mode="add"
    currentChapters={seriesState.chaptersFor(manga.id)}
    onClose={() => addSourceOpen = false}
    onMigrated={() => { addSourceOpen = false; void reloadAfterSourceChange() }}
  />
{/if}

<style>
  .root { display: flex; height: 100%; overflow: hidden; animation: fadeIn 0.14s ease both; }
  .list-wrap { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
  @keyframes fadeIn   { from { opacity: 0 }                               to { opacity: 1 } }
  @keyframes drawerIn { from { opacity: 0; transform: translateX(-12px) } to { opacity: 1; transform: translateX(0) } }
  .modal-overlay { position: fixed; inset: 0; z-index: var(--z-settings); display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.5); animation: fadeIn 0.12s ease both; }
  .modal-dialog { width: 480px; max-width: 90vw; max-height: 80vh; background: var(--bg-surface); border: 1px solid var(--border-base); border-radius: var(--radius-lg); box-shadow: 0 8px 48px rgba(0,0,0,0.5); display: flex; flex-direction: column; animation: modalIn 0.18s cubic-bezier(0.16,1,0.3,1) both; }
  @keyframes modalIn { from { opacity: 0; transform: scale(0.96) translateY(8px) } to { opacity: 1; transform: scale(1) translateY(0) } }
</style>
