<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { errorToast } from '#lib/state/notifications.svelte.ts'
  import { errorMessage } from '#lib/core/util.ts'
  import { tsunagu }      from '#lib/server-adapters/tsunagu/index.ts'
  import { libraryState, loadLibrary, refreshTitle, setManyInLibrary, setInFolder, setManyInFolder, createFolder, renameFolder, deleteFolder, toggleFolderFlag, reorderTabs, runLibraryUpdate, foldersOf } from '#lib/state/library.svelte.ts'
  import { DRAG_THRESHOLD_PX } from '#lib/core/ui/drag.ts'
  import { downloadStore }      from '#lib/state/downloads.svelte.ts'
  import { trackerState } from '#lib/state/trackers.svelte.ts'
  import { addToast }           from '#lib/state/notifications.svelte.ts'
  import { updateSettings, settingsState } from '#lib/state/settings.svelte.ts'
  import { readerState } from '#lib/state/mangaReader.svelte.ts'
  import { goto }               from '$app/navigation'
  import { seriesHref } from '#lib/state/series.svelte.ts'
  import LibraryToolbar  from '#lib/components/library/LibraryToolbar.svelte'
  import LibraryGrid     from '#lib/components/library/LibraryGrid.svelte'
  import ContextMenu, { type MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'

  import type { Manga } from '#lib/types/index.ts'
  import type { Folder } from '#lib/server-adapters/types.ts'
  import {
    Books, Folder as FolderIcon, FolderSimple, FolderSimplePlus,
    Trash, CheckSquare, ArrowSquareOut, ArrowsClockwise,
    PencilSimple, Star, Eye, EyeSlash, FolderMinus, Square, X, Checks,
  } from 'phosphor-svelte'
  import { openMangaFolder } from '#lib/core/filesystem.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { askConfirm } from '#lib/state/ask.svelte.ts'
  import { toggleInLibrary, askFolderName } from '#lib/components/shared/manga/lib/libraryAsk.ts'
  import { reportBulkFailures } from '#lib/core/runBulk.ts'
  import { matchesKeybind } from '#lib/core/keybinds/keybindEngine.ts'
  import { isTyping } from '#lib/core/keybinds/appKeys.ts'
  import { app } from '#lib/state/app.svelte.ts'
  import { contentTypeLabel } from '#lib/components/shared/contentTypes.ts'
  import type { EmptyStateProps } from '#lib/components/shared/ui/EmptyState.svelte'

  const CTX_FOLDER_CAP = 4
  const SEARCH_DEBOUNCE_MS = 150

  let tabsEl: HTMLDivElement = $state() as HTMLDivElement
  let ctx:      { x: number; y: number; manga: Manga } | null = $state(null)
  let emptyCtx: { x: number; y: number } | null              = $state(null)
  let tabCtx:   { x: number; y: number; id: string } | null  = $state(null)

  let bulkWorking:     boolean      = $state(false)
  let sortPanelOpen:   boolean      = $state(false)
  let filterPanelOpen: boolean      = $state(false)
  let activeDragKind: 'tab' | null = $state(null)
  let dragInsertIdx                = $state(-1)
  let dragTabId:      string|null  = $state(null)
  let dragOverTabId:  string|null  = $state(null)

  let searchTimer: ReturnType<typeof setTimeout> | undefined
  function onSearch(q: string) {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => libraryState.setQuery(q), SEARCH_DEBOUNCE_MS)
  }

  $effect(() => { libraryState.syncFromSettings(settingsState.settings) })
  onMount(() => {
    void loadLibrary()
    trackerState.load()
    return () => clearTimeout(searchTimer)
  })
  $effect(() => { libraryState.tab; libraryState.exitSelect() })
  $effect(() => { libraryState.guardTab() })
  $effect(() => {
    if (readerState.activeManga === null) untrack(() => loadLibrary())
  })


  function onCardClick(e: MouseEvent, m: Manga) {
    if (libraryState.selectMode) {
      if (e.shiftKey) libraryState.selectRange(libraryState.filteredItems.map(m => m.id), m.id)
      else libraryState.toggleSelect(m.id)
      return
    }
    if (e.metaKey || e.ctrlKey || e.shiftKey) { e.preventDefault(); libraryState.enterSelect(m.id); return }
    goto(seriesHref(m))
  }

  function selectAllVisible() {
    const ids = libraryState.filteredItems.map(m => m.id)
    if (!ids.length) return
    libraryState.enterSelect()
    libraryState.selectAll(ids)
  }

  function toggleSelectAll() {
    const items = libraryState.filteredItems
    if (items.length && items.every(m => libraryState.selected.has(m.id))) libraryState.clearSelection()
    else selectAllVisible()
  }

  function onWindowKey(e: KeyboardEvent) {
    if (e.defaultPrevented) return
    if (e.key === 'Escape' && libraryState.selectMode && !ctx) libraryState.exitSelect()
    else if (matchesKeybind(e, settingsState.settings.keybinds.librarySelectAll) && !isTyping(e.target) && !app.settingsOpen) {
      e.preventDefault()
      selectAllVisible()
    }
  }

  // Says why the tab shows nothing, and offers the way back.
  const empty = $derived.by((): EmptyStateProps | null => {
    if (libraryState.loading || libraryState.filteredItems.length) return null
    const tab = libraryState.tab
    const ct = settingsState.settings.contentTypeFilter ?? 'all'
    const inType = libraryState.tabItems.filter(m => ct === 'all' || m.contentType === ct)
    const query = libraryState.filter.query.trim()
    if (query && inType.length)
      return { title: t('library.empty.noMatch', { query }), actions: [{ label: t('library.empty.clearSearch'), onclick: () => libraryState.setQuery('') }] }
    if (libraryState.hasActiveFilters && inType.length)
      return { title: t('library.empty.filtered'), hint: t('library.empty.filteredHint', { count: inType.length }),
        actions: [{ label: t('library.empty.clearFilters'), onclick: () => libraryState.clearTabFilters(tab) }] }
    if (inType.length < libraryState.tabItems.length) {
      const type = t(contentTypeLabel(ct))
      return { title: t('library.empty.noType', { type }), hint: t('library.empty.noTypeHint', { type, count: libraryState.tabItems.length }),
        actions: [{ label: t('library.empty.showAll'), onclick: () => updateSettings({ contentTypeFilter: 'all' }) }] }
    }
    if (tab === 'downloaded') return { title: t('library.grid.emptyDownloaded'), hint: t('library.grid.emptyDownloadedHint') }
    if (tab !== 'library') return { title: t('library.grid.emptyFolder') }
    return { title: t('library.grid.emptyLibrary'), hint: t('library.grid.emptyLibraryHint'),
      actions: [{ label: t('library.empty.browse'), onclick: () => goto('/browse') }] }
  })

  function closeMenus() {
    ctx = null; emptyCtx = null; tabCtx = null
  }

  function openCtx(e: MouseEvent, m: Manga) {
    // Cards are div[role=button], which the empty-space handler on .root doesn't skip.
    e.preventDefault()
    e.stopPropagation()
    // While selecting, the menu acts on the whole selection.
    if (libraryState.selectMode && !libraryState.selected.has(m.id)) libraryState.toggleSelect(m.id)
    closeMenus()
    ctx = { x: e.clientX, y: e.clientY, manga: m }
  }

  async function doDeleteDownloads(m: Manga) {
    try {
      const entry      = await tsunagu.libraryEntry(m.id)
      const downloaded = (entry?.chapters ?? []).filter(c => c.downloaded).map(c => c.id)
      await downloadStore.deleteChapters(m.id, downloaded)
    } catch (e) {
      addToast({ kind: 'error', title: t('library.toast.deleteDownloadsFailed'), body: `${m.title}: ${errorMessage(e)}` })
    }
  }

  function folderFailed(e: unknown) {
    errorToast(t('series.detail.folderFailed'), e)
  }

  async function toggleMangaFolder(manga: Manga, folder: Folder) {
    const inFolder = foldersOf(manga.id).some(f => f.id === folder.id)
    try { await setInFolder(manga.id, folder.id, !inFolder) }
    catch (e) { folderFailed(e) }
  }

  async function createAndAssign(manga: Manga) {
    const name = await askFolderName()
    if (!name) return
    try {
      const folder = await createFolder(name)
      await setInFolder(manga.id, folder.id, true)
    } catch (e) { folderFailed(e) }
  }

  async function bulkMove(folder: Folder) {
    bulkWorking = true
    try {
      reportBulkFailures(await setManyInFolder([...libraryState.selected], folder.id, true), t('library.toast.bulkMoveFailed'))
    } finally { bulkWorking = false; libraryState.exitSelect() }
  }

  async function bulkRemoveFromFolder() {
    const folderId = libraryState.tab
    if (folderId === 'library' || folderId === 'downloaded') return
    bulkWorking = true
    try {
      reportBulkFailures(await setManyInFolder([...libraryState.selected], folderId, false), t('library.toast.bulkRemoveFromFolderFailed'))
    } finally { bulkWorking = false; libraryState.exitSelect() }
  }

  async function onBulkRemove() {
    const ids = [...libraryState.selected]
    const foldered = ids.filter(id => foldersOf(id).length).length
    if (foldered && !(await askConfirm({
      title:  t('library.menu.removeFromLibrary'),
      body:   t('library.confirm.bulkRemoveInFolders', { count: foldered, total: ids.length }),
      action: t('common.remove'),
    }))) return
    bulkWorking = true
    try {
      reportBulkFailures(await setManyInLibrary(ids, false), t('library.toast.bulkRemoveFailed'))
      libraryState.exitSelect()
    } finally { bulkWorking = false }
  }

  async function refreshFolder(folderId: string) {
    if (libraryState.refreshingFolderId !== null || libraryState.refreshing) return
    libraryState.refreshingFolderId = folderId
    const folder = libraryState.folders.find(f => f.id === folderId)
    try {
      const refreshed = await tsunagu.refreshFolder(folderId)
      await loadLibrary(true)
      addToast({ kind: 'success', title: t('library.toast.folderRefreshed'), body: t('library.toast.folderRefreshedBody', { name: folder?.name ?? '', count: refreshed.length }) })
    } catch (e) {
      errorToast(t('library.toast.refreshFailed'), e)
    } finally { libraryState.refreshingFolderId = null }
  }

  function buildCtxItems(m: Manga): MenuEntry[] {
    const sorted   = [...libraryState.visibleFolders].sort(
      (a, b) => (libraryState.folderFrecency[b.id] ?? 0) - (libraryState.folderFrecency[a.id] ?? 0)
    )
    const pinned   = sorted.slice(0, CTX_FOLDER_CAP)
    const overflow = sorted.slice(CTX_FOLDER_CAP)

    const makeFolderEntry = (folder: Folder): MenuEntry => {
      const inFolder = (libraryState.folderMangaMap.get(folder.id) ?? []).some(x => x.id === m.id)
      return { label: inFolder ? t('library.menu.removeFromFolder', { folder: folder.name }) : folder.name, icon: FolderIcon, onClick: () => toggleMangaFolder(m, folder) }
    }

    return [
      { label: m.inLibrary ? t('library.menu.removeFromLibrary') : t('library.menu.addToLibrary'), icon: Books,
        onClick: () => toggleInLibrary(m) },
      { label: libraryState.refreshingMangaId === m.id ? t('library.menu.refreshing') : t('library.menu.refreshManga'), icon: ArrowsClockwise,
        disabled: libraryState.refreshingMangaId !== null, onClick: () => refreshTitle(m) },
      { label: t('library.menu.openInFileManager'), icon: ArrowSquareOut,
        disabled: !(m.downloadCount && m.downloadCount > 0), onClick: () => openMangaFolder(m) },
      { label: t('library.menu.deleteAllDownloads'), icon: Trash, danger: true,
        disabled: !(m.downloadCount && m.downloadCount > 0), onClick: () => doDeleteDownloads(m) },
      { separator: true },
      { label: t('library.menu.select'), icon: CheckSquare, onClick: () => libraryState.enterSelect(m.id) },
      { label: t('library.grid.selectAll'), icon: Checks, onClick: selectAllVisible },
      ...(pinned.length ? [{ separator: true } as MenuEntry, ...pinned.map(makeFolderEntry)] : []),
      ...(overflow.length ? [{ label: t('library.menu.moreFolders', { count: overflow.length }), icon: FolderSimple, onClick: () => {}, children: overflow.map(makeFolderEntry) } as MenuEntry] : []),
      { separator: true },
      { label: t('library.menu.newFolder'), icon: FolderSimplePlus, onClick: () => createAndAssign(m) },
    ]
  }

  function buildSelectionCtx(m: Manga): MenuEntry[] {
    const folders = libraryState.visibleFolders
    const inFolderTab = libraryState.tab !== 'library' && libraryState.tab !== 'downloaded'
    return [
      ...(folders.length ? [{ label: t('library.grid.moveToFolder'), icon: FolderIcon, disabled: bulkWorking, onClick: () => {},
        children: folders.map((f): MenuEntry => ({ label: f.name, icon: FolderIcon, onClick: () => bulkMove(f) })) } as MenuEntry] : []),
      ...(inFolderTab ? [{ label: t('library.grid.removeFromFolder'), icon: FolderMinus, disabled: bulkWorking, onClick: bulkRemoveFromFolder }] : []),
      { label: t('library.menu.removeSelected', { count: libraryState.selected.size }), icon: Trash, danger: true, disabled: bulkWorking, onClick: onBulkRemove },
      { separator: true },
      { label: t('library.grid.selectAll'), icon: Checks, onClick: selectAllVisible },
      { label: t('library.menu.deselect'), icon: Square, onClick: () => libraryState.toggleSelect(m.id) },
      { label: t('library.grid.exitSelect'), icon: X, onClick: () => libraryState.exitSelect() },
    ]
  }

  function buildEmptyCtx(): MenuEntry[] {
    return [
      { label: t('library.grid.selectAll'), icon: Checks, disabled: !libraryState.filteredItems.length, onClick: selectAllVisible },
      {
        label: t('library.menu.newFolder'), icon: FolderSimplePlus,
        onClick: async () => {
          const name = await askFolderName()
          if (!name) return
          try { await createFolder(name) }
          catch (e) { folderFailed(e) }
        },
      },
    ]
  }

  function openTabCtx(e: MouseEvent, id: string) {
    e.preventDefault()
    closeMenus()
    tabCtx = { x: e.clientX, y: e.clientY + 8, id }
  }

  function toggleTabHidden(id: string) {
    const current = settingsState.settings.hiddenLibraryTabs ?? []
    updateSettings({ hiddenLibraryTabs: current.includes(id) ? current.filter(x => x !== id) : [...current, id] })
  }

  function toggleDefaultFolder(folder: Folder) {
    const current = settingsState.settings.defaultLibraryCategoryId ?? null
    const next    = current === folder.id ? null : folder.id
    updateSettings({ defaultLibraryCategoryId: next })
    if (next !== null) libraryState.tab = next
  }

  async function renameFolderTab(folder: Folder) {
    const name = await askFolderName(folder.name)
    if (name && name !== folder.name) await renameFolder(folder, name)
  }

  function buildTabCtxItems(id: string): MenuEntry[] {
    const isBuiltin   = id === 'library' || id === 'downloaded'
    const folder       = libraryState.folders.find(f => f.id === id)
    const isCompleted = !!folder && id === libraryState.completedFolderId
    const hidden      = (settingsState.settings.hiddenLibraryTabs ?? []).includes(id)

    const hideItem: MenuEntry = {
      label:   hidden ? t('library.menu.showTab') : t('library.menu.hideTab'),
      icon:    hidden ? Eye : EyeSlash,
      onClick: () => toggleTabHidden(id),
    }

    if (isBuiltin || isCompleted || !folder) return [hideItem]

    const isDefault = (settingsState.settings.defaultLibraryCategoryId ?? null) === folder.id

    return [
      { label: t('library.menu.renameFolder'), icon: PencilSimple, onClick: () => renameFolderTab(folder) },
      { separator: true },
      { label: isDefault ? t('library.menu.removeDefaultFolder') : t('library.menu.setDefaultFolder'), icon: Star,
        onClick: () => toggleDefaultFolder(folder) },
      hideItem,
      { separator: true },
      { label: folder.includeInUpdate ? t('library.menu.excludeFromUpdates') : t('library.menu.includeInUpdates'), icon: ArrowsClockwise,
        onClick: () => toggleFolderFlag(folder, 'includeInUpdate') },
      { label: folder.includeInDownload ? t('library.menu.excludeFromAutoDownload') : t('library.menu.includeInAutoDownload'), icon: ArrowsClockwise,
        onClick: () => toggleFolderFlag(folder, 'includeInDownload') },
      { separator: true },
      { label: t('library.menu.deleteFolder'), icon: Trash, danger: true, onClick: () => deleteFolder(folder) },
    ]
  }

  async function commitTabDrop(dragStrId: string, insertAt: number) {
    const tabs    = [...libraryState.allTabIds]
    const fromIdx = tabs.indexOf(dragStrId)
    if (fromIdx < 0) return

    const visibleDrop = libraryState.visibleTabIds[insertAt] ?? null
    const destIdx     = visibleDrop ? tabs.indexOf(visibleDrop) : tabs.length
    tabs.splice(fromIdx, 1)
    const adjusted = Math.max(0, Math.min(destIdx > fromIdx ? destIdx - 1 : destIdx, tabs.length))
    tabs.splice(adjusted, 0, dragStrId)

    await reorderTabs(tabs)
  }

  function onTabPointerDown(e: PointerEvent, id: string, idx: number) {
    if (e.button !== 0) return
    const startX = e.clientX, startY = e.clientY
    let engaged = false

    function move(ev: PointerEvent) {
      if (!engaged) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD_PX) return
        engaged = true
        activeDragKind = 'tab'; dragTabId = id
      }
      const el = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-tab-id]')
      if (!el || el.dataset.tabId === id) { dragOverTabId = null; dragInsertIdx = -1; return }
      const overIdx = Number(el.dataset.tabIdx)
      dragOverTabId = el.dataset.tabId!
      const rect = el.getBoundingClientRect()
      dragInsertIdx = ev.clientX < rect.left + rect.width / 2 ? overIdx : overIdx + 1
    }

    function up() {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (engaged && dragInsertIdx >= 0) commitTabDrop(id, dragInsertIdx)
      activeDragKind = null; dragTabId = null; dragOverTabId = null; dragInsertIdx = -1
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
</script>

<div
  class="root"
  role="presentation"
  oncontextmenu={(e) => {
    if (e.defaultPrevented || (e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    closeMenus()
    emptyCtx = { x: e.clientX, y: e.clientY }
  }}
>
  {#if libraryState.error}
    <div class="center">
      <p class="error-msg">{t('library.loadError')}</p>
      <p class="error-detail">{libraryState.error}</p>
      <button class="retry-btn" onclick={() => loadLibrary(true)}>{t('common.retry')}</button>
    </div>
  {:else}
    <LibraryToolbar
      tab={libraryState.tab}
      tabSortMode={libraryState.tabSort[libraryState.tab]?.mode ?? 'az'}
      tabSortDir={libraryState.tabSort[libraryState.tab]?.dir ?? 'asc'}
      tabStatus={libraryState.tabStatus[libraryState.tab] ?? 'ALL'}
      tabTrackerStatus={libraryState.tabTrackerStatus[libraryState.tab] ?? 'ALL'}
      tabFilters={libraryState.tabFilters[libraryState.tab] ?? {}}
      hasActiveFilters={libraryState.hasActiveFilters}
      visibleFolders={libraryState.visibleFolders}
      visibleTabIds={libraryState.visibleTabIds}
      completedFolderId={libraryState.completedFolderId}
      counts={libraryState.counts}
      search={libraryState.filter.query}
      viewMode={libraryState.viewMode}
      {activeDragKind}
      {dragInsertIdx}
      {dragTabId}
      {dragOverTabId}
      {sortPanelOpen}
      {filterPanelOpen}
      bind:tabsEl
      onTabChange={(id) => libraryState.tab = id}
      onSearchChange={onSearch}
      onSortChange={(mode) => libraryState.setTabSort(libraryState.tab, mode)}
      onSortDirToggle={() => libraryState.toggleTabSortDir(libraryState.tab)}
      onSortPanelToggle={() => sortPanelOpen = !sortPanelOpen}
      onStatusChange={(s) => libraryState.setTabStatus(libraryState.tab, s)}
      onTrackerStatusChange={(s) => libraryState.setTabTrackerStatus(libraryState.tab, s)}
      onFilterToggle={(f) => libraryState.toggleTabFilter(libraryState.tab, f)}
      onFiltersClear={() => libraryState.clearTabFilters(libraryState.tab)}
      onFilterPanelToggle={() => filterPanelOpen = !filterPanelOpen}
      onViewModeChange={(mode) => libraryState.setViewMode(mode)}
      refreshingLibrary={libraryState.refreshing}
      onRefreshLibrary={runLibraryUpdate}
      onTabPointerDown={onTabPointerDown}
      onTabContextMenu={openTabCtx}
    />

    <LibraryGrid
      items={libraryState.filteredItems}
      loading={libraryState.loading}
      {empty}
      selectMode={libraryState.selectMode}
      selected={libraryState.selected}
      tab={libraryState.tab}
      visibleFolders={libraryState.visibleFolders}
      {bulkWorking}
      viewMode={libraryState.viewMode}
      onCardClick={onCardClick}
      onSelectKey={(m) => libraryState.enterSelect(m.id)}
      onExtendSelection={(order, from, to) => libraryState.extendTo(order, from, to)}
      onCardContextMenu={openCtx}
      onSelectAll={toggleSelectAll}
      onExitSelect={() => libraryState.exitSelect()}
      onBulkRemove={onBulkRemove}
      onBulkRemoveFromFolder={bulkRemoveFromFolder}
      onBulkMove={bulkMove}
      onViewModeChange={(mode) => libraryState.setViewMode(mode)}
    />
  {/if}
</div>

<svelte:window onkeydown={onWindowKey} />

{#if ctx}
  <ContextMenu x={ctx.x} y={ctx.y} items={libraryState.selectMode ? buildSelectionCtx(ctx.manga) : buildCtxItems(ctx.manga)} onClose={() => ctx = null} />
{/if}
{#if emptyCtx}
  <ContextMenu x={emptyCtx.x} y={emptyCtx.y} items={buildEmptyCtx()} onClose={() => emptyCtx = null} />
{/if}
{#if tabCtx}
  <ContextMenu x={tabCtx.x} y={tabCtx.y} items={buildTabCtxItems(tabCtx.id)} onClose={() => tabCtx = null} />
{/if}

<style>
  .root {
    position: relative; display: flex; flex-direction: column;
    height: 100%; overflow: hidden;
    animation: screenIn 0.24s var(--ease-out) backwards;
  }
  .center {
    display: flex; flex-direction: column; align-items: center;
    justify-content: center; height: 60%; gap: var(--sp-2);
    color: var(--text-muted); text-align: center;
  }
  .error-msg    { color: var(--color-error); font-size: var(--text-base); }
  .error-detail { color: var(--text-faint);  font-size: var(--text-sm); }
  .retry-btn {
    margin-top: var(--sp-3); padding: 6px 16px;
    border-radius: var(--radius-md); border: 1px solid var(--edge-dim);
    background: var(--bg-raised); color: var(--text-muted);
    cursor: pointer; font-family: var(--font-ui);
    font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
  }
</style>
