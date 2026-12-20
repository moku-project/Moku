// The oldest keys past the newest `limit`, skipping any still in use.
export function evictable<K>(oldestFirst: Iterable<K>, limit: number, inUse: (key: K) => boolean): K[] {
  const keys = [...oldestFirst]
  const out: K[] = []
  let excess = keys.length - limit
  for (const key of keys) {
    if (excess <= 0) break
    if (inUse(key)) continue
    out.push(key)
    excess--
  }
  return out
}
