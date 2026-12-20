<script lang="ts" generics="T">
  import { tick, untrack, type Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { anchorAt, columnsFor, computeLayout, itemTop, rowOfItem, visibleRows, type Segment } from '#lib/core/grid/layout.ts'
  import { moveFocus, moveForKey, moveIndex, rowsPerPage, type GridFocus } from '#lib/core/grid/navigation.ts'
  import GridCell from '#lib/components/shared/ui/GridCell.svelte'
  import { openMenuOn } from '#lib/components/shared/ui/gridCell.ts'
  import ContextMenu, { type MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'
  import { matchesItemKeybind } from '#lib/core/keybinds/keybindEngine.ts'
  import { DEFAULT_KEYBINDS } from '#lib/core/keybinds/defaultBinds.ts'
  import { settingsState } from '#lib/state/settings.svelte.ts'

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
    // Space under a header; defaults to the gap between rows.
    headerGap?:      number
    overscan?:       number
    // This item's row stays mounted even off screen, so it can hold focus.
    keepMounted?:    string | null
    // The item that holds the tab stop until the grid is focused or scrolled, such as the chapter to continue from. Tabbing in lands on it.
    startKey?:       string | null
    // Changing this scrolls back to the top, for example on a tab change.
    resetKey?:       unknown    // Shown after the last row, given the column count, for a Load more button or placeholder cards.
    footer?:         Snippet<[number]>
    // Called while the end of the list is within endMargin of the viewport, including when it already is without scrolling.
    onEndReached?:   () => void
    endMargin?:      number
    // While true the end isn't reported; when it turns false the end is checked again, so a load that leaves the end in view asks for the next.
    endBusy?:        boolean
    // Space on the focused item. Without it, Space presses the item like Enter.
    onToggleItem?:   (item: T, index: number) => void
    // An arrow, page or Home/End move with Shift held, from the item focus left to the one it reached, for extending a selection.
    onExtend?:       (from: number, to: number) => void
    // Whether an item is selected, for screen readers. Leave it out when the grid can't select.
    isSelected?:     (item: T) => boolean
    // The item's menu, opened by a right-click, a long press, the menu keybind, Shift+F10 or the Menu key on it. Null opens nothing.
    menu?:           (item: T, index: number) => MenuEntry[] | null
  }

  let {
    items, key, item, header, segments, minItemWidth, columns, estimateHeight,
    headerHeight = 32, headerGap, overscan = 600, keepMounted = null, startKey = null, resetKey, footer, onEndReached, endMargin = 600, endBusy = false,
    onToggleItem, onExtend, isSelected, menu, onkeydown, onkeyup, onfocusin, onfocusout,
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
    width, gap, headerHeight, headerGap, segments: segs, minItemWidth, columns: cols,
    itemHeight: measured ?? estimateHeight(itemWidth),
  }))
  const indexByKey = $derived(new Map(items.map((it, i) => [key(it), i])))

  // The grid is one tab stop: the active item. It's the last item focused, or, once focus has left and the grid scrolls, the first item in view, so tabbing back in lands where you're looking.
  let activeKey = $state<string | null>(null)
  let focusWithin = $state(false)
  // Set once the grid is scrolled while it doesn't have focus; startKey gives way to what's in view from then on.
  let scrolledAway = $state(false)
  // The segment whose header has focus, if one does. Headers are reached with the arrow keys and aren't tab stops.
  let focusedHeader = $state<number | null>(null)
  // The column focus was last in, so moving through a header lands back in it.
  let column = 0
  const hasHeaders = $derived(layout.rows.some(r => r.kind === 'header'))
  const firstVisible = $derived.by(() => {
    const { first, last } = visibleRows(layout, scrollTop, viewport, 0)
    for (let r = first; r <= last; r++) {
      const row = layout.rows[r]
      if (row.kind === 'items') return row.start
    }
    return 0
  })
  const active = $derived(
    activeKey != null && indexByKey.has(activeKey) ? activeKey
      : !scrolledAway && startKey != null && indexByKey.has(startKey) ? startKey
      : items.length ? key(items[Math.min(firstVisible, items.length - 1)]) : null,
  )
  // The tab stop has to be in the DOM for Tab to reach it, so a start item off screen stays mounted too.
  const holdActive = $derived(focusWithin || (!scrolledAway && active != null && active === startKey))

  const rendered = $derived.by(() => {
    const { first, last } = visibleRows(layout, scrollTop, viewport, overscan)
    const out: number[] = []
    for (let r = first; r <= last; r++) out.push(r)
    // The focused item's row stays mounted while it's scrolled away, so focus isn't lost.
    const keep = keepMounted ?? (holdActive ? active : null)
    const kept = keep == null ? -1 : rowOfItem(layout, indexByKey.get(keep) ?? -1)
    if (kept >= 0 && (kept < first || kept > last)) out.push(kept)
    const head = focusWithin && focusedHeader != null ? layout.rows.findIndex(r => r.kind === 'header' && r.segment === focusedHeader) : -1
    if (head >= 0 && (head < first || head > last) && head !== kept) out.push(head)
    // In row order, so a kept row that comes back into view isn't moved in the DOM, which would drop its focus.
    return out.sort((a, b) => a - b)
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
    if (!focusWithin) { activeKey = null; scrolledAway = true }
  }

  function cellOf(target: EventTarget | null): HTMLElement | null {
    const cell = (target as HTMLElement | null)?.closest?.<HTMLElement>('.vg-cell') ?? null
    return cell && root?.contains(cell) ? cell : null
  }

  // The control to focus inside a cell: the item's own [data-grid-focus], or its first button or link.
  function focusTarget(cell: Element): HTMLElement | null {
    return cell.querySelector<HTMLElement>('[data-grid-focus]') ?? cell.querySelector<HTMLElement>('button, a[href], [tabindex]')
  }

  function headerOf(target: EventTarget | null): HTMLElement | null {
    const head = (target as HTMLElement | null)?.closest?.<HTMLElement>('.vg-header') ?? null
    return head && root?.contains(head) ? head : null
  }

  async function focusHeader(segment: number) {
    const r = layout.rows.findIndex(row => row.kind === 'header' && row.segment === segment)
    if (r < 0) return
    // The scroll mounts the target; what had focus stays mounted until focus moves, so focus is never dropped on the way.
    scrollToRow(r)
    await tick()
    const head = canvas?.querySelector(`.vg-header[data-vg-segment="${segment}"]`)
    if (head) focusTarget(head)?.focus({ preventScroll: true })
  }

  export async function focusIndex(index: number) {
    if (index < 0 || index >= items.length) return
    const r = rowOfItem(layout, index)
    if (r >= 0) column = index - (layout.rows[r] as { start: number }).start
    // As with headers, the active item changes once focus has moved, so the old one isn't unmounted while it still has focus.
    scrollToIndex(index)
    await tick()
    const cell = canvas?.querySelector(`.vg-cell[data-vg-index="${index}"]`)
    if (cell) focusTarget(cell)?.focus({ preventScroll: true })
    activeKey = key(items[index])
  }

  function handleFocusIn(e: FocusEvent & { currentTarget: EventTarget & HTMLDivElement }) {
    onfocusin?.(e)
    focusWithin = true
    const k = cellOf(e.target)?.dataset.vgKey
    if (k != null) activeKey = k
    const head = headerOf(e.target)
    focusedHeader = head ? Number(head.dataset.vgSegment) : null
  }

  function handleFocusOut(e: FocusEvent & { currentTarget: EventTarget & HTMLDivElement }) {
    onfocusout?.(e)
    if (!root?.contains(e.relatedTarget as Node | null)) focusWithin = false
  }

  function handleKey(e: KeyboardEvent & { currentTarget: EventTarget & HTMLDivElement }) {
    onkeydown?.(e)
    if (e.defaultPrevented) return
    const cell = cellOf(e.target)
    const head = cell ? null : headerOf(e.target)
    if (!cell && !head) return
    const index = cell ? Number(cell.dataset.vgIndex) : -1
    const move = moveForKey(e)
    // With section headers, the arrow keys stop on them too, so a collapsed section can be opened again.
    if (move && hasHeaders) {
      const from: GridFocus = cell ? { kind: 'item', index } : { kind: 'header', segment: Number(head!.dataset.vgSegment) }
      const to = moveFocus(layout, from, move, rowsPerPage(layout, viewport), column)
      if (!to) return
      e.preventDefault()
      if (to.kind === 'header') {
        if (from.kind !== 'header' || from.segment !== to.segment) void focusHeader(to.segment)
      } else if (to.index !== index) {
        if (e.shiftKey && cell) onExtend?.(index, to.index)
        void focusIndex(to.index)
      }
      return
    }
    if (!cell) return
    if (move) {
      const to = moveIndex(layout, index, move, rowsPerPage(layout, viewport))
      if (to < 0) return
      e.preventDefault()
      if (to === index) return
      if (e.shiftKey) onExtend?.(index, to)
      void focusIndex(to)
    } else if (e.key === ' ' && onToggleItem && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault()
      onToggleItem(items[index], index)
    } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey) || (menu && matchesItemKeybind(e, menuBind))) {
      // Opens the same menu a right-click would, placed on the item.
      e.preventDefault()
      if (menu) openMenuAt(index, cell)
      else openMenuOn(focusTarget(cell) ?? cell)
    }
  }

  // The open menu, and the item it was opened on.
  let menuOpen = $state.raw<{ x: number; y: number; entries: MenuEntry[]; key: string } | null>(null)
  const menuBind = $derived(settingsState.settings.keybinds?.libraryMenu ?? DEFAULT_KEYBINDS.libraryMenu)

  // Opens at a point, or on the cell from the keyboard; false when the item has no menu.
  function openMenuAt(index: number, cell: Element, x?: number, y?: number): boolean {
    const it = items[index]
    const entries = it === undefined ? null : menu?.(it, index)
    if (!entries?.length) return false
    if (x === undefined || y === undefined) {
      const r = (focusTarget(cell) ?? cell).getBoundingClientRect()
      x = r.left + r.width / 2; y = r.top + Math.min(r.height / 2, 48)
    }
    menuOpen = { x, y, entries, key: key(it) }
    return true
  }

  // Back to the item the menu was on, unless an action moved focus somewhere else on purpose.
  function closeMenu() {
    const k = menuOpen?.key
    menuOpen = null
    if (k == null) return
    requestAnimationFrame(() => {
      const a = document.activeElement
      if (a && a !== document.body && !root?.contains(a)) return
      const i = indexByKey.get(k)
      if (i !== undefined) void focusIndex(i)
    })
  }

  // Ours alone: the page's own background menu doesn't open as well.
  function handleContextMenu(e: MouseEvent) {
    const cell = cellOf(e.target)
    if (!menu || !cell) return
    // Touch browsers send this after a long press the grid has already answered.
    if (pressed) { e.preventDefault(); e.stopPropagation(); return }
    if (openMenuAt(Number(cell.dataset.vgIndex), cell, e.clientX, e.clientY)) { e.preventDefault(); e.stopPropagation() }
  }

  // A long press with touch or a pen opens the menu, and the tap that ends it doesn't also press the item.
  let pressTimer: ReturnType<typeof setTimeout> | null = null
  let pressStart = { x: 0, y: 0 }
  let pressed = false
  function handlePointerDown(e: PointerEvent) {
    pressed = false
    if (!menu || e.pointerType === 'mouse') return
    const cell = cellOf(e.target)
    if (!cell) return
    pressStart = { x: e.clientX, y: e.clientY }
    cancelPress()
    pressTimer = setTimeout(() => { pressTimer = null; pressed = openMenuAt(Number(cell.dataset.vgIndex), cell, pressStart.x, pressStart.y) }, 500)
  }
  function handlePointerMove(e: PointerEvent) {
    if (pressTimer && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 8) cancelPress()
  }
  function cancelPress() { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null } }
  function swallowClick(e: MouseEvent) {
    if (!pressed) return
    pressed = false
    e.preventDefault(); e.stopPropagation()
  }

  // A button presses on Space's keyup, so when Space toggles instead, the keyup is held back too.
  function handleKeyUp(e: KeyboardEvent & { currentTarget: EventTarget & HTMLDivElement }) {
    onkeyup?.(e)
    if (e.key === ' ' && onToggleItem && cellOf(e.target)) e.preventDefault()
  }

  function scrollToRow(r: number, align: 'start' | 'nearest' = 'nearest') {
    const row = layout.rows[r]
    if (!row || !root) return
    const y = row.top + offsetTop()
    // Scrolling up to a section's first row shows its header too.
    const above = layout.rows[r - 1]
    const upTo = row.kind === 'items' && above?.kind === 'header' ? above.top + offsetTop() : y
    if (align === 'start' || y < root.scrollTop) root.scrollTop = upTo
    else if (y + row.height > root.scrollTop + root.clientHeight) root.scrollTop = y + row.height - root.clientHeight
    // Mount the rows now rather than on the scroll event, so the row is in place before it's focused.
    scrollTop = root.scrollTop - offsetTop()
  }

  // The scroll position, for saving and restoring it when the page is left and opened again.
  export function scrollPosition(): number {
    return root?.scrollTop ?? 0
  }

  export function restoreScroll(top: number) {
    if (!root) return
    root.scrollTop = top
    scrollTop = root.scrollTop - offsetTop()
  }

  export function scrollToIndex(index: number, align: 'start' | 'nearest' = 'nearest') {
    const r = rowOfItem(layout, index)
    if (r >= 0) scrollToRow(r, align)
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
      scrolledAway = false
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

<div
  bind:this={root}
  role="grid"
  {...rest}
  class="vg {className}"
  class:vg-scrolling={scrolling}
  onscroll={onScroll}
  onkeydown={handleKey}
  onkeyup={handleKeyUp}
  onfocusin={handleFocusIn}
  onfocusout={handleFocusOut}
  oncontextmenu={handleContextMenu}
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={cancelPress}
  onpointercancel={cancelPress}
  onclickcapture={swallowClick}
>
  <div bind:this={canvas} class="vg-canvas" style:height="{layout.height}px">
    {#each rendered as r (layout.rows[r].key)}
      {@const row = layout.rows[r]}
      {#if row.kind === 'header'}
        <div class="vg-row vg-header" role="row" data-vg-segment={row.segment} style:transform="translateY({row.top}px)" style:height="{row.height}px">
          <div role="columnheader">{@render header?.(segs[row.segment])}</div>
        </div>
      {:else}
        <div
          class="vg-row vg-items"
          role="row"
          style:transform="translateY({row.top}px)"
          style:grid-template-columns="repeat({layout.columns}, minmax(0, 1fr))"
        >
          {#each items.slice(row.start, row.end) as it, i (key(it))}
            <GridCell active={key(it) === active} index={row.start + i} cellKey={key(it)} selected={isSelected?.(it)}>
              {@render item(it, row.start + i)}
            </GridCell>
          {/each}
        </div>
      {/if}
    {/each}
  </div>
  {#if footer}<div class="vg-footer">{@render footer(cols)}</div>{/if}
</div>
{#if menuOpen}<ContextMenu x={menuOpen.x} y={menuOpen.y} items={menuOpen.entries} onClose={closeMenu} />{/if}

<style>
  /* Positioned so the canvas's offsetTop is measured from here. */
  .vg { overflow-y: auto; position: relative; }
  .vg-canvas { position: relative; row-gap: var(--vg-gap, 0px); }
  .vg-row { position: absolute; top: 0; left: 0; right: 0; }
  .vg-header > div { height: 100%; }
  .vg-items { display: grid; column-gap: var(--vg-gap, 0px); align-items: start; }
</style>
