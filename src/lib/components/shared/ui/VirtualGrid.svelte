<script lang="ts" generics="T">
  import { tick, untrack, type Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { anchorAt, columnsFor, computeLayout, itemTop, moveIndex, visibleRows, type GridAnchor } from '#lib/core/grid/layout.ts'
  import { matchesItemKeybind } from '#lib/core/keybinds/keybindEngine.ts'
  import { settingsState } from '#lib/state/settings.svelte.ts'

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    items:          T[]
    key:            (item: T) => string
    // Given the item, its index, its tabindex (the grid is one tab stop), its width, and whether it's on screen rather than in the overscan.
    item:           Snippet<[T, number, number, number, boolean]>
    footer?:        Snippet<[number]>
    // A grid sets minItemWidth; a list sets columns: 1.
    minItemWidth?:  number
    columns?:       number
    // Row height to lay out with until a row has been measured.
    estimateHeight: (itemWidth: number) => number
    overscan?:      number
    onEndReached?:  () => void
    loading?:       boolean
    // Changing this scrolls back to the top, for example on a tab change.
    resetKey?:      unknown
    // What screen readers call the grid, such as "Library" or "Chapters".
    label?:         string
    // For screen readers; left out where the grid can't select.
    isSelected?:    (item: T) => boolean
    // Shift with a move key, by key in the order shown; without it Shift is ignored.
    onExtend?:      (order: string[], from: string, to: string) => void
    // Where Tab lands until the grid has had focus, such as the chapter to continue from.
    startIndex?:    number | null
    // Where the grid was scrolled when last shown, restored on mount; onAnchorChange reports it as it scrolls.
    initialAnchor?: GridAnchor
    onAnchorChange?: (anchor: GridAnchor) => void
  }

  let {
    items, key, item, footer, minItemWidth, columns, estimateHeight,
    overscan = 600, onEndReached, loading = false, resetKey, label, isSelected, onExtend, startIndex = null,
    initialAnchor = null, onAnchorChange,
    onscroll: onUserScroll, class: className = '', ...rest
  }: Props = $props()

  let root: HTMLDivElement | undefined = $state()
  const menuBind = $derived(settingsState.settings.keybinds.libraryMenu)
  let canvas: HTMLDivElement | undefined = $state()
  let width       = $state(0)
  let viewport    = $state(0)
  let gap         = $state(0)
  let scrollTop   = $state(0)
  let measured    = $state<number | null>(null)
  let scrolling   = $state(false)
  let active      = $state(0)
  let focusWithin = $state(false)
  let touched     = $state(false)

  // The item at the top of the viewport, kept in place when the items or the layout change.
  let anchor: GridAnchor = untrack(() => initialAnchor)

  const cols = $derived(columns ?? columnsFor(width, minItemWidth ?? 0, gap))
  const itemWidth = $derived(Math.max(0, (width - gap * (cols - 1)) / cols))
  const layout = $derived(computeLayout(items.length, cols, measured ?? estimateHeight(itemWidth), gap))
  const indexByKey = $derived(new Map(items.map((it, i) => [key(it), i])))

  const range = $derived(visibleRows(layout, scrollTop, viewport, overscan))
  const inView = $derived(visibleRows(layout, scrollTop, viewport))
  // Primitives, so cells only rerender when a row enters or leaves the screen, not on every scroll event.
  const firstInView = $derived(inView.first)
  const lastInView = $derived(inView.last)
  const activeIndex = $derived(Math.min(active, items.length - 1))
  const activeRow = $derived(Math.floor(activeIndex / cols))
  const start = $derived(!touched && startIndex != null && startIndex < items.length ? startIndex : null)
  // Tab lands on the start item until the grid has had focus, then on the last one focused while in view, else the first in view.
  const tabStop = $derived(start ?? (focusWithin || (activeRow >= inView.first && activeRow <= inView.last) ? activeIndex : inView.first * cols))

  const rendered = $derived.by(() => {
    const rows: number[] = []
    // Until the width is known, items would be laid out, and their covers fetched, at the wrong size.
    if (width === 0) return rows
    for (let r = range.first; r <= range.last; r++) rows.push(r)
    // The focused item's row, or the start item's, stays mounted in order so focus can stay on it or reach it.
    const pin = focusWithin && activeIndex >= 0 ? activeRow : start != null ? Math.floor(start / cols) : null
    if (pin != null && pin < range.first) rows.unshift(pin)
    else if (pin != null && pin > range.last) rows.push(pin)
    return rows
  })

  function offsetTop(): number {
    return canvas?.offsetTop ?? 0
  }

  let scrollTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => () => clearTimeout(scrollTimer))

  function onScroll(e: UIEvent & { currentTarget: EventTarget & HTMLDivElement }) {
    onUserScroll?.(e)
    if (!root) return
    scrolling = true
    clearTimeout(scrollTimer)
    scrollTimer = setTimeout(() => scrolling = false, 150)
    scrollTop = root.scrollTop - offsetTop()
    const a = scrollTop > 0 ? anchorAt(layout, scrollTop) : null
    anchor = a ? { key: key(items[a.index]), offset: a.offset } : null
    onAnchorChange?.(anchor)
  }

  export function scrollToIndex(i: number) {
    const top = itemTop(layout, i)
    if (top == null || !root) return
    root.scrollTop = Math.max(0, top + offsetTop() - (root.clientHeight - layout.rowHeight) / 2)
  }

  export function scrollTo(top: number) {
    if (root) root.scrollTop = top
  }

  export async function focusIndex(i: number) {
    const top = itemTop(layout, i)
    if (top == null || !root) return
    const y = top + offsetTop()
    if (y < root.scrollTop) root.scrollTop = y
    else if (y + layout.rowHeight > root.scrollTop + root.clientHeight) root.scrollTop = y + layout.rowHeight - root.clientHeight
    scrollTop = root.scrollTop - offsetTop()
    await tick()
    const cell = root.querySelector(`[data-vg-index="${i}"]`)
    ;(cell?.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true })
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.defaultPrevented) return
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-vg-index]')
    if (!cell) return
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey) || matchesItemKeybind(e, menuBind)) {
      e.preventDefault()
      const r = (e.target as Element).getBoundingClientRect()
      e.target?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + Math.min(r.height / 2, 48) }))
      return
    }
    if (e.altKey || e.ctrlKey || e.metaKey || (e.shiftKey && !onExtend)) return
    const from = Number(cell.dataset.vgIndex)
    const pageRows = Math.max(1, Math.floor(viewport / layout.stride))
    const to = moveIndex(from, e.key, cols, items.length, pageRows)
    if (to == null) return
    e.preventDefault()
    void focusIndex(to)
    if (e.shiftKey) onExtend?.(items.map(key), key(items[from]), key(items[to]))
  }

  // With nothing focused, an arrow key starts keyboard navigation in the grid on screen.
  function onWindowKeydown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (!e.key.startsWith('Arrow') || !root || items.length === 0) return
    if (document.activeElement && document.activeElement !== document.body) return
    const r = root.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return
    // Skips grids hidden under a modal, reader or other overlay.
    if (!root.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) return
    e.preventDefault()
    void focusIndex(tabStop)
  }

  function onFocusIn(e: FocusEvent) {
    focusWithin = true
    touched = true
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-vg-index]')
    if (cell) active = Number(cell.dataset.vgIndex)
  }

  function onFocusOut(e: FocusEvent) {
    if (!root?.contains(e.relatedTarget as Node | null)) focusWithin = false
  }

  $effect(() => {
    if (!root || !canvas) return
    const r = root, c = canvas
    const ro = new ResizeObserver(() => {
      viewport = r.clientHeight
      width = c.clientWidth
      gap = parseFloat(getComputedStyle(c).rowGap) || 0
    })
    // Not the canvas: its height follows the layout, so watching it loops on every row measurement.
    ro.observe(r)
    return () => ro.disconnect()
  })

  // Items ignore the pointer mid-scroll, so the click would land on empty grid space instead.
  $effect(() => {
    if (!root || !canvas) return
    const r = root, c = canvas
    function onClickCapture(e: MouseEvent) {
      if (!scrolling || (e.target !== r && e.target !== c)) return
      c.style.pointerEvents = 'auto'
      const hit = document.elementFromPoint(e.clientX, e.clientY)
      c.style.pointerEvents = ''
      if (!(hit instanceof HTMLElement) || !c.contains(hit) || hit === c) return
      e.stopPropagation()
      e.preventDefault()
      scrolling = false
      hit.dispatchEvent(new MouseEvent('click', e))
    }
    r.addEventListener('click', onClickCapture, true)
    return () => r.removeEventListener('click', onClickCapture, true)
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
    if (!onEndReached || loading || items.length === 0 || viewport === 0) return
    if (scrollTop + viewport >= layout.height - overscan) untrack(onEndReached)
  })

  // Not on mount, which would drop initialAnchor.
  let lastResetKey = untrack(() => resetKey)
  $effect(() => {
    const k = resetKey
    if (Object.is(k, lastResetKey)) return
    lastResetKey = k
    untrack(() => {
      anchor = null
      onAnchorChange?.(null)
      active = 0
      if (root) root.scrollTop = 0
      scrollTop = 0
    })
  })

  $effect(() => {
    const l = layout
    const idx = indexByKey
    untrack(() => {
      if (!root || !anchor || width === 0) return
      const i = idx.get(anchor.key)
      const top = i == null ? null : itemTop(l, i)
      if (top == null) return
      const target = top - anchor.offset + offsetTop()
      if (Math.abs(root.scrollTop - target) > 1) root.scrollTop = target
      scrollTop = root.scrollTop - offsetTop()
    })
  })
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div
  bind:this={root}
  {...rest}
  class="vg {className}"
  class:vg-scrolling={scrolling}
  onscroll={onScroll}
  onkeydown={onKeydown}
  onfocusin={onFocusIn}
  onfocusout={onFocusOut}
>
  <!-- Only the rows are the grid; rows not mounted still count toward its size. -->
  <div
    bind:this={canvas}
    class="vg-canvas"
    role="grid"
    aria-label={label}
    aria-rowcount={layout.rowCount}
    aria-colcount={cols}
    aria-multiselectable={isSelected ? true : undefined}
    style:height="{layout.height}px"
  >
    {#each rendered as r (r)}
      <div
        class="vg-row"
        role="row"
        aria-rowindex={r + 1}
        style:transform="translateY({r * layout.stride}px)"
        style:grid-template-columns="repeat({cols}, minmax(0, 1fr))"
      >
        {#each items.slice(r * cols, (r + 1) * cols) as it, j (key(it))}
          {@const i = r * cols + j}
          <div class="vg-cell" role="gridcell" aria-colindex={j + 1} aria-selected={isSelected ? isSelected(it) : undefined} data-vg-index={i}>{@render item(it, i, i === tabStop ? 0 : -1, itemWidth, r >= firstInView && r <= lastInView)}</div>
        {/each}
      </div>
    {/each}
  </div>
  {#if footer}{@render footer(cols)}{/if}
</div>

<style>
  /* Positioned so the canvas's offsetTop is measured from here; the stable gutter keeps the columns fixed when the scrollbar appears. */
  .vg { overflow-y: auto; position: relative; scrollbar-gutter: stable; }
  .vg-canvas { position: relative; row-gap: var(--vg-gap, 0px); }
  /* Cards moving under the pointer while scrolling don't each run their hover effects. */
  .vg-scrolling .vg-canvas { pointer-events: none; }
  .vg-row {
    position: absolute; top: 0; left: 0; right: 0;
    display: grid; column-gap: var(--vg-gap, 0px); align-items: start;
  }
  /* Not display: contents, which drops the gridcell role. */
  .vg-cell { display: grid; min-width: 0; }
</style>
