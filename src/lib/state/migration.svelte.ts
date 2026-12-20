import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import type { MigrationItem, MigrationItemInput, MigrationJob } from '#lib/server-adapters/tsunagu/library.ts'
import type { Chapter } from '#lib/server-adapters/types.ts'
import { hasBookmarks, carryOverPrefs, carryOverBookmarks } from '#lib/components/shared/manga/lib/migrateMedia.ts'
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
