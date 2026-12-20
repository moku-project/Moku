import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import type { Extension } from '#lib/server-adapters/types.ts'
import { sourceErrorCode, type SourceErrorCode } from '#lib/core/sourceErrors.ts'
import { loadSourceChecks, saveSourceChecks } from '#lib/core/persistence/persist.ts'
import { appState } from '#lib/state/app.svelte.ts'

export type SourceProblem = SourceErrorCode | 'TIMEOUT' | 'EMPTY'

export interface SourceCheck {
	at: number
	ms: number
	problem: SourceProblem | null
}

const CONCURRENCY = 3
const TIMEOUT_MS = 45_000

function problemOf(e: unknown): SourceProblem {
	if ((e as { name?: string } | null)?.name === 'TimeoutError') return 'TIMEOUT'
	return sourceErrorCode(e) ?? 'INTERNAL'
}

function isCheck(v: unknown): v is SourceCheck {
	const c = v as SourceCheck | null
	return !!c && typeof c.at === 'number' && typeof c.ms === 'number' && (c.problem === null || typeof c.problem === 'string')
}

class SourceChecks {
	checks = $state<Record<string, SourceCheck>>({})
	running = $state<ReadonlySet<string>>(new Set())
	progress = $state<{ done: number; total: number } | null>(null)
	#server = ''
	#stop = false
	#loaded: Promise<void> | null = null

	// Ids are only meaningful on the server that issued them.
	load(): Promise<void> {
		const server = appState.serverUrl
		if (this.#loaded && this.#server === server) return this.#loaded
		this.#server = server
		this.#loaded = loadSourceChecks().then(({ server: saved, checks }) => {
			this.checks = saved === server
				? Object.fromEntries(Object.entries(checks).filter(([, c]) => isCheck(c))) as Record<string, SourceCheck>
				: {}
		})
		return this.#loaded
	}

	problems(ids: Iterable<string>): number {
		let n = 0
		for (const id of ids) if (this.checks[id]?.problem) n++
		return n
	}

	prune(installedIds: Iterable<string>): void {
		const keep = new Set(installedIds)
		const next = Object.fromEntries(Object.entries(this.checks).filter(([id]) => keep.has(id)))
		if (Object.keys(next).length === Object.keys(this.checks).length) return
		this.checks = next
		void saveSourceChecks(this.#server, next)
	}

	async check(ext: Extension): Promise<void> {
		if (this.running.has(ext.id)) return
		this.running = new Set(this.running).add(ext.id)
		const start = performance.now()
		let problem: SourceProblem | null = null
		try {
			const signal = AbortSignal.timeout(TIMEOUT_MS)
			const res = ext.supportsLatest
				? await tsunagu.latestUpdates(ext.id, 1, signal)
				: await tsunagu.popularManga(ext.id, 1, signal)
			// A working source's first page of popular or latest titles is never empty.
			if (!res.results.length) problem = 'EMPTY'
		} catch (e) {
			problem = problemOf(e)
		} finally {
			const next = new Set(this.running)
			next.delete(ext.id)
			this.running = next
		}
		this.checks = { ...this.checks, [ext.id]: { at: Date.now(), ms: Math.round(performance.now() - start), problem } }
		void saveSourceChecks(this.#server, this.checks)
	}

	async checkAll(exts: Extension[]): Promise<void> {
		if (this.progress) return
		const queue = exts.filter(e => e.installed)
		if (!queue.length) return
		this.#stop = false
		this.progress = { done: 0, total: queue.length }
		const worker = async () => {
			while (!this.#stop) {
				const ext = queue.shift()
				if (!ext) return
				await this.check(ext)
				if (this.progress) this.progress = { ...this.progress, done: this.progress.done + 1 }
			}
		}
		try {
			await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))
		} finally {
			this.progress = null
		}
	}

	stop(): void {
		this.#stop = true
	}
}

export const sourceChecks = new SourceChecks()
