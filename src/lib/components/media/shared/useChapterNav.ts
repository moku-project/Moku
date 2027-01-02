import { goto } from "$app/navigation";
import { seriesState } from "#lib/state/series.svelte.ts";
import type { Chapter } from "#lib/types/index.ts";
import { stepChapter } from "#lib/core/chapterList.ts";

export function chapterNav() {
  function adjacent(): { prev: Chapter | null; next: Chapter | null } {
    const list = seriesState.readerChapterList;
    const cur  = seriesState.activeChapter;
    if (!cur) return { prev: null, next: null };
    return { prev: stepChapter(list, cur, -1), next: stepChapter(list, cur, 1) };
  }

  function open(ch: Chapter | null) {
    if (!ch) return;
    const m = seriesState.activeManga;
    const mediaId = m?.id;
    if (!mediaId) return;
    goto(`/media/${encodeURIComponent(mediaId)}/${encodeURIComponent(ch.id)}`, { replace: true });
  }

  return {
    get prev() { return adjacent().prev; },
    get next() { return adjacent().next; },
    goPrev() { open(adjacent().prev); },
    goNext() { open(adjacent().next); },
    close() { history.back(); },
    open,
  };
}
