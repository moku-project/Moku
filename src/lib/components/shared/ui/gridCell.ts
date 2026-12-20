// What a grid cell tells the item inside it: whether it holds the grid's one tab stop. Items outside a grid get nothing and stay ordinary tab stops.
import { getContext, setContext } from 'svelte'

export interface GridCell {
  readonly active: boolean
}

const KEY = Symbol('grid-cell')

export const setGridCell = (cell: GridCell) => setContext(KEY, cell)
export const getGridCell = (): GridCell | undefined => getContext<GridCell | undefined>(KEY)

// Opens an element's right-click menu from the keyboard, placed on the element.
export function openMenuOn(el: Element) {
  const r = el.getBoundingClientRect()
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + Math.min(r.height / 2, 48) }))
}

// tabindex for an item's main control: 0 for the grid's active item, -1 for the rest, unset outside a grid.
export function cellTabIndex(cell: GridCell | undefined): number | undefined {
  return cell ? (cell.active ? 0 : -1) : undefined
}
