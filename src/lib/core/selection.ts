export type SelectKeys = Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>

// Ids from one to the other in the order shown, both included; only `to` when `from` isn't shown.
export function idsBetween(order: readonly string[], from: string | null, to: string): string[] {
  const a = from == null ? -1 : order.indexOf(from)
  const b = order.indexOf(to)
  if (b < 0) return []
  if (a < 0) return [to]
  return a <= b ? order.slice(a, b + 1) : order.slice(b, a + 1)
}
