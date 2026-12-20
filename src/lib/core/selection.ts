// Range selection shared by the library and the chapter list: where a shift range starts, and what was selected before it, so moving the range back shrinks it again.
export interface SelectionRange {
  readonly anchor: string | null
  readonly base:   ReadonlySet<string>
}

export const NO_RANGE: SelectionRange = { anchor: null, base: new Set() }

// A range that starts at anchor, on top of what's selected now.
export function startRange(selected: ReadonlySet<string>, anchor: string | null): SelectionRange {
  return { anchor, base: new Set(selected) }
}

// Selects from the anchor to id in order, on top of the range's base. Null when the anchor or id isn't in order.
export function selectRange(range: SelectionRange, order: readonly string[], id: string): Set<string> | null {
  if (range.anchor == null) return null
  const a = order.indexOf(range.anchor), b = order.indexOf(id)
  if (a < 0 || b < 0) return null
  const next = new Set(range.base)
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(order[i])
  return next
}

export function toggleId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id); else next.add(id)
  return next
}

// What a menu opened on id acts on: the whole selection, in order, when id is part of a selection of more than one, else just id.
export function menuTargets(id: string, selected: ReadonlySet<string>, order: readonly string[]): string[] {
  if (selected.size < 2 || !selected.has(id)) return [id]
  return order.filter(x => selected.has(x))
}
