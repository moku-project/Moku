<script lang="ts">
  import { tick } from 'svelte'
  import { Download, CheckSquare, Square, CircleNotch, Trash, BookmarkSimple, CaretDown } from 'phosphor-svelte'
  import ContextMenu from '#lib/components/shared/ui/ContextMenu.svelte'
  import type { MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'
  import VirtualGrid from '#lib/components/shared/ui/VirtualGrid.svelte'
  import { holdForMenu } from '#lib/core/ui/touchscreen.ts'
  import { saveScroll, getScroll } from '#lib/state/app.svelte.ts'
  import type { Chapter } from '#lib/types/index.ts'
  import type { ContentType } from '#lib/server-adapters/types.ts'
  import { unitFraction } from '#lib/core/mediaUnits.ts'
  import { chapterRows, groupVersions, type ChapterGroup, type ChapterRow } from '#lib/core/chapterVersions.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { shortDate } from '#lib/core/util.ts'

  interface Props {
    sortedChapters:  Chapter[]
    viewMode:        'list' | 'grid'
    loadingChapters: boolean
    selectedIds:     Set<string>
    enqueueing:      Set<string>
    isLocal?:        boolean
    contentType?:    ContentType | null
    // Scanlators in order of preference, for which copy of a chapter its entry shows.
    preferScanlators?: readonly string[]
    // Names the saved scroll position, restored once this list's chapters are in.
    scrollKey?:      string | null
    onOpen:          (ch: Chapter, inProgress: boolean) => void
    // order is the chapters on screen, for selecting a range.
    onToggleSelect:  (id: string, e: MouseEvent | KeyboardEvent, order: string[]) => void
    onExtendSelect:  (order: string[], from: string, to: string) => void
    onClearSelection:() => void
    // The chapter Tab lands on first, such as the one to continue from.
    startId?:        string | null
    onEnqueue:       (ch: Chapter, e: MouseEvent) => void
    onDeleteDownload:(id: string) => void
    // versions are every copy of the chapter, for opening another.
    buildCtxItems:   (ch: Chapter, versions: Chapter[]) => MenuEntry[]
  }

  let {
    sortedChapters, viewMode, loadingChapters,
    selectedIds, enqueueing, isLocal = false, contentType = null, preferScanlators = [], scrollKey = null, startId = null,
    onOpen, onToggleSelect, onExtendSelect, onClearSelection, onEnqueue, onDeleteDownload,
    buildCtxItems,
  }: Props = $props()

  let ctx: { x: number; y: number; chapter: Chapter; versions: Chapter[] } | null = $state(null)
  let grid: { scrollToIndex(i: number): void; scrollTo(top: number): void; focusIndex(i: number): Promise<void> } | undefined = $state()

  const hasSelection = $derived(selectedIds.size > 0)
  const isGrid = $derived(viewMode === 'grid')

  // Copies of one chapter from several scanlators are one entry; in the list its other copies open beneath it.
  const groups = $derived(groupVersions(sortedChapters, preferScanlators))
  let expanded = $state<ReadonlySet<string>>(new Set())
  const rows = $derived(chapterRows(groups, isGrid ? new Set() : expanded))
  const order = $derived(rows.map(r => r.ch.id))
  const rowIndex = $derived(new Map(rows.map((r, i) => [r.ch.id, i])))
  const startIndex = $derived.by(() => {
    if (startId == null) return null
    // A folded copy has no row of its own, so its entry stands in for it.
    const entry = groups.find(g => g.versions.some(v => v.id === startId))?.primary.id
    return rowIndex.get(startId) ?? rowIndex.get(entry ?? '') ?? null
  })

  // Each scanlator turns the accent's hue so the colors follow the theme; a lone scanlator gets none.
  const scanHues = $derived.by(() => {
    const names = [...new Set(sortedChapters.map(c => c.scanlator).filter((s): s is string => !!s))].sort()
    if (names.length < 2) return new Map<string, number>()
    return new Map(names.map((s, i) => [s, Math.round(i * 360 / names.length)]))
  })
  const versionScans = (g: ChapterGroup) =>
    [...new Set(g.versions.map(v => v.scanlator ?? ''))].map(name => ({ name, hue: scanHues.get(name) }))

  async function setExpanded(row: ChapterRow, open: boolean) {
    const next = new Set(expanded)
    if (open) next.add(row.group.key)
    else {
      // Focus moves to the entry before its copies go, so it isn't lost with them.
      if (row.depth === 1) await grid?.focusIndex(rowIndex.get(row.group.primary.id) ?? 0)
      next.delete(row.group.key)
    }
    expanded = next
  }

  // A copy hidden under its entry is shown first.
  export async function scrollToChapter(id: string) {
    const g = groups.find(g => g.versions.some(v => v.id === id))
    if (!g) return
    if (!isGrid && g.primary.id !== id && !expanded.has(g.key)) expanded = new Set([...expanded, g.key])
    await tick()
    grid?.scrollToIndex(rowIndex.get(id) ?? rowIndex.get(g.primary.id) ?? 0)
  }

  let restoredKey: string | null = null
  $effect(() => {
    const key = scrollKey
    if (!key || !grid || rows.length === 0 || restoredKey === key) return
    restoredKey = key
    grid.scrollTo(getScroll(key))
  })

  let savePending = false
  function onScroll(e: UIEvent & { currentTarget: EventTarget & HTMLDivElement }) {
    const el = e.currentTarget
    if (savePending) return
    savePending = true
    requestAnimationFrame(() => {
      savePending = false
      if (scrollKey && restoredKey === scrollKey) saveScroll(scrollKey, el.scrollTop)
    })
  }

  function activate(ch: Chapter, e: MouseEvent | KeyboardEvent) {
    if (hasSelection || e.shiftKey || e.ctrlKey || e.metaKey) onToggleSelect(ch.id, e, order)
    else onOpen(ch, !ch.read && (ch.lastPageRead ?? 0) > 0)
  }

  const plain = (e: KeyboardEvent) => !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey

  function onItemKey(e: KeyboardEvent, row: ChapterRow) {
    if (e.key === 'Escape' && hasSelection) { e.preventDefault(); onClearSelection() }
    else if (e.key === ' ') { e.preventDefault(); onToggleSelect(row.ch.id, e, order) }
    else if (e.key === 'Enter') { e.preventDefault(); activate(row.ch, e) }
    // In the list, Right shows an entry's other copies and Left hides them again, from the entry or from a copy.
    else if (!isGrid && plain(e) && e.key === 'ArrowRight' && row.depth === 0 && row.group.versions.length > 1 && !expanded.has(row.group.key)) { e.preventDefault(); void setExpanded(row, true) }
    else if (!isGrid && plain(e) && e.key === 'ArrowLeft' && (expanded.has(row.group.key) || row.depth === 1)) { e.preventDefault(); void setExpanded(row, false) }
  }

  // While selecting, the menu acts on the whole selection, which the chapter joins.
  function openCtx(e: MouseEvent, row: ChapterRow) {
    e.preventDefault()
    if (hasSelection && !selectedIds.has(row.ch.id)) onToggleSelect(row.ch.id, e, order)
    ctx = { x: e.clientX, y: e.clientY, chapter: row.ch, versions: row.group.versions }
  }


</script>

{#snippet cell(r: ChapterRow, _i: number, tabindex: number)}
  {@const ch = r.ch}
  {@const progress = unitFraction(ch, contentType)}
  {@const scans = versionScans(r.group)}
  <button
    {tabindex}
    class="grid-cell"
    class:read={r.group.read}
    class:grid-selected={selectedIds.has(ch.id)}
    use:holdForMenu
    onclick={(e) => activate(ch, e)}
    onkeydown={(e) => onItemKey(e, r)}
    oncontextmenu={(e) => openCtx(e, r)}
    title={[ch.name, scans.map(s => s.name).filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
  >
    {#if selectedIds.has(ch.id)}<span class="grid-cell-check">✓</span>{/if}
    <span class="grid-cell-num">{ch.chapterNumber < 0 ? '–' : ch.chapterNumber % 1 === 0 ? ch.chapterNumber.toFixed(0) : ch.chapterNumber.toFixed(1)}</span>
    {#if scans.some(s => s.hue != null)}
      <span class="grid-cell-scans">{#each scans as s (s.name)}<span class="grid-cell-scan scan-color" style:--scan-hue={s.hue}></span>{/each}</span>
    {/if}
    {#if ch.downloaded}<span class="grid-cell-dl" title={t('series.chapterList.downloaded')}></span>{/if}
    {#if r.group.read}<span class="grid-cell-dot"></span>{/if}
    {#if enqueueing.has(ch.id)}<span class="grid-cell-spinner"><CircleNotch size={10} weight="light" class="anim-spin" /></span>{/if}
    {#if progress != null}<span class="bar" style:--p={progress}></span>{/if}
  </button>
{/snippet}

{#snippet row(r: ChapterRow, _i: number, tabindex: number)}
  {@const ch = r.ch}
  {@const isSelected = selectedIds.has(ch.id)}
  {@const progress = unitFraction(ch, contentType)}
  {@const copies = r.depth === 0 ? r.group.versions.length : 0}
  {@const open = expanded.has(r.group.key)}
  {@const read = r.depth === 0 ? r.group.read : ch.read}
  <div
    role="button"
    {tabindex}
    class="ch-row"
    class:read={read}
    class:ch-selected={isSelected}
    class:ch-version={r.depth === 1}
    use:holdForMenu
    onclick={(e) => activate(ch, e)}
    onkeydown={(e) => onItemKey(e, r)}
    oncontextmenu={(e) => openCtx(e, r)}
  >
    <button class="ch-check" class:ch-check-visible={hasSelection} tabindex={-1} onclick={(e) => onToggleSelect(ch.id, e, order)} title={t('series.menu.select')}>
      {#if isSelected}<CheckSquare size={15} weight="fill" />{:else}<Square size={15} weight="light" />{/if}
    </button>
    <div class="ch-left">
      <span class="ch-name">{ch.name}</span>
      <div class="ch-meta">
        {#if ch.uploadDate}<span class="ch-meta-item">{shortDate(ch.uploadDate)}</span>{/if}
        {#if ch.scanlator}<span class="ch-meta-item ch-scan">{ch.scanlator}</span>{/if}
      </div>
    </div>
    <div class="ch-right">
      {#if copies > 1}
        <button class="ch-versions" class:open tabindex={-1} aria-expanded={open} title={t('series.chapterList.versions', { count: copies })}
          onclick={(e) => { e.stopPropagation(); void setExpanded(r, !open) }}>
          {copies}<CaretDown size={10} weight="bold" />
        </button>
      {/if}
      {#if ch.bookmarked}<BookmarkSimple size={13} weight="fill" class="bookmark-icon" />{/if}
      {#if read}<CheckSquare size={14} weight="light" class="read-icon" />{/if}
      {#if isLocal}
        {#if ch.downloaded}<Download size={13} weight="fill" class="ch-dl-icon" />{/if}
      {:else if ch.downloaded}
        <div class="ch-dl-wrap">
          <Download size={13} weight="fill" class="ch-dl-icon" />
          <button class="dl-btn dl-btn-delete" tabindex={-1} onclick={(e) => { e.stopPropagation(); onDeleteDownload(ch.id) }} title={t('series.menu.deleteDownload')}>
            <Trash size={13} weight="light" />
          </button>
        </div>
      {:else if enqueueing.has(ch.id)}
        <CircleNotch size={14} weight="light" class="anim-spin enqueue-icon" />
      {:else}
        <button class="dl-btn" tabindex={-1} onclick={(e) => { e.stopPropagation(); onEnqueue(ch, e) }} title={t('series.menu.download')}>
          <Download size={13} weight="light" />
        </button>
      {/if}
    </div>
    {#if progress != null}<span class="bar" style:--p={progress}></span>{/if}
  </div>
{/snippet}

{#if viewMode === 'grid' && scanHues.size}
  <div class="scan-legend">
    {#each scanHues as [name, hue] (name)}
      <span class="scan-legend-item" title={name}><span class="scan-dot scan-color" style:--scan-hue={hue}></span><span class="scan-name">{name}</span></span>
    {/each}
  </div>
{/if}

{#if loadingChapters && sortedChapters.length === 0}
  <div class="ch-scroll" class:ch-scroll-grid={viewMode === 'grid'}>
    {#if viewMode === 'grid'}
      <div class="ch-grid-skeleton">
        {#each Array(24) as _}<div class="grid-cell-skeleton skeleton"></div>{/each}
      </div>
    {:else}
      {#each Array(8) as _}
        <div class="row-skeleton">
          <div class="skeleton sk-line" style="width:55%;height:12px"></div>
          <div class="skeleton sk-line" style="width:25%;height:11px"></div>
        </div>
      {/each}
    {/if}
  </div>
{:else}
  <VirtualGrid
    bind:this={grid}
    class="ch-scroll {viewMode === 'grid' ? 'ch-scroll-grid' : ''}"
    items={rows}
    key={(r) => r.ch.id}
    label={t(contentType === 'ANIME' ? 'series.chapterList.gridLabelAnime' : 'series.chapterList.gridLabel')}
    isSelected={hasSelection ? (r) => selectedIds.has(r.ch.id) : undefined}
    columns={viewMode === 'list' ? 1 : undefined}
    minItemWidth={42}
    estimateHeight={(w) => viewMode === 'list' ? 49 : w}
    onscroll={onScroll}
    onExtend={onExtendSelect}
    {startIndex}
    item={viewMode === 'list' ? row : cell}
  />
{/if}

{#if ctx}
  <ContextMenu x={ctx.x} y={ctx.y} items={buildCtxItems(ctx.chapter, ctx.versions)} onClose={() => ctx = null} />
{/if}

<style>
  :global(.ch-scroll) { flex: 1; overflow-y: auto; scrollbar-gutter: stable; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  :global(.ch-scroll.ch-scroll-grid) { padding: var(--sp-3) var(--sp-3) 0; --vg-gap: 4px; }
  :global(.ch-scroll)::-webkit-scrollbar { width: 6px; height: 6px; }
  :global(.ch-scroll)::-webkit-scrollbar-track { background: transparent; }
  :global(.ch-scroll)::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 99px; }
  :global(.ch-scroll)::-webkit-scrollbar-thumb:hover { background: var(--text-faint); }

  .ch-grid-skeleton { display: grid; grid-template-columns: repeat(auto-fill, minmax(42px, 1fr)); gap: 4px; align-content: start; }

  .ch-row { position: relative; display: flex; align-items: center; padding: 8px var(--sp-4); border-bottom: 1px solid var(--border-dim); cursor: pointer; transition: background var(--t-fast); gap: var(--sp-3); }
  .ch-row:hover { background: var(--bg-raised); }
  .ch-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .ch-row.read { opacity: 0.5; }
  .ch-version { padding-left: calc(var(--sp-4) + 18px); background: color-mix(in srgb, var(--bg-raised) 50%, transparent); }
  .ch-version::before { content: ''; position: absolute; left: calc(var(--sp-4) + 6px); top: 0; bottom: 0; width: 1px; background: var(--border-strong); }
  .ch-left  { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .ch-name  { font-size: var(--text-sm); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ch-meta  { display: flex; align-items: center; gap: var(--sp-3); min-width: 0; }
  .ch-meta-item { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; }
  .bar { position: absolute; left: 0; bottom: 0; height: 2px; width: calc(var(--p) * 100%); background: var(--accent-fg); opacity: 0.7; pointer-events: none; }
  .ch-scan { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--text-muted); }
  .scan-name { overflow: hidden; text-overflow: ellipsis; }
  .scan-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
  .scan-color { background: var(--accent-fg); }
  @supports (color: oklch(from red l c h)) {
    .scan-color { background: oklch(from var(--accent-fg) l max(c, 0.07) calc(h + var(--scan-hue, 0))); }
  }

  .scan-legend { display: flex; flex-wrap: wrap; max-height: 52px; overflow-y: auto; scrollbar-width: none; gap: var(--sp-1) var(--sp-3); padding: var(--sp-2) var(--sp-3) 0; }
  .scan-legend-item { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ch-right { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
  .ch-versions { display: inline-flex; align-items: center; gap: 2px; height: 20px; padding: 0 6px; border-radius: 99px; border: 2px solid var(--edge-strong); font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-muted); }
  .ch-versions:hover { color: var(--text-secondary); background: var(--bg-overlay); }
  .ch-versions :global(svg) { transition: transform var(--t-fast); }
  .ch-versions.open :global(svg) { transform: rotate(180deg); }
  :where(.ch-right) :global(.read-icon)    { color: var(--text-faint); }
  :where(.ch-right) :global(.bookmark-icon) { color: var(--accent-fg); }
  :where(.ch-right) :global(.enqueue-icon) { color: var(--text-faint); }

  .dl-btn { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: var(--radius-sm); color: var(--text-faint); transition: color var(--t-base), background var(--t-base); }
  .dl-btn:hover { color: var(--text-muted); background: var(--bg-overlay); }
  .dl-btn-delete { color: var(--color-error) !important; }
  .dl-btn-delete:hover { background: var(--color-error-bg) !important; }

  .ch-dl-wrap { display: flex; align-items: center; gap: var(--sp-1); }
  :where(.ch-right) :global(.ch-dl-icon) { color: var(--text-faint); }

  .ch-check {
    display: flex; align-items: center; justify-content: center;
    width: 20px; height: 20px; flex-shrink: 0;
    border-radius: var(--radius-sm); border: none; background: none;
    color: var(--text-faint); cursor: pointer; padding: 0;
    opacity: 0;
    transform: translateX(-6px);
    transition: opacity var(--t-fast), transform var(--t-fast), color var(--t-fast);
    margin-right: -20px;
  }
  .ch-row:hover .ch-check { opacity: 1; transform: translateX(0); margin-right: 0; }
  .ch-check-visible { opacity: 1 !important; transform: translateX(0) !important; margin-right: 0 !important; }
  .ch-selected .ch-check { color: var(--accent-fg); }
  .ch-selected { background: color-mix(in srgb, var(--accent) 8%, transparent) !important; }

  /* The height of a real row, so the list doesn't shift when chapters arrive. */
  .row-skeleton { display: flex; flex-direction: column; justify-content: center; gap: 6px; box-sizing: border-box; height: 49px; padding: 0 var(--sp-4); border-bottom: 1px solid var(--border-dim); }

  .grid-cell { display: flex; align-items: center; justify-content: center; aspect-ratio: 1; border-radius: var(--radius-sm); background: var(--bg-raised); border: 2px solid var(--edge-dim); font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); cursor: pointer; position: relative; overflow: hidden; transition: background var(--t-fast), border-color var(--t-fast); }
  .grid-cell:hover { background: var(--bg-overlay); border-color: var(--edge-strong); }
  .grid-cell:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .grid-cell.read { background: var(--color-read); color: var(--text-faint); border-color: transparent; }
  .grid-cell-num { font-size: 10px; }
  .grid-cell-scans { position: absolute; bottom: 4px; left: 22%; right: 22%; display: flex; gap: 2px; }
  .grid-cell-scan { flex: 1; height: 2px; border-radius: 99px; }
  .grid-cell.read .grid-cell-scans { opacity: 0.5; }
  .grid-cell-dot { position: absolute; bottom: 3px; right: 3px; width: 4px; height: 4px; border-radius: var(--radius-sm); background: var(--text-faint); }
  .grid-cell-dl  { position: absolute; top: 3px; left: 3px; width: 4px; height: 4px; border-radius: var(--radius-sm); background: var(--accent-fg); }
  .grid-cell-spinner { position: absolute; top: 2px; right: 2px; }
  .grid-cell-skeleton { aspect-ratio: 1; border-radius: var(--radius-sm); }
  .grid-selected { background: var(--accent-muted) !important; border-color: var(--accent-dim) !important; }
  .grid-cell-check { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 14px; color: var(--accent-fg); pointer-events: none; }
</style>
