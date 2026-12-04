import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import { seriesState } from '#lib/state/series.svelte.ts'
import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
import type { Chapter, LibraryEntry } from '#lib/server-adapters/types.ts'

const numKey = (n: number) => Math.round(n * 100)
const prefsKey = (extId: string | null, extExternalId: string | null) => (extId && extExternalId ? `${extId}:${extExternalId}` : '')

async function resolveExtensionId(idOrPkg: string): Promise<string> {
	if (/^\d+$/.test(idOrPkg)) return idOrPkg
	const exts = await tsunagu.installedExtensions()
	const hit = exts.find((e) => e.packageName === idOrPkg || e.id === idOrPkg)
	if (!hit) throw new Error(`Unknown migration target: ${idOrPkg}`)
	return hit.id
}

/** Whether any bookmark points at this title, so its chapters are worth fetching before it moves. */
export function hasBookmarks(mediaId: string): boolean {
	return seriesState.bookmarks.some((b) => b.mangaId === mediaId)
}

/** Moves a title's per-source reader settings to its new source, unless the new one has its own. */
export function carryOverPrefs(fromExtId: string | null, fromExternalId: string | null, toExtId: string | null, toExternalId: string | null) {
	const oldKey = prefsKey(fromExtId, fromExternalId)
	const newKey = prefsKey(toExtId, toExternalId)
	const prefs = settingsState.settings.mangaPrefs ?? {}
	if (oldKey && newKey && oldKey !== newKey && prefs[oldKey] && !prefs[newKey]) {
		updateSettings({ mangaPrefs: { ...prefs, [newKey]: prefs[oldKey] } })
	}
}

/** Points bookmarks on the old title at the same-numbered chapters of the new one; ones with no match go. */
export function carryOverBookmarks(fromMediaId: string, oldChapters: Chapter[], entry: LibraryEntry) {
	const oldNumById = new Map(oldChapters.map((c) => [c.id, c.number ?? -1]))
	const numToNew = new Map<number, string>()
	for (const c of entry.chapters ?? []) {
		const n = c.number ?? -1
		if (n >= 0 && !numToNew.has(numKey(n))) numToNew.set(numKey(n), c.id)
	}
	seriesState.bookmarks = seriesState.bookmarks
		.map((b) => {
			if (b.mangaId !== fromMediaId) return b
			const n = oldNumById.get(b.chapterId) ?? -1
			const nc = n >= 0 ? numToNew.get(numKey(n)) : undefined
			return nc
				? { ...b, mangaId: entry.id, chapterId: nc, mangaTitle: entry.title, thumbnailUrl: entry.thumbnailUrl ?? b.thumbnailUrl }
				: null
		})
		.filter((b): b is NonNullable<typeof b> => b != null)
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
		carryOverPrefs(src.extensionId, src.externalId, entry.extensionId, entry.externalId)
	}

	return { entry, newChapters: entry.chapters ?? [] }
}
