<script lang="ts" generics="T">
  import { untrack, type Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { anchorAt, columnsFor, computeLayout, itemTop, rowOfItem, visibleRows, type Segment } from '#lib/core/grid/layout.ts'

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    items:           T[]
    key:             (item: T) => string
    item:            Snippet<[T, number]>
    header?:         Snippet<[Segment]>
    // Without segments the items are one section with no header.
    segments?:       Segment[]
    // A grid sets minItemWidth; a list sets columns: 1.
    minItemWidth?:   number
    columns?:        number
    // Row height to lay out with until a row has been measured.
    estimateHeight:  (itemWidth: number) => number
    headerHeight?:   number
    overscan?:       number
    // This item's row stays mounted even off screen, so it can hold focus.
    keepMounted?:    string | null
    // Changing this scrolls back to the top, for example on a tab change.
    resetKey?:       unknown    // Shown after the last row, given the column count, for a Load more button or placeholder cards.
    footer?:         Snippet<[number]>
    // Called while the end of the list is within endMargin of the viewport, including when it already is without scrolling.
    onEndReached?:   () => void
    endMargin?:      number
    // While true the end isn't reported; when it turns false the end is checked again, so a load that leaves the end in view asks for the next.
    endBusy?:        boolean
  }

  let {
    items, key, item, header, segments, minItemWidth, columns, estimateHeight,
    headerHeight = 32, overscan = 600, keepMounted = null, resetKey, footer, onEndReached, endMargin = 600, endBusy = false,
    class: className = '', ...rest
  }: Props = $props()

  let root: HTMLDivElement | undefined = $state()
  let canvas: HTMLDivElement | undefined = $state()
  let width     = $state(0)
  let viewport  = $state(0)
  let gap       = $state(0)
  let scrollTop = $state(0)
  let measured  = $state<number | null>(null)

  // The item at the top of the viewport, kept in place when the items or the layout change.
  let anchor: { key: string; offset: number } | null = null

  const segs = $derived(segments ?? [{ key: 'all', count: items.length, header: false }])
  const cols = $derived(columns ?? columnsFor(width, minItemWidth ?? 0, gap))
  const itemWidth = $derived(Math.max(0, (width - gap * (cols - 1)) / cols))
  const layout = $derived(computeLayout({
    width, gap, headerHeight, segments: segs, minItemWidth, columns: cols,
    itemHeight: measured ?? estimateHeight(itemWidth),
  }))
  const indexByKey = $derived(new Map(items.map((it, i) => [key(it), i])))

  const rendered = $derived.by(() => {
    const { first, last } = visibleRows(layout, scrollTop, viewport, overscan)
    const out: number[] = []
    for (let r = first; r <= last; r++) out.push(r)
    const kept = keepMounted == null ? -1 : rowOfItem(layout, indexByKey.get(keepMounted) ?? -1)
    if (kept >= 0 && (kept < first || kept > last)) out.push(kept)
    return out
  })

  function offsetTop(): number {
    return canvas?.offsetTop ?? 0
  }

  // True while scrolling and for a moment after, so hover effects can stay off while cards move under the pointer.
  let scrolling = $state(false)
  let lastScroll = 0
  let scrollTimer: ReturnType<typeof setTimeout> | null = null
  function settle() {
    const left = 150 - (performance.now() - lastScroll)
    if (left > 0) { scrollTimer = setTimeout(settle, left); return }
    scrollTimer = null
    scrolling = false
  }
  $effect(() => () => { if (scrollTimer) clearTimeout(scrollTimer) })

  function onScroll() {
    if (!root) return
    lastScroll = performance.now()
    scrolling = true
    scrollTimer ??= setTimeout(settle, 150)
    scrollTop = root.scrollTop - offsetTop()
    const a = scrollTop > 0 ? anchorAt(layout, scrollTop) : null
    anchor = a ? { key: key(items[a.index]), offset: a.offset } : null
  }

  export function scrollToIndex(index: number, align: 'start' | 'nearest' = 'nearest') {
    const top = itemTop(layout, index)
    if (top == null || !root) return
    const row = layout.rows[rowOfItem(layout, index)]
    const y = top + offsetTop()
    if (align === 'start' || y < root.scrollTop) root.scrollTop = y
    else if (y + row.height > root.scrollTop + root.clientHeight) root.scrollTop = y + row.height - root.clientHeight
  }

  $effect(() => {
    if (!root || !canvas) return
    const r = root, c = canvas
    const ro = new ResizeObserver(() => {
      viewport = r.clientHeight
      width = c.clientWidth
      gap = parseFloat(getComputedStyle(c).rowGap) || 0
    })
    ro.observe(r)
    ro.observe(c)
    return () => ro.disconnect()
  })

  // A class change can change the gap without resizing anything.
  $effect(() => {
    className
    columns
    if (canvas) gap = parseFloat(getComputedStyle(canvas).rowGap) || 0
  })

  // Rows are as tall as their content; one mounted item row is measured and the rest are laid out to match.
  // The same row is watched until it unmounts, so scrolling doesn't re-attach the observer on every step.
  let measuredRow: HTMLElement | null = null
  const rowObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    if (measuredRow && measuredRow.offsetHeight > 0) measured = measuredRow.offsetHeight
  })
  $effect(() => {
    rendered
    if (!canvas || !rowObserver || measuredRow?.isConnected) return
    if (measuredRow) rowObserver.unobserve(measuredRow)
    measuredRow = canvas.querySelector<HTMLElement>(':scope > .vg-items')
    if (measuredRow) rowObserver.observe(measuredRow)
  })
  $effect(() => () => rowObserver?.disconnect())

  $effect(() => {
    if (!onEndReached || endBusy || items.length === 0 || viewport === 0) return
    if (scrollTop + viewport >= layout.height - endMargin) untrack(onEndReached)
  })

  $effect(() => {
    resetKey
    untrack(() => {
      anchor = null
      if (root) root.scrollTop = 0
      scrollTop = 0
    })
  })

  $effect(() => {
    const l = layout
    const idx = indexByKey
    untrack(() => {
      if (!root || !anchor) return
      const i = idx.get(anchor.key)
      const top = i == null ? null : itemTop(l, i)
      if (top == null) return
      const target = top - anchor.offset + offsetTop()
      if (Math.abs(root.scrollTop - target) > 1) root.scrollTop = target
      scrollTop = root.scrollTop - offsetTop()
    })
  })
</script>

<div bind:this={root} class="vg {className}" class:vg-scrolling={scrolling} onscroll={onScroll} {...rest}>
  <div bind:this={canvas} class="vg-canvas" style:height="{layout.height}px">
    {#each rendered as r (layout.rows[r].key)}
      {@const row = layout.rows[r]}
      {#if row.kind === 'header'}
        <div class="vg-row vg-header" style:transform="translateY({row.top}px)" style:height="{row.height}px">
          {@render header?.(segs[row.segment])}
        </div>
      {:else}
        <div
          class="vg-row vg-items"
          style:transform="translateY({row.top}px)"
          style:grid-template-columns="repeat({layout.columns}, minmax(0, 1fr))"
        >
          {#each items.slice(row.start, row.end) as it, i (key(it))}
            {@render item(it, row.start + i)}
          {/each}
        </div>
      {/if}
    {/each}
  </div>
  {#if footer}<div class="vg-footer">{@render footer(cols)}</div>{/if}
</div>

<style>
  /* Positioned so the canvas's offsetTop is measured from here. */
  .vg { overflow-y: auto; position: relative; }
  .vg-canvas { position: relative; row-gap: var(--vg-gap, 0px); }
  .vg-row { position: absolute; top: 0; left: 0; right: 0; }
  .vg-items { display: grid; column-gap: var(--vg-gap, 0px); align-items: start; }
</style>
