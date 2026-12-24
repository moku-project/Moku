export type SelectKeys = Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>

// Ids from one to the other in the order shown, both included; only `to` when `from` isn't shown.
export function idsBetween(order: readonly string[], from: string | null, to: string): string[] {
  const a = from == null ? -1 : order.indexOf(from)
  const b = order.indexOf(to)
  if (b < 0) return []
  if (a < 0) return [to]
  return a <= b ? order.slice(a, b + 1) : order.slice(b, a + 1)
}

// A Shift+arrow range: grows and shrinks from where it began, and starts over once focus or the selection moved on without it.
export class KeyRange {
  #anchor = ''
  #base: ReadonlySet<string> = new Set()
  #end = ''
  #made: ReadonlySet<string> | null = null

  extend(selected: ReadonlySet<string>, order: readonly string[], from: string, to: string): Set<string> {
    if (from !== this.#end || selected !== this.#made) { this.#anchor = from; this.#base = selected }
    const next = new Set([...this.#base, ...idsBetween(order, this.#anchor, to)])
    this.#end = to
    this.#made = next
    return next
  }
}
