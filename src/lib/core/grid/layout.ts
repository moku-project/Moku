// Row layout for virtualized grids and lists: pure math, no DOM, so it runs in node:test.

export interface Segment {
  key:    string
  count:  number
  header: boolean
}

export interface LayoutInput {
  width:        number
  gap:          number
  itemHeight:   number
  headerHeight: number
  segments:     Segment[]
  // A grid fits as many columns of at least minItemWidth as it can; a list passes columns: 1.
  minItemWidth?: number
  columns?:      number
  // Space under a header, so it sits close to the items it names. Defaults to gap.
  headerGap?:    number
}

export type Row =
  | { kind: 'header'; key: string; segment: number; top: number; height: number }
  | { kind: 'items';  key: string; segment: number; top: number; height: number; start: number; end: number }

export interface Layout {
  columns:   number
  itemWidth: number
  rows:      Row[]
  height:    number
  // Index into rows of each item row, in order, for finding the row that holds an item.
  itemRows:  number[]
}

export function columnsFor(width: number, minItemWidth: number, gap: number): number {
  if (!(width > 0) || !(minItemWidth > 0)) return 1
  return Math.max(1, Math.floor((width + gap) / (minItemWidth + gap)))
}

export function computeLayout(input: LayoutInput): Layout {
  const { width, gap, itemHeight, headerHeight, segments } = input
  const columns = input.columns ?? columnsFor(width, input.minItemWidth ?? 0, gap)
  const itemWidth = Math.max(0, (width - gap * (columns - 1)) / columns)
  const rows: Row[] = []
  const itemRows: number[] = []
  let top = 0
  let index = 0
  const push = (row: Row) => {
    if (rows.length > 0) top += rows[rows.length - 1].kind === 'header' ? (input.headerGap ?? gap) : gap
    row.top = top
    rows.push(row)
    top += row.height
  }
  segments.forEach((seg, s) => {
    if (seg.header) push({ kind: 'header', key: `h:${seg.key}`, segment: s, top: 0, height: headerHeight })
    // Each segment starts on a new row.
    for (let start = 0; start < seg.count; start += columns) {
      const end = Math.min(seg.count, start + columns)
      itemRows.push(rows.length)
      push({ kind: 'items', key: `r:${seg.key}:${start}`, segment: s, top: 0, height: itemHeight, start: index + start, end: index + end })
    }
    index += seg.count
  })
  return { columns, itemWidth, rows, height: top, itemRows }
}

// First row whose bottom edge is below y.
function rowAtY(layout: Layout, y: number): number {
  const { rows } = layout
  let lo = 0, hi = rows.length - 1, ans = rows.length
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (rows[mid].top + rows[mid].height > y) { ans = mid; hi = mid - 1 } else lo = mid + 1
  }
  return ans
}

// Rows that overlap [scrollTop - overscan, scrollTop + viewport + overscan), as an inclusive range; empty when last < first.
export function visibleRows(layout: Layout, scrollTop: number, viewport: number, overscan = 0): { first: number; last: number } {
  if (layout.rows.length === 0) return { first: 0, last: -1 }
  const first = rowAtY(layout, scrollTop - overscan)
  if (first >= layout.rows.length) return { first: 0, last: -1 }
  const bottom = scrollTop + viewport + overscan
  let last = first
  while (last + 1 < layout.rows.length && layout.rows[last + 1].top < bottom) last++
  return { first, last }
}

// Index into rows of the row that holds item index, or -1.
export function rowOfItem(layout: Layout, index: number): number {
  const { rows, itemRows } = layout
  let lo = 0, hi = itemRows.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const row = rows[itemRows[mid]] as Extract<Row, { kind: 'items' }>
    if (index < row.start) hi = mid - 1
    else if (index >= row.end) lo = mid + 1
    else return itemRows[mid]
  }
  return -1
}

// First item of the top row that is at least half in view, with how far its row starts from scrollTop, for keeping it in place when the layout changes.
export function anchorAt(layout: Layout, scrollTop: number): { index: number; offset: number } | null {
  const { rows } = layout
  for (let r = rowAtY(layout, scrollTop); r < rows.length; r++) {
    const row = rows[r]
    if (row.kind === 'items' && row.top + row.height / 2 >= scrollTop) return { index: row.start, offset: row.top - scrollTop }
  }
  return null
}

export function itemTop(layout: Layout, index: number): number | null {
  const r = rowOfItem(layout, index)
  return r < 0 ? null : layout.rows[r].top
}
