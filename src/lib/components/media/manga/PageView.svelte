<script lang="ts" module>
  export interface PageTarget { chapterId: string; page: number; url: string }
</script>

<script lang="ts">
  import { readerState }        from "#lib/state/mangaReader.svelte.ts";
  import { createPinchTracker } from "#lib/components/media/manga/lib/pinchZoom.ts";
  import type { PinchTracker }  from "#lib/components/media/manga/lib/pinchZoom.ts";
  import { clampInspectPan, createPageGestures, queryInspectImage } from "#lib/components/media/manga/lib/inspectGestures.ts";
  import { createPagePanner }   from "#lib/components/media/manga/lib/pagePanner.svelte.ts";
  import { READ_LINE_PCT, holdPosition } from "#lib/components/media/manga/lib/scrollHandler.ts";
  import { pageMenuTrigger }    from "#lib/components/media/manga/lib/pageMenuTrigger.ts";
  import { settingsState }      from "#lib/state/settings.svelte.ts";
  import { untrack }           from "svelte";
  import LongstripViewer        from "#lib/components/media/manga/viewer/LongstripViewer.svelte";
  import type { FitMode } from "#lib/types/settings.ts";
  import SingleViewer           from "#lib/components/media/manga/viewer/SingleViewer.svelte";
  import DoubleViewer           from "#lib/components/media/manga/viewer/DoubleViewer.svelte";
  import PanelSkeleton          from "#lib/components/media/manga/viewer/PanelSkeleton.svelte";
  import { peelCorner }         from "#lib/components/media/manga/lib/pagePeel.ts";
  import { PageTurn }           from "#lib/components/media/manga/lib/pageTurn.svelte.ts";
  import { spreadLayout, buildPageGroups, clearResolvedUrl, reloadPage } from "#lib/components/media/manga/lib/pageLoader.ts";
  import { resolveWithRetry, PAGE_RETRY_DELAYS } from "#lib/components/media/manga/lib/pageRetry.ts";
  import { getPrevPrefetchUrls, getNextPrefetchUrls } from "#lib/components/media/manga/lib/chapterLoader.ts";
  import { t }              from "#lib/i18n/index.svelte.ts";

  export interface StripChapter {
    chapterId:   string;
    chapterName: string;
    urls:        string[];
  }

  type FlatPage = {
    chapterId:   string;
    chapterName: string;
    localIndex:  number;
    url:         string;
    total:       number;
  };

  interface Props {
    style:            string;
    imgCls:           string;
    effectiveWidth:   number | undefined;
    effectiveHeight:  number | undefined;
    fitMode:          FitMode;
    zoom:             number;
    pageGap:          boolean;
    offsetDoubleSpreads: boolean;
    loading:          boolean;
    error:            string | null;
    pageReady:        boolean;
    pageGroups:       number[][];
    currentGroup:     number[];
    turning:          boolean;
    turnDir:          1 | -1;
    transition:       string;
    rtl:              boolean;
    tapToToggleBar:   boolean;
    pinchZoomEnabled: boolean;
    useBlob:          boolean;
    barPosition:      "top" | "left" | "right";
    onGetZoom:        () => number;
    onSetZoom:        (z: number) => void;
    resolveUrl:       (url: string, priority?: number) => Promise<string>;
    onTap:            (e: MouseEvent) => void;
    onWheel:          (e: WheelEvent) => void;
    onToggleUi:       () => void;
    onSwipe:          (forward: boolean) => void;
    // A wheel pushed past the end (1) or start (-1) of the page.
    onTurn:           (dir: 1 | -1) => void;
    bindContainer:    (el: HTMLDivElement) => void;
    onPageChange:     (page: number) => void;
    onChapterChange:  (chapterId: string) => void;
    onCenterIdxChange:(flatIdx: number) => void;
    onMarkRead:       (chapterId: string) => void;
    onAppend:         () => void;
    onCrossBoundary:  (dir: 1 | -1, targetPage: number) => void;
    onRetry?:         () => void;
    onPageMenu:       (x: number, y: number, page: PageTarget) => void;
  }

  const {
    style, imgCls, effectiveWidth, effectiveHeight, fitMode, zoom, pageGap, offsetDoubleSpreads, loading, error, pageReady,
    pageGroups, currentGroup, turning, turnDir, transition, rtl,
    tapToToggleBar, pinchZoomEnabled, useBlob, barPosition,
    onGetZoom, onSetZoom, resolveUrl, onTap, onWheel, onToggleUi, onSwipe, onTurn, bindContainer,
    onPageChange, onChapterChange, onCenterIdxChange, onMarkRead, onAppend, onCrossBoundary, onRetry, onPageMenu,
  }: Props = $props();

  let stripChunks = $state<StripChapter[]>([]);

  export function loadStrip(chapterId: string, chapterName: string, urls: string[], resumeTo = 0, offset = 0) {
    stripChunks = [{ chapterId, chapterName, urls }];
    stopHold?.();
    if (resumeTo <= 1 && offset <= 0) return;
    const idx = Math.max(0, resumeTo - 1);
    setTimeout(async () => {
      await scrollToFlatIndex(idx);
      if (offset > 0 && containerEl) stopHold = holdPosition(containerEl, () => alignStrip(idx, offset));
    }, 0);
  }

  let stopHold: (() => void) | null = null;
  $effect(() => () => stopHold?.());

  function readLineY(el: HTMLElement): number {
    return el.getBoundingClientRect().top + el.clientHeight * READ_LINE_PCT;
  }

  function alignStrip(idx: number, offset: number) {
    const slot = containerEl?.getElementsByClassName("strip-slot")[idx];
    if (!containerEl || !slot) return;
    const r = slot.getBoundingClientRect();
    containerEl.scrollTop += r.top + offset * r.height - readLineY(containerEl);
  }

  // How far into the current page the reader is, from 0 at its top to 1 at its bottom.
  export function pageOffset(): number {
    if (!containerEl?.isConnected) return 0;
    if (style === "longstrip") {
      const slot = containerEl.getElementsByClassName("strip-slot")[lastCenterIdx];
      const r = slot?.getBoundingClientRect();
      if (!r?.height) return 0;
      return Math.min(0.99, Math.max(0, (readLineY(containerEl) - r.top) / r.height));
    }
    const room = containerEl.scrollHeight - containerEl.clientHeight;
    return room > 1 ? Math.min(0.99, containerEl.scrollTop / room) : 0;
  }

  // Chapter, page and offset read together from the page under the read line, so a chapter boundary can't mix them.
  export function stripPosition(): { chapterId: string; page: number; total: number; offset: number } | null {
    const p = flatPages[lastCenterIdx];
    return p ? { chapterId: p.chapterId, page: p.localIndex + 1, total: p.total, offset: pageOffset() } : null;
  }

  export function restoreOffset(offset: number) {
    stopHold?.();
    heldOffsetFor = `${readerState.activeChapter?.id ?? ""}:${readerState.pageNumber}`;
    const el = containerEl;
    if (!el || offset <= 0) return;
    stopHold = holdPosition(el, () => { el.scrollTop = offset * (el.scrollHeight - el.clientHeight); });
  }

  export async function appendStripChunk(chapterId: string, chapterName: string, urls: string[]) {
    if (stripChunks.some(c => c.chapterId === chapterId)) return;
    stripChunks = [...stripChunks, { chapterId, chapterName, urls }];
  }

  export function getStripChunks(): StripChapter[] {
    return stripChunks;
  }

  // Chapters kept above the one being read, so a long session doesn't keep every page it passed.
  const KEEP_BEHIND = 2;

  function trimStrip(chapterId: string) {
    const drop = stripChunks.findIndex(c => c.chapterId === chapterId) - KEEP_BEHIND;
    if (drop <= 0 || !stripRef) return;
    const removed = stripChunks.slice(0, drop).reduce((n, c) => n + c.urls.length, 0);
    const anchor = slotList?.[removed];
    if (!anchor) return;
    const strip = stripRef;
    void strip.holdInPlace(anchor, () => {
      stripChunks = stripChunks.slice(drop);
      strip.notifyScrollCenter(Math.max(0, lastCenterIdx - removed));
    });
  }

  const flatPages = $derived.by<FlatPage[]>(() => {
    const out: FlatPage[] = [];
    for (const chunk of stripChunks) {
      for (let i = 0; i < chunk.urls.length; i++) {
        out.push({
          chapterId:   chunk.chapterId,
          chapterName: chunk.chapterName,
          localIndex:  i,
          url:         chunk.urls[i],
          total:       chunk.urls.length,
        });
      }
    }
    return out;
  });

  let currentSrc       = $state<string | null>(null);
  let currentGroupSrcs = $state<(string | null)[]>([]);
  let srcPage          = 0;
  let srcUrl           = "";
  let srcGroupKey      = "";
  const turn          = new PageTurn();

  // A page that still failed after every retry shows tap-to-retry; bumping retryNonce loads it again.
  let pageFailed  = $state(false);
  let retryNonce  = $state(0);
  let imgErrors   = 0;
  let imgErrorKey = "";

  function shownUrls(): string[] {
    const urls = readerState.pageUrls;
    const pages = style === "double" ? currentGroup : [readerState.pageNumber];
    return pages.map(pg => urls[pg - 1]).filter(Boolean);
  }

  function reloadShownPages() {
    for (const url of shownUrls()) clearResolvedUrl(url);
    currentSrc = null; srcPage = 0; srcUrl = "";
    currentGroupSrcs = []; srcGroupKey = "";
    retryNonce++;
  }

  function retryShownPages() {
    pageFailed = false;
    imgErrors = 0;
    reloadShownPages();
  }

  // The page under the pointer, which in longstrip or a spread need not be the current one.
  function pageAt(el: Element): PageTarget | null {
    if (style === "longstrip") {
      const slot = el.closest<HTMLElement>("[data-local-page][data-chapter]");
      if (!slot) return null;
      const chapterId = slot.dataset.chapter!, page = Number(slot.dataset.localPage);
      const url = stripChunks.find(c => c.chapterId === chapterId)?.urls[page - 1];
      return url ? { chapterId, page, url } : null;
    }
    const ch = readerState.activeChapter;
    if (!ch) return null;
    const tagged = el.closest<HTMLElement>("img[data-page]");
    const page = tagged ? Number(tagged.dataset.page) : readerState.pageNumber;
    const url = readerState.pageUrls[page - 1];
    return url ? { chapterId: ch.id, page, url } : null;
  }

  function openPageMenu(x: number, y: number, el: Element) {
    const page = pageAt(el);
    if (page) onPageMenu(x, y, page);
  }

  export function reloadPageAt(target: PageTarget) {
    if (style === "longstrip") {
      const idx = flatPages.findIndex(p => p.chapterId === target.chapterId && p.localIndex === target.page - 1);
      if (idx >= 0) stripRef?.reloadAt(idx);
      return;
    }
    reloadPage(target.url);
    retryShownPages();
  }

  function onPageImgError() {
    const key = shownUrls().join("|");
    if (key !== imgErrorKey) { imgErrorKey = key; imgErrors = 0; }
    if (imgErrors >= PAGE_RETRY_DELAYS.length) { pageFailed = true; return; }
    const delay = PAGE_RETRY_DELAYS[imgErrors++];
    setTimeout(() => { if (shownUrls().join("|") === key) reloadShownPages(); }, delay);
  }

  $effect(() => {
    if (style === "longstrip" || !pageReady) return;
    void retryNonce;
    const pageNum = readerState.pageNumber;
    const urls    = readerState.pageUrls;
    const group   = currentGroup;
    let cancelled = false;
    const fail = () => { if (!cancelled) pageFailed = true; };
    if (style === "double") {
      const key = group.join(",");
      if (srcGroupKey === key && currentGroupSrcs.length === group.length && currentGroupSrcs.every(Boolean)) return;
      currentGroupSrcs = group.map(() => null);
      srcGroupKey = "";
      untrack(() => { pageFailed = false; });
      group.forEach((pg, i) => {
        const url = urls[pg - 1];
        if (!url) return;
        resolveWithRetry(resolveUrl, url, 999, () => cancelled).then(src => {
          if (cancelled || !src) return;
          currentGroupSrcs = currentGroupSrcs.map((s, j) => j === i ? src : s);
          if (currentGroupSrcs.length === group.length && currentGroupSrcs.every(Boolean)) srcGroupKey = key;
        }).catch(fail);
      });
    } else {
      const url = urls[pageNum - 1];
      if (!url) { currentSrc = null; srcPage = 0; srcUrl = ""; return; }
      if (srcPage === pageNum && srcUrl === url && currentSrc) return;
      currentSrc = null;
      srcPage = 0;
      untrack(() => { pageFailed = false; });
      resolveWithRetry(resolveUrl, url, 999, () => cancelled).then(src => {
        if (cancelled || !src) return;
        currentSrc = src;
        srcPage = pageNum;
        srcUrl = url;
      }).catch(fail);
    }
    return () => { cancelled = true; };
  });

  $effect(() => {
    void readerState.activeChapter?.id;
    return () => turn.reset();
  });

  function waitDecoded(src: string): Promise<void> {
    const img = new Image();
    img.src = src;
    if (typeof img.decode === "function") {
      return img.decode().catch(() => {});
    }
    return new Promise(resolve => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    });
  }

  // A page's image, resolved and decoded so it draws at once.
  async function decoded(url: string | undefined): Promise<string | null> {
    if (!url) return null;
    const src = await resolveUrl(url, 999);
    await waitDecoded(src);
    return src;
  }

  function measure(selector: string, minW: number): { w: number; h: number } | null {
    const el = containerEl?.querySelector<HTMLElement>(selector);
    if (!el || el.offsetWidth < minW || el.offsetHeight < 8) return null;
    return { w: el.offsetWidth, h: el.offsetHeight };
  }

  const visible = (pages: number[]) => rtl ? [...pages].reverse() : [...pages];

  // Flips the spread holding the current page (group gi) over to toFile. A side of it with no page shows emptySide.
  async function flipSpread(
    dir: 1 | -1, gi: number, toFile: number[],
    fromSrc: (pg: number) => Promise<string | null>, toSrc: (pg: number) => Promise<string | null>,
    emptySide: string | null, toEdge: { start: boolean; end: boolean },
    commit: (toVis: number[], srcOf: (pg: number) => string | null) => void,
  ): Promise<boolean> {
    const groups  = pageGroups;
    const from    = readerState.pageNumber;
    const fromLay = spreadLayout(visible(groups[gi]), rtl);
    const toVis   = visible(toFile);
    const toLay   = spreadLayout(toVis, rtl);
    const fromRight = rtl ? dir === -1 : dir === 1;
    if ((fromRight ? fromLay.right : fromLay.left) == null && !emptySide) return false;
    const box = measure(".double-wrap", 16);
    if (!box) return false;
    const chapterId = readerState.activeChapter?.id;
    const side = (f: typeof fromSrc, pg: number | null, empty: string | null) => pg == null ? empty : f(pg);

    readerState.turnDir = dir;
    readerState.turning = true;
    try {
      const outLeft  = await side(fromSrc, fromLay.left, emptySide);
      const outRight = await side(fromSrc, fromLay.right, emptySide);
      if (!(fromRight ? outRight : outLeft)) return false;
      const toLeft  = await side(toSrc, toLay.left, null);
      const toRight = await side(toSrc, toLay.right, null);
      if ((toLay.left != null && !toLeft) || (toLay.right != null && !toRight)) return false;
      if (readerState.activeChapter?.id !== chapterId || readerState.pageNumber !== from) return false;

      await turn.flip({
        fromRight, foldFull: false, boxW: box.w, boxH: box.h,
        underLeft: toLeft, underRight: toRight, underFull: null,
        outLeft, outRight, outFull: null,
        flapSrc: fromRight ? toLeft : toRight,
        fromStart: gi === 0, fromEnd: gi === groups.length - 1,
        toStart: toEdge.start, toEnd: toEdge.end,
      }, peelCorner(dir, rtl), fromRight ? "right" : "left");
      if (readerState.activeChapter?.id !== chapterId) return false;

      turn.reset();
      commit(toVis, pg => toLay.left === pg ? toLeft : toLay.right === pg ? toRight : toLeft ?? toRight);
      return true;
    } catch {
      return false;
    } finally {
      turn.reset();
      readerState.turning = false;
    }
  }

  const pageSrc = (pg: number) => decoded(readerState.pageUrls[pg - 1]);

  function playSpreadFlip(dir: 1 | -1): Promise<boolean> {
    const gi = pageGroups.findIndex(g => g.includes(readerState.pageNumber));
    const toGi = gi + dir;
    if (gi < 0 || toGi < 0 || toGi >= pageGroups.length) return Promise.resolve(false);
    const shown = async (pg: number) => {
      const i = currentGroup.indexOf(pg);
      return i >= 0 && currentGroupSrcs[i] ? currentGroupSrcs[i] : pageSrc(pg);
    };
    const toFile = pageGroups[toGi];
    return flipSpread(dir, gi, toFile, shown, shown, null, { start: toGi === 0, end: toGi === pageGroups.length - 1 },
      (toVis, srcOf) => {
        currentGroupSrcs = toVis.map(srcOf);
        srcGroupKey = toVis.join(",");
        readerState.pageNumber = toFile[0];
      });
  }

  // A single page at a chapter's edge flips straight onto the next or previous chapter's first spread.
  function playBoundaryFlip(dir: 1 | -1): Promise<boolean> {
    const gi = pageGroups.findIndex(g => g.includes(readerState.pageNumber));
    if (gi < 0 || pageGroups[gi].length !== 1 || gi !== (dir === 1 ? pageGroups.length - 1 : 0)) return Promise.resolve(false);
    const adjacent = dir === 1 ? getNextPrefetchUrls() : getPrevPrefetchUrls();
    if (!adjacent) return Promise.resolve(false);
    const groups = buildPageGroups(adjacent, offsetDoubleSpreads);
    const last = groups[groups.length - 1];
    const toFile = dir === 1
      ? (groups.length > 1 ? groups[1] : groups[0])
      : (last.length === 1 && groups.length > 1 ? groups[groups.length - 2] : last);
    const emptySide = dir === 1 ? readerState.boundaryNextSrc : readerState.boundaryPrevSrc;
    return flipSpread(dir, gi, toFile, pageSrc, pg => decoded(adjacent[pg - 1]), emptySide, { start: false, end: false },
      () => onCrossBoundary(dir, toFile[0]));
  }

  /** Auto corner-peel or spread flip. Commits pageNumber after the outgoing layer is gone. */
  export async function playPeel(dir: 1 | -1): Promise<boolean> {
    if (readerState.turning) return false;
    if (zoom > 1) return false;
    if (!pageReady) return false;
    if (style === "double") return (await playSpreadFlip(dir)) || playBoundaryFlip(dir);
    if (style !== "single") return false;
    if (!currentSrc) return false;

    const from = readerState.pageNumber;
    const to   = from + dir;
    const url  = readerState.pageUrls[to - 1];
    if (!url) return false;

    const chapterId = readerState.activeChapter?.id;
    const box = measure(".peel-stack > img.peel-front", 8);
    if (!box) return false;

    readerState.turnDir = dir;
    readerState.turning = true;

    try {
      const incoming = await decoded(url);
      if (!incoming) return false;
      if (readerState.activeChapter?.id !== chapterId) return false;
      if (readerState.pageNumber !== from) return false;

      await turn.peelTo(incoming, peelCorner(dir, rtl), box.w, box.h);
      if (readerState.activeChapter?.id !== chapterId) return false;

      currentSrc = incoming;
      srcPage = to;
      srcUrl = url;
      turn.reset();
      readerState.pageNumber = to;
      return true;
    } catch {
      return false;
    } finally {
      turn.reset();
      readerState.turning = false;
    }
  }

  const panner = createPagePanner({
    getContainer: () => containerEl,
    getZoom:      () => zoom,
    isPaged:      () => style !== "longstrip",
    isRtl:        () => rtl,
    onMove:       () => stopHold?.(),
    onTurn:       (dir) => onTurn(dir),
  });
  $effect(() => () => panner.destroy());

  export const panReading  = panner.reading;
  export const panVertical = panner.vertical;

  let enterBack = false;
  let entered = { chapter: "", page: 0 };
  let heldOffsetFor = "";

  // The next page change is a step backward, so the page opens at its end.
  export function enterAtEnd(back = true) { enterBack = back; }

  $effect(() => {
    const page = readerState.pageNumber;
    const chapter = readerState.activeChapter?.id ?? "";
    if (style === "longstrip" || !containerEl || !pageReady) return;
    untrack(() => {
      if (entered.chapter === chapter && entered.page === page) return;
      const atEnd = enterBack && (entered.chapter !== chapter || page < entered.page);
      entered = { chapter, page };
      enterBack = false;
      const key = `${chapter}:${page}`;
      // A resumed page goes back to where it was read to instead.
      if (heldOffsetFor === key) return;
      heldOffsetFor = "";
      stopHold?.();
      const el = containerEl!;
      stopHold = holdPosition(el, () => panner.enter(atEnd));
    });
  });

  let lastTrackedPage    = 0;
  let lastTrackedChapter = "";

  // Each chapter's last flat index, so marking read doesn't rescan every page.
  const chunkEnds = $derived.by(() => {
    const out: { chapterId: string; last: number }[] = [];
    let n = 0;
    for (const chunk of stripChunks) {
      n += chunk.urls.length;
      if (chunk.urls.length) out.push({ chapterId: chunk.chapterId, last: n - 1 });
    }
    return out;
  });

  let slotList: HTMLCollectionOf<HTMLElement> | null = null;
  let slotListFor: HTMLElement | null = null;
  let scrollRaf = 0;
  let lastCenterIdx = -1;
  const reportedRead = new Set<string>();

  $effect(() => {
    void stripChunks;
    reportedRead.clear();
    lastCenterIdx = -1;
  });

  $effect(() => () => { if (scrollRaf) cancelAnimationFrame(scrollRaf); });

  // Coalesced to one pass per frame; scroll events fire far more often than that.
  function handleScroll() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; measureScroll(); });
  }

  function measureScroll() {
    if (style !== "longstrip" || !containerEl || !flatPages.length) return;

    const readY         = readLineY(containerEl);

    if (slotListFor !== containerEl) {
      slotList    = containerEl.getElementsByClassName("strip-slot") as HTMLCollectionOf<HTMLElement>;
      slotListFor = containerEl;
    }
    const slots = slotList!;
    const count = Math.min(slots.length, flatPages.length);
    if (!count) return;

    // Slots are stacked in order, so binary search for the first one reaching the read line.
    let lo = 0, hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (slots[mid].getBoundingClientRect().bottom < readY) lo = mid + 1;
      else hi = mid;
    }
    let centerFlatIdx = lo;
    if (lo > 0) {
      const a = slots[lo].getBoundingClientRect();
      const b = slots[lo - 1].getBoundingClientRect();
      if (Math.abs((b.top + b.bottom) / 2 - readY) < Math.abs((a.top + a.bottom) / 2 - readY)) centerFlatIdx = lo - 1;
    }

    if (centerFlatIdx !== lastCenterIdx) {
      lastCenterIdx = centerFlatIdx;
      onCenterIdxChange(centerFlatIdx);
    }

    const page = flatPages[centerFlatIdx];
    if (!page) return;

    const localPage = page.localIndex + 1;
    if (localPage !== lastTrackedPage || page.chapterId !== lastTrackedChapter) {
      lastTrackedPage    = localPage;
      lastTrackedChapter = page.chapterId;
      onPageChange(localPage);
      onChapterChange(page.chapterId);
    }

    for (const end of chunkEnds) {
      if (end.last > centerFlatIdx + 1) break;
      if (reportedRead.has(end.chapterId)) continue;
      const lastSlot = slots[end.last];
      if (!lastSlot || lastSlot.getBoundingClientRect().bottom >= readY) continue;
      reportedRead.add(end.chapterId);
      onMarkRead(end.chapterId);
    }

    const scrollBottom = containerEl.scrollTop + containerEl.clientHeight;
    const scrollTotal  = containerEl.scrollHeight;
    if (scrollTotal - scrollBottom < containerEl.clientHeight * 1.5) onAppend();
    trimStrip(page.chapterId);
  }

  let containerEl = $state<HTMLDivElement | undefined>();
  let stripRef: LongstripViewer | undefined = $state();
  let pinch: PinchTracker | null = null;

  export function notifyScrollCenter(idx: number)        { stripRef?.notifyScrollCenter(idx); }
  export async function scrollToFlatIndex(idx: number)   { await stripRef?.scrollToFlatIndex(idx); }
  export function pauseAutoScroll()            { stripRef?.pauseAutoScroll(); }
  export function beginManualScroll()           { stripRef?.beginManualScroll(); }
  export function endManualScroll()             { stripRef?.endManualScroll(); }
  export function focusViewer()                { containerEl?.focus({ preventScroll: true }); }

  const gestures = createPageGestures({
    getContainer:    () => containerEl,
    isLongstrip:     () => style === "longstrip",
    getZoom:         () => zoom,
    getPan:          () => ({ x: readerState.inspectPanX, y: readerState.inspectPanY }),
    setPan:          (x, y) => { readerState.inspectPanX = x; readerState.inspectPanY = y; },
    getPinch:        () => pinch,
    onSwipe:         (forward) => onSwipe(forward),
    onWheelZoom:     (e) => onWheel(e),
    getStrip:        () => stripRef,
  });

  export const onInspectMouseDown = gestures.onInspectMouseDown;
  export const onInspectMouseMove = gestures.onInspectMouseMove;
  export const onInspectMouseUp   = gestures.onInspectMouseUp;
  export const onPointerDown      = gestures.onPointerDown;
  export const onPointerMove      = gestures.onPointerMove;
  export const onPointerUp        = gestures.onPointerUp;
  export const handleWheel        = gestures.onWheel;

  $effect(() => {
    if (pinchZoomEnabled) {
      pinch = createPinchTracker({
        getZoom: onGetZoom,
        setZoom: onSetZoom,
      });
    } else {
      pinch = null;
    }
  });

  $effect(() => {
    void effectiveWidth;
    void effectiveHeight;
    void currentGroup;
    void pageReady;
    if (style === "longstrip" || zoom === 1) { readerState.resetInspect(); return; }
    const [panX, panY] = clampInspectPan(
      queryInspectImage(containerEl),
      containerEl,
      zoom,
      readerState.inspectPanX,
      readerState.inspectPanY,
    );
    // The range is measured from the drawn page, so it wobbles by float noise; writing that back would loop.
    if (Math.abs(panX - readerState.inspectPanX) > 0.5) readerState.inspectPanX = panX;
    if (Math.abs(panY - readerState.inspectPanY) > 0.5) readerState.inspectPanY = panY;
  });

  let tapTimer: ReturnType<typeof setTimeout> | null = null;

  function handleTap(e: MouseEvent) {
    if (gestures.consumeTap()) return;
    if (style === "longstrip") return;
    if (tapToToggleBar) {
      if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; return; }
      tapTimer = setTimeout(() => { tapTimer = null; onTap(e); }, 220);
    } else {
      onTap(e);
    }
  }

  function handleDblClick() {
    if (tapToToggleBar) {
      if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
      onToggleUi();
    }
  }

  function setContainer(el: HTMLDivElement) {
    containerEl = el;
    bindContainer(el);
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  use:setContainer
  use:pageMenuTrigger={openPageMenu}
  class="viewer"
  class:strip={style === "longstrip"}
  class:paged={style !== "longstrip"}
  class:zoomed={zoom !== 1}
  class:fit-original={imgCls.includes("fit-original")}
  class:gutter-stable={fitMode === "width"}
  class:swipeable={style !== "longstrip"}
  class:inspect-active={zoom > 1}
  class:pan-glide={panner.gliding}
  style={`--reader-zoom:${zoom};${effectiveWidth != null ? `--effective-width:${effectiveWidth}px` : ""}`}
  role="application"
  aria-label={t("reader.viewerLabel")}
  tabindex="0"
  onclick={handleTap}
  onauxclick={(e) => { if (e.button === 1 && style === "longstrip") e.preventDefault(); }}
  ondblclick={handleDblClick}
  onscroll={style === "longstrip" ? handleScroll : undefined}
  onscrollend={panner.release}
  onmousedown={(e) => { panner.release(); onInspectMouseDown(e); }}
  onpointerdown={onPointerDown}
  onwheel={(e) => {
    if (e.ctrlKey) e.preventDefault();
    handleWheel(e);
    panner.wheel(e);
  }}
  onkeydown={(e) => {
    if (e.key === " " && style === "longstrip") {
      e.preventDefault();
      settingsState.settings.autoScroll = !settingsState.settings.autoScroll;
      return;
    }
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") && style !== "longstrip") e.preventDefault();
  }}
>
  {#if loading}
    <div class="center-overlay">
      <div class="page-loader page-loader-single" aria-hidden="true"><PanelSkeleton /></div>
    </div>
  {/if}

  {#if pageFailed && !error && style !== "longstrip"}
    <div class="center-overlay error-overlay">
      <p class="error-msg">{t("reader.pageFailed")}</p>
      <button class="retry-btn" onclick={(e) => { e.stopPropagation(); retryShownPages(); }}>{t("common.retry")}</button>
    </div>
  {/if}

  {#if error}
    <div class="center-overlay error-overlay">
      <p class="error-msg">{error}</p>
      {#if onRetry}<button class="retry-btn" onclick={onRetry}>{t("common.retry")}</button>{/if}
    </div>
  {/if}

  {#if style === "longstrip"}
    <LongstripViewer
      bind:this={stripRef}
      {containerEl}
      {flatPages}
      {imgCls}
      {effectiveWidth}
      {pageGap}
      {resolveUrl}
      {barPosition}
    />

  {:else if pageReady}
    <div
      class="page-stage"
      class:turning={turning && transition !== "flip"}
      style="--turn-x:{transition === 'slide' ? `${turnDir * (rtl ? -1 : 1) * 40}%` : '0'};--turn-deg:0deg;--turn-op:{transition === 'none' ? 1 : ((transition === 'flip' && !readerState.boundaryFading) ? 1 : (turning ? 0 : 1))};--turn-speed:0.1s"
    >
      {#if style === "double"}
        <DoubleViewer
          {imgCls} {currentGroup} srcs={currentGroupSrcs} {pageGroups} {rtl} flip={turn.spread}
          {effectiveWidth} {effectiveHeight} {fitMode} {zoom}
          boundaryPrevSrc={readerState.boundaryPrevSrc} boundaryNextSrc={readerState.boundaryNextSrc}
          onError={onPageImgError}
        />
      {:else}
        <SingleViewer {imgCls} src={currentSrc} incomingSrc={turn.incoming} peel={turn.peel} {zoom} onError={onPageImgError} />
      {/if}
    </div>
  {/if}
</div>

<style>
  .viewer { flex: 1; overflow-y: auto; overflow-x: auto; display: flex; flex-direction: column; align-items: safe center; justify-content: safe center; -webkit-overflow-scrolling: touch; position: relative; touch-action: pan-x pan-y; zoom: calc(1 / var(--ui-zoom, 1)); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .viewer.strip { justify-content: flex-start; padding: var(--sp-4) 0; }
  /* Fit width only: a scrollbar coming and going would loop its width, and a gutter cuts off wide pages. */
  .viewer.paged.gutter-stable { scrollbar-gutter: stable both-edges; }
  .viewer.paged.zoomed { overflow: hidden; }
  .viewer:focus { outline: none; }
  .viewer.inspect-active { cursor: grab; }
  .viewer.inspect-active:active { cursor: grabbing; }

  .viewer.swipeable { touch-action: pan-y; }
  .viewer.swipeable.inspect-active { touch-action: none; }
  :global(.pinch-active) .viewer { touch-action: none; }

  .page-stage {
    display: flex;
    /* safe: a wider page overflows to the right, where it can be scrolled to */
    justify-content: safe center;
    width: 100%;
    perspective: 1200px;
    transform: translateX(0) rotateY(0deg);
    opacity: var(--turn-op, 1);
    transition: transform var(--turn-speed, 0.18s) ease, opacity var(--turn-speed, 0.18s) ease;
    will-change: transform, opacity;
  }
  .page-stage.turning { transform: translateX(var(--turn-x, 0)) rotateY(var(--turn-deg, 0deg)); }

  .page-loader { border-radius: var(--radius-sm); display: flex; align-items: stretch; }
  .page-loader-single {
    width: min(100%, var(--effective-width, 100%));
    max-width: var(--effective-width, 100%);
    max-height: calc(var(--visual-vh, 100vh) - 80px);
    aspect-ratio: 2 / 3;
  }


  :global(.img) { display: block; user-select: none; -webkit-user-drag: none; image-rendering: auto; }
  .viewer.strip :global(.img) { zoom: var(--reader-zoom, 1); }
  .viewer.strip :global(.fit-width) { width: var(--effective-width, 100%); }
  :global(.img.optimize-contrast) { image-rendering: -webkit-optimize-contrast; }
  :global(.fit-width)    { max-width: var(--effective-width, 100%); width: 100%; height: auto; }
  :global(.fit-height)   { max-height: calc(var(--visual-vh, 100vh) - 80px); width: auto; max-width: var(--effective-width, 100%); height: auto; }
  :global(.fit-screen)   { max-width: var(--effective-width, 100%); max-height: calc(var(--visual-vh, 100vh) - 80px); object-fit: contain; height: auto; }
  /* 1:1 pixels; a page bigger than the viewer is panned through */
  :global(.fit-original) { max-width: none; width: auto; height: auto; }
  .viewer.strip:not(.zoomed) :global(.fit-original) { max-width: 100%; }
  .viewer.pan-glide :global(.inspect-wrap) { transition: transform 0.2s ease-out; }
  :global(.strip-gap)    { margin-bottom: 8px; }

  .center-overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
  .error-msg      { color: var(--color-error); font-size: var(--text-base); }
  .error-overlay  { flex-direction: column; gap: var(--sp-3, 12px); padding: 0 16px; text-align: center; z-index: 2; }
  .retry-btn      { padding: 6px 16px; border-radius: var(--radius-md, 6px); border: 2px solid color-mix(in srgb, var(--border-strong, currentColor) 60%, transparent); background: var(--bg-raised, transparent); color: var(--text-primary); font-size: var(--text-sm); cursor: pointer; }
  .retry-btn:hover { background: var(--bg-overlay, rgba(127,127,127,.15)); }
</style>