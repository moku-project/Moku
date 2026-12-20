<script lang="ts">
  import { untrack }      from 'svelte'
  import { t, currentLocale } from '#lib/i18n/index.svelte.ts'
  import { goto }         from '$app/navigation'
  import SeriesHeader     from '#lib/components/series/SeriesHeader.svelte'
  import SeriesActions    from '#lib/components/series/SeriesActions.svelte'
  import ChapterList      from '#lib/components/series/ChapterList.svelte'
  import {
    CheckCircle, Circle, ArrowFatLinesUp, ArrowFatLinesDown,
    ArrowFatLineUp, ArrowFatLineDown, Download, Trash, DownloadSimple, CheckSquare,
    BookmarkSimple, Stack, Check, Star,
    X,
  } from 'phosphor-svelte'

  import type { MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { downloadStore }             from '#lib/state/downloads.svelte.ts'
  import { seriesState, seriesHref, loadSeries, resolveMediaId } from '#lib/state/series.svelte.ts'
  import { readerState } from '#lib/state/mangaReader.svelte.ts'
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { libraryState, loadLibrary, isInLibrary, foldersOf, setInLibrary, setInFolder, createFolder, adoptLegacyKeys } from '#lib/state/library.svelte.ts'
  import { markChaptersRead, setChaptersBookmarked } from '#lib/state/reading.ts'
  import { linksOf }                   from '#lib/state/links.ts'
  import { cache, CACHE_KEYS }         from '#lib/core/cache/queryCache.ts'
  import type { MangaPrefs }           from '#lib/types/settings.ts'
  import { addToast }                  from '#lib/state/notifications.svelte.ts'
  import { hasOverrides, loadMediaAutomation } from '#lib/state/automation.svelte.ts'
  import { errorMessage }              from '#lib/core/runBulk.ts'
  import { openMangaFolder }           from '#lib/core/filesystem.ts'
  import { pickResume, readProgress, filterChapters, type ChapterFilter } from '#lib/core/chapterList.ts'
  import { unitTerms }               from '#lib/core/mediaUnits.ts'
  import { keybindLabel }            from '#lib/core/keybinds/keybindEngine.ts'
  import { NO_RANGE, menuTargets, selectRange, startRange, toggleId } from '#lib/core/selection.ts'
  import { confirmLibraryRemoval }     from '#lib/components/shared/manga/lib/confirmRemoval.ts'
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

  const hasSource = $derived(extensionId !== '_' && sourceEntryId !== '_')

  let mediaId = $state<string | null>(null)
  let manga   = $state<Manga | null>(null)

  const isLocal      = $derived(manga != null && !manga.extensionId)
  const inLibrary    = $derived(manga ? isInLibrary(manga) : false)
  const mangaFolders = $derived(mediaId ? foldersOf(mediaId) : [])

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
  let linkPickerOpen:  boolean      = $state(false)
  let coverPickerOpen: boolean      = $state(false)
  let trackLinks:      TrackLink[]  = $state([])
  let trackerOpen:     boolean      = $state(false)
  let metadataOpen:    boolean      = $state(false)
  let chapterListRef:  ChapterList | undefined = $state(undefined)

  let openAbort:   AbortController | null = null

  const get = <K extends keyof MangaPrefs>(key: K) => mediaId ? seriesState.getPref(mediaId, key) : undefined
  const set = <K extends keyof MangaPrefs>(key: K, value: MangaPrefs[K]) => { if (mediaId) seriesState.setPref(mediaId, key, value) }

  const chapters        = $derived(mediaId ? seriesState.chaptersFor(mediaId) : [])
  const loadingChapters = $derived(mediaId ? seriesState.isLoadingChapters(mediaId) : false)

  const sortedChapters  = $derived(seriesState.activeChapterList)
  // What the list shows. Counts, the continue button and the menu's above and below still go by every chapter.
  const chapterFilter   = $derived((get('chapterFilter') ?? {}) as ChapterFilter)
  const shownChapters   = $derived(filterChapters(sortedChapters, chapterFilter))
  const hasSelection    = $derived(selectedIds.size > 0)

  const availableScanlators = $derived(
    [...new Set(chapters.map(c => c.scanlator).filter((s): s is string => !!s?.trim()))]
      .sort((a, b) => a.localeCompare(b))
  )

  const scanlatorFilter    = $derived((get('scanlatorFilter')    ?? []) as string[])
  const scanlatorBlacklist = $derived((get('scanlatorBlacklist') ?? []) as string[])
  const scanlatorForce     = $derived((get('scanlatorForce')     ?? false) as boolean)

  const progress        = $derived(readProgress(sortedChapters))
  const readCount       = $derived(progress.read)
  const totalCount      = $derived(sortedChapters.length)
  const progressPct     = $derived(progress.total > 0 ? (progress.read / progress.total) * 100 : 0)
  const downloadedCount = $derived(chapters.filter(c => c.downloaded).length)

  const continueChapter = $derived(mediaId ? pickResume(seriesState.readerChapterList, seriesState.resumeFor(mediaId)) : null)

  const hasAnyAutomation = $derived((!!mediaId && hasOverrides(mediaId)) || !!get('preferredScanlator'))

  $effect(() => { if (mediaId) { const id = mediaId; untrack(() => loadMediaAutomation(id)) } })

  const linkedIds = $derived(mediaId ? linksOf(mediaId) : [])

  // Where a shift range starts, and what was selected before it.
  let range = NO_RANGE

  function clearSelection() { selectedIds = new Set(); range = NO_RANGE }

  function toggleSelect(id: string) {
    selectedIds = toggleId(selectedIds, id)
    range = startRange(selectedIds, selectedIds.size ? id : null)
  }

  function selectChapterRange(order: string[], id: string, from: string = id) {
    if (range.anchor == null || !order.includes(range.anchor)) range = startRange(selectedIds, from)
    const next = selectRange(range, order, id)
    if (next) selectedIds = next
  }


  // The route names the source entry; the server's media id is in ?mid= when the link came from Moku.
  async function routeMediaId(): Promise<string | null> {
    if (mid) return mid
    const lib = libraryState.items.find(m => m.sourceEntryId === sourceEntryId && m.extensionId === extensionId)
    if (lib) return lib.id
    return hasSource ? resolveMediaId(`${extensionId}:${sourceEntryId}`) : null
  }

  async function open(force = false): Promise<Manga | null> {
    openAbort?.abort()
    const ctrl = new AbortController()
    openAbort = ctrl
    loadingManga = !manga
    try {
      const id = await routeMediaId()
      if (ctrl.signal.aborted) return null
      if (!id) throw new Error(t('series.detail.unknownError'))
      if (hasSource) adoptLegacyKeys([[`${extensionId}:${sourceEntryId}`, id]])
      mediaId = id
      // Until the library has loaded, membership is unknown, so the title isn't synced from its source.
      const inLibrary = libraryState.items.length ? isInLibrary({ id, inLibrary: false }) : undefined
      const m = await loadSeries({ id, inLibrary, extensionId: hasSource ? extensionId : undefined, sourceEntryId }, force)
      if (ctrl.signal.aborted) return null
      manga = m
      seriesState.activeManga = m
      trackLinks = m.trackLinks ?? []
      void pullTracker(id)
      return m
    } catch (e: any) {
      if (e?.name === 'AbortError') return null
      console.error('series: load failed', e)
      if (!manga) addToast({ kind: 'error', title: t('series.detail.loadFailed'), body: errorMessage(e) })
      return null
    } finally {
      if (!ctrl.signal.aborted) loadingManga = false
    }
  }

  let pulledMediaId: string | null = null
  async function pullTracker(id: string) {
    if (pulledMediaId === id || trackLinks.length === 0) return
    pulledMediaId = id
    try {
      trackLinks = await tsunagu.pullTracker(id)
      await seriesState.loadChapters(id, true)
    } catch (e) {
      console.error('pullTracker', e)
    }
  }

  async function reloadAfterSourceChange() {
    await open(true)
    void loadLibrary(true)
  }

  function titleMerge(id: string) {
    return {
      suggest: () => tsunagu.duplicateTitles(id),
      dismiss: (otherId: string) => tsunagu.dismissDuplicate(id, otherId),
      merge:   async (otherId: string, force: boolean) => {
        await tsunagu.mergeMedia(id, otherId, force)
        addToast({ kind: 'success', title: t('series.sources.merged') })
        await reloadAfterSourceChange()
      },
    }
  }

  function refreshTitle() {
    if (mediaId) cache.clear(CACHE_KEYS.MANGA(mediaId))
    void loadLibrary(true)
  }

  async function openFolderFresh() {
    const fresh = await open(true)
    if (fresh) await openMangaFolder(fresh)
  }

  $effect(() => {
    void extensionId; void sourceEntryId; void mid
    untrack(() => {
      manga = null
      mediaId = null
      seriesState.activeManga = null
      void open()
    })
  })

  let hadChapterOpen = false
  $effect(() => {
    const isOpen = seriesState.activeChapter !== null
    if (hadChapterOpen && !isOpen && mediaId) {
      const id = mediaId
      untrack(() => seriesState.loadChapters(id, true))
    }
    hadChapterOpen = isOpen
  })


  $effect(() => () => { openAbort?.abort() })

  async function toggleLibrary() {
    if (!manga || togglingLibrary) return
    const next = !inLibrary
    if (!next && !confirmLibraryRemoval(mangaFolders)) return
    togglingLibrary = true
    try {
      await setInLibrary(manga.id, next)
      addToast({ kind: 'success', title: next ? t('series.detail.addedToLibrary') : t('series.detail.removedFromLibrary') })
    } catch (e) {
      addToast({ kind: 'error', title: next ? t('series.detail.addFailed') : t('series.detail.removeFailed'), body: errorMessage(e) })
    } finally {
      togglingLibrary = false
    }
  }

  async function enqueue(ch: Chapter, e: MouseEvent) {
    e.stopPropagation()
    if (!mediaId) return
    enqueueing = new Set(enqueueing).add(ch.id)
    const allowed = await downloadStore.enqueue(ch.id, mediaId)
    if (allowed) addToast({ kind: 'download', title: t('series.detail.downloadQueued'), body: ch.name })
    enqueueing.delete(ch.id); enqueueing = new Set(enqueueing)
    seriesState.loadChapters(mediaId, true)
  }

  async function enqueueMultiple(chapterIds: string[]) {
    if (!chapterIds.length || !mediaId) return
    if (!(await downloadStore.enqueueMany(chapterIds, mediaId))) return
    addToast({ kind: 'download', title: t('series.detail.downloadQueued'), body: t('series.detail.chaptersAdded', { count: chapterIds.length }) })
    seriesState.loadChapters(mediaId, true)
  }

  function markRead(chapterId: string, isRead: boolean) {
    return markBulk([chapterId], isRead)
  }

  async function markBulk(ids: string[], isRead: boolean) {
    if (!mediaId) return
    try {
      await markChaptersRead(mediaId, ids, isRead)
    } catch (e) {
      addToast({ kind: 'error', title: t(isRead ? 'series.detail.markReadFailed' : 'series.detail.markUnreadFailed'), body: errorMessage(e) })
    }
  }

  async function deleteChapterDownloads(ids: string[]) {
    if (!mediaId) return
    try {
      await downloadStore.deleteChapters(mediaId, ids)
    } catch (e) {
      addToast({ kind: 'error', title: t('series.detail.deleteFailed', { count: ids.length }), body: errorMessage(e) })
    }
  }

  async function deleteSelected() {
    await deleteChapterDownloads([...selectedIds].filter(id => chapters.find(c => c.id === id)?.downloaded))
    clearSelection()
  }

  async function downloadSelected() {
    await enqueueMultiple([...selectedIds].filter(id => !chapters.find(c => c.id === id)?.downloaded))
    clearSelection()
  }

  async function bookmark(ids: string[], on: boolean) {
    if (!mediaId) return
    try { await setChaptersBookmarked(mediaId, ids, on) }
    catch (e) { addToast({ kind: 'error', title: t('series.detail.bookmarkFailed'), body: errorMessage(e) }) }
  }

  // Bookmarks the selection, or takes the bookmarks off when every selected chapter already has one.
  async function bookmarkSelected() {
    const ids = [...selectedIds]
    const all = ids.every(id => chapters.find(c => c.id === id)?.bookmarked)
    await bookmark(ids, !all)
    clearSelection()
  }

  // The preferred scanlator from automation, then the Prefer order from the scanlator filter.
  const preferScanlators = $derived([...new Set([get('preferredScanlator') as string | undefined, ...scanlatorFilter].filter((s): s is string => !!s))])

  function versionLabel(v: Chapter): string {
    const date = v.uploadDate ? new Date(/^\d+$/.test(v.uploadDate) ? Number(v.uploadDate) * (Number(v.uploadDate) > 1e10 ? 1 : 1000) : v.uploadDate) : null
    // The year only when it isn't this one, so the submenu stays on one line.
    const when = date && !isNaN(date.getTime()) ? date.toLocaleDateString(currentLocale(), { month: 'short', day: 'numeric', ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }) : ''
    return [v.scanlator || t('series.chapterList.noScanlator'), when].filter(Boolean).join(' · ')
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
    const ids = chapters.filter(c => c.downloaded).map(c => c.id)
    if (!ids.length) return
    deletingAll = true
    try { await deleteChapterDownloads(ids) }
    finally { deletingAll = false }
  }

  async function refreshChapters() {
    if (refreshing || isLocal || !mediaId) return
    if (!inLibrary) { addToast({ kind: 'error', title: t('series.detail.addToLibraryFirst'), body: t('series.detail.refreshNotInLibrary') }); return }
    const id = mediaId
    refreshing = true
    try {
      await tsunagu.syncChapters(id)
      await seriesState.loadChapters(id, true)
      addToast({ kind: 'success', title: t('series.detail.chaptersRefreshed'), body: t('series.detail.chaptersAvailable', { count: seriesState.chaptersFor(id).length }) })
    } catch (e) {
      addToast({ kind: 'error', title: t('series.detail.refreshFailed'), body: errorMessage(e) })
    } finally {
      refreshing = false
    }
  }

  function buildCtxItems(ch: Chapter, versions: Chapter[], order: string[]): MenuEntry[] {
    const targets = menuTargets(ch.id, selectedIds, order)
    if (targets.length > 1) return buildBulkCtxItems(targets)
    // Above and below are in the whole list, so a filter doesn't change what they reach.
    const idx = sortedChapters.findIndex(c => c.id === ch.id)
    const above = sortedChapters.slice(0, idx + 1)
    const below = sortedChapters.slice(idx)
    const last  = sortedChapters.length - 1
    const terms  = unitTerms(manga?.contentType)
    const items: MenuEntry[] = [
      { label: t(ch.read ? terms.markNotDone : terms.markDone), icon: ch.read ? Circle : CheckCircle, onClick: () => markRead(ch.id, !ch.read) },
      { label: t(selectedIds.has(ch.id) ? 'series.menu.deselect' : 'series.menu.select'), icon: CheckSquare, shortcut: keybindLabel(' '), onClick: () => toggleSelect(ch.id) },
      { label: t(ch.bookmarked ? 'series.menu.removeBookmark' : 'series.menu.bookmark'), icon: BookmarkSimple, onClick: () => bookmark([ch.id], !ch.bookmarked) },
      { separator: true },
      { label: t(terms.markAboveDone),   icon: ArrowFatLinesUp,   onClick: () => markAboveRead(idx),   disabled: above.filter(c => !c.read).length === 0 },
      { label: t(terms.markAboveNotDone), icon: ArrowFatLineUp,    onClick: () => markAboveUnread(idx), disabled: above.filter(c => c.read).length === 0 },
      { separator: true },
      { label: t(terms.markBelowDone),   icon: ArrowFatLinesDown, onClick: () => markBelowRead(idx),   disabled: idx === last || below.filter(c => !c.read).length === 0 },
      { label: t(terms.markBelowNotDone), icon: ArrowFatLineDown,  onClick: () => markBelowUnread(idx), disabled: idx === last || below.filter(c => c.read).length === 0 },
    ]
    // Copies of this chapter from other scanlators: open any of them, or prefer this one's scanlator from now on.
    if (versions.length > 1) {
      items.push(
        { separator: true },
        { label: t('series.menu.versions', { count: versions.length }), icon: Stack, onClick: () => {}, children: versions.map(v => ({
          label: versionLabel(v), icon: v.id === ch.id ? Check : undefined,
          onClick: () => { if (manga) seriesState.openReaderForChapter(v, manga) },
        })) },
      )
      if (ch.scanlator && preferScanlators[0] !== ch.scanlator) {
        const name = ch.scanlator
        items.push({ label: t('series.menu.preferScanlator', { name }), icon: Star, onClick: () => set('scanlatorFilter', [name, ...scanlatorFilter.filter(s => s !== name)]) })
      }
    }
    if (!isLocal && mediaId) {
      const id = mediaId
      items.push(
        { separator: true },
        { label: ch.downloaded ? t('series.menu.deleteDownload') : t('series.menu.download'), icon: ch.downloaded ? Trash : Download, danger: ch.downloaded, onClick: () => ch.downloaded ? deleteDownloaded(ch.id) : downloadStore.enqueue(ch.id, id) },
        { separator: true },
        { label: t('series.menu.downloadNext5'), icon: DownloadSimple, onClick: () => enqueueMultiple(sortedChapters.slice(idx, idx + 5).filter(c => !c.downloaded).map(c => c.id)) },
        { label: t('series.menu.downloadAllFromHere'),    icon: DownloadSimple, onClick: () => enqueueMultiple(sortedChapters.slice(idx).filter(c => !c.downloaded).map(c => c.id)) },
      )
    }
    return items
  }

  // The selection bar's actions, for the selected chapters.
  function buildBulkCtxItems(ids: string[]): MenuEntry[] {
    const n = ids.length
    const terms = unitTerms(manga?.contentType)
    const picked = ids.map(id => chapters.find(c => c.id === id)).filter((c): c is Chapter => !!c)
    const toDownload = picked.filter(c => !c.downloaded).map(c => c.id)
    const downloaded = picked.filter(c => c.downloaded).map(c => c.id)
    const allMarked = picked.every(c => c.bookmarked)
    const done = (p: Promise<unknown>) => p.then(clearSelection)
    return [
      { label: t(terms.markManyDone, { count: n }), icon: CheckCircle, disabled: picked.every(c => c.read), onClick: () => done(markBulk(ids, true)) },
      { label: t(terms.markManyNotDone, { count: n }), icon: Circle, disabled: !picked.some(c => c.read), onClick: () => done(markBulk(ids, false)) },
      { label: t(allMarked ? 'series.menu.removeBookmarks' : 'series.menu.bookmarkMany', { count: n }), icon: BookmarkSimple, onClick: () => done(bookmark(ids, !allMarked)) },
      // Each counts only the chapters it would change, and is left out when that's none.
      ...(!isLocal && (toDownload.length || downloaded.length) ? [{ separator: true } as MenuEntry] : []),
      ...(!isLocal && toDownload.length ? [{ label: t('series.menu.downloadMany', { count: toDownload.length }), icon: Download, onClick: () => done(enqueueMultiple(toDownload)) } as MenuEntry] : []),
      ...(!isLocal && downloaded.length ? [{ label: t('series.menu.deleteDownloads', { count: downloaded.length }), icon: Trash, danger: true, onClick: () => done(deleteChapterDownloads(downloaded)) } as MenuEntry] : []),
      { separator: true },
      { label: t('series.menu.clearSelection'), icon: X, shortcut: keybindLabel('Escape'), onClick: clearSelection },
    ]
  }

  function enqueueNext(n: number) {
    if (!continueChapter) return
    const idx = sortedChapters.indexOf(continueChapter.chapter)
    if (idx < 0) return
    enqueueMultiple(sortedChapters.slice(idx, idx + n).filter(c => !c.downloaded).map(c => c.id))
  }

  async function toggleFolder(folder: Folder) {
    if (!mediaId) return
    const inFolder = mangaFolders.some(f => f.id === folder.id)
    try {
      await setInFolder(mediaId, folder.id, !inFolder)
    } catch (e) {
      addToast({ kind: 'error', title: t('series.detail.folderFailed'), body: errorMessage(e) })
    }
  }

  async function createNewFolder(name: string) {
    if (!name || !mediaId) return
    try {
      const folder = await createFolder(name)
      await setInFolder(mediaId, folder.id, true)
    } catch (e) {
      addToast({ kind: 'error', title: t('series.detail.folderFailed'), body: errorMessage(e) })
    }
  }
</script>

<div class="root" role="presentation">

  <SeriesHeader
    {isLocal}
    {manga}
    {loadingManga}
    totalCount={progress.total}
    {readCount}
    {progressPct}
    {downloadedCount}
    {deletingAll}
    {continueChapter}
    {hasAnyAutomation}
    {linkedIds}
    {mangaFolders}
    {inLibrary}
    {togglingLibrary}
    trackLinkCount={trackLinks.length}
    onRead={(cc) => { if (manga) seriesState.openReaderForChapter(cc.chapter, manga) }}
    onToggleLibrary={toggleLibrary}
    onDeleteAll={deleteAllDownloads}
    onMigrateOpen={() => migrateOpen = true}
    onSourcesOpen={() => sourcesOpen = true}
    onAutoOpen={() => autoOpen = true}
    onTrackerOpen={() => trackerOpen = true}
    onMetadataOpen={() => metadataOpen = true}
    onLinkPickerOpen={() => linkPickerOpen = true}
    onCoverPickerOpen={() => coverPickerOpen = true}
    onGenreClick={(genre) => goto(`/browse?genre=${encodeURIComponent(genre)}`)}
  />

  <div class="list-wrap">
    <SeriesActions
      {isLocal}
      {chapters}
      {sortedChapters}
      sortMode={settingsState.settings.chapterSortMode}
      sortDir={settingsState.settings.chapterSortDir}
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
      allFolders={libraryState.folders}
      {mangaFolders}
      catsLoading={libraryState.loading}
      {refreshing}
      onViewModeToggle={() => updateSettings({ chapterViewMode: viewMode === 'list' ? 'grid' : 'list' })}
      onDownloadSelected={downloadSelected}
      onDeleteSelected={deleteSelected}
      onMarkSelectedRead={markSelectedRead}
      onBookmarkSelected={bookmarkSelected}
      onClearSelection={clearSelection}
      onEnqueueNext={enqueueNext}
      onEnqueueMultiple={enqueueMultiple}
      onDeleteAll={deleteAllDownloads}
      onRefresh={refreshChapters}
      onToggleFolder={toggleFolder}
      onCreateFolder={createNewFolder}
      onSetScanlatorFilter={(v) => set('scanlatorFilter', v)}
      {chapterFilter}
      unreadFilterLabel={t(unitTerms(manga?.contentType).unreadFilter)}
      onSetChapterFilter={(v) => set('chapterFilter', v)}
      onSetScanlatorBlacklist={(v) => set('scanlatorBlacklist', v)}
      onSetScanlatorForce={(v) => set('scanlatorForce', v)}
      onSortModeChange={(v) => updateSettings({ chapterSortMode: v })}
      onSortDirChange={(v) => updateSettings({ chapterSortDir: v })}
      onOpenFolder={openFolderFresh}
      onJumpToChapter={(id) => chapterListRef?.scrollToChapter(id)}
      mediaId={mediaId ?? ""}
      onOpenBookmark={(ch, page) => { if (!manga) return; readerState.jumpTo = { chapterId: ch.id, page }; seriesState.openReaderForChapter(ch, manga) }}
    />

    <ChapterList
      bind:this={chapterListRef}
      sortedChapters={shownChapters}
      hiddenCount={sortedChapters.length - shownChapters.length}
      onClearFilters={() => set('chapterFilter', {})}
      {viewMode}
      {loadingChapters}
      {selectedIds}
      {enqueueing}
      {isLocal}
      contentType={manga?.contentType}
      {preferScanlators}
      scrollKey={mediaId && seriesState.activeManga?.id === mediaId ? `series:${mediaId}` : null}
      startId={continueChapter?.chapter.id ?? null}
      onOpen={(ch) => { if (manga) seriesState.openReaderForChapter(ch, manga) }}
      onToggleSelect={toggleSelect}
      onSelectRange={selectChapterRange}
      onClearSelection={clearSelection}
      onEnqueue={enqueue}
      onDeleteDownload={deleteDownloaded}
      {buildCtxItems}
    />
  </div>
</div>

{#if autoOpen && manga}
  <AutomationPanel mediaId={manga.id} {manga} onClose={() => autoOpen = false} />
{/if}

{#if trackerOpen && manga}
  <TrackerPanel
    mediaId={manga.id}
    {manga}
    links={trackLinks}
    onChanged={refreshTitle}
    onClose={() => trackerOpen = false}
  />
{/if}


{#if metadataOpen && manga}
  <MetadataMatchPanel
    {manga}
    mediaId={manga.id}
    metadata={(manga.metadata ?? null) as import("#lib/server-adapters/types.ts").MediaMetadata | null}
    onChanged={(m) => { if (manga) manga.metadata = m; refreshTitle() }}
    onClose={() => metadataOpen = false}
  />
{/if}

{#if linkPickerOpen && manga}
  <SeriesLinkPanel {manga} onClose={() => linkPickerOpen = false}
    merge={manga.sources ? titleMerge(manga.id) : undefined} />
{/if}

{#if coverPickerOpen && manga}
  <CoverPickerPanel
    {manga}
    anilistCoverUrl={manga.metadata?.coverUrl ?? null}
    sourceCovers={(manga.sources ?? []).filter(s => !s.active && s.coverUrl).map(s => ({ url: s.coverUrl as string, label: s.extensionName }))}
    onApplied={(url) => { if (manga) manga.thumbnailUrl = url ?? manga.thumbnailUrl; refreshTitle() }}
    onClose={() => coverPickerOpen = false}
  />
{/if}

{#if migrateOpen && manga}
  <MigrateModal
    {manga}
    currentChapters={seriesState.chaptersFor(manga.id)}
    onClose={() => migrateOpen = false}
    onMigrated={(newManga) => { migrateOpen = false; goto(seriesHref(newManga), { replaceState: true, invalidateAll: true }) }}
  />
{/if}

{#if sourcesOpen && manga && manga.sources}
  <SourcesPanel
    mediaId={manga.id}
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
  .root { display: flex; height: 100%; overflow: hidden; animation: screenIn 0.24s cubic-bezier(0.16, 1, 0.3, 1) both; }
  .list-wrap { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
  @keyframes drawerIn { from { opacity: 0; transform: translateX(-12px) } to { opacity: 1; transform: translateX(0) } }
</style>
