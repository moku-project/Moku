const KEEP = 64
const MAX_OPERATIONS = 200

interface Entry {
	calls: number
	failures: number
	totalMs: number
	maxMs: number
	recent: Float64Array
	recentCount: number
}

export interface RequestStat {
	name: string
	calls: number
	failures: number
	totalMs: number
	medianMs: number
	p95Ms: number
	maxMs: number
}

const entries = new Map<string, Entry>()
let since = Date.now()

const OPERATION_RE = /\b(?:query|mutation|subscription)\s+([_A-Za-z]\w*)/

export function operationName(query: string): string {
	return OPERATION_RE.exec(query)?.[1] ?? 'anonymous'
}

export function recordRequest(name: string, ms: number, ok: boolean): void {
	let e = entries.get(name)
	if (!e) {
		if (entries.size >= MAX_OPERATIONS) return
		e = { calls: 0, failures: 0, totalMs: 0, maxMs: 0, recent: new Float64Array(KEEP), recentCount: 0 }
		entries.set(name, e)
	}
	e.calls++
	if (!ok) e.failures++
	e.totalMs += ms
	if (ms > e.maxMs) e.maxMs = ms
	e.recent[e.recentCount++ % KEEP] = ms
}

function percentile(sorted: Float64Array, p: number): number {
	return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
}

// Slowest overall first: the total is what the user waited on.
export function requestStats(): RequestStat[] {
	const out: RequestStat[] = []
	for (const [name, e] of entries) {
		const sorted = e.recent.slice(0, Math.min(e.recentCount, KEEP)).sort()
		out.push({
			name,
			calls: e.calls,
			failures: e.failures,
			totalMs: e.totalMs,
			medianMs: percentile(sorted, 0.5),
			p95Ms: percentile(sorted, 0.95),
			maxMs: e.maxMs,
		})
	}
	return out.sort((a, b) => b.totalMs - a.totalMs)
}

export function requestStatsSince(): number {
	return since
}

export function resetRequestStats(): void {
	entries.clear()
	since = Date.now()
}

export function formatRequestStats(stats: RequestStat[], limit = stats.length): string {
	return stats.slice(0, limit).map(s =>
		`${s.name}: ${s.calls}× median ${Math.round(s.medianMs)} ms, p95 ${Math.round(s.p95Ms)} ms, max ${Math.round(s.maxMs)} ms` +
		(s.failures ? `, ${s.failures} failed` : ''),
	).join('\n')
}
