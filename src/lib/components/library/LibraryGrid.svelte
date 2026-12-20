<script lang="ts">
  import { Trash, Folder, FolderPlus, FolderMinus, ImageSquare, Play, ArrowCounterClockwise, CaretDown } from 'phosphor-svelte'
  import MediaItem, { type MediaAction, type MediaFacts } from '#lib/components/shared/manga/MediaItem.svelte'
  import { libraryBadges, progressOf, resumeKind, sortFact } from '#lib/core/mediaInfo.ts'
  import { resumeLabel, sortFactText, statusText, trackerFacts } from '#lib/components/shared/manga/mediaText.ts'
  import type { LibraryGroup, LibrarySection } from '#lib/core/librarySections.ts'
  import type { Segment } from '#lib/core/grid/layout.ts'
  import type { MessageKey } from '#lib/i18n/index.svelte.ts'
  import { continueReading } from '#lib/state/continueReading.ts'
  import VirtualGrid from '#lib/components/shared/ui/VirtualGrid.svelte'
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import { DEFAULT_KEYBINDS } from '#lib/core/keybinds/defaultBinds.ts'
  import { keybindLabel } from '#lib/core/keybinds/keybindEngine.ts'
  import { clampCardSize } from '#lib/core/grid/cardSize.ts'
  import { libraryState } from '#lib/state/library.svelte.ts'
  import type { Manga } from '#lib/types/index.ts'
  import type { Folder as FolderType } from '#lib/server-adapters/types.ts'
  import type { LibraryViewMode } from '#lib/state/library.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'

  interface Props {
    // The titles on screen, in section order without collapsed sections.
    items:                  Manga[]
    sections:               LibrarySection[]
    group:                  LibraryGroup
    collapsed:              Set<string>
    onToggleSection:        (key: string) => void
    loading:                boolean
    selectMode:             boolean
    selected:               Set<string>
    tab:                    string
    visibleFolders:         FolderType[]
    bulkWorking:            boolean
    viewMode:               LibraryViewMode
    onCardClick:            (e: MouseEvent, m: Manga) => void
    onCardContextMenu:      (e: MouseEvent, m: Manga) => void
    onToggleItem:           (m: Manga) => void
    onExtendSelection:      (from: number, to: number) => void
    onSelectAll:            () => void
    onExitSelect:           () => void
    onBulkRemove:           () => void
    onBulkRemoveFromFolder: () => void
    onBulkMove:             (folder: FolderType) => void
    onViewModeChange:       (mode: LibraryViewMode) => void
  }

  let {
    items, sections, group, collapsed, onToggleSection, loading, selectMode, selected, tab,
    visibleFolders, bulkWorking, viewMode,
    onCardClick, onCardContextMenu, onToggleItem, onExtendSelection, onSelectAll, onExitSelect,
    onBulkRemove, onBulkRemoveFromFolder, onBulkMove, onViewModeChange,
  }: Props = $props()

  const total = $derived(sections.reduce((n, s) => n + s.items.length, 0))
  const segments = $derived<Segment[] | undefined>(group === 'none' ? undefined
    : sections.map(s => ({ key: s.key, count: collapsed.has(s.key) ? 0 : s.items.length, header: true })))
  const byKey = $derived(new Map(sections.map(s => [s.key, s])))

  const SECTION_KEYS: Record<string, MessageKey> = {
    reading: 'library.sections.reading', unstarted: 'library.sections.unstarted', caughtUp: 'library.sections.caughtUp',
    today: 'library.sections.today', week: 'library.sections.week', month: 'library.sections.month',
    earlier: 'library.sections.earlier', never: 'library.sections.never',
    MANGA: 'nav.contentManga', NOVEL: 'nav.contentNovels', ANIME: 'nav.contentAnime',
  }

  // Left collapses and Right expands, as in a tree; Enter and Space toggle.
  function headerKey(e: KeyboardEvent, key: string) {
    const shut = collapsed.has(key)
    if ((e.key === 'ArrowLeft' && !shut) || (e.key === 'ArrowRight' && shut)) { e.preventDefault(); onToggleSection(key) }
  }

  function sectionName(s: LibrarySection): string {
    if (group === 'source') return s.name || t('library.sections.unknownSource')
    if (group === 'status') return statusText(s.key) ?? t('library.sections.unknownStatus')
    return SECTION_KEYS[s.key] ? t(SECTION_KEYS[s.key]) : s.key
  }

  const isFolderTab = $derived(tab !== 'library' && tab !== 'downloaded')

  let movePanelOpen = $state(false)

  const sortMode = $derived(libraryState.tabSort[tab]?.mode)

  function factsFor(m: Manga): MediaFacts {
    const fact = sortFactText(sortFact(m, sortMode))
    return { progress: progressOf(m), lines: fact ? [fact] : [], tracker: trackerFacts(m)[0] ?? null }
  }

  const hoverActions = $derived(settingsState.settings.mediaHoverActions ?? true)
  const continueKey  = $derived(keybindLabel({ ...DEFAULT_KEYBINDS, ...settingsState.settings.keybinds }.libraryContinue))

  function actionsFor(m: Manga): MediaAction[] {
    if (!hoverActions) return []
    const again = resumeKind(progressOf(m)) === 'reread'
    return [{ id: 'read', primary: true, label: resumeLabel(m), shortcut: continueKey, icon: again ? ArrowCounterClockwise : Play, run: () => continueReading(m) }]
  }

  const cardSize = $derived(clampCardSize(settingsState.settings.cardSize))
  let cellWidth = $state(0)

  const statsAlways = $derived(settingsState.settings.libraryStatsAlways ?? false)
  const cropCovers  = $derived(settingsState.settings.libraryCropCovers  ?? true)

  const showTypeTag = $derived(
    !settingsState.settings.contentTypeFilter || settingsState.settings.contentTypeFilter === 'all',
  )

  function onContentClick(e: MouseEvent) {
    if (selectMode && !(e.target as HTMLElement).closest('.mi')) onExitSelect()
  }

  function onDocDown(e: MouseEvent) {
    if (!(e.target as HTMLElement).closest('.move-wrap')) movePanelOpen = false
  }

  $effect(() => {
    if (!movePanelOpen) return
    document.addEventListener('mousedown', onDocDown, true)
    return () => document.removeEventListener('mousedown', onDocDown, true)
  })
</script>

{#if selectMode}
  <div class="select-bar">
    <span class="sel-count">{t('library.grid.selectedCount', { count: selected.size })}</span>
    <button class="sel-text-btn" onclick={onSelectAll}>{t('library.grid.selectAll')}</button>
    <div class="sel-right">
      {#if visibleFolders.length > 0}
        <div class="move-wrap">
          <button
            class="sel-icon-btn"
            title={t('library.grid.moveToFolder')}
            disabled={selected.size === 0 || bulkWorking}
            onclick={() => movePanelOpen = !movePanelOpen}
          >
            <FolderPlus size={14} weight="bold" />
          </button>
          {#if movePanelOpen}
            <div class="move-panel" role="menu">
              {#each visibleFolders as cat}
                <button
                  class="move-item"
                  role="menuitem"
                  onclick={() => { onBulkMove(cat); movePanelOpen = false }}
                >
                  <Folder size={12} weight="bold" />
                  {cat.name}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      {#if isFolderTab}
        <button
          class="sel-icon-btn"
          title={t('library.grid.removeFromFolder')}
          disabled={selected.size === 0 || bulkWorking}
          onclick={onBulkRemoveFromFolder}
        >
          <FolderMinus size={14} weight="bold" />
        </button>
      {/if}

      <button
        class="sel-icon-btn sel-icon-danger"
        title={t('library.menu.removeFromLibrary')}
        disabled={selected.size === 0 || bulkWorking}
        onclick={onBulkRemove}
      >
        <Trash size={14} weight="bold" />
      </button>
    </div>
  </div>
{/if}

{#snippet item(m: Manga)}
  {@const list = viewMode === 'list'}
  <MediaItem
    manga={m}
    layout={list ? 'row' : 'card'}
    badges={libraryBadges(m, { typeTag: showTypeTag && !list, statsAlways })}
    facts={factsFor(m)}
    actions={actionsFor(m)}
    fit={cropCovers ? 'cover' : 'contain'}
    coverWidth={list ? undefined : cellWidth || undefined}
    {selectMode}
    selected={selected.has(m.id)}
    eager
    onclick={(e) => onCardClick(e, m)}
    oncontextmenu={(e) => onCardContextMenu(e, m)}
    oncontinue={() => continueReading(m)}
  />
{/snippet}

{#snippet header(seg: Segment)}
  {@const s = byKey.get(seg.key)}
  {#if s}
    {@const shut = collapsed.has(s.key)}
    {@const name = sectionName(s)}
    <!-- Out of the tab order so the grid stays one tab stop; Ctrl+Up and Ctrl+Down jump between sections. -->
    <button
      type="button"
      class="section"
      class:shut
      tabindex="-1"
      aria-expanded={!shut}
      title={t(shut ? 'library.sections.expand' : 'library.sections.collapse', { name })}
      onclick={() => onToggleSection(s.key)}
      onkeydown={(e) => headerKey(e, s.key)}
    >
      <CaretDown size={14} weight="bold" class="section-caret" />
      <span class="section-name">{name}</span>
      <span class="section-count">{s.items.length}</span>
    </button>
  {/if}
{/snippet}

{#if loading}
  <div class="content">
    <div class="grid">
      {#each Array(12) as _}
        <div class="card-skeleton">
          <div class="cover-skeleton skeleton"></div>
          <div class="title-skeleton skeleton"></div>
        </div>
      {/each}
    </div>
  </div>

{:else if total === 0}
  <div class="content">
    <div class="empty">
      <ImageSquare size={26} weight="light" />
      <span class="empty-title">
        {tab === 'downloaded'
          ? t('library.grid.emptyDownloaded')
          : isFolderTab
            ? t('library.grid.emptyFolder')
            : t('library.grid.emptyLibrary')}
      </span>
      <span class="empty-sub">
        {tab === 'downloaded'
          ? t('library.grid.emptyDownloadedHint')
          : t('library.grid.emptyLibraryHint')}
      </span>
    </div>
  </div>

{:else}
  <!-- One instance for both views, so switching keeps the same titles in view. -->
  <VirtualGrid
    class="library-scroll {viewMode === 'list' ? 'library-list' : ''}"
    aria-label={t('nav.library')}
    aria-multiselectable={selectMode || undefined}
    onclick={onContentClick}
    onToggleItem={onToggleItem}
    onExtend={onExtendSelection}
    isSelected={selectMode ? (m) => selected.has(m.id) : undefined}
    {items}
    key={(m) => m.id}
    columns={viewMode === 'list' ? 1 : undefined}
    minItemWidth={cardSize}
    bind:cellWidth
    estimateHeight={(w) => viewMode === 'list' ? 80 : w * 1.5 + 48}
    resetKey={tab}
    {segments}
    headerHeight={viewMode === 'list' ? 34 : 38}
    headerGap={viewMode === 'list' ? 4 : 8}
    {item}
    {header}
  />
{/if}


<style>
  .section {
    display: flex; align-items: center; gap: var(--sp-2); height: 100%; width: 100%;
    padding: 0 var(--sp-1); border: none; border-bottom: 1px solid var(--border-dim); border-radius: var(--radius-sm) var(--radius-sm) 0 0;
    background: none; color: var(--text-primary); font-family: var(--font-sans); font-size: var(--text-lg);
    font-weight: var(--weight-semi); cursor: pointer; text-align: left;
  }
  .section:hover { background: var(--bg-overlay); }
  .section:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .section :global(.section-caret) { flex-shrink: 0; color: var(--text-faint); transition: transform var(--t-base); }
  .section.shut :global(.section-caret) { transform: rotate(-90deg); }
  .section-count { color: var(--text-faint); font-family: var(--font-ui); font-size: var(--text-sm); font-weight: var(--weight-normal); font-variant-numeric: tabular-nums; }
  .content, :global(.library-scroll) {
    flex: 1; overflow-y: auto;
    padding: var(--sp-5) var(--sp-6) var(--sp-6);
    -webkit-overflow-scrolling: touch;
  }
  :global(.library-scroll) { --vg-gap: var(--sp-4); }
  :global(.library-scroll.library-list) { --vg-gap: var(--sp-2); }

  .select-bar {
    display: flex; align-items: center; gap: var(--sp-2);
    padding: var(--sp-2) var(--sp-6);
    background: var(--bg-raised); border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0; z-index: var(--z-raised); position: relative;
    animation: fadeIn 0.1s ease both;
  }
  .sel-right { display: flex; align-items: center; gap: var(--sp-2); margin-left: auto; }
  .sel-count {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: var(--text-secondary); letter-spacing: var(--tracking-wide); white-space: nowrap;
  }
  .sel-text-btn {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: var(--text-faint); background: none; border: none;
    cursor: pointer; padding: 2px 4px; border-radius: var(--radius-sm);
    transition: color var(--t-base);
  }
  .sel-text-btn:hover { color: var(--text-primary); }
  .sel-icon-btn {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border-radius: var(--radius-md);
    border: 1px solid var(--border-dim); background: var(--bg-raised);
    color: var(--text-muted); cursor: pointer; flex-shrink: 0;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .sel-icon-btn:disabled { opacity: 0.35; cursor: not-allowed; }
  .sel-icon-btn:hover:not(:disabled) { color: var(--text-primary); border-color: var(--border-strong); }
  .sel-icon-danger:hover:not(:disabled) {
    color: var(--color-error, #e05c5c);
    border-color: color-mix(in srgb, var(--color-error, #e05c5c) 40%, transparent);
    background: color-mix(in srgb, var(--color-error, #e05c5c) 8%, transparent);
  }

  .move-wrap { position: relative; }

  .move-panel {
    min-width: 180px; background: var(--bg-raised);
    border: 1px solid var(--border-base); border-radius: var(--radius-lg);
    padding: var(--sp-1); box-shadow: 0 8px 32px rgba(0,0,0,0.5);
    animation: fadeIn 0.1s ease both;
    position: absolute; top: calc(100% + 4px); right: 0; z-index: var(--z-dropdown);
  }

  .move-item {
    display: flex; align-items: center; gap: var(--sp-2);
    width: 100%; padding: 7px 10px; border-radius: var(--radius-sm);
    border: none; background: transparent; color: var(--text-muted);
    font-family: var(--font-ui); font-size: var(--text-xs);
    cursor: pointer; text-align: left;
    transition: background var(--t-base), color var(--t-base);
  }
  .move-item:hover { background: var(--bg-overlay); color: var(--text-primary); }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
    gap: var(--sp-4);
  }

  .card-skeleton { padding: 0; }
  .cover-skeleton { aspect-ratio: 2/3; border-radius: var(--radius-md); }
  .title-skeleton { height: 12px; margin-top: var(--sp-2); width: 80%; border-radius: var(--radius-sm); }
  .skeleton { background: var(--bg-raised); animation: pulse 1.4s ease infinite; }

  .empty {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--sp-2); min-height: 50vh; padding: var(--sp-8);
    color: var(--text-faint); text-align: center;
  }
  .empty-title { font-size: var(--text-base); color: var(--text-secondary); }
  .empty-sub { font-family: var(--font-ui); font-size: var(--text-sm); letter-spacing: var(--tracking-wide); }

  @keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }
  @keyframes pulse  { 0%, 100% { opacity: 1 } 50% { opacity: 0.4 } }
</style>
