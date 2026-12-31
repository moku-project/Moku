<script lang="ts">
  import { untrack }      from 'svelte'
  import { errorToast } from '#lib/state/notifications.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { errorMessage } from '#lib/core/util.ts'
  import EmptyState from '#lib/components/shared/ui/EmptyState.svelte'
  import { goto }         from '$app/navigation'
  import SeriesHeader     from '#lib/components/series/SeriesHeader.svelte'
  import SeriesActions    from '#lib/components/series/SeriesActions.svelte'
  import ChapterList      from '#lib/components/series/ChapterList.svelte'
  import SeasonGrid       from '#lib/components/series/SeasonGrid.svelte'
  import { toBrowseManga } from '#lib/core/browse.ts'
  import type { MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'
  import { chapterMenu, selectionMenu, type ChapterMenuActions } from '#lib/components/series/chapterMenu.ts'

  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { downloadStore }             from '#lib/state/downloads.svelte.ts'
  import { seriesState, seriesHref, loadSeries, resolveMediaId } from '#lib/state/series.svelte.ts'
  import { readerState } from '#lib/state/mangaReader.svelte.ts'
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { libraryState, loadLibrary, isInLibrary, foldersOf, setInFolder, createFolder, adoptLegacyKeys } from '#lib/state/library.svelte.ts'
  import { markChaptersRead, setChaptersBookmarked } from '#lib/state/reading.ts'
  import { linksOf }                   from '#lib/state/links.ts'
  import type { MangaPrefs }           from '#lib/types/settings.ts'
  import { addToast }                  from '#lib/state/notifications.svelte.ts'
  import { hasOverrides, loadMediaAutomation } from '#lib/state/automation.svelte.ts'
  import { openMangaFolder }           from '#lib/core/filesystem.ts'
  import { pickResume, readProgress, filterChapters } from '#lib/core/chapterList.ts'
  import { KeyRange, idsBetween }      from '#lib/core/selection.ts'
  import { toggleInLibrary }           from '#lib/components/shared/manga/lib/libraryAsk.ts'
  import type { Manga, Chapter } from '#lib/types/index.ts'
  import type { Folder, TrackLink } from '#lib/server-adapters/types.ts'
  import AutomationPanel  from '#lib/components/series/panels/AutomationPanel.svelte'
  import MetadataPanel    from '#lib/components/series/panels/MetadataPanel.svelte'
  import TrackerPanel     from '#lib/components/series/panels/TrackerPanel.svelte'
  import MigrateModal     from '#lib/components/shared/manga/MigrateModal.svelte'
  import SeriesLinkPanel  from '#lib/components/shared/manga/SeriesLinkPanel.svelte'
  import SourcesPanel     from '#lib/components/series/panels/SourcesPanel.svelte'

  interface Props { extensionId: string; sourceEntryId: string; mid?: string }
  let { extensionId, sourceEntryId, mid }: Props = $props()

  const hasSource = $derived(extensionId !== '_' && sourceEntryId !== '_')

  let mediaId = $state<string | null>(null)
  let manga   = $state<Manga | null>(null)
  let loadError = $state<string | null>(null)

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
  let selectAnchor:    string | null = null
  let migrateOpen:     boolean      = $state(false)
  let sourcesOpen:     boolean      = $state(false)
  let addSourceOpen:   boolean      = $state(false)
  let autoOpen:        boolean      = $state(false)
  let linkPickerOpen:  boolean      = $state(false)
  let trackLinks:      TrackLink[]  = $state([])
  let trackerOpen:     boolean      = $state(false)
  let metadataOpen:    boolean      = $state(false)
  let chapterListRef:  ChapterList | undefined = $state(undefined)

  let openAbort:   AbortController | null = null

  const get = <K extends keyof MangaPrefs>(key: K) => mediaId ? seriesState.getPref(mediaId, key) : undefined
  const set = <K extends keyof MangaPrefs>(key: K, value: MangaPrefs[K]) => { if (mediaId) seriesState.setPref(mediaId, key, value) }

  const chapters        = $derived(mediaId ? seriesState.chaptersFor(mediaId) : [])
  const loadingChapters = $derived(mediaId ? seriesState.isLoadingChapters(mediaId) : false)
  const chapterError    = $derived(mediaId ? seriesState.chapterError(mediaId) : null)

  const sortedChapters  = $derived(seriesState.activeChapterList)
  // Show filters affect the list only; counts and continue use every chapter.
  const chapterShow     = $derived(get('chapterShow') ?? {})
  const shownChapters   = $derived(filterChapters(sortedChapters, chapterShow))
  const hasSelection    = $derived(selectedIds.size > 0)

  const availableScanlators = $derived(
    [...new Set(chapters.map(c => c.scanlator).filter((s): s is string => !!s?.trim()))]
      .sort((a, b) => a.localeCompare(b))
  )

  const scanlatorFilter    = $derived((get('scanlatorFilter')    ?? []) as string[])
  const scanlatorBlacklist = $derived((get('scanlatorBlacklist') ?? []) as string[])
  const scanlatorForce     = $derived((get('scanlatorForce')     ?? false) as boolean)
  // The preferred scanlator from automation, then the Prefer order from the scanlator filter.
  const preferScanlators   = $derived([...new Set([get('preferredScanlator') as string | undefined, ...scanlatorFilter].filter((s): s is string => !!s))])

  const progress        = $derived(readProgress(sortedChapters))
  const readCount       = $derived(progress.read)
  const totalCount      = $derived(sortedChapters.length)
  const progressPct     = $derived(progress.total > 0 ? (progress.read / progress.total) * 100 : 0)
  const downloadedCount = $derived(chapters.filter(c => c.downloaded).length)

  const continueChapter = $derived(mediaId ? pickResume(seriesState.readerChapterList, seriesState.resumeFor(mediaId)) : null)

  const hasAnyAutomation = $derived((!!mediaId && hasOverrides(mediaId)) || !!get('preferredScanlator'))

  $effect(() => { if (mediaId) { const id = mediaId; untrack(() => loadMediaAutomation(id)) } })

  const linkedIds = $derived(mediaId ? linksOf(mediaId) : [])

  // A season-split series has no episodes; each season is its own title.
  let seasons        = $state<Manga[]>([])
  let loadingSeasons = $state(false)
  const seasonsOf    = $derived(manga?.contentType === 'ANIME' && manga.extensionId ? manga.id : null)

  let seasonsAbort: AbortController | null = null

  async function loadSeasons(id: string) {
    seasonsAbort?.abort()
    const ctrl = new AbortController()
    seasonsAbort = ctrl
    loadingSeasons = true
    try {
      const found = await tsunagu.seasons(id, ctrl.signal)
      if (ctrl.signal.aborted) return
      seasons = found.map(s => toBrowseManga(s, s.extensionId ?? manga?.extensionId ?? '', undefined, 'ANIME'))
    } catch (e) {
      if (!ctrl.signal.aborted) errorToast(t('series.seasons.loadFailed'), e)
    } finally {
      if (!ctrl.signal.aborted) loadingSeasons = false
    }
  }

  $effect(() => {
    const id = seasonsOf
    seasons = []
    loadingSeasons = false
    if (id) untrack(() => void loadSeasons(id))
    return () => seasonsAbort?.abort()
  })

  function clearSelection() { selectedIds = new Set(); selectAnchor = null }

  const keyRange = new KeyRange()
  function extendSelect(order: string[], from: string, to: string) { selectedIds = keyRange.extend(selectedIds, order, from, to) }

  function toggleSelect(id: string, e: MouseEvent | KeyboardEvent, order: string[]) {
    e.stopPropagation()
    const next = new Set(selectedIds)
    if (e.shiftKey && selectAnchor) for (const r of idsBetween(order, selectAnchor, id)) next.add(r)
    else { if (next.has(id)) next.delete(id); else next.add(id); selectAnchor = id }
    selectedIds = next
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
    loadError = null
    try {
      const id = await routeMediaId()
      if (ctrl.signal.aborted) return null
      if (!id) throw new Error(t('series.detail.unknownError'))
      if (hasSource) adoptLegacyKeys([[`${extensionId}:${sourceEntryId}`, id]])
      mediaId = id
      // Until the library loads, membership is unknown, so don't sync from source.
      const inLibrary = libraryState.items.length ? isInLibrary({ id, inLibrary: false }) : undefined
      const m = await loadSeries({ id, inLibrary, extensionId: hasSource ? extensionId : undefined, sourceEntryId }, force)
      if (ctrl.signal.aborted) return null
      manga = m
      seriesState.activeManga = m
      trackLinks = m.trackLinks ?? []
      void pullTracker(id)
      return m
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return null
      console.error('series: load failed', e)
      if (!manga) loadError = errorMessage(e)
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
      const links = await tsunagu.pullTracker(id)
      if (mediaId !== id) return
      trackLinks = links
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

  // Panels change what the server serves, so reload rather than patch.
  function refreshTitle() {
    void open(true)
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
    togglingLibrary = true
    try { await toggleInLibrary(manga) }
    finally { togglingLibrary = false }
  }

  async function enqueue(ch: Chapter, e: MouseEvent) {
    e.stopPropagation()
    if (!mediaId) return
    enqueueing = new Set(enqueueing).add(ch.id)
    await downloadStore.enqueue(ch.id, mediaId, { title: t('series.detail.downloadQueued'), body: ch.name })
    enqueueing.delete(ch.id); enqueueing = new Set(enqueueing)
    seriesState.loadChapters(mediaId, true)
  }

  async function enqueueMultiple(chapterIds: string[]) {
    if (!mediaId) return
    if (!chapterIds.length) { addToast({ kind: 'info', title: t('series.detail.nothingToDownload'), duration: 3000 }); return }
    if (!(await downloadStore.enqueueMany(chapterIds, mediaId, { title: t('series.detail.downloadQueued'), body: t('series.detail.chaptersAdded', { count: chapterIds.length }) }))) return
    seriesState.loadChapters(mediaId, true)
  }

  async function markBulk(ids: string[], isRead: boolean) {
    if (!mediaId) return
    try {
      await markChaptersRead(mediaId, ids, isRead)
    } catch (e) {
      errorToast(t(isRead ? 'series.detail.markReadFailed' : 'series.detail.markUnreadFailed'), e)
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

  async function markSelectedRead(isRead: boolean) {
    await markBulk([...selectedIds], isRead)
    clearSelection()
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
      errorToast(t('series.detail.refreshFailed'), e)
    } finally {
      refreshing = false
    }
  }

  async function bookmark(ids: string[], on: boolean) {
    if (!mediaId) return
    try { await setChaptersBookmarked(mediaId, ids, on) }
    catch (e) { errorToast(t('series.detail.bookmarkFailed'), e) }
  }

  const menuActions: ChapterMenuActions = {
    markRead:        markBulk,
    bookmark,
    download:        enqueueMultiple,
    downloadOne:     id => { if (mediaId) void downloadStore.enqueue(id, mediaId) },
    deleteDownloads: deleteChapterDownloads,
    select:          id => { selectedIds = new Set(selectedIds).add(id); selectAnchor = id },
    deselect:        id => { const next = new Set(selectedIds); next.delete(id); selectedIds = next },
    clearSelection,
    open:            ch => { if (manga) seriesState.openReaderForChapter(ch, manga) },
    preferScanlator: name => set('scanlatorFilter', [name, ...scanlatorFilter.filter(s => s !== name)]),
  }

  function buildCtxItems(ch: Chapter, versions: Chapter[] = [ch]): MenuEntry[] {
    const ctx = { anime: manga?.contentType === 'ANIME', local: isLocal || !mediaId, sorted: sortedChapters, shown: shownChapters, preferred: preferScanlators[0] }
    return hasSelection
      ? selectionMenu(chapters.filter(c => selectedIds.has(c.id)), ch, ctx, menuActions)
      : chapterMenu(ch, versions, ctx, menuActions)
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
      errorToast(t('series.detail.folderFailed'), e)
    }
  }

  async function createNewFolder(name: string) {
    if (!name || !mediaId) return
    try {
      const folder = await createFolder(name)
      await setInFolder(mediaId, folder.id, true)
    } catch (e) {
      errorToast(t('series.detail.folderFailed'), e)
    }
  }
</script>

<div class="root" role="presentation">
  {#if loadError && !manga}
    <EmptyState title={t('series.detail.loadFailed')} hint={loadError} actions={[{ label: t('common.retry'), onclick: () => open(true) }]} />
  {:else}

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
    onGenreClick={(genre) => goto(`/browse?genre=${encodeURIComponent(genre)}`)}
  />

  <div class="list-wrap">
    {#if seasons.length > 0}
      <SeasonGrid {seasons} refreshing={loadingSeasons} onRefresh={() => { if (seasonsOf) void loadSeasons(seasonsOf) }} />
    {:else}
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
        {chapterShow}
        anime={manga?.contentType === 'ANIME'}
        allFolders={libraryState.folders}
        {mangaFolders}
        catsLoading={libraryState.loading}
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
        onSetChapterShow={(v) => set('chapterShow', v)}
        onSortModeChange={(v) => updateSettings({ chapterSortMode: v })}
        onSortDirChange={(v) => updateSettings({ chapterSortDir: v })}
        onOpenFolder={openFolderFresh}
        onJumpToChapter={(id) => chapterListRef?.scrollToChapter(id)}
        mediaId={mediaId ?? ""}
        onOpenBookmark={(ch, page) => { if (!manga) return; readerState.jumpTo = { chapterId: ch.id, page }; seriesState.openReaderForChapter(ch, manga) }}
      />

      {#if sortedChapters.length === 0 && chapterError && !loadingChapters}
        <EmptyState title={t('series.empty.chaptersFailed')} hint={chapterError}
          actions={[{ label: t('common.retry'), onclick: () => { if (mediaId) seriesState.loadChapters(mediaId, true) } }]} />
      {:else if sortedChapters.length === 0 && !loadingChapters && !loadingSeasons && mediaId && !isLocal}
        <EmptyState title={t('series.empty.noChapters')} hint={inLibrary ? undefined : t('series.empty.noChaptersHint')}
          actions={inLibrary ? [{ label: t('series.empty.refresh'), onclick: refreshChapters }] : []} />
      {:else if shownChapters.length === 0 && sortedChapters.length > 0}
        <div class="filter-empty">
          <span>{t('series.actions.noFilterMatches')}</span>
          <button class="filter-empty-clear" onclick={() => set('chapterShow', {})}>{t('series.actions.clearFilters')}</button>
        </div>
      {:else}
        <ChapterList
          bind:this={chapterListRef}
          scrollKey={mediaId ? `series:${mediaId}` : null}
          sortedChapters={shownChapters}
          {viewMode}
          loadingChapters={loadingChapters || (loadingSeasons && chapters.length === 0)}
          {selectedIds}
          {enqueueing}
          {isLocal}
          contentType={manga?.contentType}
          {preferScanlators}
          onOpen={(ch) => { if (manga) seriesState.openReaderForChapter(ch, manga) }}
          onToggleSelect={toggleSelect}
          onExtendSelect={extendSelect}
          onClearSelection={clearSelection}
          startId={continueChapter?.chapter.id ?? null}
          onEnqueue={enqueue}
          onDeleteDownload={id => deleteChapterDownloads([id])}
          {buildCtxItems}
        />
      {/if}
    {/if}
  </div>
  {/if}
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
  <MetadataPanel
    {manga}
    sourceCovers={(manga.sources ?? []).filter(s => !s.active && s.coverUrl).map(s => ({ url: s.coverUrl as string, label: s.extensionName }))}
    onChanged={refreshTitle}
    onCoverApplied={refreshTitle}
    onClose={() => metadataOpen = false}
  />
{/if}

{#if linkPickerOpen && manga}
  <SeriesLinkPanel {manga} onClose={() => linkPickerOpen = false}
    merge={manga.sources ? titleMerge(manga.id) : undefined} />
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
  .root { display: flex; height: 100%; overflow: hidden; animation: screenIn 0.24s var(--ease-out) backwards; }
  .list-wrap { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
  .filter-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sp-2); font-size: var(--text-sm); color: var(--text-faint); }
  .filter-empty-clear { font-size: var(--text-xs); color: var(--text-muted); padding: 4px 10px; border-radius: var(--radius-sm); border: 1px solid var(--edge-dim); transition: color var(--t-base), border-color var(--t-base); }
  .filter-empty-clear:hover { color: var(--text-primary); border-color: var(--edge-strong); }
  @keyframes drawerIn { from { opacity: 0; transform: translateX(-12px) } to { opacity: 1; transform: translateX(0) } }
</style>
