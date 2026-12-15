<script lang="ts">
  import { tick, untrack }     from "svelte";
  import { readerState }       from "#lib/state/mangaReader.svelte.ts";
  import { settingsState }     from "#lib/state/settings.svelte.ts";
  import { getCachedAspect, clearResolvedUrl, reloadPage } from "#lib/components/media/manga/lib/pageLoader.ts";
  import { revokeBlobUrl }     from "#lib/core/cache/imageCache.ts";
  import { t }                 from "#lib/i18n/index.svelte.ts";
  import { resolveWithRetry, PAGE_RETRY_DELAYS } from "#lib/components/media/manga/lib/pageRetry.ts";

  export interface StripPage {
    chapterId:   string;
    chapterName: string;
    localIndex:  number;
    url:         string;
    total:       number;
  }

  interface Props {
    containerEl:    HTMLDivElement | undefined;
    flatPages:      StripPage[];
    imgCls:         string;
    effectiveWidth: number | undefined;
    pageGap:        boolean;
    resolveUrl:     (url: string, priority?: number) => Promise<string>;
    barPosition:    "top" | "left" | "right";
  }

  const { containerEl, flatPages, imgCls, effectiveWidth, pageGap, resolveUrl, barPosition }: Props = $props();

  const LOAD_RADIUS   = 5;
  const UNLOAD_RADIUS = 10;

  // Loaded index to its page url, so eviction never reads a url from a strip that has since changed.
  let _loaded = new Map<number, string>();
  // Per-key proxy: a page resolving re-renders only its own slot, not every slot in the strip.
  let resolved  = $state<Record<number, string>>({});
  // Pages that still failed after every retry; they show a tap-to-retry button instead of a skeleton.
  let failed    = $state<Record<number, boolean>>({});
  const imgErrors = new Map<number, number>();
  let revokeQueue: string[] = [];

  let centerIdx   = $state(0);
  const aspectMap = new Map<number, number>();

  let slotList: HTMLCollectionOf<HTMLElement> | null = null;
  let slotListFor: HTMLElement | null = null;
  function slotAt(idx: number): HTMLElement | undefined {
    if (!containerEl) return undefined;
    if (slotListFor !== containerEl) {
      slotList    = containerEl.getElementsByClassName("strip-slot") as HTMLCollectionOf<HTMLElement>;
      slotListFor = containerEl;
    }
    return slotList![idx];
  }

  // keyed by page url so eviction reaches the shared caches
  function scheduleRevoke(pageUrl: string) {
    if (!pageUrl) return;
    if (revokeQueue.push(pageUrl) > 1) return;
    requestAnimationFrame(() => {
      for (const url of revokeQueue.splice(0)) { clearResolvedUrl(url); revokeBlobUrl(url); }
    });
  }

  function loadPage(idx: number) {
    if (_loaded.has(idx)) return;
    const page = flatPages[idx];
    if (!page) return;
    _loaded.set(idx, page.url);
    const loaded = _loaded;
    const priority = (page.localIndex < 8 && page.chapterId === flatPages[0]?.chapterId) ? 8 - page.localIndex : 0;
    const current = () => loaded === _loaded && _loaded.get(idx) === page.url;
    resolveWithRetry(resolveUrl, page.url, priority, () => !current())
      .then(src => {
        if (!src) return;
        if (current()) resolved[idx] = src;
        else scheduleRevoke(page.url);
      })
      .catch(() => { if (current()) failed[idx] = true; });
  }

  function onImgError(idx: number) {
    const url = _loaded.get(idx);
    if (url === undefined) return;
    const n = imgErrors.get(idx) ?? 0;
    delete resolved[idx];
    clearResolvedUrl(url);
    revokeBlobUrl(url);
    if (n >= PAGE_RETRY_DELAYS.length) { failed[idx] = true; return; }
    imgErrors.set(idx, n + 1);
    setTimeout(() => {
      if (_loaded.get(idx) !== url) return;
      _loaded.delete(idx);
      loadPage(idx);
    }, PAGE_RETRY_DELAYS[n]);
  }

  function retryPage(idx: number) {
    const url = _loaded.get(idx);
    delete failed[idx];
    imgErrors.delete(idx);
    if (url !== undefined) clearResolvedUrl(url);
    _loaded.delete(idx);
    loadPage(idx);
  }

  export function reloadAt(idx: number) {
    const url = flatPages[idx]?.url;
    if (!url) return;
    reloadPage(url);
    delete resolved[idx];
    retryPage(idx);
  }

  function unloadPage(idx: number) {
    const url = _loaded.get(idx);
    if (url === undefined) return;
    _loaded.delete(idx);
    delete failed[idx];
    imgErrors.delete(idx);
    const aspect = aspectMap.get(idx);
    if (aspect !== undefined) slotAt(idx)?.style.setProperty("--aspect", String(aspect));
    if (resolved[idx] !== undefined) {
      delete resolved[idx];
      scheduleRevoke(url);
    }
  }

  let recalcTimer: ReturnType<typeof setTimeout> | null = null;

  // Touches only loaded pages and the window, so cost stays flat however many chapters are appended.
  function recalcWindow(center: number) {
    const lo      = Math.max(0, center - LOAD_RADIUS);
    const hi      = Math.min(flatPages.length - 1, center + LOAD_RADIUS);
    const evictLo = center - UNLOAD_RADIUS;
    const evictHi = center + UNLOAD_RADIUS;
    for (const i of [..._loaded.keys()]) {
      if (i < evictLo || i > evictHi || i >= flatPages.length) unloadPage(i);
    }
    for (let i = lo; i <= hi; i++) loadPage(i);
  }

  function scheduleRecalc(center: number) {
    if (recalcTimer) return;
    recalcTimer = setTimeout(() => { recalcTimer = null; recalcWindow(centerIdx); }, 50);
  }

  $effect(() => { const c = centerIdx; untrack(() => recalcWindow(c)); });
  $effect(() => { void flatPages.length; tick().then(() => recalcWindow(untrack(() => centerIdx))); });

  let lastChapterId = "";
  $effect(() => {
    let chapterId: string;
    try { chapterId = readerState.activeChapter?.id ?? ""; } catch { return; }
    if (chapterId === lastChapterId) return;
    lastChapterId = chapterId;
    untrack(() => {
      for (const [i, url] of _loaded) if (resolved[i] !== undefined) scheduleRevoke(url);
      _loaded   = new Map<number, string>();
      resolved   = {};
      centerIdx  = 0;
      aspectMap.clear();
    });
  });

  $effect(() => () => { if (recalcTimer) clearTimeout(recalcTimer); });


  export function notifyScrollCenter(idx: number) {
    centerIdx = idx;
    scheduleRecalc(idx);
  }

  export async function scrollToFlatIndex(idx: number) {
    if (!containerEl || !flatPages.length) return;
    centerIdx = idx;
    recalcWindow(idx);
    await tick();
    if (!containerEl) return;
    const slot = slotAt(idx);
    if (slot) slot.scrollIntoView({ block: "start", behavior: "instant" });
  }

  let anchorEl: HTMLElement | null = null;
  let anchorOffset                 = 0;

  export function captureAnchor() {
    if (!containerEl) return;
    const readY = containerEl.getBoundingClientRect().top + containerEl.clientHeight * 0.5;
    const imgs  = containerEl.querySelectorAll<HTMLElement>("img[data-local-page]");
    let best: HTMLElement | null = null;
    let bestTop = -Infinity;
    for (const img of imgs) {
      const top = img.getBoundingClientRect().top;
      if (top <= readY && top > bestTop) { bestTop = top; best = img; }
    }
    anchorEl     = best;
    anchorOffset = best ? readY - best.getBoundingClientRect().top : 0;
  }

  export function restoreAnchor() {
    if (!containerEl || !anchorEl) return;
    requestAnimationFrame(() => {
      if (!anchorEl || !containerEl) return;
      const readY = containerEl.getBoundingClientRect().top + containerEl.clientHeight * 0.5;
      const delta = (readY - anchorEl.getBoundingClientRect().top) - anchorOffset;
      containerEl.scrollTop -= delta;
      anchorEl = null;
    });
  }


  let autoScrollPaused     = false;
  let manualScrollActive   = false;
  let autoScrollPauseTimer: ReturnType<typeof setTimeout> | null = null;

  export function pauseAutoScroll() {
    autoScrollPaused = true;
    if (autoScrollPauseTimer) clearTimeout(autoScrollPauseTimer);
    autoScrollPauseTimer = manualScrollActive
      ? null
      : setTimeout(() => { autoScrollPaused = false; }, 2500);
  }

  export function beginManualScroll() {
    manualScrollActive = true;
    pauseAutoScroll();
  }

  export function endManualScroll() {
    manualScrollActive = false;
    pauseAutoScroll();
  }

  $effect(() => {
    if (!settingsState.settings.autoScroll || !containerEl) return;
    let rafId: number;
    let remainder = 0;
    const tick = () => {
      if (!autoScrollPaused && containerEl) {
        remainder += (settingsState.settings.autoScrollSpeed ?? 5) * 0.5;
        const whole = Math.trunc(remainder);
        if (whole !== 0) {
          containerEl.scrollTop += whole;
          remainder -= whole;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  });


  const HIDE_AFTER_MS = 5_000;

  $effect(() => {
    if (!containerEl) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const show = () => {
      containerEl.style.cursor = "";
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { if (containerEl) containerEl.style.cursor = "none"; }, HIDE_AFTER_MS);
    };
    show();
    let raf = 0;
    const onMove = () => { raf ||= requestAnimationFrame(() => { raf = 0; show(); }); };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      if (containerEl) containerEl.style.cursor = "";
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      if (timer) clearTimeout(timer);
    };
  });

  let midScrollActive       = $state(false);
  let midScrollOriginY      = $state(0);
  let midScrollCurrentY     = 0;
  let midScrollDisplayLevel = $state(0);
  let midScrollRaf: number | null = null;

  function startMidScroll(originY: number) {
    midScrollActive       = true;
    midScrollOriginY      = originY;
    midScrollDisplayLevel = 0;
    if (midScrollRaf) cancelAnimationFrame(midScrollRaf);
    const frame = () => {
      if (!midScrollActive || !containerEl) return;
      const dy     = midScrollCurrentY - midScrollOriginY;
      const excess = Math.max(0, Math.abs(dy) - 24);
      containerEl.scrollTop += Math.sign(dy) * excess * 0.12;
      midScrollDisplayLevel  = Math.sign(dy) * Math.min(5, Math.floor(excess / 30));
      midScrollRaf = requestAnimationFrame(frame);
    };
    midScrollRaf = requestAnimationFrame(frame);
  }

  export function stopMidScroll() {
    midScrollActive       = false;
    midScrollDisplayLevel = 0;
    if (midScrollRaf) { cancelAnimationFrame(midScrollRaf); midScrollRaf = null; }
  }


  let stripDragging    = false;
  let stripDragMoved   = false;
  let stripDragStartX  = 0;
  let stripDragStartY  = 0;
  let stripScrollStartX = 0;
  let stripScrollStart = 0;

  function setDragCursor(dragging: boolean) {
    if (containerEl) containerEl.style.cursor = dragging ? "grabbing" : "";
  }

  export function onMouseDown(e: MouseEvent) {
    if ((e.target as Element).closest(".bar")) return;
    if (e.button === 1) {
      e.preventDefault();
      if (midScrollActive) stopMidScroll();
      else { settingsState.settings.autoScroll = false; startMidScroll(e.clientY); }
      return;
    }
    stripDragging    = true;
    stripDragMoved   = false;
    stripDragStartX  = e.clientX;
    stripDragStartY  = e.clientY;
    stripScrollStartX = containerEl?.scrollLeft ?? 0;
    stripScrollStart = containerEl?.scrollTop ?? 0;
    setDragCursor(true);
    pauseAutoScroll();
    e.preventDefault();
  }

  export function onMouseMove(e: MouseEvent) {
    midScrollCurrentY = e.clientY;
    if (!stripDragging) return;
    const dx = e.clientX - stripDragStartX;
    const dy = e.clientY - stripDragStartY;
    if (!stripDragMoved && Math.abs(dx) + Math.abs(dy) > 4) stripDragMoved = true;
    if (containerEl) {
      if (containerEl.scrollWidth > containerEl.clientWidth + 1) containerEl.scrollLeft = stripScrollStartX - dx;
      containerEl.scrollTop = stripScrollStart - dy;
    }
  }

  export function onMouseUp() {
    stripDragging = false;
    setDragCursor(false);
  }

  export function onPointerDown(e: PointerEvent) {
    if ((e.target as Element).closest(".bar")) return;
    stripDragging    = true;
    stripDragMoved   = false;
    stripDragStartX  = e.clientX;
    stripDragStartY  = e.clientY;
    stripScrollStartX = containerEl?.scrollLeft ?? 0;
    stripScrollStart = containerEl?.scrollTop ?? 0;
    setDragCursor(true);
    pauseAutoScroll();
  }

  export function onPointerMove(e: PointerEvent) {
    if (!stripDragging) return;
    const dx = e.clientX - stripDragStartX;
    const dy = e.clientY - stripDragStartY;
    if (!stripDragMoved && Math.abs(dx) + Math.abs(dy) > 4) stripDragMoved = true;
    if (containerEl) {
      if (containerEl.scrollWidth > containerEl.clientWidth + 1) containerEl.scrollLeft = stripScrollStartX - dx;
      containerEl.scrollTop = stripScrollStart - dy;
    }
  }

  export function onPointerUp() {
    stripDragging = false;
    setDragCursor(false);
  }

  export function consumeTap(): boolean {
    if (stripDragMoved) { stripDragMoved = false; return true; }
    return false;
  }

  export function onWheel(e: WheelEvent) {
    if (!e.ctrlKey) pauseAutoScroll();
  }
</script>

{#if midScrollActive}
  <div class="midscroll-bar" class:midscroll-bar-right={barPosition !== "right"} class:midscroll-bar-left={barPosition === "right"}>
    <div class="midscroll-segments">
      {#each [5,4,3,2,1] as n}
        <div class="midscroll-seg" class:midscroll-seg-lit={midScrollDisplayLevel < 0 && -midScrollDisplayLevel >= n}></div>
      {/each}
      <div class="midscroll-origin-dot"></div>
      {#each [1,2,3,4,5] as n}
        <div class="midscroll-seg" class:midscroll-seg-lit={midScrollDisplayLevel > 0 && midScrollDisplayLevel >= n}></div>
      {/each}
    </div>
    <button class="midscroll-stop" onclick={stopMidScroll} title={t("reader.midScrollStop")}>
      <svg width="8" height="8" viewBox="0 0 8 8"><rect x="0" y="0" width="8" height="8" rx="1" fill="currentColor"/></svg>
    </button>
  </div>
{/if}

{#each flatPages as page, gi (page.chapterId + ":" + page.localIndex)}
  {@const src = resolved[gi]}
  <div class="strip-slot" data-local-page={page.localIndex + 1} data-chapter={page.chapterId} style={getCachedAspect(page.url) != null ? `--aspect:${getCachedAspect(page.url)}` : undefined}>
    {#if src}
      <img
        {src}
        alt={t("reader.stripPageAlt", { chapter: page.chapterName, page: page.localIndex + 1 })}
        data-local-page={page.localIndex + 1}
        data-chapter={page.chapterId}
        data-total={page.total}
        class="{imgCls}{pageGap ? ' strip-gap' : ''}"
        loading="lazy"
        decoding="async"
        draggable="false"
        onload={(e) => {
          const img  = e.currentTarget as HTMLImageElement;
          const slot = img.closest<HTMLElement>(".strip-slot");
          if (slot && img.naturalWidth > 0) {
            const aspect = img.naturalWidth / img.naturalHeight;
            slot.style.setProperty("--aspect", String(aspect));
            aspectMap.set(gi, aspect);
          }
        }}
        onerror={() => onImgError(gi)}
      />
    {:else if failed[gi]}
      <button class="strip-placeholder strip-failed" onclick={(e) => { e.stopPropagation(); retryPage(gi); }}>
        {t("reader.pageFailed")}
      </button>
    {:else}
      <div class="strip-placeholder" aria-hidden="true">{@render skeleton()}</div>
    {/if}
  </div>
{/each}
<div style="height:1px;flex-shrink:0"></div>

{#snippet skeleton()}
  <svg class="panel-skeleton" viewBox="0 0 100 150" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
    <rect class="ps-r ps-r1" x="2"  y="2"  width="62" height="88" rx="1"/>
    <rect class="ps-r ps-r2" x="68" y="2"  width="30" height="42" rx="1"/>
    <rect class="ps-r ps-r3" x="68" y="48" width="30" height="42" rx="1"/>
    <rect class="ps-r ps-r4" x="2"  y="94" width="44" height="54" rx="1"/>
    <rect class="ps-r ps-r5" x="50" y="94" width="48" height="54" rx="1"/>
  </svg>
{/snippet}

<style>
  .strip-slot {
    width: max-content;
    min-width: 100%;
    align-self: flex-start;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .strip-failed {
    align-items: center; justify-content: center; padding: 16px; border: 1px dashed var(--border-strong, currentColor);
    background: transparent; color: var(--text-muted, inherit); font-size: var(--text-sm); cursor: pointer; text-align: center;
  }

  .strip-placeholder {
    width: var(--effective-width, 100%);
    max-width: var(--effective-width, 100%);
    zoom: var(--reader-zoom, 1);
    aspect-ratio: var(--aspect, 0.667);
    border-radius: var(--radius-sm);
    display: flex;
    align-items: stretch;
    /* Width and aspect-ratio set the size, so offscreen placeholders can skip rendering. */
    content-visibility: auto;
  }

  .panel-skeleton { width: 100%; height: 100%; }
  .panel-skeleton :global(.ps-r) {
    stroke: var(--border-strong); stroke-width: 0.8; fill: none;
  }

  /* One opacity fade per placeholder runs on the GPU; animating stroke-dashoffset re-laid out the page every frame. */
  .panel-skeleton { animation: ps-shimmer 2s ease-in-out infinite; }
  @keyframes ps-shimmer {
    0%, 100% { opacity: 0.25; }
    50%      { opacity: 0.55; }
  }

  .midscroll-bar {
    position: fixed; top: 50%; transform: translateY(-50%);
    z-index: var(--z-reader-overlay); display: flex; flex-direction: column; align-items: center;
    gap: 8px; padding: 10px 6px;
    background: color-mix(in srgb, var(--bg-raised) 92%, transparent);
    border: 1px solid var(--border-base); border-radius: 10px;
    box-shadow: 0 4px 16px rgba(0,0,0,0.45);
    pointer-events: auto; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  }
  .midscroll-bar-right { right: 8px; }
  .midscroll-bar-left  { left: 8px; }

  .midscroll-segments   { display: flex; flex-direction: column; align-items: center; gap: 3px; }
  .midscroll-origin-dot { width: 6px; height: 6px; border-radius: 50%; border: 1.5px solid var(--accent-fg); opacity: 0.6; flex-shrink: 0; margin: 2px 0; }
  .midscroll-seg        { width: 4px; height: 14px; border-radius: 2px; background: var(--border-strong); transition: background 0.06s ease; flex-shrink: 0; }
  .midscroll-seg-lit    { background: var(--accent-fg); }
  .midscroll-stop       { width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); border: 1px solid var(--border-dim); background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-fast), background var(--t-fast), border-color var(--t-fast); flex-shrink: 0; }
  .midscroll-stop:hover { color: var(--text-primary); background: var(--bg-overlay); border-color: var(--border-strong); }
</style>