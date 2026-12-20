<script lang="ts">
  import {
    Download, CheckCircle, Circle, SortAscending, SortDescending,
    CaretDown, ArrowsClockwise, List, SquaresFour, FolderSimplePlus,
    Trash, DownloadSimple, X, MagnifyingGlass, Funnel, Check, FolderOpen, BookmarksSimple,
  } from 'phosphor-svelte'
  import BookmarkList from '#lib/components/shared/manga/BookmarkList.svelte'
  import { seriesState } from '#lib/state/series.svelte.ts'
  import { canOpenFolder }  from '#lib/core/filesystem.ts'
  import type { Chapter } from '#lib/types/index.ts'
  import type { Folder } from '#lib/server-adapters/types.ts'
  import type { ChapterSortMode, ChapterSortDir, ChapterShowFilter, ChapterShowKey } from '#lib/core/chapterList.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'

  const SORT_BUTTON_LABELS: Record<ChapterSortMode, MessageKey> = {
    source:        'series.actions.sortSource',
    chapterNumber: 'series.actions.sortChapterNumberShort',
    uploadDate:    'series.actions.sortUploadDate',
  }

  const SORT_OPTIONS: [ChapterSortMode, MessageKey][] = [
    ['source',        'series.actions.sortSource'],
    ['chapterNumber', 'series.actions.sortChapterNumber'],
    ['uploadDate',    'series.actions.sortUploadDate'],
  ]

  interface ContinueChapter {
    chapter:    Chapter
    type:       'start' | 'continue' | 'reread'
    resumePage: number | null
  }

  interface Props {
    chapters:                Chapter[]
    sortedChapters:          Chapter[]
    sortMode:                ChapterSortMode
    sortDir:                 ChapterSortDir
    viewMode:                'list' | 'grid'
    downloadedCount:         number
    totalCount:              number
    deletingAll:             boolean
    hasSelection:            boolean
    selectedCount:           number
    continueChapter:         ContinueChapter | null
    availableScanlators:     string[]
    scanlatorFilter:         string[]
    scanlatorBlacklist:      string[]
    scanlatorForce:          boolean
    chapterShow:             ChapterShowFilter
    oneRow:                  boolean
    anime:                   boolean
    allFolders:              Folder[]
    mangaFolders:            Folder[]
    catsLoading:             boolean
    refreshing:              boolean
    onViewModeToggle:        () => void
    onDownloadSelected:      () => void
    onDeleteSelected:        () => void
    onMarkSelectedRead:      (isRead: boolean) => void
    onClearSelection:        () => void
    onEnqueueNext:           (n: number) => void
    onEnqueueMultiple:       (ids: string[]) => void
    onDeleteAll:             () => void
    onRefresh:               () => void
    onToggleFolder:          (folder: Folder) => void
    onCreateFolder:          (name: string) => void
    onSetScanlatorFilter:    (v: string[]) => void
    onSetScanlatorBlacklist: (v: string[]) => void
    onSetScanlatorForce:     (v: boolean) => void
    onSetChapterShow:        (v: ChapterShowFilter) => void
    onSetOneRow:             (v: boolean) => void
    onOpenFolder:            () => void
    onSortModeChange:        (v: ChapterSortMode) => void
    onSortDirChange:         (v: ChapterSortDir) => void
    onJumpToChapter:         (id: string) => void
    mediaId:                 string
    onOpenBookmark:          (chapter: Chapter, page: number) => void
    isLocal?:                boolean
  }

  let {
    chapters, sortedChapters, sortMode, sortDir, viewMode,
    downloadedCount, totalCount, deletingAll,
    hasSelection, selectedCount, continueChapter,
    availableScanlators, scanlatorFilter, scanlatorBlacklist, scanlatorForce, chapterShow, oneRow, anime,
    allFolders, mangaFolders, catsLoading, refreshing,
    onViewModeToggle, onDownloadSelected, onDeleteSelected,
    onMarkSelectedRead, onClearSelection, onEnqueueNext, onEnqueueMultiple,
    onDeleteAll, onRefresh, onToggleFolder, onCreateFolder,
    onSetScanlatorFilter, onSetScanlatorBlacklist, onSetScanlatorForce, onSetChapterShow, onSetOneRow,
    onOpenFolder, onSortModeChange, onSortDirChange, onJumpToChapter, mediaId, onOpenBookmark, isLocal = false,
  }: Props = $props()

  let sortMenuOpen:    boolean = $state(false)
  let jumpOpen:        boolean = $state(false)
  let bmOpen:          boolean = $state(false)
  let jumpInput:       string  = $state('')
  let scanFilterOpen:  boolean = $state(false)
  let scanTab: 'prefer' | 'block' = $state('prefer')
  let dlOpen:          boolean = $state(false)
  let showRange:       boolean = $state(false)
  let rangeFrom:       string  = $state('')
  let rangeTo:         string  = $state('')
  let folderPickerOpen: boolean = $state(false)
  let folderCreating:   boolean = $state(false)
  let folderNewName:    string  = $state('')
  let dlDropRef:        HTMLDivElement | undefined = $state()
  let folderPickerRef:  HTMLDivElement | undefined = $state()

  const hasFolders = $derived(mangaFolders.length > 0)
  const showKeys = $derived<[ChapterShowKey, MessageKey][]>([
    ['unread', anime ? 'series.actions.filterUnwatched' : 'series.actions.filterUnread'],
    ...(isLocal ? [] : [['downloaded', 'series.actions.filterDownloaded'] as [ChapterShowKey, MessageKey]]),
    ['bookmarked', 'series.actions.filterBookmarked'],
  ])
  const showActive = $derived(Object.values(chapterShow).some(Boolean))
  const filterActive = $derived(showActive || oneRow || scanlatorFilter.length > 0 || scanlatorBlacklist.length > 0)

  function cycleShow(key: ChapterShowKey) {
    const { [key]: cur, ...rest } = chapterShow
    const next = cur === undefined ? 'only' : cur === 'only' ? 'hide' : undefined
    onSetChapterShow(next ? { ...rest, [key]: next } : rest)
  }

  const hasBookmarks = $derived(seriesState.bookmarks.some(b => b.mangaId === mediaId))

  $effect(() => {
    if (!bmOpen) return
    function onOutside(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest('.bm-wrap')) bmOpen = false
    }
    setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0)
    return () => document.removeEventListener('mousedown', onOutside, true)
  })
  $effect(() => { if (!hasBookmarks) bmOpen = false })

  const jumpChapter = $derived.by(() => {
    const q = jumpInput.trim().toLowerCase()
    if (!q) return null
    const num = parseFloat(q)
    if (!isNaN(num)) return sortedChapters.find(c => c.chapterNumber === num) ?? null
    return sortedChapters.find(c => c.name.toLowerCase().includes(q)) ?? null
  })

  function focusOnMount(node: HTMLElement) { node.focus() }

  function doJump() {
    if (!jumpChapter) return
    onJumpToChapter(jumpChapter.id)
    jumpOpen = false; jumpInput = ''
  }

  function enqueueRange() {
    const from = parseFloat(rangeFrom), to = parseFloat(rangeTo)
    if (isNaN(from) || isNaN(to)) return
    const lo = Math.min(from, to), hi = Math.max(from, to)
    onEnqueueMultiple(sortedChapters.filter(c => c.chapterNumber >= lo && c.chapterNumber <= hi && !c.downloaded).map(c => c.id))
  }

  function submitNewFolder() {
    const name = folderNewName.trim()
    if (!name) return
    onCreateFolder(name)
    folderNewName = ''; folderCreating = false
  }

  $effect(() => {
    if (dlOpen) { setTimeout(() => document.addEventListener('mousedown', handleDlOutside, true), 0) }
    else document.removeEventListener('mousedown', handleDlOutside, true)
  })

  $effect(() => {
    if (folderPickerOpen) { setTimeout(() => document.addEventListener('mousedown', handleFolderOutside, true), 0) }
    else document.removeEventListener('mousedown', handleFolderOutside, true)
  })

  $effect(() => {
    if (!scanFilterOpen) return
    function onOutside(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest('.scan-filter-wrap')) scanFilterOpen = false
    }
    setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0)
    return () => document.removeEventListener('mousedown', onOutside, true)
  })

  function handleDlOutside(e: MouseEvent) {
    if (dlDropRef && !dlDropRef.contains(e.target as Node)) dlOpen = false
  }
  function handleFolderOutside(e: MouseEvent) {
    if (folderPickerRef && !folderPickerRef.contains(e.target as Node)) {
      folderPickerOpen = false; folderCreating = false; folderNewName = ''
    }
  }
</script>

<div class="list-header">
  <div class="list-header-left">
    {#if hasSelection}
      <span class="sel-count">{t('series.actions.selectedCount', { count: selectedCount })}</span>
      <button class="sel-action-btn" onclick={onDownloadSelected} title={t('series.actions.downloadSelected')}><Download size={13} weight="light" /></button>
      <button class="sel-action-btn sel-action-danger" onclick={onDeleteSelected} title={t('series.actions.deleteSelected')}><Trash size={13} weight="light" /></button>
      <button class="sel-action-btn" onclick={() => onMarkSelectedRead(true)} title={t('series.actions.markSelectedRead')}><CheckCircle size={13} weight="light" /></button>
      <button class="sel-action-btn" onclick={() => onMarkSelectedRead(false)} title={t('series.actions.markSelectedUnread')}><Circle size={13} weight="light" /></button>
      <button class="sel-action-btn" onclick={onClearSelection} title={t('series.actions.clearSelection')}><X size={13} weight="light" /></button>
    {:else}
      <div class="sort-wrap">
        <button class="sort-btn" onclick={() => sortMenuOpen = !sortMenuOpen}>
          {#if sortDir === 'desc'}<SortDescending size={14} weight="light" />{:else}<SortAscending size={14} weight="light" />{/if}
          {t(SORT_BUTTON_LABELS[sortMode])}
          <CaretDown size={10} weight="light" />
        </button>
        {#if sortMenuOpen}
          <div class="sort-menu" role="presentation" onmouseleave={() => sortMenuOpen = false}>
            {#each SORT_OPTIONS as [val, label]}
              <button
                class="sort-option"
                class:active={sortMode === val}
                onclick={() => { onSortModeChange(val as ChapterSortMode); sortMenuOpen = false }}
              >{t(label)}</button>
            {/each}
            <div class="sort-divider"></div>
            <button class="sort-option" onclick={() => { onSortDirChange(sortDir === 'desc' ? 'asc' : 'desc'); sortMenuOpen = false }}>
              {sortDir === 'desc' ? t('series.actions.ascending') : t('series.actions.descending')}
            </button>
          </div>
        {/if}
      </div>
      <button class="icon-btn" class:active={viewMode === 'grid'} onclick={onViewModeToggle} title={viewMode === 'list' ? t('series.actions.gridView') : t('series.actions.listView')}>
        {#if viewMode === 'list'}<SquaresFour size={14} weight="light" />{:else}<List size={14} weight="light" />{/if}
      </button>
    {/if}
  </div>

  <div class="list-header-right">

    {#if hasBookmarks}
      <div class="bm-wrap">
        <button class="icon-btn" class:active={bmOpen} onclick={() => bmOpen = !bmOpen} title={t('bookmarks.title')}>
          <BookmarksSimple size={14} weight="light" />
        </button>
        {#if bmOpen}
          <div class="bm-popover">
            <BookmarkList {mediaId} onOpen={(ch, page) => { bmOpen = false; onOpenBookmark(ch, page) }} />
          </div>
        {/if}
      </div>
    {/if}

    <div class="jump-wrap">
      <button class="icon-btn" class:active={jumpOpen} onclick={() => { jumpOpen = !jumpOpen; jumpInput = '' }} title={t('series.actions.jumpToChapter')}>
        <MagnifyingGlass size={14} weight="light" />
      </button>
      {#if jumpOpen}
        <div class="jump-popover">
          <input
            class="jump-input"
            placeholder={t('series.actions.jumpPlaceholder')}
            bind:value={jumpInput}
            use:focusOnMount
            onkeydown={(e) => { if (e.key === 'Enter') doJump(); if (e.key === 'Escape') { jumpOpen = false; jumpInput = '' } }}
          />
          {#if jumpChapter}
            <button class="jump-go" onclick={doJump}>{t('series.actions.jumpGo', { name: jumpChapter.name })}</button>
          {:else if jumpInput.trim()}
            <p class="jump-none">{t('series.actions.noMatch')}</p>
          {/if}
        </div>
      {/if}
    </div>

    <div class="scan-filter-wrap">
      <button
        class="icon-btn"
        class:active={filterActive}
        onclick={() => scanFilterOpen = !scanFilterOpen}
        title={t('series.actions.filter')}
      >
        <Funnel size={14} weight={filterActive ? 'fill' : 'light'} />
      </button>
      {#if scanFilterOpen}
        <div class="scan-filter-panel" role="menu">
          <div class="scan-filter-header">
            <span class="scan-filter-title">{t('series.actions.show')}</span>
            {#if showActive}
              <button class="scan-filter-clear" onclick={() => onSetChapterShow({})}>{t('common.clear')}</button>
            {/if}
          </div>
          {#each showKeys as [key, label] (key)}
            <button
              class="scan-filter-item"
              class:scan-filter-item-active={chapterShow[key] === 'only'}
              class:scan-filter-item-block={chapterShow[key] === 'hide'}
              role="menuitem"
              onclick={() => cycleShow(key)}
            >
              <span class="scan-filter-check" class:scan-filter-check-on={chapterShow[key] === 'only'} class:scan-filter-check-block={chapterShow[key] === 'hide'}>
                {#if chapterShow[key] === 'only'}<Check size={9} weight="bold" />{:else if chapterShow[key] === 'hide'}<X size={9} weight="bold" />{/if}
              </span>
              {t(label)}
            </button>
          {/each}
          {#if availableScanlators.length > 1}
            <div class="scan-filter-divider scan-filter-section"></div>
            <div class="scan-filter-force-row">
              <span class="scan-filter-force-label" title={t('series.actions.oneRowHint')}>{t('series.actions.oneRow')}</span>
              <button class="scan-force-toggle" class:scan-force-on={oneRow} onclick={() => onSetOneRow(!oneRow)}>
                {oneRow ? t('common.on') : t('common.off')}
              </button>
            </div>
            <div class="scan-filter-divider"></div>
            <div class="scan-filter-header">
              <div class="scan-filter-tabs">
                <button class="scan-filter-tab" class:scan-filter-tab-active={scanTab === 'prefer'} onclick={() => scanTab = 'prefer'}>{t('series.actions.prefer')}</button>
                <button class="scan-filter-tab" class:scan-filter-tab-active={scanTab === 'block'}  onclick={() => scanTab = 'block'}>{t('series.actions.block')}</button>
              </div>
              {#if scanTab === 'prefer' && scanlatorFilter.length > 0}
                <button class="scan-filter-clear" onclick={() => { onSetScanlatorFilter([]); onSetScanlatorForce(false) }}>{t('common.clear')}</button>
              {:else if scanTab === 'block' && scanlatorBlacklist.length > 0}
                <button class="scan-filter-clear" onclick={() => { onSetScanlatorBlacklist([]) }}>{t('common.clear')}</button>
              {/if}
            </div>
            <div class="scan-filter-divider"></div>
            {#if scanTab === 'prefer'}
              <div class="scan-filter-force-row">
                <span class="scan-filter-force-label" title={t('series.actions.enforceHint')}>{t('series.actions.enforce')}</span>
                <button class="scan-force-toggle" class:scan-force-on={scanlatorForce} onclick={() => { onSetScanlatorForce(!scanlatorForce) }}>
                  {scanlatorForce ? t('common.on') : t('common.off')}
                </button>
              </div>
              <div class="scan-filter-divider"></div>
              {#each availableScanlators as s}
                <button
                  class="scan-filter-item"
                  class:scan-filter-item-active={scanlatorFilter.includes(s)}
                  role="menuitem"
                  onclick={() => { onSetScanlatorFilter(scanlatorFilter.includes(s) ? scanlatorFilter.filter(x => x !== s) : [...scanlatorFilter, s]) }}
                >
                  <span class="scan-filter-check" class:scan-filter-check-on={scanlatorFilter.includes(s)}>
                    {#if scanlatorFilter.includes(s)}<Check size={9} weight="bold" />{/if}
                  </span>
                  {s}
                </button>
              {/each}
            {:else}
              {#each availableScanlators as s}
                <button
                  class="scan-filter-item"
                  class:scan-filter-item-active={scanlatorBlacklist.includes(s)}
                  class:scan-filter-item-block={scanlatorBlacklist.includes(s)}
                  role="menuitem"
                  onclick={() => { onSetScanlatorBlacklist(scanlatorBlacklist.includes(s) ? scanlatorBlacklist.filter(x => x !== s) : [...scanlatorBlacklist, s]) }}
                >
                  <span class="scan-filter-check" class:scan-filter-check-block={scanlatorBlacklist.includes(s)}>
                    {#if scanlatorBlacklist.includes(s)}<X size={9} weight="bold" />{/if}
                  </span>
                  {s}
                </button>
              {/each}
            {/if}
          {/if}
        </div>
      {/if}
    </div>

    {#if !isLocal}
      <button class="icon-btn" onclick={onRefresh} disabled={refreshing} title={t('series.actions.refreshChapters')}>
        <ArrowsClockwise size={14} weight="light" class={refreshing ? 'anim-spin' : ''} />
      </button>
    {/if}

    {#if downloadedCount > 0 && canOpenFolder()}
      <button class="icon-btn" onclick={onOpenFolder} title={t('series.actions.openFolder')}>
        <FolderOpen size={14} weight="light" />
      </button>
    {/if}

    <div class="fp-wrap" bind:this={folderPickerRef}>
      <button class="icon-btn" class:active={hasFolders} onclick={() => folderPickerOpen = !folderPickerOpen}>
        <FolderSimplePlus size={14} weight={hasFolders ? 'fill' : 'light'} />
      </button>
      {#if folderPickerOpen}
        <div class="fp-menu">
          {#if catsLoading}
            <p class="fp-empty">{t('common.loading')}</p>
          {:else if allFolders.length === 0 && !folderCreating}
            <p class="fp-empty">{t('series.actions.noFolders')}</p>
          {/if}
          {#each allFolders as folder}
            {@const isIn = mangaFolders.some(f => f.id === folder.id)}
            <button class="fp-item" class:fp-item-active={isIn} onclick={() => onToggleFolder(folder)}>
              <span class="fp-check">{isIn ? '✓' : ''}</span>{folder.name}
            </button>
          {/each}
          <div class="fp-div"></div>
          {#if folderCreating}
            <div class="fp-create">
              <input
                class="fp-input"
                placeholder={t('series.actions.folderNamePlaceholder')}
                bind:value={folderNewName}
                use:focusOnMount
                onkeydown={(e) => { if (e.key === 'Enter') submitNewFolder(); if (e.key === 'Escape') { folderCreating = false; folderNewName = '' } }}
              />
              <button class="fp-confirm" onclick={submitNewFolder} disabled={!folderNewName.trim()}>{t('common.add')}</button>
              <button class="fp-cancel" onclick={() => { folderCreating = false; folderNewName = '' }}><X size={12} weight="light" /></button>
            </div>
          {:else}
            <button class="fp-new" onclick={() => folderCreating = true}>{t('series.actions.newFolder')}</button>
          {/if}
        </div>
      {/if}
    </div>

    {#if chapters.length > 0 && !isLocal}
      <div class="dl-wrap" bind:this={dlDropRef}>
        <button class="icon-btn dl-unified-btn" class:active={dlOpen} class:dl-has-count={downloadedCount > 0} onclick={() => dlOpen = !dlOpen} title={t('series.actions.downloadOptions')}>
          <Download size={13} weight={downloadedCount > 0 ? 'fill' : 'light'} />
          {#if downloadedCount > 0}<span class="dl-unified-count">{downloadedCount}</span>{/if}
        </button>
        {#if dlOpen}
          <div class="dl-dropdown">
            {#if downloadedCount > 0}
              <p class="dl-section-label">{t('series.actions.downloadedOfTotal', { downloaded: downloadedCount, total: totalCount })}</p>
              <div class="dl-divider"></div>
            {/if}
            {#if continueChapter}
              {@const contIdx = sortedChapters.indexOf(continueChapter.chapter)}
              {#if contIdx >= 0}
                <p class="dl-section-label">{t('series.actions.fromChapter', { number: continueChapter.chapter.chapterNumber })}</p>
                <div class="dl-next-row">
                  {#each [5, 10, 25] as n}
                    {@const avail = sortedChapters.slice(contIdx, contIdx + n).filter(c => !c.downloaded).length}
                    <button class="dl-next-btn" disabled={avail === 0} onclick={() => { onEnqueueNext(n); dlOpen = false }}>
                      <span>{t('series.actions.nextN', { count: n })}</span><span class="dl-next-sub">{t('series.actions.newCount', { count: avail })}</span>
                    </button>
                  {/each}
                </div>
                <div class="dl-divider"></div>
              {/if}
            {/if}
            {#if !showRange}
              <button class="dl-item" onclick={() => showRange = true}>
                <span>{t('series.actions.customRange')}</span><span class="dl-item-sub">{t('series.actions.customRangeHint')}</span>
              </button>
            {:else}
              <div class="dl-range-row">
                <button class="dl-range-back" onclick={() => showRange = false}>‹</button>
                <input class="dl-range-input" placeholder={t('series.actions.rangeFrom')} bind:value={rangeFrom} onkeydown={(e) => e.key === 'Enter' && enqueueRange()} use:focusOnMount />
                <span class="dl-range-sep">–</span>
                <input class="dl-range-input" placeholder={t('series.actions.rangeTo')} bind:value={rangeTo} onkeydown={(e) => e.key === 'Enter' && enqueueRange()} />
                <button class="dl-range-go" disabled={!rangeFrom.trim() || !rangeTo.trim()} onclick={enqueueRange}>{t('series.actions.go')}</button>
              </div>
            {/if}
            <div class="dl-divider"></div>
            <button class="dl-item" onclick={() => { onEnqueueMultiple(sortedChapters.filter(c => !c.read && !c.downloaded).map(c => c.id)); dlOpen = false }}>
              <span>{t('series.actions.unreadChapters')}</span><span class="dl-item-sub">{t('series.actions.remainingCount', { count: sortedChapters.filter(c => !c.read && !c.downloaded).length })}</span>
            </button>
            <button class="dl-item" onclick={() => { onEnqueueMultiple(sortedChapters.filter(c => !c.downloaded).map(c => c.id)); dlOpen = false }}>
              <span>{t('series.actions.downloadAll')}</span><span class="dl-item-sub">{t('series.actions.notDownloadedCount', { count: sortedChapters.filter(c => !c.downloaded).length })}</span>
            </button>
            {#if downloadedCount > 0}
              <div class="dl-divider"></div>
              <button class="dl-item dl-item-danger" onclick={() => { onDeleteAll(); dlOpen = false }} disabled={deletingAll}>
                <span>{deletingAll ? t('series.actions.deleting') : t('series.actions.deleteAllDownloads')}</span>
                <span class="dl-item-sub">{t('series.actions.downloadedCount', { count: downloadedCount })}</span>
              </button>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

  </div>
</div>

<style>
  .list-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0; gap: var(--sp-2); flex-wrap: wrap;
  }
  .list-header-left,
  .list-header-right { display: flex; align-items: center; gap: var(--sp-1); }

  .sort-btn {
    display: flex; align-items: center; gap: 5px;
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 4px var(--sp-2); border-radius: var(--radius-sm);
    color: var(--text-muted); transition: color var(--t-base), background var(--t-base);
  }
  .sort-btn:hover { color: var(--text-secondary); background: var(--bg-raised); }
  .sort-wrap { position: relative; }
  .sort-menu {
    position: absolute; top: calc(100% + 4px); left: 0; min-width: 160px;
    background: var(--bg-raised); border: 1px solid var(--border-base);
    border-radius: var(--radius-md); padding: var(--sp-1); z-index: var(--z-dropdown);
    box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    animation: scaleIn 0.1s ease both; transform-origin: top left;
  }
  .sort-option {
    display: block; width: 100%; padding: 6px var(--sp-3); border-radius: var(--radius-sm);
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-secondary);
    background: none; border: none; cursor: pointer; text-align: left;
    transition: background var(--t-fast), color var(--t-fast);
  }
  .sort-option:hover { background: var(--bg-overlay); color: var(--text-primary); }
  .sort-option.active { color: var(--accent-fg); }
  .sort-divider { height: 1px; background: var(--border-dim); margin: var(--sp-1) var(--sp-2); }

  .icon-btn {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border-radius: var(--radius-md);
    border: 1px solid var(--border-dim); color: var(--text-muted);
    background: none; cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .icon-btn:hover:not(:disabled) { color: var(--text-secondary); border-color: var(--border-strong); background: var(--bg-raised); }
  .icon-btn.active { color: var(--accent-fg); border-color: var(--accent-dim); background: var(--accent-muted); }
  .icon-btn:disabled { opacity: 0.3; cursor: default; }

  .jump-wrap, .bm-wrap { position: relative; }
  .bm-popover {
    position: absolute; top: calc(100% + 4px); right: 0; width: 260px;
    background: var(--bg-raised); border: 1px solid var(--border-base);
    border-radius: var(--radius-md); padding: var(--sp-1); z-index: var(--z-dropdown);
    box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    animation: scaleIn 0.1s ease both; transform-origin: top right;
  }
  .jump-popover {
    position: absolute; top: calc(100% + 4px); right: 0; width: 220px;
    background: var(--bg-raised); border: 1px solid var(--border-base);
    border-radius: var(--radius-md); padding: var(--sp-2); z-index: var(--z-dropdown);
    box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    animation: scaleIn 0.1s ease both; transform-origin: top right;
    display: flex; flex-direction: column; gap: var(--sp-1);
  }
  .jump-input {
    width: 100%; background: var(--bg-overlay); border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm); padding: 5px 9px;
    font-size: var(--text-xs); color: var(--text-secondary); outline: none;
    transition: border-color var(--t-base);
  }
  .jump-input:focus { border-color: var(--border-focus); }
  .jump-go {
    width: 100%; padding: 6px var(--sp-2); border-radius: var(--radius-sm);
    background: var(--accent-muted); border: 1px solid var(--accent-dim); color: var(--accent-fg);
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    transition: background var(--t-fast), border-color var(--t-fast);
  }
  .jump-go:hover { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast, #fff); }
  .jump-none { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); padding: 4px var(--sp-1); letter-spacing: var(--tracking-wide); }

  .fp-wrap { position: relative; }
  .fp-menu {
    position: absolute; top: calc(100% + 4px); right: 0; min-width: 180px;
    background: var(--bg-raised); border: 1px solid var(--border-base);
    border-radius: var(--radius-md); padding: var(--sp-1); z-index: var(--z-dropdown);
    box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    animation: scaleIn 0.1s ease both; transform-origin: top right;
  }
  .fp-empty { padding: var(--sp-2) var(--sp-3); font-size: var(--text-xs); color: var(--text-faint); }
  .fp-item {
    display: flex; align-items: center; gap: var(--sp-2); width: 100%;
    padding: 6px var(--sp-3); border-radius: var(--radius-sm); font-size: var(--text-xs);
    color: var(--text-secondary); background: none; border: none; cursor: pointer; text-align: left;
    transition: background var(--t-fast), color var(--t-fast);
  }
  .fp-item:hover { background: var(--bg-overlay); }
  .fp-item.fp-item-active { color: var(--accent-fg); }
  .fp-check { width: 12px; font-size: var(--text-xs); color: var(--accent-fg); flex-shrink: 0; }
  .fp-div { height: 1px; background: var(--border-dim); margin: var(--sp-1) var(--sp-2); }
  .fp-create { display: flex; align-items: center; gap: var(--sp-1); padding: 4px var(--sp-2); }
  .fp-input {
    flex: 1; background: var(--bg-overlay); border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm); padding: 4px 8px;
    font-size: var(--text-xs); color: var(--text-secondary); outline: none; min-width: 0;
  }
  .fp-input:focus { border-color: var(--border-focus); }
  .fp-confirm {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    padding: 4px 8px; border-radius: var(--radius-sm);
    border: 1px solid var(--accent-dim); background: var(--accent-muted); color: var(--accent-fg); cursor: pointer;
  }
  .fp-confirm:disabled { opacity: 0.4; cursor: default; }
  .fp-cancel {
    display: flex; align-items: center; justify-content: center;
    width: 22px; height: 22px; border-radius: var(--radius-sm);
    border: 1px solid transparent; background: none; color: var(--text-faint); cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base);
  }
  .fp-cancel:hover { color: var(--text-muted); border-color: var(--border-dim); }
  .fp-new {
    width: 100%; padding: 6px var(--sp-3); border-radius: var(--radius-sm);
    font-size: var(--text-xs); color: var(--text-faint); background: none; border: none;
    cursor: pointer; text-align: left; transition: color var(--t-fast), background var(--t-fast);
  }
  .fp-new:hover { color: var(--text-secondary); background: var(--bg-overlay); }

  .dl-wrap { position: relative; }
  .dl-dropdown {
    position: absolute; top: calc(100% + 4px); right: 0; min-width: 220px;
    background: var(--bg-raised); border: 1px solid var(--border-base);
    border-radius: var(--radius-lg); padding: var(--sp-1); z-index: var(--z-dropdown);
    box-shadow: 0 8px 32px rgba(0,0,0,0.5);
    animation: scaleIn 0.1s ease both; transform-origin: top right;
  }
  .dl-section-label {
    padding: 6px var(--sp-3) 4px; font-family: var(--font-ui); font-size: var(--text-2xs);
    color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase;
  }
  .dl-next-row { display: flex; gap: 4px; padding: 2px var(--sp-2) var(--sp-2); }
  .dl-next-btn {
    flex: 1; display: flex; align-items: center; justify-content: center; gap: 5px;
    padding: 5px 6px; border-radius: var(--radius-md); border: 1px solid var(--border-dim);
    background: var(--bg-overlay); color: var(--text-secondary);
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); cursor: pointer;
    transition: background var(--t-fast), border-color var(--t-fast), color var(--t-fast);
  }
  .dl-next-btn:hover:not(:disabled) { background: var(--accent-muted); border-color: var(--accent-dim); color: var(--accent-fg); }
  .dl-next-btn:disabled { opacity: 0.3; cursor: default; }
  .dl-next-sub { font-size: var(--text-2xs); color: var(--text-faint); }
  .dl-divider { height: 1px; background: var(--border-dim); margin: var(--sp-1) var(--sp-2); }
  .dl-item {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    width: 100%; padding: 7px var(--sp-3); border-radius: var(--radius-md);
    font-size: var(--text-sm); color: var(--text-secondary); background: none; border: none;
    cursor: pointer; text-align: left; transition: background var(--t-fast), color var(--t-fast);
  }
  .dl-item:hover:not(:disabled) { background: var(--bg-overlay); color: var(--text-primary); }
  .dl-item:disabled { opacity: 0.3; cursor: default; }
  .dl-item.dl-item-danger { color: var(--color-error); }
  .dl-item.dl-item-danger:hover:not(:disabled) { background: var(--color-error-bg); }
  .dl-item-sub { font-size: var(--text-xs); color: var(--text-faint); }
  .dl-range-row { display: flex; align-items: center; gap: 4px; padding: 7px var(--sp-2); }
  .dl-range-back {
    display: flex; align-items: center; justify-content: center;
    width: 20px; height: 20px; border-radius: var(--radius-sm);
    border: 1px solid var(--border-dim); background: none; color: var(--text-faint); font-size: 14px; cursor: pointer;
  }
  .dl-range-back:hover { color: var(--text-muted); background: var(--bg-overlay); }
  .dl-range-input {
    flex: 1; min-width: 0; padding: 4px 8px; background: var(--bg-overlay);
    border: 1px solid var(--border-strong); border-radius: var(--radius-sm);
    color: var(--text-secondary); font-family: var(--font-ui); font-size: var(--text-xs);
    outline: none; text-align: center;
  }
  .dl-range-input:focus { border-color: var(--border-focus); }
  .dl-range-sep { color: var(--text-faint); font-size: var(--text-xs); }
  .dl-range-go {
    padding: 4px 10px; border-radius: var(--radius-sm);
    border: 1px solid var(--accent-dim); background: var(--accent-muted); color: var(--accent-fg);
    font-family: var(--font-ui); font-size: var(--text-xs); cursor: pointer;
  }
  .dl-range-go:disabled { opacity: 0.3; cursor: default; }
  .dl-unified-btn { gap: 5px; padding: 0 8px; width: auto; min-width: 28px; }
  .dl-unified-count {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    color: var(--text-faint); transition: color var(--t-base);
  }
  .dl-unified-btn:hover .dl-unified-count,
  .dl-unified-btn.active .dl-unified-count { color: var(--text-secondary); }
  .dl-unified-btn.dl-has-count { color: var(--accent-fg); border-color: var(--accent-dim); background: var(--accent-muted); }
  .dl-unified-btn.dl-has-count .dl-unified-count { color: var(--accent-fg); opacity: 0.8; }
  .dl-unified-btn.dl-has-count:hover { background: var(--accent-muted); border-color: var(--accent); opacity: 0.9; }
  .dl-unified-btn.active { color: var(--accent-fg); border-color: var(--accent-dim); background: var(--accent-muted); }

  .sel-count {
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted);
    letter-spacing: var(--tracking-wide); padding: 0 var(--sp-1);
  }
  .sel-action-btn {
    display: flex; align-items: center; justify-content: center;
    width: 26px; height: 26px; border-radius: var(--radius-sm);
    border: 1px solid var(--border-dim); background: none; color: var(--text-muted); cursor: pointer;
    transition: color var(--t-base), background var(--t-base), border-color var(--t-base);
  }
  .sel-action-btn:hover { color: var(--text-primary); background: var(--bg-raised); border-color: var(--border-strong); }
  .sel-action-danger { color: var(--color-error) !important; }
  .sel-action-danger:hover { background: var(--color-error-bg) !important; border-color: var(--color-error) !important; }

  .scan-filter-wrap { position: relative; }
  .scan-filter-panel {
    position: absolute; top: calc(100% + 6px); right: 0; z-index: var(--z-dropdown); min-width: 200px;
    background: var(--bg-raised); border: 1px solid var(--border-base);
    border-radius: var(--radius-lg); padding: var(--sp-1);
    box-shadow: 0 8px 32px rgba(0,0,0,0.5);
    animation: scaleIn 0.1s ease both; transform-origin: top right;
  }
  .scan-filter-header { display: flex; align-items: center; justify-content: space-between; padding: 4px 8px 6px; }
  .scan-filter-clear {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    color: var(--text-faint); background: none; border: none; cursor: pointer; padding: 0;
    transition: color var(--t-base);
  }
  .scan-filter-clear:hover { color: var(--color-error); }
  .scan-filter-divider { height: 1px; background: var(--border-dim); margin: 0 2px 4px; }
  .scan-filter-section { margin-top: 4px; }
  .scan-filter-title { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); padding-left: 2px; }
  .scan-filter-item {
    display: flex; align-items: center; gap: var(--sp-2); width: 100%;
    padding: 7px 10px; border-radius: var(--radius-sm); border: none; background: transparent;
    color: var(--text-muted); font-family: var(--font-ui); font-size: var(--text-xs);
    cursor: pointer; text-align: left;
    transition: background var(--t-base), color var(--t-base);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .scan-filter-item:hover { background: var(--bg-overlay); color: var(--text-primary); }
  .scan-filter-item-active { color: var(--accent-fg); background: var(--accent-muted); }
  .scan-filter-item-active:hover { background: var(--accent-dim); }
  .scan-filter-tabs {
    display: flex; gap: 2px; background: var(--bg-overlay);
    border: 1px solid var(--border-base); border-radius: var(--radius-sm); padding: 2px;
  }
  .scan-filter-tab {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    padding: 2px 8px; border-radius: 2px; border: none; background: none;
    color: var(--text-faint); cursor: pointer; transition: color var(--t-fast), background var(--t-fast);
  }
  .scan-filter-tab:hover { color: var(--text-muted); }
  .scan-filter-tab.scan-filter-tab-active { background: var(--bg-surface); color: var(--text-primary); box-shadow: 0 1px 3px rgba(0,0,0,0.3); }
  .scan-filter-force-row { display: flex; align-items: center; justify-content: space-between; padding: 5px 10px; }
  .scan-filter-force-label {
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted);
    letter-spacing: var(--tracking-wide); cursor: default;
    text-decoration: underline; text-decoration-style: dotted;
    text-decoration-color: var(--border-strong); text-underline-offset: 3px;
  }
  .scan-force-toggle {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    padding: 2px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border-dim);
    background: none; color: var(--text-faint); cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .scan-force-toggle:hover { color: var(--text-muted); border-color: var(--border-strong); }
  .scan-force-toggle.scan-force-on { color: var(--accent-fg); border-color: var(--accent-dim); background: var(--accent-muted); }
  .scan-filter-check {
    width: 13px; height: 13px; border-radius: 2px; border: 1px solid var(--border-strong);
    background: transparent; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center; color: var(--bg-base);
    transition: background var(--t-base), border-color var(--t-base);
  }
  .scan-filter-check-on    { background: var(--accent); border-color: var(--accent); }
  .scan-filter-check-block { background: var(--color-error); border-color: var(--color-error); }
  .scan-filter-item-block  { color: var(--color-error) !important; background: color-mix(in srgb, var(--color-error) 8%, transparent) !important; }
  .scan-filter-item-block:hover { background: color-mix(in srgb, var(--color-error) 14%, transparent) !important; }

  @keyframes scaleIn { from { opacity: 0; transform: scale(0.97) } to { opacity: 1; transform: scale(1) } }
</style>