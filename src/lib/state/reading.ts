import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import { seriesState } from '#lib/state/series.svelte.ts'
import { libraryState, loadLibrary } from '#lib/state/library.svelte.ts'
import { readTriggersAutomation } from '#lib/state/automation.svelte.ts'
import { cache, CACHE_KEYS } from '#lib/core/cache/queryCache.ts'
import { readProgress } from '#lib/core/chapterList.ts'

// Shown at once; trackers are updated by the server when chapters are marked read.
export async function markChaptersRead(mediaId: string, chapterIds: string[], read: boolean): Promise<void> {
  if (!chapterIds.length) return
  const ids = new Set(chapterIds)
  const flipped = seriesState.chaptersFor(mediaId).filter(c => ids.has(c.id) && c.read !== read).map(c => c.id)
  applyRead(mediaId, chapterIds, read)
  try {
    await tsunagu.markChaptersRead(mediaId, chapterIds, read)
  } catch (e) {
    applyRead(mediaId, flipped, !read)
    throw e
  }
  seriesState.clearResume(mediaId)
  afterRead(mediaId, read)
}

// Finishing a chapter in a reader is recorded as reading, not only as a read flag.
export async function finishChapter(mediaId: string, chapterId: string): Promise<void> {
  await tsunagu.markChapterRead(mediaId, chapterId)
  applyRead(mediaId, [chapterId], true)
  afterRead(mediaId, true)
}

function applyRead(mediaId: string, chapterIds: string[], read: boolean) {
  const ids = new Set(chapterIds)
  const before = readProgress(seriesState.chaptersFor(mediaId))
  seriesState.patchChapters(mediaId, cs => cs.map(c => ids.has(c.id) ? { ...c, read } : c))
  // Counted by chapter number like the server, so other copies change nothing.
  const delta = readProgress(seriesState.chaptersFor(mediaId)).read - before.read
  if (delta) libraryState.patchUnreadCount(mediaId, -delta)
  cache.clear(CACHE_KEYS.RECENT_UPDATES)
}

function afterRead(mediaId: string, read: boolean) {
  // Delete-after-read and download-ahead run on the server; pick up what they changed.
  if (read && readTriggersAutomation(mediaId)) {
    setTimeout(() => {
      seriesState.loadChapters(mediaId, true).catch(console.error)
      loadLibrary(true).catch(console.error)
    }, 1500)
  }
}

export async function setChaptersBookmarked(mediaId: string, chapterIds: string[], bookmarked: boolean): Promise<void> {
  if (!chapterIds.length) return
  const ids = new Set(chapterIds)
  const flipped = new Set(seriesState.chaptersFor(mediaId).filter(c => ids.has(c.id) && c.bookmarked !== bookmarked).map(c => c.id))
  seriesState.patchChapters(mediaId, cs => cs.map(c => ids.has(c.id) ? { ...c, bookmarked } : c))
  try {
    await tsunagu.setChaptersBookmarked(mediaId, chapterIds, bookmarked)
  } catch (e) {
    seriesState.patchChapters(mediaId, cs => cs.map(c => flipped.has(c.id) ? { ...c, bookmarked: !bookmarked } : c))
    throw e
  }
}
