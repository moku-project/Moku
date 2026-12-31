<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { goto }               from '$app/navigation'
  import { tsunagu }            from '#lib/server-adapters/tsunagu/index.ts'
  import { errorMessage }       from '#lib/core/util.ts'
  import { cache, CACHE_KEYS, CACHE_GROUPS } from '#lib/core/cache/queryCache.ts'
  import { clearHistory }             from '#lib/state/home.svelte.ts'
  import { historyState }            from '#lib/state/history.svelte.ts'
  import { libraryState, loadLibrary, runLibraryUpdate, followLibraryUpdate } from '#lib/state/library.svelte.ts'
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { contentTypeLabel } from '#lib/components/shared/contentTypes.ts'
  import type { EmptyStateProps } from '#lib/components/shared/ui/EmptyState.svelte'
  import { seriesState, loadSeries } from '#lib/state/series.svelte.ts'
  import { addToast }           from '#lib/state/notifications.svelte.ts'
  import { downloadStore }      from '#lib/state/downloads.svelte.ts'
  import { collapseAndGroupByDay }                     from './lib/recentHistory'
  import { groupUpdatesByDay, mapRecentChapterToUpdate } from './lib/recentUpdates'
  import RecentToolbar  from './RecentToolbar.svelte'
  import UpdatesTab     from './UpdatesTab.svelte'
  import HistoryTab     from './HistoryTab.svelte'
  import type { Manga } from '#lib/types/index.ts'
  import type { RecentUpdate }              from './lib/recentUpdates'
  import type { LibraryUpdateStatus }       from '#lib/server-adapters/types.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { dateTime } from '#lib/core/util.ts'

  const RECENT_UPDATES_TTL_MS = 60 * 1_000

  let tab:                 'updates' | 'history' = $state('history')
  let historySearch:       string  = $state('')
  let updatesSearch:       string  = $state('')
  let historyConfirmClear: boolean = $state(false)

  let updates:             RecentUpdate[] = $state([])
  let updatesLoading:      boolean        = $state(true)
  let updatesError:        string | null  = $state(null)
  let openingId:           string | null  = $state(null)
  let enqueueing:          Set<string>    = $state(new Set())

  let ctrl: AbortController | null = null

  let destroyed = false

  const updateStatus   = $derived(libraryState.updateStatus)
  const updaterRunning = $derived(libraryState.refreshing)
  const updaterProgressLabel = $derived(
    updateStatus?.running && updateStatus.total > 0 ? `${updateStatus.done}/${updateStatus.total}` : null,
  )

  function afterUpdate(status: LibraryUpdateStatus | null) {
    if (!destroyed && status?.newChapterCount) void loadUpdates(true)
  }

  onMount(() => {
    void loadUpdates()
    historyState.refreshSoon()
    if (!libraryState.items.length) loadLibrary()
    void followLibraryUpdate().then(afterUpdate)
    const onFocus = () => historyState.refreshSoon()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  })

  onDestroy(() => {
    destroyed = true
    ctrl?.abort()
  })

  const ctFilter = $derived(settingsState.settings.contentTypeFilter)
  const contentTypeOf = $derived(new Map(libraryState.items.map(m => [m.id, m.contentType])))
  function matchesContentType(mangaId: string): boolean {
    if (!ctFilter || ctFilter === 'all') return true
    return contentTypeOf.get(mangaId) === ctFilter
  }

  const visibleUpdates  = $derived(updates.filter(u => matchesContentType(u.mangaId)))
  const updateGroups     = $derived(groupUpdatesByDay(visibleUpdates))

  const filteredHistory = $derived(
    (historySearch.trim()
      ? historyState.sessions.filter(s =>
          s.mangaTitle.toLowerCase().includes(historySearch.toLowerCase()) ||
          s.endChapterName.toLowerCase().includes(historySearch.toLowerCase())
        )
      : historyState.sessions
    ).filter(s => !ctFilter || ctFilter === 'all' || s.contentType === ctFilter))

  const historyGroups = $derived(collapseAndGroupByDay(filteredHistory))

  function hiddenByType(title: 'recent.history.noType' | 'recent.updates.noType'): EmptyStateProps {
    return { title: t(title, { type: t(contentTypeLabel(ctFilter)) }), actions: [{ label: t('recent.showAllTypes'), onclick: () => updateSettings({ contentTypeFilter: 'all' }) }] }
  }
  const typeFiltered = $derived(!!ctFilter && ctFilter !== 'all')
  const historyNotice = $derived.by((): EmptyStateProps | null => {
    if (historyState.error && !historyState.sessions.length)
      return { title: t('recent.history.loadFailed'), hint: historyState.error, actions: [{ label: t('common.retry'), onclick: () => historyState.refresh() }] }
    if (typeFiltered && !historySearch.trim() && historyState.sessions.length && !filteredHistory.length) return hiddenByType('recent.history.noType')
    return null
  })
  const updatesNotice = $derived(typeFiltered && updates.length && !visibleUpdates.length ? hiddenByType('recent.updates.noType') : null)

  async function loadUpdates(force = false) {
    ctrl?.abort()
    const nextCtrl = new AbortController()
    ctrl           = nextCtrl
    updatesLoading = true
    updatesError   = null

    try {
      const key = CACHE_KEYS.RECENT_UPDATES
      if (force) cache.clear(key)

      const updatesRes = await cache.get<RecentUpdate[]>(
        key,
        () => tsunagu.chapterUpdates(undefined, 100).then(items => items.map(mapRecentChapterToUpdate)),
        RECENT_UPDATES_TTL_MS,
        CACHE_GROUPS.LIBRARY,
      )

      if (nextCtrl.signal.aborted) return

      updates = updatesRes ?? []
    } catch (e) {
      if (nextCtrl.signal.aborted) return
      updatesError = errorMessage(e)
      updates      = []
    } finally {
      if (!nextCtrl.signal.aborted) updatesLoading = false
    }
  }

  function mangaStub(item: RecentUpdate): Manga {
    return {
      id:           item.manga?.id ?? item.mangaId,
      title:        item.manga?.title ?? t('recent.unknownSeries'),
      thumbnailUrl: item.manga?.thumbnailUrl ?? '',
      inLibrary:    item.manga?.inLibrary ?? true,
    } as Manga
  }

  async function openUpdate(item: RecentUpdate) {
    if (openingId !== null) return
    openingId = item.id
    try {
      const manga  = await loadSeries({ id: item.mangaId })
      const target = seriesState.chaptersFor(manga.id).find(ch => ch.id === item.id)
      if (target) seriesState.openReaderForChapter(target, manga)
      else seriesState.previewManga = manga
    } catch {
      seriesState.previewManga = mangaStub(item)
      addToast({ kind: 'error', title: t('recent.toast.openChapterFailed'), body: t('recent.toast.openedSeriesInstead') })
    } finally {
      openingId = null
    }
  }

  function thumbFor(mangaId: string, fallback: string): string {
    return libraryState.items.find(m => m.id === mangaId)?.thumbnailUrl ?? fallback ?? ''
  }

  function handleHistoryClear() {
    if (!historyConfirmClear) {
      historyConfirmClear = true
      setTimeout(() => { historyConfirmClear = false }, 3_000)
      return
    }
    clearHistory()
    historyConfirmClear = false
  }

  async function enqueueUpdate(item: RecentUpdate) {
    if (enqueueing.has(item.id)) return
    enqueueing = new Set(enqueueing).add(item.id)
    try {
      await downloadStore.enqueue(item.id, item.mangaId, { title: t('recent.toast.downloadQueued'), body: item.name ?? t('recent.chapter') })
    } finally {
      enqueueing.delete(item.id)
      enqueueing = new Set(enqueueing)
    }
  }

  async function deleteDownloaded(item: RecentUpdate) {
    try {
      await downloadStore.deleteChapters(item.mangaId, [item.id])
      updates = updates.map(u => u.id === item.id ? { ...u, downloaded: false } : u)
    } catch {
      addToast({ kind: 'error', title: t('recent.toast.deleteFailed'), body: t('recent.toast.deleteDownloadFailed') })
    }
  }

</script>

<div class="root anim-screen-in">
  <RecentToolbar
    {tab}
    {historySearch}
    {updatesSearch}
    {historyConfirmClear}
    hasHistory={historyState.sessions.length > 0}
    {updatesLoading}
    {updaterRunning}
    onTabChange={(next) => tab = next}
    onHistorySearchChange={(v) => historySearch = v}
    onUpdatesSearchChange={(v) => updatesSearch = v}
    onHistoryClear={handleHistoryClear}
    onRefreshUpdates={() => runLibraryUpdate().then(afterUpdate)}
  />

  <div class="content">
    {#if tab === 'updates'}
      <UpdatesTab
        loading={updatesLoading}
        error={updatesError}
        groups={updateGroups}
        notice={updatesNotice}
        {updatesSearch}
        totalCount={visibleUpdates.filter(u => !u.isRead).length}
        {openingId}
        {enqueueing}
        {updaterRunning}
        lastUpdatedLabel={updateStatus?.finishedAt ? dateTime(updateStatus.finishedAt) : null}
        {updaterProgressLabel}
        onOpenUpdate={openUpdate}
        onOpenSeries={(item) => { seriesState.activeManga = mangaStub(item) }}
        onEnqueue={enqueueUpdate}
        onDeleteDownload={deleteDownloaded}
      />
    {:else}
      <HistoryTab
        groups={historyGroups}
        notice={historyNotice}
        loaded={historyState.loaded}
        hasHistory={historyState.sessions.length > 0}
        {historySearch}
        stats={historyState.stats}
        {thumbFor}
        onOpenChapter={(mangaId, chapterId) => goto(`/media/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`)}
        onDeleteMangaHistory={(mangaId) => historyState.clearMangaHistory(mangaId)}
      />
    {/if}
  </div>
</div>

<style>
  .root    { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
  .content { flex: 1; min-height: 0; overflow: hidden; }
</style>
