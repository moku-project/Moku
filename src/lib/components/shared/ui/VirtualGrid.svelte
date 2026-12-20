<script lang="ts" generics="T">
  import { untrack, type Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { anchorAt, columnsFor, computeLayout, itemTop, visibleRows } from '#lib/core/grid/layout.ts'

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    items:          T[]
    key:            (item: T) => string
    item:           Snippet<[T]>
    // A grid sets minItemWidth; a list sets columns: 1.
    minItemWidth?:  number
    columns?:       number
    // Row height to lay out with until a row has been measured.
    estimateHeight: (itemWidth: number) => number
    overscan?:      number
    // This item's row stays mounted off screen, so it keeps focus.
    keepMounted?:   string | null
    // Changing this scrolls back to the top, for example on a tab change.
    resetKey?:      unknown
    // Shown after the last row, given the column count, for a Load more button or placeholder cards.
    footer?:        Snippet<[number]>
    // Called while the end of the list is within endMargin of the viewport, including when it already is without scrolling.
    onEndReached?:  () => void
    endMargin?:     number
    // While true the end isn't reported; when it turns false the end is checked again, so a load that leaves the end in view asks for the next.
    endBusy?:       boolean
  }

  let {
    items, key, item, minItemWidth, columns, estimateHeight,
    overscan = 600, keepMounted = null, resetKey, footer, onEndReached, endMargin = 600, endBusy = false,
    class: className = '', ...rest
  }: Props = $props()

  let root: HTMLDivElement | undefined = $state()
  let canvas: HTMLDivElement | undefined = $state()
  let width     = $state(0)
  let viewport  = $state(0)
  let gap       = $state(0)
  let scrollTop = $state(0)
  let measured  = $state<number | null>(null)
  let scrolling = $state(false)

  // The item at the top of the viewport, kept in place when the items or the layout change.
  let anchor: { key: string; offset: number } | null = null

  const cols = $derived(columns ?? columnsFor(width, minItemWidth ?? 0, gap))
  const itemWidth = $derived(Math.max(0, (width - gap * (cols - 1)) / cols))
  const layout = $derived(computeLayout(items.length, cols, measured ?? estimateHeight(itemWidth), gap))
  const indexByKey = $derived(new Map(items.map((it, i) => [key(it), i])))

  const rendered = $derived.by(() => {
    const { first, last } = visibleRows(layout, scrollTop, viewport, overscan)
    const rows: number[] = []
    for (let r = first; r <= last; r++) rows.push(r)
    const kept = keepMounted == null ? undefined : indexByKey.get(keepMounted)
    if (kept != null) {
      const r = Math.floor(kept / cols)
      if (r < first || r > last) rows.push(r)
    }
    return rows
  })

  function offsetTop(): number {
    return canvas?.offsetTop ?? 0
  }

  let scrollTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => () => clearTimeout(scrollTimer))

  function onScroll() {
    if (!root) return
    scrolling = true
    clearTimeout(scrollTimer)
    scrollTimer = setTimeout(() => scrolling = false, 150)
    scrollTop = root.scrollTop - offsetTop()
    const a = scrollTop > 0 ? anchorAt(layout, scrollTop) : null
    anchor = a ? { key: key(items[a.index]), offset: a.offset } : null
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

  // One mounted row is measured and the rest laid out to match; it's watched until it unmounts.
  let measuredRow: HTMLElement | null = null
  const rowObserver = new ResizeObserver(() => {
    if (measuredRow && measuredRow.offsetHeight > 0) measured = measuredRow.offsetHeight
  })
  $effect(() => {
    rendered
    if (!canvas || measuredRow?.isConnected) return
    if (measuredRow) rowObserver.unobserve(measuredRow)
    measuredRow = canvas.querySelector<HTMLElement>(':scope > .vg-row')
    if (measuredRow) rowObserver.observe(measuredRow)
  })
  $effect(() => () => rowObserver.disconnect())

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
    {#each rendered as r (r)}
      <div
        class="vg-row"
        style:transform="translateY({r * layout.stride}px)"
        style:grid-template-columns="repeat({cols}, minmax(0, 1fr))"
      >
        {#each items.slice(r * cols, (r + 1) * cols) as it (key(it))}
          {@render item(it)}
        {/each}
      </div>
    {/each}
  </div>
  {#if footer}<div class="vg-footer">{@render footer(cols)}</div>{/if}
</div>

<style>
  /* Positioned so the canvas's offsetTop is measured from here. */
  .vg { overflow-y: auto; position: relative; }
  .vg-canvas { position: relative; row-gap: var(--vg-gap, 0px); }
  /* Cards moving under the pointer while scrolling don't each run their hover effects. */
  .vg-scrolling .vg-canvas { pointer-events: none; }
  .vg-row {
    position: absolute; top: 0; left: 0; right: 0;
    display: grid; column-gap: var(--vg-gap, 0px); align-items: start;
  }
</style>
