<script lang="ts">
  import { Trash, Folder, FolderPlus, FolderMinus, ImageSquare, Play, ArrowCounterClockwise } from 'phosphor-svelte'
  import MediaItem, { type MediaAction, type MediaFacts } from '#lib/components/shared/manga/MediaItem.svelte'
  import { libraryBadges, progressOf, resumeKind, sortFact } from '#lib/core/mediaInfo.ts'
  import { resumeLabel, sortFactText, trackerFacts } from '#lib/components/shared/manga/mediaText.ts'
  import { continueReading } from '#lib/state/continueReading.ts'
  import VirtualGrid from '#lib/components/shared/ui/VirtualGrid.svelte'
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import { DEFAULT_KEYBINDS } from '#lib/core/keybinds/defaultBinds.ts'
  import { keybindLabel } from '#lib/core/keybinds/keybindEngine.ts'
  import { libraryState } from '#lib/state/library.svelte.ts'
  import type { Manga } from '#lib/types/index.ts'
  import type { Folder as FolderType } from '#lib/server-adapters/types.ts'
  import type { LibraryViewMode } from '#lib/state/library.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'

  interface Props {
    items:                  Manga[]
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
    items, loading, selectMode, selected, tab,
    visibleFolders, bulkWorking, viewMode,
    onCardClick, onCardContextMenu, onToggleItem, onExtendSelection, onSelectAll, onExitSelect,
    onBulkRemove, onBulkRemoveFromFolder, onBulkMove, onViewModeChange,
  }: Props = $props()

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
    {selectMode}
    selected={selected.has(m.id)}
    eager
    onclick={(e) => onCardClick(e, m)}
    oncontextmenu={(e) => onCardContextMenu(e, m)}
    oncontinue={() => continueReading(m)}
  />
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

{:else if items.length === 0}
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
    minItemWidth={145}
    estimateHeight={(w) => viewMode === 'list' ? 80 : w * 1.5 + 48}
    resetKey={tab}
    {item}
  />
{/if}


<style>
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
