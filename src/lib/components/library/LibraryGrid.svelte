<script lang="ts">
  import { Trash, Folder, FolderPlus, FolderMinus, ImageSquare } from 'phosphor-svelte'
  import MediaItem from '#lib/components/shared/manga/MediaItem.svelte'
  import { libraryBadges } from '#lib/core/mediaBadges.ts'
  import VirtualGrid from '#lib/components/shared/ui/VirtualGrid.svelte'
  import TrackerLogo from '#lib/components/tracking/TrackerLogo.svelte'
  import TrackerPanel from '#lib/components/series/panels/TrackerPanel.svelte'
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import { trackerState, statusLabel } from '#lib/state/trackers.svelte.ts'
  import { trackingState } from '#lib/state/tracking.svelte.ts'
  import { loadLibrary } from '#lib/state/library.svelte.ts'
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
    onCardClick, onCardContextMenu, onSelectAll, onExitSelect,
    onBulkRemove, onBulkRemoveFromFolder, onBulkMove, onViewModeChange,
  }: Props = $props()

  const isFolderTab = $derived(tab !== 'library' && tab !== 'downloaded')

  let movePanelOpen = $state(false)
  let trackManga = $state<Manga | null>(null)
  // The focused card stays mounted when scrolled away, so focus isn't lost.
  let focusedId = $state<string | null>(null)

  const trackIcon = (key: string) => trackerState.list.find(tr => tr.key === key)?.iconUrl ?? null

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

{#snippet trackStrip(m: Manga)}
  {@const link = m.trackLinks![0]}
  {@const total = link.totalChapters || m.chapters?.totalCount || 0}
  {@const statusText = statusLabel(link.status, trackerState.byKey(link.trackerKey), m.contentType)}
  <button
    class="track-strip"
    title={m.trackLinks!.length > 1
      ? t('library.grid.trackStatusMore', { status: statusText, read: link.lastChapterRead, total: total || '?', more: m.trackLinks!.length - 1 })
      : t('library.grid.trackStatus', { status: statusText, read: link.lastChapterRead, total: total || '?' })}
    onclick={(e) => { e.stopPropagation(); trackManga = m }}
  >
    <TrackerLogo trackerKey={link.trackerKey} iconUrl={trackIcon(link.trackerKey)} size={14} />
    <span class="track-text">{statusText} · {link.lastChapterRead}/{total || '?'}</span>
  </button>
{/snippet}

{#snippet trackButton(m: Manga)}
  <button class="row-track" title={t('library.grid.manageTracking')} onclick={(e) => { e.stopPropagation(); trackManga = m }}>
    <TrackerLogo trackerKey={m.trackLinks![0].trackerKey} iconUrl={trackIcon(m.trackLinks![0].trackerKey)} size={13} />
  </button>
{/snippet}

{#snippet item(m: Manga)}
  {@const list = viewMode === 'list'}
  <MediaItem
    manga={m}
    layout={list ? 'row' : 'card'}
    badges={libraryBadges(m, { typeTag: showTypeTag && !list, statsAlways })}
    fit={cropCovers ? 'cover' : 'contain'}
    {selectMode}
    selected={selected.has(m.id)}
    eager
    accessory={m.trackLinks?.length ? (list ? trackButton : trackStrip) : undefined}
    onclick={(e) => onCardClick(e, m)}
    oncontextmenu={(e) => onCardContextMenu(e, m)}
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
    role="presentation"
    onclick={onContentClick}
    onfocusin={(e) => focusedId = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id ?? null}
    onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) focusedId = null }}
    {items}
    key={(m) => m.id}
    columns={viewMode === 'list' ? 1 : undefined}
    minItemWidth={145}
    estimateHeight={(w) => viewMode === 'list' ? 80 : w * 1.5 + 48}
    keepMounted={focusedId}
    resetKey={tab}
    {item}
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
