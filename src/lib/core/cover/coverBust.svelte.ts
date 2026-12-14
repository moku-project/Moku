const LS_KEY = 'moku.coverBust'
// Old entries can go: the server sends covers with a one-day cache, so a stale copy doesn't outlive that.
const MAX_KEPT = 500

function load(): Record<string, number> {
	try {
		const p = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null')
		if (p?.ids && typeof p.ids === 'object') return p.ids
	} catch {
	}
	return {}
}

const busted = $state<Record<string, number>>(load())

export function bustCover(mediaId: string): void {
	busted[mediaId] = Date.now()
	const keys = Object.keys(busted)
	if (keys.length > MAX_KEPT) {
		keys.sort((a, b) => busted[a] - busted[b])
		for (const k of keys.slice(0, keys.length - MAX_KEPT)) delete busted[k]
	}
	try {
		localStorage.setItem(LS_KEY, JSON.stringify({ ids: busted }))
	} catch {
	}
}

export function coverBustToken(key: string | null): number {
	return key != null ? busted[key] ?? 0 : 0
}
