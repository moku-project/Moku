<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { tsunagu }      from '#lib/server-adapters/tsunagu/index.ts'
  import { libraryState, loadLibrary, setInLibrary, setManyInLibrary, setInFolder, setManyInFolder, createFolder, foldersOf } from '#lib/state/library.svelte.ts'
  import { downloadStore }      from '#lib/state/downloads.svelte.ts'
  import { trackerState } from '#lib/state/trackers.svelte.ts'
  import { addToast }           from '#lib/state/notifications.svelte.ts'
  import { updateSettings, settingsState } from '#lib/state/settings.svelte.ts'
  import { DEFAULT_KEYBINDS } from '#lib/core/keybinds/defaultBinds.ts'
  import { keybindLabel } from '#lib/core/keybinds/keybindEngine.ts'
  import { readerState } from '#lib/state/mangaReader.svelte.ts'
  import { goto }               from '$app/navigation'
  import { seriesHref, seriesState } from '#lib/state/series.svelte.ts'
  import { cache, CACHE_KEYS } from '#lib/core/cache/queryCache.ts'
  import LibraryToolbar  from '#lib/components/library/LibraryToolbar.svelte'
  import LibraryGrid     from '#lib/components/library/LibraryGrid.svelte'
  import ContextMenu, { type MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'

  import type { Manga } from '#lib/types/index.ts'
  import type { Folder } from '#lib/server-adapters/types.ts'
  import {
    Books, Folder as FolderIcon, FolderSimple, FolderSimplePlus,
    Trash, CheckSquare, ArrowSquareOut, ArrowsClockwise,
    PencilSimple, Star, Eye, EyeSlash, Play, Link,
    FolderMinus, X,
  } from 'phosphor-svelte'
  import TrackerPanel from '#lib/components/series/panels/TrackerPanel.svelte'
  import { trackingState } from '#lib/state/tracking.svelte.ts'
  import { continueReading } from '#lib/state/continueReading.ts'
  import { resumeLabel } from '#lib/components/shared/manga/mediaText.ts'
  import { openMangaFolder } from '#lib/core/filesystem.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { reportBulkFailures, errorMessage } from '#lib/core/runBulk.ts'
  import { menuTargets } from '#lib/core/selection.ts'

  const CTX_FOLDER_CAP = 4
  const SEARCH_DEBOUNCE_MS = 150

  let tabsEl: HTMLDivElement = $state() as HTMLDivElement
  let emptyCtx: { x: number; y: number } | null              = $state(null)
  let tabCtx:   { x: number; y: number; id: string } | null  = $state(null)
  let trackManga = $state<Manga | null>(null)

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
    searchTimer = setTimeout(() => { libraryState.filter.query = q }, SEARCH_DEBOUNCE_MS)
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


  // Selection ranges follow what's on screen: section order, without collapsed sections.
  const order = () => libraryState.visibleItems.map(i => i.id)

  function onCardClick(e: MouseEvent, m: Manga) {
    if (e.shiftKey) { e.preventDefault(); libraryState.selectRange(order(), m.id); return }
    if (libraryState.selectMode) { libraryState.toggleSelect(m.id); return }
    if (e.metaKey || e.ctrlKey) { e.preventDefault(); libraryState.enterSelect(m.id); return }
    goto(seriesHref(m))
  }

  // Space on the focused title, like a ctrl-click.
  function toggleItem(m: Manga) {
    if (libraryState.selectMode) libraryState.toggleSelect(m.id)
    else libraryState.enterSelect(m.id)
  }

  // Shift with an arrow, page or Home/End key, like a shift-click on where focus lands.
  function extendSelection(from: number, to: number) {
    const items = libraryState.visibleItems
    if (items[from] && items[to]) libraryState.selectRange(order(), items[to].id, items[from].id)
  }

  // A title's menu: for the whole selection when it's one of several selected, else for the title.
  function cardMenu(m: Manga): MenuEntry[] {
    const ids = menuTargets(m.id, libraryState.selectMode ? libraryState.selected : new Set(), order())
    return ids.length > 1 ? buildBulkCtxItems(ids) : buildCtxItems(m)
  }

  async function doRemove(m: Manga) {
    const inFolders = foldersOf(m.id).map(f => f.name)
    if (inFolders.length && !confirm(
      inFolders.length === 1
        ? t('library.confirm.removeInFolder', { title: m.title, folder: inFolders[0] })
        : t('library.confirm.removeInFolders', { title: m.title, count: inFolders.length })
    )) return
    try {
      await setInLibrary(m.id, false)
      addToast({ kind: 'success', title: t('library.toast.removedFromLibrary'), body: m.title })
    } catch (e) {
      addToast({ kind: 'error', title: t('library.toast.removeFailed'), body: String(e) })
    }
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

  async function refreshSingleManga(m: Manga) {
    if (libraryState.refreshingMangaId !== null) return
    libraryState.refreshingMangaId = m.id
    try {
      await tsunagu.refreshMetadata(m.id)
      await tsunagu.syncChapters(m.id)
      await loadLibrary(true)
      addToast({ kind: 'success', title: t('library.toast.refreshed'), body: m.title })
    } catch (e) {
      addToast({ kind: 'error', title: t('library.toast.refreshFailed'), body: String(e) })
    } finally {
      libraryState.refreshingMangaId = null
    }
  }

  function folderFailed(e: unknown) {
    addToast({ kind: 'error', title: t('series.detail.folderFailed'), body: errorMessage(e) })
  }

  async function toggleMangaFolder(manga: Manga, folder: Folder) {
    const inFolder = foldersOf(manga.id).some(f => f.id === folder.id)
    try { await setInFolder(manga.id, folder.id, !inFolder) }
    catch (e) { folderFailed(e) }
  }

  async function createAndAssign(manga: Manga) {
    const name = prompt(t('library.prompt.folderName'))?.trim()
    if (!name) return
    try {
      const folder = await createFolder(name)
      await setInFolder(manga.id, folder.id, true)
    } catch (e) { folderFailed(e) }
  }

  async function bulkMove(folder: Folder, ids = [...libraryState.selected]) {
    bulkWorking = true
    try {
      reportBulkFailures(await setManyInFolder(ids, folder.id, true), t('library.toast.bulkMoveFailed'))
    } finally { bulkWorking = false; libraryState.exitSelect() }
  }

  async function bulkRemoveFromFolder(ids = [...libraryState.selected]) {
    const folderId = libraryState.tab
    if (folderId === 'library' || folderId === 'downloaded') return
    bulkWorking = true
    try {
      reportBulkFailures(await setManyInFolder(ids, folderId, false), t('library.toast.bulkRemoveFromFolderFailed'))
    } finally { bulkWorking = false; libraryState.exitSelect() }
  }

  async function onBulkRemove(ids = [...libraryState.selected]) {
    const foldered = ids.filter(id => foldersOf(id).length).length
    if (foldered && !confirm(
      t('library.confirm.bulkRemoveInFolders', { count: foldered, total: ids.length })
    )) return
    bulkWorking = true
    try {
      reportBulkFailures(await setManyInLibrary(ids, false), t('library.toast.bulkRemoveFailed'))
      libraryState.exitSelect()
    } finally { bulkWorking = false }
  }

  async function runLibraryRefresh() {
    if (libraryState.refreshing || libraryState.refreshingFolderId !== null) return
    libraryState.refreshing = true
    try {
      const started = await tsunagu.startLibraryUpdate()
      let status = await tsunagu.libraryUpdateStatus()
      if (!started && !status.running) {
        addToast({ kind: 'info', title: t('library.toast.nothingToUpdate'), body: t('library.toast.nothingToUpdateBody') })
        return
      }
      while (status.running) {
        await new Promise(r => setTimeout(r, 1500))
        status = await tsunagu.libraryUpdateStatus()
      }
      cache.clear(CACHE_KEYS.RECENT_UPDATES)
      seriesState.invalidateAllChapters()
      await loadLibrary(true)
      const n = status.newChapterCount
      addToast({
        kind:  n > 0 ? 'success' : 'info',
        title: t('library.toast.updateComplete'),
        body:  n > 0 ? t('library.toast.newChapters', { count: n }) : t('library.toast.noNewChapters'),
      })
      if (status.failedTitles.length) {
        addToast({ kind: 'error', title: t('library.toast.seriesFailedToUpdate', { count: status.failedTitles.length }), body: status.failedTitles.slice(0, 3).join(', ') })
      }
    } catch (e: any) {
      addToast({ kind: 'error', title: t('library.toast.updateFailed'), body: e?.message ?? String(e) })
    } finally {
      libraryState.refreshing = false
    }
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
      addToast({ kind: 'error', title: t('library.toast.refreshFailed'), body: String(e) })
    } finally { libraryState.refreshingFolderId = null }
  }

  function buildCtxItems(m: Manga): MenuEntry[] {
    const binds = { ...DEFAULT_KEYBINDS, ...settingsState.settings.keybinds }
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
      { label: resumeLabel(m), icon: Play, shortcut: keybindLabel(binds.libraryContinue), onClick: () => continueReading(m) },
      { label: t('library.grid.manageTracking'), icon: Link, onClick: () => { trackManga = m } },
      { separator: true },
      { label: m.inLibrary ? t('library.menu.removeFromLibrary') : t('library.menu.addToLibrary'), icon: Books,
        onClick: () => m.inLibrary
          ? doRemove(m)
          : setInLibrary(m.id, true).catch(e => addToast({ kind: 'error', title: t('series.detail.addFailed'), body: String(e) })) },
      { label: libraryState.refreshingMangaId === m.id ? t('library.menu.refreshing') : t('library.menu.refreshManga'), icon: ArrowsClockwise,
        disabled: libraryState.refreshingMangaId !== null, onClick: () => refreshSingleManga(m) },
      { label: t('library.menu.openInFileManager'), icon: ArrowSquareOut,
        disabled: !(m.downloadCount && m.downloadCount > 0), onClick: () => openMangaFolder(m) },
      { label: t('library.menu.deleteAllDownloads'), icon: Trash, danger: true,
        disabled: !(m.downloadCount && m.downloadCount > 0), onClick: () => doDeleteDownloads(m) },
      { separator: true },
      libraryState.selectMode
        ? { label: libraryState.selected.has(m.id) ? t('library.menu.deselect') : t('library.menu.addToSelection'), icon: CheckSquare, shortcut: keybindLabel(' '), onClick: () => libraryState.toggleSelect(m.id) }
        : { label: t('library.menu.select'), icon: CheckSquare, shortcut: keybindLabel(' '), onClick: () => libraryState.enterSelect(m.id) },
      ...(pinned.length ? [{ separator: true } as MenuEntry, ...pinned.map(makeFolderEntry)] : []),
      ...(overflow.length ? [{ label: t('library.menu.moreFolders', { count: overflow.length }), icon: FolderSimple, onClick: () => {}, children: overflow.map(makeFolderEntry) } as MenuEntry] : []),
      { separator: true },
      { label: t('library.menu.newFolder'), icon: FolderSimplePlus, onClick: () => createAndAssign(m) },
    ]
  }

  // The selection bar's actions, for the selected titles.
  function buildBulkCtxItems(ids: string[]): MenuEntry[] {
    const n = ids.length
    const folders = [...libraryState.visibleFolders].sort((a, b) => (libraryState.folderFrecency[b.id] ?? 0) - (libraryState.folderFrecency[a.id] ?? 0))
    const tab = libraryState.tab
    const inFolderTab = tab !== 'library' && tab !== 'downloaded'
    return [
      ...(folders.length ? [{ label: t('library.menu.moveSelected', { count: n }), icon: FolderSimple, disabled: bulkWorking, onClick: () => {},
        children: folders.map(f => ({ label: f.name, icon: FolderIcon, onClick: () => bulkMove(f, ids) })) } as MenuEntry] : []),
      ...(inFolderTab ? [{ label: t('library.menu.removeSelectedFromFolder', { count: n }), icon: FolderMinus, disabled: bulkWorking, onClick: () => bulkRemoveFromFolder(ids) } as MenuEntry] : []),
      { label: t('library.menu.removeSelectedFromLibrary', { count: n }), icon: Books, danger: true, disabled: bulkWorking, onClick: () => onBulkRemove(ids) },
      { separator: true },
      { label: t('library.menu.clearSelection'), icon: X, shortcut: keybindLabel('Escape'), onClick: () => libraryState.exitSelect() },
    ]
  }

  function buildEmptyCtx(): MenuEntry[] {
    return [{
      label: t('library.menu.newFolder'), icon: FolderSimplePlus,
      onClick: async () => {
        const name = prompt(t('library.prompt.folderName'))?.trim()
        if (!name) return
        try { await createFolder(name) }
        catch (e) { folderFailed(e) }
      },
    }]
  }

  function openTabCtx(e: MouseEvent, id: string) {
    e.preventDefault()
    tabCtx = { x: e.clientX, y: e.clientY + 8, id }
  }

  function toggleTabHidden(id: string) {
    const current = settingsState.settings.hiddenLibraryTabs ?? []
    updateSettings({ hiddenLibraryTabs: current.includes(id) ? current.filter(x => x !== id) : [...current, id] })
  }

  async function toggleFolderFlag(folder: Folder, flag: 'includeInUpdate' | 'includeInDownload') {
    try {
      await tsunagu.updateFolderFlags(folder.id, { [flag]: !folder[flag] })
      await loadLibrary(true)
    } catch (e) { console.error(e) }
  }

  function toggleDefaultFolder(folder: Folder) {
    const current = settingsState.settings.defaultLibraryCategoryId ?? null
    const next    = current === folder.id ? null : folder.id
    updateSettings({ defaultLibraryCategoryId: next })
    if (next !== null) libraryState.tab = next
  }

  async function renameFolderTab(folder: Folder) {
    const name = prompt(t('library.prompt.renameFolder'), folder.name)
    if (!name?.trim() || name.trim() === folder.name) return
    try {
      await tsunagu.renameFolder(folder.id, name.trim())
      await loadLibrary(true)
    } catch (e) { console.error(e) }
  }

  async function deleteFolderTab(folder: Folder) {
    if (!confirm(t('library.confirm.deleteFolder', { name: folder.name }))) return
    try {
      await tsunagu.deleteFolder(folder.id)
      if (libraryState.tab === folder.id) libraryState.tab = 'library'
      await loadLibrary(true)
    } catch (e) { console.error(e) }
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
      { label: t('library.menu.deleteFolder'), icon: Trash, danger: true, onClick: () => deleteFolderTab(folder) },
    ]
  }

  // Pointer-based, not HTML5 DnD: Tauri's native file-drop swallows HTML5 drags
  const TAB_DRAG_THRESHOLD = 4

  async function commitTabDrop(dragStrId: string, insertAt: number) {
    const tabs    = [...libraryState.allTabIds]
    const fromIdx = tabs.indexOf(dragStrId)
    if (fromIdx < 0) return

    const visibleDrop = libraryState.visibleTabIds[insertAt] ?? null
    const destIdx     = visibleDrop ? tabs.indexOf(visibleDrop) : tabs.length
    tabs.splice(fromIdx, 1)
    const adjusted = Math.max(0, Math.min(destIdx > fromIdx ? destIdx - 1 : destIdx, tabs.length))
    tabs.splice(adjusted, 0, dragStrId)

    libraryState.pinnedTabOrder = tabs
    updateSettings({ libraryPinnedTabOrder: tabs })

    const folderTabs = tabs.filter(id => id !== 'library' && id !== 'downloaded')
    try {
      await Promise.all(folderTabs.map((id, idx) => tsunagu.reorderFolder(id, idx)))
      await loadLibrary(true)
    } catch (e) { console.error(e) }
  }

  function onTabPointerDown(e: PointerEvent, id: string, idx: number) {
    if (e.button !== 0) return
    const startX = e.clientX, startY = e.clientY
    let engaged = false

    function move(ev: PointerEvent) {
      if (!engaged) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < TAB_DRAG_THRESHOLD) return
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
    if ((e.target as HTMLElement).closest('button')) return
    e.preventDefault()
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
      tabGroup={libraryState.group}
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
      onGroupChange={(g) => libraryState.setTabGroup(libraryState.tab, g)}
      onSortPanelToggle={() => sortPanelOpen = !sortPanelOpen}
      onStatusChange={(s) => libraryState.setTabStatus(libraryState.tab, s)}
      onTrackerStatusChange={(s) => libraryState.setTabTrackerStatus(libraryState.tab, s)}
      onFilterToggle={(f) => libraryState.toggleTabFilter(libraryState.tab, f)}
      onFiltersClear={() => libraryState.clearTabFilters(libraryState.tab)}
      onFilterPanelToggle={() => filterPanelOpen = !filterPanelOpen}
      onViewModeChange={(mode) => libraryState.setViewMode(mode)}
      refreshingLibrary={libraryState.refreshing}
      onRefreshLibrary={runLibraryRefresh}
      onTabPointerDown={onTabPointerDown}
      onTabContextMenu={openTabCtx}
    />

    <LibraryGrid
      items={libraryState.visibleItems}
      sections={libraryState.sections}
      group={libraryState.group}
      collapsed={libraryState.collapsed}
      onToggleSection={(key) => libraryState.toggleSection(libraryState.tab, key)}
      loading={libraryState.loading}
      selectMode={libraryState.selectMode}
      selected={libraryState.selected}
      tab={libraryState.tab}
      visibleFolders={libraryState.visibleFolders}
      {bulkWorking}
      viewMode={libraryState.viewMode}
      onCardClick={onCardClick}
      menu={cardMenu}
      onToggleItem={toggleItem}
      onExtendSelection={extendSelection}
      onSelectAll={() => libraryState.selectAll(order())}
      onExitSelect={() => libraryState.exitSelect()}
      onBulkRemove={() => onBulkRemove()}
      onBulkRemoveFromFolder={() => bulkRemoveFromFolder()}
      onBulkMove={(f) => bulkMove(f)}
      onViewModeChange={(mode) => libraryState.setViewMode(mode)}
    />
  {/if}
</div>

{#if emptyCtx}
  <ContextMenu x={emptyCtx.x} y={emptyCtx.y} items={buildEmptyCtx()} onClose={() => emptyCtx = null} />
{/if}
{#if tabCtx}
  <ContextMenu x={tabCtx.x} y={tabCtx.y} items={buildTabCtxItems(tabCtx.id)} onClose={() => tabCtx = null} />
{/if}
{#if trackManga}
  <TrackerPanel
    mediaId={trackManga.id}
    manga={trackManga}
    links={trackManga.trackLinks ?? []}
    onClose={() => trackManga = null}
    onChanged={() => { trackingState.loadAll(true); loadLibrary(true) }}
  />
{/if}

<style>
  .root {
    position: relative; display: flex; flex-direction: column;
    height: 100%; overflow: hidden;
    animation: screenIn 0.24s cubic-bezier(0.16, 1, 0.3, 1) both;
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
    border-radius: var(--radius-md); border: 1px solid var(--border-dim);
    background: var(--bg-raised); color: var(--text-muted);
    cursor: pointer; font-family: var(--font-ui);
    font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
  }
</style>
