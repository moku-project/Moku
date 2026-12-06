import { readerState, openReader, closeReader } from "#lib/state/mangaReader.svelte.ts";
import { withServerAuth } from "#lib/core/net/serverFetch.ts";
import type { Chapter } from "#lib/types/index.ts";

interface Adjacent {
  prev: Chapter | null;
  next: Chapter | null;
}

export type PlayPeel = (dir: 1 | -1) => Promise<boolean>;

function advanceGroup(
  forward: boolean,
  adjacent: Adjacent,
  startBoundaryForward: () => void,
  startBoundaryBack: () => void,
) {
  if (!readerState.pageGroups.length) return;
  const gi = readerState.pageGroups.findIndex(g => g.includes(readerState.pageNumber));
  if (forward) {
    if (gi < readerState.pageGroups.length - 1) readerState.pageNumber = readerState.pageGroups[gi + 1][0];
    else if (adjacent.next) {
      if (readerState.pageGroups[gi].length === 1) startBoundaryForward();
      readerState.pageNumber = 1;
      openReader(adjacent.next);
    }
    else closeReader();
  } else {
    if (gi > 0) readerState.pageNumber = readerState.pageGroups[gi - 1][0];
    else if (adjacent.prev) { startBoundaryBack(); openReader(adjacent.prev); }
  }
}

// How long the fade back in waits for the new page to load before showing it anyway.
const TURN_LOAD_WAIT_MS = 400;

/** The images of the page or spread now shown. */
function shownPageUrls(): string[] {
  const urls  = readerState.pageUrls;
  const group = readerState.pageGroups.find(g => g.includes(readerState.pageNumber));
  return (group ?? [readerState.pageNumber]).map(p => urls[p - 1]).filter(Boolean);
}

/** Resolves once the shown page's images have loaded (they usually were preloaded), or after maxMs. */
function shownPagesLoaded(maxMs: number): Promise<void> {
  const loads = shownPageUrls().map(url => {
    const img = new Image();
    img.src = withServerAuth(url);
    return img.decode().catch(() => {});
  });
  return Promise.race([Promise.all(loads).then(() => {}), new Promise<void>(r => setTimeout(r, maxMs))]);
}

/**
 * Turns the page behind a fade or slide: out, change the page, then back in once the new page has loaded.
 * Fading back in straight away showed the new page still blank, so it just popped in afterwards.
 */
export async function animateTurn(transition: string, dir: 1 | -1, fn: () => void) {
  if (transition === "none" || !transition) { fn(); return; }
  if (readerState.turning) return;
  readerState.turnDir = dir;
  readerState.turning = true;
  await new Promise(r => setTimeout(r, 100));
  fn();
  await shownPagesLoaded(TURN_LOAD_WAIT_MS);
  readerState.turning = false;
}

async function fadeAcrossBoundary(dir: 1 | -1, fn: () => void) {
  if (readerState.turning) return;
  readerState.turnDir       = dir;
  readerState.turning       = true;
  readerState.boundaryFading = true;
  await new Promise(r => setTimeout(r, 100));
  fn();
  await new Promise(r => setTimeout(r, 20));
  readerState.turning       = false;
  readerState.boundaryFading = false;
}

async function tryPeel(
  dir: 1 | -1,
  playPeel: PlayPeel | undefined,
  fallback: () => void,
) {
  if (!playPeel) { fallback(); return; }
  const from = readerState.pageNumber;
  const ok = await playPeel(dir);
  if (!ok && readerState.pageNumber === from && !readerState.turning) fallback();
}

export function goForward(
  style: string,
  transition: string,
  adjacent: Adjacent,
  lastPage: number,
  onMaybeMarkRead: () => void,
  startAtLastPage: () => void,
  startBoundaryForward: () => void,
  playPeel?: PlayPeel,
) {
  if (readerState.loading) return;
  if (readerState.turning) return;
  if (style === "longstrip") {
    if (adjacent.next) { onMaybeMarkRead(); openReader(adjacent.next); }
    return;
  }
  if (style === "double" && readerState.pageGroups.length) {
    if (transition === "flip") {
      void tryPeel(1, playPeel, () => fadeAcrossBoundary(1, () => advanceGroup(true, adjacent, startBoundaryForward, () => {})));
      return;
    }
    animateTurn(transition, 1, () => advanceGroup(true, adjacent, startBoundaryForward, () => {}));
    return;
  }
  if (!readerState.pageUrls.length) return;
  if (readerState.pageNumber < lastPage) {
    if (transition === "flip") {
      void tryPeel(1, playPeel, () => { readerState.pageNumber++; });
      return;
    }
    animateTurn(transition, 1, () => { readerState.pageNumber++; });
  } else if (adjacent.next) {
    onMaybeMarkRead();
    readerState.pageNumber = 1;
    openReader(adjacent.next);
  } else closeReader();
}

export function goBack(
  style: string,
  transition: string,
  adjacent: Adjacent,
  startAtLastPage: () => void,
  startBoundaryBack: () => void,
  playPeel?: PlayPeel,
) {
  if (readerState.loading) return;
  if (readerState.turning) return;
  if (style === "longstrip") {
    if (adjacent.prev) { startAtLastPage(); openReader(adjacent.prev); }
    return;
  }
  if (style === "double" && readerState.pageGroups.length) {
    if (transition === "flip") {
      void tryPeel(-1, playPeel, () => fadeAcrossBoundary(-1, () => advanceGroup(false, adjacent, () => {}, startBoundaryBack)));
      return;
    }
    animateTurn(transition, -1, () => advanceGroup(false, adjacent, () => {}, startBoundaryBack));
    return;
  }
  if (!readerState.pageUrls.length) return;
  if (readerState.pageNumber > 1) {
    if (transition === "flip") {
      void tryPeel(-1, playPeel, () => { readerState.pageNumber--; });
      return;
    }
    animateTurn(transition, -1, () => { readerState.pageNumber--; });
  } else if (adjacent.prev) { startAtLastPage(); openReader(adjacent.prev); }
}

export function jumpToPage(
  page: number,
  style: string,
  lastPage: number,
  scrollToFlatIndex: ((idx: number) => void) | null,
  activeChapterId: string,
  chunks: { chapterId: string; urls: string[] }[],
) {
  if (style === "longstrip") {
    if (!scrollToFlatIndex || !chunks.length) return;
    let offset = 0;
    for (const chunk of chunks) {
      if (chunk.chapterId === activeChapterId) {
        scrollToFlatIndex(offset + Math.max(0, page - 1));
        return;
      }
      offset += chunk.urls.length;
    }
    scrollToFlatIndex(Math.max(0, page - 1));
    return;
  }
  if (style === "double" && readerState.pageGroups.length) {
    const group = readerState.pageGroups.find(g => g.includes(page)) ?? readerState.pageGroups.findLast(g => g[0] <= page);
    if (group) readerState.pageNumber = group[0];
  } else {
    readerState.pageNumber = Math.max(1, Math.min(lastPage, page));
  }
}
