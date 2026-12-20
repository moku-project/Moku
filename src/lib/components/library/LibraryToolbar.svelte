<script lang="ts">
  import {
    MagnifyingGlass, Books, DownloadSimple, Folder, ArrowsClockwise,
    SortAscending, CaretUp, CaretDown, Star, X, CheckSquare, SquaresFour, Rows, Broadcast,
  } from "phosphor-svelte";
  import LibraryFilters from "./LibraryFilters.svelte";
  import { t, type MessageKey } from "#lib/i18n/index.svelte.ts";
  import type { Folder as FolderType } from "#lib/server-adapters/types.ts";
  import { LIBRARY_GROUPS, type LibraryGroup } from "#lib/core/librarySections.ts";
  import type { LibrarySortOption, LibrarySortDir, LibraryStatusFilter, LibraryTrackerStatusFilter, LibraryContentFilter, LibraryViewMode } from "#lib/state/library.svelte.ts";

  interface Props {
    tab:              string;
    tabSortMode:      LibrarySortOption;
    tabSortDir:       LibrarySortDir;
    tabGroup:         LibraryGroup;
    tabStatus:        LibraryStatusFilter;
    tabTrackerStatus: LibraryTrackerStatusFilter;
    tabFilters:       Partial<Record<LibraryContentFilter, boolean>>;
    hasActiveFilters: boolean;
    anims?:           boolean;
    visibleFolders:   FolderType[];
    visibleTabIds:    string[];
    completedFolderId: string | null;
    counts:           Record<string, number>;
    search:           string;
    viewMode:          LibraryViewMode;
    activeDragKind:   "tab" | null;
    dragInsertIdx:    number;
    dragTabId:        string | null;
    dragOverTabId:    string | null;
    sortPanelOpen:    boolean;
    filterPanelOpen:  boolean;
    tabsEl:           HTMLDivElement;
    onSearchChange:      (v: string) => void;
    onTabChange:         (f: string) => void;
    onSortChange:        (mode: LibrarySortOption) => void;
    onSortDirToggle:     () => void;
    onGroupChange:       (group: LibraryGroup) => void;
    onStatusChange:      (s: LibraryStatusFilter) => void;
    onTrackerStatusChange: (s: LibraryTrackerStatusFilter) => void;
    onFilterToggle:      (f: LibraryContentFilter) => void;
    onFiltersClear:      () => void;
    onSortPanelToggle:   () => void;
    onFilterPanelToggle: () => void;
    onViewModeChange:    (mode: LibraryViewMode) => void;
    refreshingLibrary:   boolean;
    onRefreshLibrary:    () => void;
    onTabPointerDown:    (e: PointerEvent, id: string, idx: number) => void;
    onTabContextMenu:    (e: MouseEvent, id: string) => void;
  }

  let {
    tab, tabSortMode, tabSortDir, tabGroup, tabStatus, tabTrackerStatus, tabFilters, hasActiveFilters,
    anims = false, visibleFolders, visibleTabIds, completedFolderId,
    counts, search, viewMode,
    activeDragKind, dragInsertIdx, dragTabId, dragOverTabId, sortPanelOpen, filterPanelOpen,
    tabsEl = $bindable(),
    onSearchChange, onTabChange, onSortChange, onSortDirToggle, onGroupChange, onStatusChange,
    onTrackerStatusChange, onFilterToggle, onFiltersClear, onSortPanelToggle, onFilterPanelToggle,
    onViewModeChange, refreshingLibrary, onRefreshLibrary,
    onTabPointerDown, onTabContextMenu,
  }: Props = $props();

  let wheelTimer: ReturnType<typeof setTimeout> | null = null

  function onTabsWheel(e: WheelEvent) {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
    e.preventDefault()
    tabsEl?.scrollBy({ left: e.deltaY * 0.5, behavior: "instant" })
    if (wheelTimer) return
    wheelTimer = setTimeout(() => { wheelTimer = null }, 180)
    const ids = visibleTabIds.filter(id => id === "library" || id === "downloaded" || visibleFolders.some(f => f.id === id));
    const idx = ids.indexOf(tab);
    if (e.deltaY > 0 && idx < ids.length - 1) onTabChange(ids[idx + 1]);
    else if (e.deltaY < 0 && idx > 0) onTabChange(ids[idx - 1]);
  }

  $effect(() => {
    tab;
    if (!tabsEl) return;
    const active = tabsEl.querySelector<HTMLElement>(".tab.active");
    if (!active) return;
    const pl = tabsEl.scrollLeft;
    const cw = tabsEl.clientWidth;
    const ol = active.offsetLeft;
    const ow = active.offsetWidth;
    if (ol < pl) tabsEl.scrollTo({ left: ol, behavior: "smooth" });
    else if (ol + ow > pl + cw) tabsEl.scrollTo({ left: ol + ow - cw, behavior: "smooth" });
  });

  const SORT_LABELS: Record<LibrarySortOption, MessageKey> = {
    az:             "library.toolbar.sortAz",
    unreadCount:    "library.toolbar.sortUnreadCount",
    totalChapters:  "library.toolbar.sortTotalChapters",
    dateAdded:      "library.toolbar.sortDateAdded",
    lastRead:       "library.toolbar.sortLastRead",
    latestFetched:  "library.toolbar.sortLatestFetched",
    latestUploaded: "library.toolbar.sortLatestUploaded",
  };

  const GROUP_LABELS: Record<LibraryGroup, MessageKey> = {
    none:     "library.toolbar.groupNone",
    reading:  "library.toolbar.groupReading",
    status:   "library.toolbar.groupStatus",
    lastRead: "library.toolbar.groupLastRead",
    source:   "library.toolbar.groupSource",
    type:     "library.toolbar.groupType",
  };

  const ALL_SORT_MODES: LibrarySortOption[] = [
    "az", "unreadCount", "totalChapters", "dateAdded", "lastRead", "latestFetched", "latestUploaded",
  ];
</script>

<div class="header">
  <span class="heading">{t("nav.library")}</span>

  <div class="tabs" class:tabs-anims={anims} bind:this={tabsEl} onwheel={onTabsWheel}>
    {#each visibleTabIds as id, idx}
      {@const cat = visibleFolders.find(f => f.id === id)}
      {#if id === "library" || id === "downloaded" || cat}
        {@const isBuiltin   = id === "library" || id === "downloaded"}
        {@const isCompleted = cat && id === completedFolderId}
        {@const isDraggable = true}
        {#if activeDragKind === "tab" && dragInsertIdx === idx}
          <div class="tab-insert-bar" aria-hidden="true"></div>
        {/if}
        <button
          class="tab"
          class:active={tab === id}
          class:tab-dragging={isDraggable && dragTabId === id}
          data-tab-id={id}
          data-tab-idx={idx}
          onclick={() => onTabChange(id)}
          onpointerdown={isDraggable ? (e) => onTabPointerDown(e, id, idx) : undefined}
          oncontextmenu={(e) => onTabContextMenu(e, id)}
        >
          {#if id === "library"}<Books size={11} weight="bold" />
          {:else if id === "downloaded"}<DownloadSimple size={11} weight="bold" />
          {:else if cat && id === completedFolderId}<CheckSquare size={11} weight="bold" />
          {:else if cat}<Folder size={11} weight="bold" />
          {/if}
          {id === "library" ? t("library.toolbar.tabSaved") : id === "downloaded" ? t("library.toolbar.tabDownloaded") : (cat?.name ?? id)}
          <span class="tab-count">{counts[id] ?? 0}</span>
        </button>
        {#if activeDragKind === "tab" && dragInsertIdx === idx + 1}
          <div class="tab-insert-bar" aria-hidden="true"></div>
        {/if}
      {/if}
    {/each}
  </div>

  <div class="header-right">
    <div class="search-wrap">
      <MagnifyingGlass size={13} class="search-icon" weight="light" />
      <input class="search" placeholder={t("common.search")} value={search} oninput={(e) => onSearchChange((e.target as HTMLInputElement).value)} />
    </div>

    <button
      class="icon-btn"
      title={viewMode === "grid" ? t("library.toolbar.switchToList") : t("library.toolbar.switchToGrid")}
      onclick={() => onViewModeChange(viewMode === "grid" ? "list" : "grid")}
    >
      {#if viewMode === "grid"}<Rows size={15} weight="bold" />
      {:else}<SquaresFour size={15} weight="bold" />{/if}
    </button>

    <button
      class="icon-btn"
      title={refreshingLibrary ? t("library.toolbar.updatingLibrary") : t("library.toolbar.updateLibrary")}
      disabled={refreshingLibrary}
      onclick={onRefreshLibrary}
    >
      <ArrowsClockwise size={15} weight="bold" class={refreshingLibrary ? "anim-spin" : undefined} />
    </button>

    <button
      class="icon-btn"
      class:icon-btn-active={!!tabFilters.tracked}
      title={tabFilters.tracked ? t("library.toolbar.showingTrackedOnly") : t("library.toolbar.showTrackedOnly")}
      onclick={() => onFilterToggle("tracked")}
    >
      <Broadcast size={15} weight={tabFilters.tracked ? "fill" : "bold"} />
    </button>

    <div class="sort-panel-wrap">
      <button
        class="icon-btn"
        class:icon-btn-active={tabSortMode !== "az" || tabSortDir !== "asc" || tabGroup !== "none"}
        title={t("library.toolbar.sort")}
        onclick={onSortPanelToggle}
      >
        <SortAscending size={15} weight="bold" />
      </button>
      {#if sortPanelOpen}
        <div class="dropdown-panel sort-panel anim-fade-in" role="menu">
          <div class="panel-header">
            <span class="panel-heading">{t("library.toolbar.sort")}</span>
          </div>
          <div class="panel-divider"></div>
          <p class="panel-label">{t("library.toolbar.orderBy")}</p>
          {#each ALL_SORT_MODES as m}
            <button
              class="panel-item"
              class:panel-item-active={tabSortMode === m}
              role="menuitem"
              onclick={() => onSortChange(m)}
            >
              {t(SORT_LABELS[m])}
              {#if tabSortMode === m}
                {#if tabSortDir === "asc"}<CaretUp size={11} weight="bold" class="sort-caret" />
                {:else}<CaretDown size={11} weight="bold" class="sort-caret" />{/if}
              {/if}
            </button>
          {/each}
          <button class="panel-item dir-toggle" role="menuitem" onclick={onSortDirToggle}>
            {tabSortDir === "asc" ? t("library.toolbar.ascending") : t("library.toolbar.descending")}
            {#if tabSortDir === "asc"}<CaretUp size={11} weight="bold" />
            {:else}<CaretDown size={11} weight="bold" />{/if}
          </button>
          <div class="panel-divider"></div>
          <p class="panel-label">{t("library.toolbar.groupBy")}</p>
          {#each LIBRARY_GROUPS as g}
            <button
              class="panel-item"
              class:panel-item-active={tabGroup === g}
              role="menuitemradio"
              aria-checked={tabGroup === g}
              onclick={() => onGroupChange(g)}
            >{t(GROUP_LABELS[g])}</button>
          {/each}
        </div>
      {/if}
    </div>

    <LibraryFilters
      status={tabStatus}
      trackerStatus={tabTrackerStatus}
      filters={tabFilters}
      hasActive={hasActiveFilters}
      open={filterPanelOpen}
      onToggle={onFilterPanelToggle}
      {onStatusChange}
      {onTrackerStatusChange}
      {onFilterToggle}
      onClear={onFiltersClear}
    />
  </div>
</div>

<style>
  .header { position: relative; z-index: var(--z-header); display: flex; align-items: center; gap: var(--sp-4); padding: var(--sp-4) var(--sp-6); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; min-width: 0; }
  .header-right { display: flex; align-items: center; gap: var(--sp-2); margin-left: auto; flex-shrink: 0; }
  .heading { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; flex-shrink: 0; }
  .tabs { display: flex; align-items: center; gap: 2px; background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md); padding: 2px; position: relative; flex-shrink: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain; }
  .tabs::-webkit-scrollbar { display: none; }
  .tab { position: relative; z-index: 1; display: flex; align-items: center; gap: 5px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); text-transform: uppercase; padding: 4px 10px; border-radius: var(--radius-sm); border: 1px solid transparent; color: var(--text-faint); white-space: nowrap; transition: background var(--t-base), color var(--t-base), border-color var(--t-base); cursor: grab; flex-shrink: 0; }
  .tab:hover { color: var(--text-muted); }
  .tab.active { background: var(--accent-muted); color: var(--accent-fg); border-color: var(--accent-dim); }
  .tab-dragging { opacity: 0.4; cursor: grabbing; }
  .tab-insert-bar { width: 2px; height: 22px; background: var(--accent); border-radius: 2px; flex-shrink: 0; box-shadow: 0 0 6px var(--accent); pointer-events: none; }
  .tab-count { font-size: var(--text-2xs); opacity: 0.6; }
  .search-wrap { position: relative; display: flex; align-items: center; }
  .search-wrap :global(.search-icon) { position: absolute; left: 10px; color: var(--text-faint); pointer-events: none; }
  .search { background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md); padding: 5px 10px 5px 28px; color: var(--text-primary); font-size: var(--text-sm); width: 180px; outline: none; transition: border-color var(--t-base); }
  .search::placeholder { color: var(--text-faint); }
  .search:focus { border-color: var(--border-strong); }
  .icon-btn { display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: var(--radius-md); border: 1px solid var(--border-dim); background: var(--bg-raised); color: var(--text-faint); cursor: pointer; flex-shrink: 0; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  .icon-btn:hover { color: var(--text-primary); border-color: var(--border-strong); }
  .icon-btn-active { color: var(--accent-fg); border-color: var(--accent-dim); background: var(--accent-muted); }

  .sort-panel-wrap { position: relative; }
  .dropdown-panel { position: absolute; top: calc(100% + 6px); right: 0; z-index: var(--z-dropdown); min-width: 220px; background: var(--bg-raised); border: 1px solid var(--border-base); border-radius: var(--radius-lg); padding: var(--sp-1); box-shadow: 0 8px 32px rgba(0,0,0,0.5); }
  .panel-label { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wider); text-transform: uppercase; color: var(--text-faint); padding: 4px 8px 8px; }
  .panel-item { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 7px 10px; border-radius: var(--radius-sm); border: none; background: transparent; color: var(--text-muted); font-family: var(--font-ui); font-size: var(--text-xs); cursor: pointer; text-align: left; transition: background var(--t-base), color var(--t-base); gap: var(--sp-2); }
  .panel-item:hover { background: var(--bg-overlay); color: var(--text-primary); }
  .panel-item-active { color: var(--accent-fg); background: var(--accent-muted); font-weight: var(--weight-medium, 500); }
  .panel-item-active:hover { background: var(--accent-dim); }
  .panel-divider { height: 1px; background: var(--border-dim); margin: 4px 2px; }
  .panel-header { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px 4px; }
  .panel-heading { font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); color: var(--text-secondary); font-weight: var(--weight-medium, 500); }
  .dir-toggle { color: var(--text-secondary); justify-content: flex-start; gap: var(--sp-2); border-top: 1px solid var(--border-dim); border-radius: 0 0 var(--radius-sm) var(--radius-sm); margin-top: 2px; padding-top: 9px; }
  :where(.panel-item) :global(.sort-caret) { flex-shrink: 0; }
</style>