// Release versions as Moku tags them: 0.8.2, v0.8.2, 0.9.0-beta.1.

function split(v: string): { core: number[]; pre: string[] } {
  const clean = v.trim().replace(/^v/i, '').split('+')[0]
  const dash  = clean.indexOf('-')
  const core  = (dash < 0 ? clean : clean.slice(0, dash)).split('.').map(n => parseInt(n, 10) || 0)
  const pre   = dash < 0 ? [] : clean.slice(dash + 1).split('.').filter(Boolean)
  return { core, pre }
}

export function isPrerelease(v: string): boolean {
  return split(v).pre.length > 0
}

/** Negative when a is older than b. A pre-release sorts before its release (0.9.0-beta.1 < 0.9.0). */
export function compareVersions(a: string, b: string): number {
  const pa = split(a), pb = split(b)
  const len = Math.max(pa.core.length, pb.core.length)
  for (let i = 0; i < len; i++) {
    const diff = (pa.core[i] ?? 0) - (pb.core[i] ?? 0)
    if (diff !== 0) return diff
  }
  if (!pa.pre.length || !pb.pre.length) return pb.pre.length - pa.pre.length
  for (let i = 0; i < Math.max(pa.pre.length, pb.pre.length); i++) {
    const x = pa.pre[i], y = pb.pre[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y)
    if (nx && ny) { const d = Number(x) - Number(y); if (d) return d; continue }
    if (nx !== ny) return nx ? -1 : 1
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}
