// Where focus goes in a grid for each move, worked out from the layout alone, so keys, a controller or anything else can drive it.
import { rowOfItem, type Layout, type Row } from '#lib/core/grid/layout.ts'

export type GridMove = 'left' | 'right' | 'up' | 'down' | 'pageUp' | 'pageDown' | 'home' | 'end' | 'sectionUp' | 'sectionDown'

type ItemRow = Extract<Row, { kind: 'items' }>

const KEYS: Record<string, GridMove> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  PageUp: 'pageUp', PageDown: 'pageDown', Home: 'home', End: 'end',
}

// Other Ctrl and Alt combinations are left alone so app and system shortcuts keep working; Shift is how a move extends a selection.
export function moveForKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): GridMove | null {
  if (e.altKey || e.metaKey) return null
  if (e.ctrlKey) return e.key === 'ArrowUp' ? 'sectionUp' : e.key === 'ArrowDown' ? 'sectionDown' : e.key === 'Home' || e.key === 'End' ? KEYS[e.key] : null
  return KEYS[e.key] ?? null
}

// First item of each section that has items, in order.
function sectionStarts(layout: Layout): number[] {
  const starts: number[] = []
  let seg = -1
  for (const r of layout.itemRows) {
    const row = layout.rows[r] as ItemRow
    if (row.segment !== seg) { starts.push(row.start); seg = row.segment }
  }
  return starts
}

// The item focus lands on. Up and down keep the column, or take the last item of a shorter row; left and right run on through the rows in reading order. pageRows is how many item rows fit in view.
export function moveIndex(layout: Layout, index: number, move: GridMove, pageRows = 1): number {
  const count = layout.itemRows.length ? (layout.rows[layout.itemRows[layout.itemRows.length - 1]] as ItemRow).end : 0
  if (count === 0) return -1
  if (index < 0 || index >= count) return 0
  switch (move) {
    case 'left':  return Math.max(0, index - 1)
    case 'right': return Math.min(count - 1, index + 1)
    case 'home':  return 0
    case 'end':   return count - 1
    case 'sectionDown': return sectionStarts(layout).find(s => s > index) ?? index
    // To the start of this section, or from there to the start of the one before.
    case 'sectionUp':   return sectionStarts(layout).findLast(s => s < index) ?? index
  }
  const steps = move === 'up' ? -1 : move === 'down' ? 1 : move === 'pageUp' ? -Math.max(1, pageRows) : Math.max(1, pageRows)
  const rowIdx = rowOfItem(layout, index)
  const at = layout.itemRows.indexOf(rowIdx)
  const target = Math.max(0, Math.min(layout.itemRows.length - 1, at + steps))
  if (target === at) return move === 'pageUp' ? 0 : move === 'pageDown' ? count - 1 : index
  const from = layout.rows[rowIdx] as ItemRow
  const to = layout.rows[layout.itemRows[target]] as ItemRow
  return Math.min(to.end - 1, to.start + (index - from.start))
}

// Item rows that fit in a viewport of this height, for page moves.
export function rowsPerPage(layout: Layout, viewport: number): number {
  const row = layout.itemRows.length ? layout.rows[layout.itemRows[0]] : null
  if (!row || !(row.height > 0)) return 1
  const next = layout.itemRows.length > 1 ? layout.rows[layout.itemRows[1]] : null
  const stride = next ? next.top - row.top : row.height
  return Math.max(1, Math.floor(viewport / stride))
}

// The indexes from one item to another inclusive, in either direction, for range selection.
export function indexRange(from: number, to: number): number[] {
  const lo = Math.min(from, to), hi = Math.max(from, to)
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
}

// Where focus is in a grid that has section headers: an item, or the header of segment `segment`.
export type GridFocus = { kind: 'item'; index: number } | { kind: 'header'; segment: number }

function headerRow(layout: Layout, segment: number): number {
  return layout.rows.findIndex(r => r.kind === 'header' && r.segment === segment)
}

function focusAtRow(layout: Layout, r: number, column: number): GridFocus {
  const row = layout.rows[r]
  return row.kind === 'header' ? { kind: 'header', segment: row.segment } : { kind: 'item', index: Math.min(row.end - 1, row.start + column) }
}

// Like moveIndex, but headers are stops too: up and down step through every row, so a collapsed section's header can be reached. column is the one to land in when leaving a header.
export function moveFocus(layout: Layout, from: GridFocus, move: GridMove, pageRows = 1, column = 0): GridFocus | null {
  const { rows } = layout
  if (rows.length === 0) return null
  const r = from.kind === 'item' ? rowOfItem(layout, from.index) : headerRow(layout, from.segment)
  if (r < 0) return focusAtRow(layout, 0, 0)
  const col = from.kind === 'item' ? from.index - (rows[r] as ItemRow).start : column
  const lastItem = layout.itemRows.length ? (rows[layout.itemRows[layout.itemRows.length - 1]] as ItemRow).end - 1 : -1
  switch (move) {
    case 'left': case 'right':
      return from.kind === 'item' ? { kind: 'item', index: moveIndex(layout, from.index, move) } : from
    case 'home': return lastItem >= 0 ? { kind: 'item', index: 0 } : focusAtRow(layout, 0, 0)
    case 'end':  return lastItem >= 0 ? { kind: 'item', index: lastItem } : focusAtRow(layout, rows.length - 1, 0)
    case 'sectionUp': case 'sectionDown': {
      // An item goes up to its own section's header; otherwise to the header before or after.
      const step = move === 'sectionUp' ? -1 : 1
      for (let i = from.kind === 'item' && step < 0 ? r : r + step; i >= 0 && i < rows.length; i += step) {
        if (rows[i].kind === 'header') return focusAtRow(layout, i, col)
      }
      return from
    }
  }
  const steps = move === 'up' ? -1 : move === 'down' ? 1 : move === 'pageUp' ? -Math.max(1, pageRows) : Math.max(1, pageRows)
  const target = Math.max(0, Math.min(rows.length - 1, r + steps))
  return target === r ? from : focusAtRow(layout, target, col)
}
