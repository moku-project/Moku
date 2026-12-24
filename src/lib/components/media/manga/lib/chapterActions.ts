import { readerState } from "#lib/state/mangaReader.svelte.ts";
import { seriesState } from "#lib/state/series.svelte.ts";
import { finishChapter } from "#lib/state/reading.ts";

export function markChapterRead(id: string, markedRead: Set<string>) {
  const manga = readerState.activeManga;
  if (!manga || markedRead.has(id)) return;
  markedRead.add(id);

  seriesState.finishResume(manga.id, id);

  finishChapter(manga.id, id).catch(e => { markedRead.delete(id); console.error(e); });
}

// A spread counts as bookmarked when either of its pages is.
export function toggleBookmark(chapter: typeof readerState.activeChapter, pageNumber: number, spread: number[] = [pageNumber]) {
  const manga = readerState.activeManga;
  if (!chapter || !manga) return;

  if (spread.some(p => seriesState.isBookmarked(manga.id, chapter.id, p))) {
    seriesState.removeBookmarks(manga.id, chapter.id, spread);
    return;
  }
  seriesState.addBookmark({
    mangaId:      manga.id,
    mangaTitle:   manga.title,
    thumbnailUrl: manga.thumbnailUrl,
    chapterId:    chapter.id,
    chapterName:  chapter.name,
    pageNumber,
  });
}
