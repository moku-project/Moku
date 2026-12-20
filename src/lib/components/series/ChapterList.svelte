<script lang="ts">
  import ContextMenu from '#lib/components/shared/ui/ContextMenu.svelte'
  import type { MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'
  import VirtualGrid from '#lib/components/shared/ui/VirtualGrid.svelte'
  import ChapterItem from '#lib/components/series/ChapterItem.svelte'
  import { unitProgress, unitTerms } from '#lib/core/mediaUnits.ts'
  import { chapterRows, groupVersions, type ChapterGroup, type ChapterRow } from '#lib/core/chapterVersions.ts'
  import type { ContentType } from '#lib/server-adapters/types.ts'
  import type { Chapter } from '#lib/types/index.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { saveScroll, getScroll } from '#lib/state/app.svelte.ts'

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
    // Chapters the filters leave out, for the message when none are left.
    hiddenCount?:    number
    onClearFilters?: () => void
    // The chapter Tab lands on first, such as the one to continue from.
    startId?:        string | null
    // Names the saved scroll position: it's kept as the list scrolls and restored when the key's chapters are in, such as on coming back from the reader.
    scrollKey?:      string | null
    onOpen:          (ch: Chapter) => void
    onToggleSelect:  (id: string) => void
    // Selects from the range's anchor to id in the order on screen; from is the anchor when there isn't one yet.
    onSelectRange:   (order: string[], id: string, from?: string) => void
    onClearSelection: () => void
    onEnqueue:       (ch: Chapter, e: MouseEvent) => void
    onDeleteDownload:(id: string) => void
    // idx is the chapter's place in sortedChapters; versions are every copy of it, for opening another.
    buildCtxItems:   (ch: Chapter, idx: number, versions: Chapter[]) => MenuEntry[]
  }

  let {
    sortedChapters, viewMode, loadingChapters,
    selectedIds, enqueueing, isLocal = false, contentType, preferScanlators = [], startId = null, hiddenCount = 0, onClearFilters,
    scrollKey = null,
    onOpen, onToggleSelect, onSelectRange, onClearSelection, onEnqueue, onDeleteDownload,
    buildCtxItems,
  }: Props = $props()

  // Raw, so the chapter stays the list's own object rather than a reactive copy.
  let ctx: { x: number; y: number; chapter: Chapter; versions: Chapter[] } | null = $state.raw(null)
  let grid: VirtualGrid<ChapterRow> | undefined = $state()

  const hasSelection = $derived(selectedIds.size > 0)
  const isGrid = $derived(viewMode === 'grid')
  const terms  = $derived(unitTerms(contentType))

  // Copies of one chapter from several scanlators are one entry; in the list its other copies open beneath it.
  const groups = $derived(groupVersions(sortedChapters, preferScanlators))
  let expanded = $state<ReadonlySet<string>>(new Set())
  const rows = $derived(chapterRows(groups, isGrid ? new Set() : expanded))
  const order = $derived(rows.map(r => r.ch.id))
  const rowIndex = $derived(new Map(rows.map((r, i) => [r.ch.id, i])))
  // Tab lands on the entry that holds the start chapter, even when another copy stands for it.
  const startKey = $derived.by(() => {
    if (!startId) return null
    if (rowIndex.has(startId)) return startId
    return groups.find(g => g.versions.some(v => v.id === startId))?.primary.id ?? null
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

  // Moves focus to a chapter and scrolls it into view, for the jump box. A copy hidden under its entry is shown first.
  export async function scrollToChapter(id: string) {
    const g = groups.find(g => g.versions.some(v => v.id === id))
    if (!g) return
    if (!isGrid && g.primary.id !== id && !expanded.has(g.key)) expanded = new Set([...expanded, g.key])
    // After the key event that asked for the jump has finished, so an Enter from the jump box doesn't also press the chapter.
    await new Promise(r => setTimeout(r))
    const i = rows.findIndex(r => r.ch.id === id)
    void grid?.focusIndex(i >= 0 ? i : rowIndex.get(g.primary.id) ?? 0)
  }

  let restoredFor: string | null = null
  $effect(() => {
    if (!scrollKey || scrollKey === restoredFor || !grid || loadingChapters || rows.length === 0) return
    restoredFor = scrollKey
    const top = getScroll(scrollKey)
    if (top > 0) grid.restoreScroll(top)
  })
  function keepScroll(e: Event) {
    if (scrollKey && scrollKey === restoredFor) saveScroll(scrollKey, (e.currentTarget as HTMLElement).scrollTop)
  }

  // Ctrl or Cmd toggles and Shift selects a range, as in the library; while anything is selected, a plain click selects too.
  function press(e: MouseEvent, ch: Chapter) {
    if (e.shiftKey) { e.preventDefault(); onSelectRange(order, ch.id) }
    else if (e.ctrlKey || e.metaKey || hasSelection) onToggleSelect(ch.id)
    else onOpen(ch)
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && hasSelection) { e.preventDefault(); onClearSelection() }
  }
</script>

{#if isGrid && scanHues.size}
  <div class="scan-legend">
    {#each scanHues as [name, hue] (name)}
      <span class="scan-legend-item" title={name}><span class="scan-dot scan-color" style:--scan-hue={hue}></span><span class="scan-name">{name}</span></span>
    {/each}
  </div>
{/if}

{#if loadingChapters && sortedChapters.length === 0}
  <div class="ch-scroll" class:ch-scroll-grid={isGrid}>
    {#if isGrid}
      <div class="ch-grid-inner">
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
{:else if sortedChapters.length === 0 && hiddenCount > 0}
  <div class="ch-empty">
    <p class="ch-empty-title">{t('series.chapterList.noneMatch')}</p>
    <p class="ch-empty-hint">{t('series.chapterList.noneMatchHint', { count: hiddenCount })}</p>
    {#if onClearFilters}<button class="ch-empty-btn" onclick={onClearFilters}>{t('series.chapterList.clearFilters')}</button>{/if}
  </div>
{:else}
  <VirtualGrid
    bind:this={grid}
    class="ch-scroll {isGrid ? 'ch-scroll-grid ch-grid' : ''}"
    aria-label={t(terms.list)}
    aria-multiselectable={hasSelection || undefined}
    items={rows}
    key={(r) => r.ch.id}
    columns={isGrid ? undefined : 1}
    minItemWidth={isGrid ? 42 : undefined}
    estimateHeight={(w) => isGrid ? w : 49}
    {startKey}
    isSelected={hasSelection ? (r) => selectedIds.has(r.ch.id) : undefined}
    onToggleItem={(r) => onToggleSelect(r.ch.id)}
    onExtend={(from, to) => onSelectRange(order, rows[to].ch.id, rows[from].ch.id)}
    onkeydown={onKey}
    onscrollcapture={keepScroll}
  >
    {#snippet item(row)}
      {@const ch = row.ch}
      <ChapterItem
        {ch}
        layout={isGrid ? 'tile' : 'row'}
        selected={selectedIds.has(ch.id)}
        selecting={hasSelection}
        enqueueing={enqueueing.has(ch.id)}
        {isLocal}
        progress={unitProgress(ch, contentType)}
        fallbackName={ch.chapterNumber >= 0 ? t(terms.ref, { number: ch.chapterNumber }) : t(terms.fallback)}
        scanHue={ch.scanlator ? scanHues.get(ch.scanlator) : undefined}
        read={row.depth === 0 ? row.group.read : ch.read}
        depth={row.depth}
        versionCount={row.depth === 0 ? row.group.versions.length : 0}
        expanded={expanded.has(row.group.key)}
        versionScans={versionScans(row.group)}
        onExpand={(open) => setExpanded(row, open)}
        onPress={(e) => press(e, ch)}
        onToggle={(e) => { e.stopPropagation(); if (e.shiftKey) onSelectRange(order, ch.id); else onToggleSelect(ch.id) }}
        onEnqueue={(e) => onEnqueue(ch, e)}
        onDelete={() => onDeleteDownload(ch.id)}
        onMenu={(x, y) => ctx = { x, y, chapter: ch, versions: row.group.versions }}
      />
    {/snippet}
  </VirtualGrid>
{/if}

{#if ctx}
  <ContextMenu x={ctx.x} y={ctx.y} items={buildCtxItems(ctx.chapter, sortedChapters.findIndex(c => c.id === ctx!.chapter.id), ctx.versions)} onClose={() => ctx = null} />
{/if}

<style>
  :global(.ch-scroll) { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  :global(.ch-scroll-grid) { padding: var(--sp-3) var(--sp-3) 0; }
  :global(.ch-grid) { --vg-gap: 4px; }
  :global(.ch-scroll)::-webkit-scrollbar { width: 6px; height: 6px; }
  :global(.ch-scroll)::-webkit-scrollbar-track { background: transparent; }
  :global(.ch-scroll)::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 99px; }
  :global(.ch-scroll)::-webkit-scrollbar-thumb:hover { background: var(--text-faint); }

  .ch-grid-inner { display: grid; grid-template-columns: repeat(auto-fill, minmax(42px, 1fr)); gap: 4px; align-content: start; }
  .ch-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sp-2); padding: var(--sp-6); text-align: center; }
  .ch-empty-title { font-size: var(--text-sm); color: var(--text-secondary); }
  .ch-empty-hint { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); }
  .ch-empty-btn { margin-top: var(--sp-2); padding: 5px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-strong); font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); }
  .ch-empty-btn:hover { color: var(--text-primary); background: var(--bg-raised); }
  .row-skeleton { display: flex; flex-direction: column; gap: var(--sp-2); padding: 12px var(--sp-4); border-bottom: 1px solid var(--border-dim); }
  .grid-cell-skeleton { aspect-ratio: 1; border-radius: var(--radius-sm); }

  .scan-name { overflow: hidden; text-overflow: ellipsis; }
  .scan-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
  .scan-color { background: var(--accent-fg); }
  @supports (color: oklch(from red l c h)) {
    .scan-color { background: oklch(from var(--accent-fg) l max(c, 0.07) calc(h + var(--scan-hue, 0))); }
  }
  .scan-legend { display: flex; flex-wrap: wrap; max-height: 52px; overflow-y: auto; scrollbar-width: none; gap: var(--sp-1) var(--sp-3); padding: var(--sp-2) var(--sp-3) 0; }
  .scan-legend-item { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
