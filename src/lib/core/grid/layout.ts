// Row math for a virtualized grid of equal-height rows: pure, so it runs in node:test.

export interface Layout {
  columns:   number
  count:     number
  rowHeight: number
  stride:    number
  rowCount:  number
  height:    number
}

export function columnsFor(width: number, minItemWidth: number, gap: number): number {
  if (!(width > 0) || !(minItemWidth > 0)) return 1
  return Math.max(1, Math.floor((width + gap) / (minItemWidth + gap)))
}

export function computeLayout(count: number, columns: number, rowHeight: number, gap: number): Layout {
  const rowCount = Math.ceil(count / columns)
  const stride = rowHeight + gap
  return { columns, count, rowHeight, stride, rowCount, height: Math.max(0, rowCount * stride - gap) }
}

// First row whose bottom edge is below y.
function rowBelow(l: Layout, y: number): number {
  return Math.max(0, Math.floor((y - l.rowHeight) / l.stride) + 1)
}

// Rows overlapping [scrollTop - overscan, scrollTop + viewport + overscan), inclusive; empty when last < first.
export function visibleRows(l: Layout, scrollTop: number, viewport: number, overscan = 0): { first: number; last: number } {
  if (l.rowCount === 0 || !(l.stride > 0)) return { first: 0, last: -1 }
  const first = rowBelow(l, scrollTop - overscan)
  if (first >= l.rowCount) return { first: 0, last: -1 }
  const last = Math.min(l.rowCount - 1, Math.ceil((scrollTop + viewport + overscan) / l.stride) - 1)
  return { first, last }
}

// First item of the top row that is at least half in view, and how far that row starts from scrollTop.
export function anchorAt(l: Layout, scrollTop: number): { index: number; offset: number } | null {
  if (!(l.stride > 0)) return null
  let r = rowBelow(l, scrollTop)
  if (r * l.stride + l.rowHeight / 2 < scrollTop) r++
  if (r >= l.rowCount) return null
  return { index: r * l.columns, offset: r * l.stride - scrollTop }
}

export function itemTop(l: Layout, index: number): number | null {
  if (index < 0 || index >= l.count) return null
  return Math.floor(index / l.columns) * l.stride
}
