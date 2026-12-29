import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import type { MigrationItem, MigrationItemInput, MigrationJob } from '#lib/server-adapters/tsunagu/library.ts'
import type { Chapter, LibraryEntry } from '#lib/server-adapters/types.ts'
import { extensionsState } from '#lib/state/extensions.svelte.ts'
import { seriesState } from '#lib/state/series.svelte.ts'
import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
import { addToast } from '#lib/state/notifications.svelte.ts'
import { t } from '#lib/i18n/index.svelte.ts'

const POLL_MS = 1_000

// Followed here rather than by the window, so bookmarks and prefs move over even after it closes.
export const migrationState = $state({ job: null as MigrationJob | null })

const oldChapters = new Map<string, Chapter[]>()
const carried = new Set<string>()
let following = false

// Null when the server is too old to run a batch.
export async function startMigration(items: MigrationItemInput[]): Promise<MigrationJob | null> {
  for (const { mediaId } of items) {
    if (!hasBookmarks(mediaId)) continue
    const src = await tsunagu.libraryEntry(mediaId).catch(() => null)
    if (src) oldChapters.set(mediaId, src.chapters ?? [])
  }
  const job = await tsunagu.startMigration(items)
  if (job) void followMigration(job)
  return job
}

// Joins the batch a reopened window finds running, or the one just started.
export async function followMigration(job: MigrationJob): Promise<void> {
  show(job)
  if (following) return
  following = true
  try {
    while (job.running) {
      await new Promise(r => setTimeout(r, POLL_MS))
      // A failed poll tries again; a server with no job any more, as after switching servers, ends it.
      const next = await tsunagu.migrationJob().catch(() => job)
      if (!next) return
      job = next
      show(job)
    }
    addToast({
      kind: 'success',
      title: t('extensions.migrate.toastComplete'),
      body: t('extensions.migrate.toastBody', { migrated: job.done - job.failed, failed: job.failed }),
    })
  } finally {
    following = false
    oldChapters.clear()
    carried.clear()
  }
}

// The batch still running on the server, followed from here on; null when there is none.
export async function resumeMigration(): Promise<MigrationJob | null> {
  const job = await tsunagu.migrationJob().catch(() => null)
  if (!job?.running) return null
  void followMigration(job)
  return job
}

export async function cancelMigration(): Promise<void> {
  await tsunagu.cancelMigration().catch(() => {})
}

function show(job: MigrationJob) {
  migrationState.job = job
  for (const it of job.items) {
    if (it.state !== 'MIGRATED' || !it.newMediaId || carried.has(it.mediaId)) continue
    carried.add(it.mediaId)
    void carryOver(it, it.newMediaId)
  }
}

async function carryOver(it: MigrationItem, newMediaId: string) {
  carryOverPrefs(it.mediaId, newMediaId)
  const chapters = oldChapters.get(it.mediaId)
  if (!chapters) return
  const entry = await tsunagu.libraryEntry(newMediaId).catch(() => null)
  if (entry) carryOverBookmarks(it.mediaId, chapters, entry)
}

const numKey = (n: number) => Math.round(n * 100)

async function resolveExtensionId(idOrPkg: string): Promise<string> {
  if (/^\d+$/.test(idOrPkg)) return idOrPkg
  await extensionsState.load(true)
  const hit = extensionsState.installed.find((e) => e.packageName === idOrPkg || e.id === idOrPkg)
  if (!hit) throw new Error(extensionsState.error ?? `Unknown migration target: ${idOrPkg}`)
  return hit.id
}

function hasBookmarks(mediaId: string): boolean {
  return seriesState.bookmarks.some((b) => b.mangaId === mediaId)
}

function carryOverPrefs(fromMediaId: string, toMediaId: string | null | undefined) {
  if (!toMediaId || fromMediaId === toMediaId) return
  const prefs = settingsState.settings.mangaPrefs ?? {}
  const from = seriesState.prefsFor(fromMediaId)
  if (Object.keys(from).length && !prefs[toMediaId]) {
    updateSettings({ mangaPrefs: { ...prefs, [toMediaId]: from } })
  }
}

function carryOverBookmarks(fromMediaId: string, oldChapters: Chapter[], entry: LibraryEntry) {
  const oldNumById = new Map(oldChapters.map((c) => [c.id, c.number ?? -1]))
  const numToNew = new Map<number, string>()
  for (const c of entry.chapters ?? []) {
    const n = c.number ?? -1
    if (n >= 0 && !numToNew.has(numKey(n))) numToNew.set(numKey(n), c.id)
  }
  if (!hasBookmarks(fromMediaId)) return
  // A bookmark with no chapter of the same number on the new source stays where it was, rather than being lost.
  seriesState.setBookmarks(seriesState.bookmarks.map((b) => {
    if (b.mangaId !== fromMediaId) return b
    const n = oldNumById.get(b.chapterId) ?? -1
    const nc = n >= 0 ? numToNew.get(numKey(n)) : undefined
    return nc
      ? { ...b, mangaId: entry.id, chapterId: nc, mangaTitle: entry.title, thumbnailUrl: entry.thumbnailUrl ?? b.thumbnailUrl }
      : b
  }))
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
