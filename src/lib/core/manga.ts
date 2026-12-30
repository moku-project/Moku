import type { Manga } from '#lib/types/index.ts'
import type { LibraryEntry } from '#lib/server-adapters/types.ts'

function toMillis(time: string | null | undefined): number | undefined {
  const ms = time ? Date.parse(time) : NaN
  return Number.isNaN(ms) ? undefined : ms
}

export function mapEntryToManga(entry: LibraryEntry): Manga {
  return {
    id:                 entry.id,
    title:              entry.title,
    thumbnailUrl:       entry.thumbnailUrl ?? '',
    hasCoverOverride:   entry.hasCoverOverride,
    downloadFolderPath: entry.downloadFolderPath,
    inLibrary:          entry.inLibrary ?? true,
    contentType:        entry.contentType,
    description:        entry.description,
    status:             entry.status,
    author:             entry.author,
    artist:             entry.artist,
    year:               entry.year,
    genre:              entry.genres,
    tags:               entry.tags,
    unreadCount:        entry.unreadCount,
    downloadCount:      entry.downloadCount,
    bookmarkCount:      entry.bookmarkedCount,
    addedAt:            toMillis(entry.addedAt),
    lastReadAt:         toMillis(entry.lastReadAt),
    latestChapterSeenAt: toMillis(entry.latestChapterSeenAt),
    chapters:           entry.chapterCount != null ? { totalCount: entry.chapterCount } : undefined,
    latestUploadedChapter: entry.latestChapter
      ? { id: '', chapterNumber: entry.latestChapter.number ?? 0, uploadDate: entry.latestChapter.uploadedAt ?? undefined }
      : null,
    extensionId:        entry.extensionId ?? entry.source?.id,
    sourceEntryId:      entry.externalId,
    sourceName:         entry.sourceName ?? entry.extensionName ?? null,
    source:             entry.source
      ? { id: entry.source.id, name: entry.source.name, displayName: entry.source.displayName, isNsfw: entry.source.isNsfw, iconUrl: entry.source.iconUrl }
      : null,
    metadata:           entry.metadata ?? null,
    trackLinks:         entry.trackLinks ?? [],
    sources:            entry.sources,
    realUrl:            entry.sources?.find((s) => s.active)?.webUrl ?? null,
    names:              entry.names,
  }
}
