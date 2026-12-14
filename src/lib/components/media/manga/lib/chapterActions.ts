import { readerState } from "#lib/state/mangaReader.svelte.ts";
import { seriesState } from "#lib/state/series.svelte.ts";
import { finishChapter } from "#lib/state/reading.ts";
import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";

export function markChapterRead(id: string, markedRead: Set<string>) {
  const manga = readerState.activeManga;
  if (!manga || markedRead.has(id)) return;
  markedRead.add(id);

  const chapter = readerState.activeChapterList.find(c => c.id === id) ?? readerState.activeChapter;
  if (chapter) {
    seriesState.setBookmark({
      mangaId:      manga.id,
      mangaTitle:   manga.title,
      thumbnailUrl: manga.thumbnailUrl,
      chapterId:    id,
      chapterName:  chapter.name,
      pageNumber:   readerState.pageUrls.length,
    });
  }

  finishChapter(manga.id, id).catch(e => { markedRead.delete(id); console.error(e); });
}

export function toggleBookmark(chapter: typeof readerState.activeChapter, pageNumber: number) {
  const manga = readerState.activeManga;
  if (!chapter || !manga) return;

  const existing = seriesState.findBookmark(manga.id, chapter.id);
  if (existing && existing.pageNumber === pageNumber) {
    seriesState.removeBookmark(manga.id);
    return;
  }
  seriesState.setBookmark({
    mangaId:      manga.id,
    mangaTitle:   manga.title,
    thumbnailUrl: manga.thumbnailUrl,
    chapterId:    chapter.id,
    chapterName:  chapter.name,
    pageNumber,
  });
  const total = readerState.pageUrls.length;
  if (total > 0) {
    tsunagu.updateReadingProgress({
      libraryEntryId: manga.id,
      chapterId:      chapter.id,
      progress:       Math.min(1, pageNumber / total),
      page:           pageNumber,
    }).catch(console.error);
  }
}
