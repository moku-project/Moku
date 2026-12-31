<script lang="ts">
  import { onIntent } from '#lib/core/ui/intent.ts'
  import { prefetchSeries } from '#lib/state/series.svelte.ts'
  import { cardWidth } from '#lib/core/ui/cardSize.ts'
  import { Check, CheckSquare, Trash, Folder, FolderPlus, FolderMinus, ImageSquare, X } from 'phosphor-svelte'
  import { contentTypeIcon } from '#lib/components/shared/contentTypes.ts'
  import { pressOnKey } from '#lib/core/ui/pressable.ts'
  import Thumbnail from '#lib/components/shared/manga/Thumbnail.svelte'
  import VirtualGrid from '#lib/components/shared/ui/VirtualGrid.svelte'
  import TrackerLogo from '#lib/components/tracking/TrackerLogo.svelte'
  import TrackerPanel from '#lib/components/series/panels/TrackerPanel.svelte'
  import { resolvedCover } from '#lib/core/cover/coverResolver.ts'
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import { trackerState, statusLabel } from '#lib/state/trackers.svelte.ts'
  import { trackingState } from '#lib/state/tracking.svelte.ts'
  import { loadLibrary } from '#lib/state/library.svelte.ts'
  import type { Manga } from '#lib/types/index.ts'
  import type { Folder as FolderType } from '#lib/server-adapters/types.ts'
  import type { LibraryViewMode } from '#lib/state/library.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { statusKey } from '#lib/core/util.ts'
  import { holdForMenu } from '#lib/core/ui/touchscreen.ts'
  import { onOutside } from '#lib/core/ui/outside.ts'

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
    // Space outside select mode, which starts selecting with the title.
    onSelectKey:            (m: Manga) => void
    onExtendSelection:      (order: string[], from: string, to: string) => void
    onCardContextMenu:      (e: MouseEvent, m: Manga) => void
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
    onCardClick, onSelectKey, onExtendSelection, onCardContextMenu, onSelectAll, onExitSelect,
    onBulkRemove, onBulkRemoveFromFolder, onBulkMove, onViewModeChange,
  }: Props = $props()

  const isFolderTab = $derived(tab !== 'library' && tab !== 'downloaded')
  const allSelected = $derived(items.length > 0 && items.every(m => selected.has(m.id)))

  let movePanelOpen = $state(false)
  let trackManga = $state<Manga | null>(null)

  function cardKey(e: KeyboardEvent & { currentTarget: EventTarget & HTMLElement }, m: Manga) {
    if (e.key !== ' ' || selectMode || e.target !== e.currentTarget) return pressOnKey(e)
    e.preventDefault()
    onSelectKey(m)
  }

  const statsAlways = $derived(settingsState.settings.libraryStatsAlways ?? false)
  const cropCovers  = $derived(settingsState.settings.libraryCropCovers  ?? true)
  const dimFinished = $derived(settingsState.settings.libraryDimFinished ?? false)
  const caughtUp   = (m: Manga) => !m.unreadCount && (m.chapters?.totalCount ?? 0) > 0
  const statusOf   = (m: Manga) => statusKey(m.status ?? '')
  const finished   = (m: Manga) => caughtUp(m) && (statusOf(m) === 'COMPLETED' || statusOf(m) === 'CANCELLED')

  const showTypeTag = $derived(
    !settingsState.settings.contentTypeFilter || settingsState.settings.contentTypeFilter === 'all',
  )

  function onContentClick(e: MouseEvent) {
    if (selectMode && !(e.target as HTMLElement).closest('.card, .row')) onExitSelect()
  }

</script>

{#if selectMode}
  <div class="select-bar">
    <span class="sel-count">{t('library.grid.selectedCount', { count: selected.size })}</span>
    <button class="sel-text-btn" onclick={onSelectAll}>{allSelected ? t('library.grid.deselectAll') : t('library.grid.selectAll')}</button>
    <div class="sel-right">
      {#if visibleFolders.length > 0}
        <div class="move-wrap" {@attach movePanelOpen && onOutside(() => (movePanelOpen = false))}>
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
      <button class="sel-icon-btn" title={t('library.grid.exitSelect')} aria-label={t('library.grid.exitSelect')} onclick={onExitSelect}>
        <X size={14} weight="bold" />
      </button>
    </div>
  </div>
{/if}

{#snippet listRow(m: Manga, _i: number, tabindex: number, _w: number, onScreen: boolean)}
  {@const isSelected  = selected.has(m.id)}
  <div role="button" {tabindex}
    class="row"
    class:row-selected={isSelected}
    class:dim={dimFinished && finished(m)}
    class:select-mode={selectMode}
    onclick={(e) => onCardClick(e, m)}
    {@attach onIntent(() => prefetchSeries(m))}
    onkeydown={(e) => cardKey(e, m)}
    oncontextmenu={(e) => onCardContextMenu(e, m)}
    use:holdForMenu
  >
    <div class="thumb" class:cover-contain={!cropCovers}>
      <Thumbnail src={resolvedCover(m.id, m.thumbnailUrl)} fallbackSrc={m.metadata?.coverUrl} alt={m.title} class="thumb-img" width={40} id={m.id} contentType={m.contentType} loading="eager" priority={onScreen ? 1 : -1} />
    </div>
    <div class="info">
      <span class="row-title">{m.title}</span>
      <div class="row-badges">
        {#if m.trackLinks?.length}
          <button class="row-track" title={t('library.grid.manageTracking')} onclick={(e) => { e.stopPropagation(); trackManga = m }}>
            <TrackerLogo trackerKey={m.trackLinks[0].trackerKey} size={13} />
          </button>
        {/if}
        {#if statusOf(m) === 'COMPLETED'}<span class="badge badge-done">{t('library.grid.badgeCompleted')}</span>{/if}
        {#if caughtUp(m)}<span class="badge badge-done badge-icon" title={t('library.grid.caughtUp')}><Check size={10} weight="bold" /></span>{/if}
        {#if m.downloadCount}
          <span class="badge badge-dl" class:badge-dl-new={m.unreadCount}>↓ {m.downloadCount}</span>
        {/if}
      </div>
    </div>
    {#if selectMode}
      <div class="row-select" aria-hidden="true">
        <div class="select-check" class:checked={isSelected}>
          {#if isSelected}
            <CheckSquare size={18} weight="fill" />
          {:else}
            <div class="check-empty"></div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
{/snippet}

{#snippet gridCard(m: Manga, _i: number, tabindex: number, width: number, onScreen: boolean)}
  {@const isSelected  = selected.has(m.id)}
  <div role="button" {tabindex}
    class="card"
    class:card-selected={isSelected}
    class:dim={dimFinished && finished(m)}
    class:select-mode={selectMode}
    class:stats-always={statsAlways}
    onclick={(e) => onCardClick(e, m)}
    {@attach onIntent(() => prefetchSeries(m))}
    onkeydown={(e) => cardKey(e, m)}
    oncontextmenu={(e) => onCardContextMenu(e, m)}
    use:holdForMenu
  >
    <div class="cover-wrap" class:cover-contain={!cropCovers}>
      <Thumbnail src={resolvedCover(m.id, m.thumbnailUrl)} fallbackSrc={m.metadata?.coverUrl} alt={m.title} class="cover" {width} id={m.id} contentType={m.contentType} loading="eager" priority={onScreen ? 1 : -1} />
      {#if showTypeTag && m.contentType}
        {@const TypeIcon = contentTypeIcon(m.contentType)}
        <span class="type-tag" title={m.contentType}>
          <TypeIcon size={12} weight="fill" />
        </span>
      {/if}
      <div class="badges">
        {#if statusOf(m) === 'COMPLETED'}<span class="badge badge-done">{t('library.grid.badgeCompleted')}</span>{/if}
        {#if caughtUp(m)}<span class="badge badge-done badge-icon" title={t('library.grid.caughtUp')}><Check size={10} weight="bold" /></span>{/if}
        {#if m.downloadCount}
          <span class="badge badge-dl" class:badge-dl-new={m.unreadCount}>↓ {m.downloadCount}</span>
        {/if}
      </div>
      {#if m.trackLinks?.length}
        {@const link = m.trackLinks[0]}
        {@const total = link.totalChapters || 0}
        {@const statusText = statusLabel(link.status, trackerState.byKey(link.trackerKey), m.contentType)}
        <button
          class="track-strip"
          title={m.trackLinks.length > 1
            ? t('library.grid.trackStatusMore', { status: statusText, read: link.lastChapterRead, total: total || '?', more: m.trackLinks.length - 1 })
            : t('library.grid.trackStatus', { status: statusText, read: link.lastChapterRead, total: total || '?' })}
          onclick={(e) => { e.stopPropagation(); trackManga = m }}
        >
          <TrackerLogo trackerKey={link.trackerKey} size={14} />
          <span class="track-text">{statusText} · {link.lastChapterRead}/{total || '?'}</span>
        </button>
      {/if}
      {#if selectMode}
        <div class="select-overlay" aria-hidden="true">
          <div class="select-check" class:checked={isSelected}>
            {#if isSelected}
              <CheckSquare size={20} weight="fill" />
            {:else}
              <div class="check-empty"></div>
            {/if}
          </div>
        </div>
      {/if}
    </div>
    <p class="title">{m.title}</p>
  </div>
{/snippet}

{#if loading}
  <div class="content">
    {#if viewMode === 'list'}
      <div class="list-skeleton">
        {#each Array(12) as _}
          <div class="row row-skeleton">
            <div class="thumb skeleton"></div>
            <div class="info">
              <div class="skeleton line-skeleton" style:width="55%"></div>
              <div class="skeleton line-skeleton" style:width="25%"></div>
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="grid" style:--card-min="{cardWidth(settingsState.settings.libraryCardSize)}px">
        {#each Array(12) as _}
          <div class="card-skeleton">
            <div class="cover-skeleton skeleton"></div>
            <div class="title-skeleton skeleton"></div>
          </div>
        {/each}
      </div>
    {/if}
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
    onExtend={onExtendSelection}
    class="library-scroll {viewMode === 'list' ? 'library-list' : ''}"
    onclick={onContentClick}
    label={t('nav.library')}
    isSelected={selectMode ? (m) => selected.has(m.id) : undefined}
    {items}
    key={(m) => m.id}
    columns={viewMode === 'list' ? 1 : undefined}
    minItemWidth={cardWidth(settingsState.settings.libraryCardSize)}
    estimateHeight={(w) => viewMode === 'list' ? 80 : w * 1.5 + 48}
    resetKey={tab}
    item={viewMode === 'list' ? listRow : gridCard}
  />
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
  .content, :global(.library-scroll) {
    flex: 1; overflow-y: auto;
    padding: var(--sp-5) var(--sp-6) var(--sp-6);
    -webkit-overflow-scrolling: touch; scrollbar-gutter: stable;
  }
  :global(.library-scroll) { --vg-gap: var(--sp-4); }
  :global(.library-scroll.library-list) { --vg-gap: var(--sp-2); }

  .select-bar {
    display: flex; align-items: center; gap: var(--sp-2);
    padding: var(--sp-2) var(--sp-6);
    background: var(--bg-raised); border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0; z-index: var(--z-raised); position: relative;
    animation: fadeIn var(--t-fast) backwards;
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
    border: 1px solid var(--edge-dim); background: var(--bg-raised);
    color: var(--text-muted); cursor: pointer; flex-shrink: 0;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .sel-icon-btn:disabled { opacity: 0.35; cursor: not-allowed; }
  .sel-icon-btn:hover:not(:disabled) { color: var(--text-primary); border-color: var(--edge-strong); }
  .sel-icon-danger:hover:not(:disabled) {
    color: var(--color-error, #e05c5c);
    border-color: color-mix(in srgb, var(--color-error, #e05c5c) 40%, transparent);
    background: color-mix(in srgb, var(--color-error, #e05c5c) 8%, transparent);
  }

  .move-wrap { position: relative; }

  .move-panel {
    min-width: 180px; background: var(--bg-raised);
    border: 1px solid var(--edge-base); border-radius: var(--radius-lg);
    padding: var(--sp-1); box-shadow: 0 8px 32px rgba(0,0,0,0.5);
    animation: fadeIn var(--t-fast) backwards;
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
    grid-template-columns: repeat(auto-fill, minmax(var(--card-min), 1fr));
    gap: var(--sp-4);
  }

  .row {
    display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3);
    background: var(--bg-raised); border: 1px solid var(--edge-dim); border-radius: var(--radius-md);
    width: 100%; cursor: pointer; text-align: left;
    transition: border-color var(--t-fast), background var(--t-fast);
  }
  .row:not(.select-mode):hover { border-color: var(--edge-strong); background: var(--bg-elevated); }
  .row.select-mode { cursor: default; }
  .row.row-selected { background: color-mix(in srgb, var(--accent) 8%, transparent); border-color: var(--edge-accent-dim); }
  .row.row-selected .row-title { color: var(--accent-fg); }

  .thumb {
    width: 36px; height: 54px; border-radius: var(--radius-sm); overflow: hidden;
    background: var(--bg-overlay); flex-shrink: 0; border: 1px solid var(--edge-dim);
  }
  :where(.thumb) :global(.thumb-img) { width: 100%; height: 100%; object-fit: cover; }
  .thumb.cover-contain :global(.thumb-img) { object-fit: contain; }

  .info { flex: 1; display: flex; flex-direction: column; gap: 4px; overflow: hidden; min-width: 0; }
  .row-title {
    font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-secondary);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    transition: color var(--t-base);
  }

  .row-badges { display: flex; align-items: center; gap: 6px; }

  .row-select { flex-shrink: 0; display: flex; align-items: center; }

  .card { background: none; border: none; padding: 0; cursor: pointer; text-align: left; }
  .row:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .card:focus-visible { outline: none; }
  .card:focus-visible .cover-wrap { outline: 2px solid var(--accent); outline-offset: 2px; }
  .card:not(.select-mode):hover .cover-wrap { --ring: var(--border-strong); }
  .card:not(.select-mode):hover .cover-wrap :global(.cover) { filter: brightness(1.06); }
  .card:not(.select-mode):hover .title, .card:focus-visible .title { color: var(--text-primary); }
  .card.select-mode { cursor: default; }
  .card.card-selected .cover-wrap { outline: 2px solid var(--accent); outline-offset: 2px; }
  .card.card-selected .title { color: var(--accent-fg); }

  .cover-wrap {
    position: relative; aspect-ratio: 2/3; overflow: hidden;
    border-radius: var(--radius-md); background: var(--bg-raised);
    --ring: var(--border-dim);
    box-shadow: 0 0 0 rgba(0,0,0,0);
    transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .card:not(.select-mode):hover .cover-wrap {
    transform: translateY(-4px) scale(1.02);
    box-shadow: 0 10px 24px rgba(0,0,0,0.35);
  }
  .card:not(.select-mode):active .cover-wrap {
    transform: translateY(-1px) scale(0.99);
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    transition-duration: 0.08s;
  }
  @media (prefers-reduced-motion: reduce) {
    .cover-wrap { transition: box-shadow var(--t-slow); }
    .card:not(.select-mode):hover .cover-wrap, .card:not(.select-mode):active .cover-wrap { transform: none; }
  }
  /* A ring over the cover rather than a border, which the tracker strip couldn't cover. */
  .cover-wrap::after {
    content: ''; position: absolute; inset: 0; z-index: 1; pointer-events: none;
    border-radius: inherit; box-shadow: inset 0 0 0 1px var(--ring);
    transition: box-shadow var(--t-base);
  }

  .type-tag {
    position: absolute; top: 5px; left: 5px; z-index: 2;
    display: flex; align-items: center; justify-content: center;
    width: 20px; height: 20px; border-radius: var(--radius-sm);
    color: #fff; background: rgba(0,0,0,0.62);
    border: 1px solid color-mix(in srgb, #fff 7.2%, transparent);
  }

  :where(.cover-wrap) :global(.cover) { width: 100%; height: 100%; object-fit: cover; display: block; transition: filter var(--t-base); }
  .cover-contain :global(.cover) { object-fit: contain; }

  .badges {
    position: absolute; top: 5px; right: 5px; z-index: 3;
    display: flex; flex-direction: column; align-items: flex-end; gap: 4px;
    opacity: 0; pointer-events: none; transition: opacity var(--t-slow);
  }
  .card:not(.select-mode):hover .badges { opacity: 1; }
  .stats-always .badges { opacity: 1; }

  .badge {
    font-family: var(--font-ui); font-size: 9.5px; font-weight: 700;
    letter-spacing: 0.04em; line-height: 1; padding: 3px 7px;
    border-radius: var(--radius-sm); white-space: nowrap;
    box-shadow: 0 1px 6px rgba(0,0,0,0.5);
  }
  .badge-done   { background: rgba(0,0,0,0.62); color: rgba(255,255,255,0.92); border: 1px solid rgba(255,255,255,0.22); }
  .badge-icon   { display: inline-flex; padding: 3px 4px; }
  .badge-dl     { background: rgba(0,0,0,0.62); color: rgba(255,255,255,0.82); border: 1px solid rgba(255,255,255,0.18); }
  .badge-dl-new { background: var(--color-success); color: var(--accent-contrast); border-color: transparent; }

  .track-strip {
    position: absolute; left: 0; right: 0; bottom: 0; z-index: 3;
    display: flex; align-items: center; gap: 5px;
    padding: 6px 7px 7px; border: none; cursor: pointer; text-align: left;
    background: linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.45) 65%, transparent 100%);
  }
  .track-text {
    flex: 1; min-width: 0;
    font-family: var(--font-ui); font-size: 9.5px; font-weight: 600;
    letter-spacing: 0.03em; color: #fff;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .track-strip:hover .track-text { text-decoration: underline; }

  .row-track { display: inline-flex; padding: 0; border: none; background: none; cursor: pointer; }

  .select-overlay {
    position: absolute; inset: 0; z-index: 3;
    background: rgba(0,0,0,0.18);
    display: flex; align-items: flex-start; justify-content: flex-end;
    padding: 6px; pointer-events: none;
  }
  .select-check { color: var(--text-faint); opacity: 0.7; transition: color var(--t-base), opacity var(--t-base); }
  .select-check.checked { color: var(--accent-fg); opacity: 1; }
  .check-empty {
    width: 20px; height: 20px; border-radius: 4px;
    border: 2px solid var(--text-faint); background: rgba(0,0,0,0.3);
  }

  .title {
    margin: var(--sp-2) 0 0; font-size: var(--text-sm);
    color: var(--text-secondary); line-height: var(--leading-tight);
    display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical;
    overflow: hidden; height: 2lh;
    transition: color var(--t-base);
  }

  .card-skeleton { font-size: var(--text-sm); line-height: var(--leading-tight); }
  .cover-skeleton { aspect-ratio: 2/3; border-radius: var(--radius-md); }
  .title-skeleton { height: 12px; margin: var(--sp-2) 0 calc(2lh - 12px); width: 80%; border-radius: var(--radius-sm); }
  .list-skeleton { display: flex; flex-direction: column; gap: var(--sp-2); }
  .row-skeleton { pointer-events: none; }
  .line-skeleton { height: 12px; border-radius: var(--radius-sm); }
  .skeleton { background: var(--bg-raised); animation: pulse 1.4s ease infinite; }

  .empty {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--sp-2); min-height: 50vh; padding: var(--sp-8);
    color: var(--text-faint); text-align: center;
  }
  .empty-title { font-size: var(--text-base); color: var(--text-secondary); }
  .empty-sub { font-family: var(--font-ui); font-size: var(--text-sm); letter-spacing: var(--tracking-wide); }

  @keyframes pulse  { 0%, 100% { opacity: 1 } 50% { opacity: 0.4 } }
  .dim :is(:global(.cover), :global(.thumb-img)) { opacity: 0.35; transition: opacity var(--t-base); }
  .dim:is(:hover, :focus-visible, .card-selected, .row-selected) :is(:global(.cover), :global(.thumb-img)) { opacity: 1; }
</style>
