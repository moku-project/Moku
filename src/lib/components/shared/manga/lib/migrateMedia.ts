import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import { extensionsState } from '#lib/state/extensions.svelte.ts'
import { seriesState } from '#lib/state/series.svelte.ts'
import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
import type { Chapter, LibraryEntry } from '#lib/server-adapters/types.ts'

const numKey = (n: number) => Math.round(n * 100)

async function resolveExtensionId(idOrPkg: string): Promise<string> {
	if (/^\d+$/.test(idOrPkg)) return idOrPkg
	await extensionsState.load(true)
	const hit = extensionsState.installed.find((e) => e.packageName === idOrPkg || e.id === idOrPkg)
	if (!hit) throw new Error(extensionsState.error ?? `Unknown migration target: ${idOrPkg}`)
	return hit.id
}

export function hasBookmarks(mediaId: string): boolean {
	return seriesState.bookmarks.some((b) => b.mangaId === mediaId)
}

export function carryOverPrefs(fromMediaId: string, toMediaId: string | null | undefined) {
	if (!toMediaId || fromMediaId === toMediaId) return
	const prefs = settingsState.settings.mangaPrefs ?? {}
	const from = seriesState.prefsFor(fromMediaId)
	if (Object.keys(from).length && !prefs[toMediaId]) {
		updateSettings({ mangaPrefs: { ...prefs, [toMediaId]: from } })
	}
}

export function carryOverBookmarks(fromMediaId: string, oldChapters: Chapter[], entry: LibraryEntry) {
	const oldNumById = new Map(oldChapters.map((c) => [c.id, c.number ?? -1]))
	const numToNew = new Map<number, string>()
	for (const c of entry.chapters ?? []) {
		const n = c.number ?? -1
		if (n >= 0 && !numToNew.has(numKey(n))) numToNew.set(numKey(n), c.id)
	}
	if (!hasBookmarks(fromMediaId)) return
	seriesState.setBookmarks(seriesState.bookmarks
		.map((b) => {
			if (b.mangaId !== fromMediaId) return b
			const n = oldNumById.get(b.chapterId) ?? -1
			const nc = n >= 0 ? numToNew.get(numKey(n)) : undefined
			return nc
				? { ...b, mangaId: entry.id, chapterId: nc, mangaTitle: entry.title, thumbnailUrl: entry.thumbnailUrl ?? b.thumbnailUrl }
				: null
		})
		.filter((b): b is NonNullable<typeof b> => b != null))
}

export interface MigrateResult {
	entry: LibraryEntry
	newChapters: Chapter[]
}

export async function migrateMedia(
	fromMediaId: string,
	toExtensionId: string,
	toExternalId: string,
): Promise<MigrateResult> {
	const src = await tsunagu.libraryEntry(fromMediaId)

	const extId = await resolveExtensionId(toExtensionId)
	const entry = await tsunagu.migrateMedia(fromMediaId, extId, toExternalId)

	if (src) {
		carryOverBookmarks(fromMediaId, src.chapters ?? [], entry)
		carryOverPrefs(fromMediaId, entry.id)
	}

	return { entry, newChapters: entry.chapters ?? [] }
}
