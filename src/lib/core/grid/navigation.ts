// Where focus goes in a grid for each move, worked out from the layout alone, so keys, a controller or anything else can drive it.
import { rowOfItem, type Layout, type Row } from '#lib/core/grid/layout.ts'

export type GridMove = 'left' | 'right' | 'up' | 'down' | 'pageUp' | 'pageDown' | 'home' | 'end'

type ItemRow = Extract<Row, { kind: 'items' }>

const KEYS: Record<string, GridMove> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  PageUp: 'pageUp', PageDown: 'pageDown', Home: 'home', End: 'end',
}

// Ctrl and Alt combinations are left alone so app and system shortcuts keep working; Shift is how a move extends a selection.
export function moveForKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): GridMove | null {
  if (e.altKey || e.metaKey) return null
  if (e.ctrlKey && e.key !== 'Home' && e.key !== 'End') return null
  return KEYS[e.key] ?? null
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
