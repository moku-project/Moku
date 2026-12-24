<script lang="ts">
  import { readerState } from "#lib/state/mangaReader.svelte.ts";
  import type { FitMode } from "#lib/types/settings.ts";
  import type { PeelGeometry } from "#lib/components/media/manga/lib/pagePeel.ts";
  import PanelSkeleton from "#lib/components/media/manga/viewer/PanelSkeleton.svelte";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { getCachedAspect, spreadLayout } from "#lib/components/media/manga/lib/pageLoader.ts";

  export interface SpreadFlip {
    fromRight:  boolean;
    foldFull:   boolean;
    boxW:       number;
    boxH:       number;
    geom:       PeelGeometry;
    shade:      number;
    underLeft:  string | null;
    underRight: string | null;
    underFull:  string | null;
    outLeft:    string | null;
    outRight:   string | null;
    outFull:    string | null;
    flapSrc:    string | null;
    fromStart:  boolean;
    fromEnd:    boolean;
    toStart:    boolean;
    toEnd:      boolean;
  }

  interface Props {
    imgCls:          string;
    currentGroup:    number[];
    srcs:            (string | null)[];
    pageGroups:      number[][];
    rtl:             boolean;
    effectiveWidth:  number | undefined;
    effectiveHeight: number | undefined;
    fitMode:         FitMode;
    zoom:            number;
    flip?:           SpreadFlip | null;
    boundaryPrevSrc?: string | null;
    boundaryNextSrc?: string | null;
    onError?:         () => void;
  }

  const {
    imgCls, currentGroup, srcs, pageGroups, rtl, effectiveWidth, effectiveHeight, fitMode, zoom,
    flip = null,
    boundaryPrevSrc = null, boundaryNextSrc = null,
    onError,
  }: Props = $props();

  // Both sides of the spine: .gap-left and .gap-right each add --spread-gap
  const SPREAD_GAP = 4;

  let loadedAspects = $state<Record<string, number>>({});
  // Natural heights, so Original can show the spread at 1:1
  let loadedHeights = $state<Record<string, number>>({});

  function aspectForPage(pg: number | null): number {
    if (pg == null) return 2 / 3;
    const url = readerState.pageUrls[pg - 1];
    return url ? loadedAspects[url] ?? getCachedAspect(url) ?? 2 / 3 : 2 / 3;
  }

  function recordAspect(pg: number | null, src: string | null, e: Event) {
    if (pg == null) return;
    const index = currentGroup.indexOf(pg);
    if (index < 0 || srcs[index] !== src) return;
    const img = e.currentTarget as HTMLImageElement;
    const url = readerState.pageUrls[pg - 1];
    if (url && img.naturalHeight > 0) {
      loadedAspects[url] = img.naturalWidth / img.naturalHeight;
      loadedHeights[url] = img.naturalHeight;
    }
  }

  const idle = $derived.by(() => {
    const layout = spreadLayout(currentGroup, rtl);
    const srcOf = (pg: number | null) => {
      if (pg == null) return null;
      const i = currentGroup.indexOf(pg);
      return i >= 0 ? srcs[i] ?? null : null;
    };
    let leftSrc  = srcOf(layout.left);
    let rightSrc = srcOf(layout.right);
    const totalPages = readerState.pageUrls.length;
    const soloPg = layout.left ?? layout.right;
    if (soloPg != null && totalPages > 1) {
      if (soloPg === 1 && layout.left == null && boundaryPrevSrc) leftSrc = boundaryPrevSrc;
      else if (soloPg === 1 && layout.right == null && boundaryPrevSrc) rightSrc = boundaryPrevSrc;
      else if (soloPg === totalPages && layout.left == null && boundaryNextSrc) leftSrc = boundaryNextSrc;
      else if (soloPg === totalPages && layout.right == null && boundaryNextSrc) rightSrc = boundaryNextSrc;
    }
    return {
      leftSrc,
      rightSrc,
      leftPg:   layout.left,
      rightPg:  layout.right,
    };
  });

  const pageAspect = $derived.by(() => {
    const pg = idle.leftPg ?? idle.rightPg;
    return aspectForPage(pg);
  });

  const spreadAspect = $derived.by(() => {
    const layout = spreadLayout(currentGroup, rtl);
    return [layout.left, layout.right].reduce<number>((sum, pg) => {
      return sum + (pg == null ? pageAspect : aspectForPage(pg));
    }, 0);
  });

  // Fit width and Original can be taller than the viewer and Fit height wider; the viewer pans through.
  const spreadHeight = $derived.by(() => {
    if (!effectiveWidth || !effectiveHeight || !spreadAspect) return undefined;
    const pagesWidth = Math.max(0, effectiveWidth - SPREAD_GAP);
    if (fitMode === "width") return pagesWidth / spreadAspect;
    if (fitMode === "height") return effectiveHeight;
    if (fitMode === "original") {
      const layout = spreadLayout(currentGroup, rtl);
      const heights = [layout.left, layout.right].map(pg => pg == null ? 0 : loadedHeights[readerState.pageUrls[pg - 1]] ?? 0);
      return Math.max(...heights) || effectiveHeight;
    }
    return Math.min(effectiveHeight, pagesWidth / spreadAspect);
  });
  const uncapped = $derived(fitMode === "width" || fitMode === "original");
</script>

<div
  class="inspect-wrap"
  style={`transform:scale(${zoom}) translate(${readerState.inspectPanX / zoom}px,${readerState.inspectPanY / zoom}px)`}
>
  {#if pageGroups.length}
    <div
      class="double-wrap"
      class:peeling={!!flip}
      style:width={flip ? `${flip.boxW}px` : undefined}
      style:height={flip ? `${flip.boxH}px` : spreadHeight != null ? `${spreadHeight}px` : undefined}
      style:max-height={uncapped ? "none" : undefined}
      style:--page-aspect={pageAspect}
    >
      {#if flip}
        <div class="peel-under" style:clip-path={flip.geom.holeClip}>
          {#if flip.underFull}
            <img src={flip.underFull} alt="" class="{imgCls} page-full" decoding="async" draggable="false" />
          {:else}
            <div class="slot gap-left">
              {@render pageSlot(flip.underLeft, flip.underLeft ? 1 : null, "")}
            </div>
            <div class="slot gap-right">
              {@render pageSlot(flip.underRight, flip.underRight ? 1 : null, "")}
            </div>
          {/if}
        </div>
        {#if flip.geom.creaseLength > 4}
          <svg class="peel-page-shadow" viewBox="0 0 {flip.geom.boxW} {flip.geom.boxH}" preserveAspectRatio="none" style:clip-path={flip.geom.holeClip} style:opacity={flip.shade} aria-hidden="true">
            <defs>
              <linearGradient id="spread-page-shade" gradientUnits="userSpaceOnUse"
                x1={flip.geom.creaseX} y1={flip.geom.creaseY} x2={flip.geom.pageShadeToX} y2={flip.geom.pageShadeToY}>
                <stop offset="0" stop-color="#000" stop-opacity="0.46"/>
                <stop offset="0.45" stop-color="#000" stop-opacity="0.14"/>
                <stop offset="1" stop-color="#000" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <rect width="100%" height="100%" fill="url(#spread-page-shade)"/>
          </svg>
        {/if}
        <div class="peel-out" style:clip-path={flip.geom.outgoingClip}>
          {#if flip.outFull}
            <img src={flip.outFull} alt="" class="{imgCls} page-full" decoding="async" draggable="false" />
          {:else}
            <div class="slot gap-left">
              {@render pageSlot(flip.outLeft, flip.outLeft ? 1 : null, "")}
            </div>
            <div class="slot gap-right">
              {@render pageSlot(flip.outRight, flip.outRight ? 1 : null, "")}
            </div>
          {/if}
        </div>
        {#if flip.geom.creaseLength > 4}
          <div class="peel-flap-wrap" style:clip-path={flip.geom.flapClip}>
            <div class="peel-flap-inner" style:transform={flip.geom.flapTransform}>
              {#if flip.foldFull && flip.outFull && flip.flapSrc}
                <img class="peel-flap-img sheet" src={flip.flapSrc} alt="" draggable="false" decoding="async"
                  style:filter="brightness({1 + 0.14 * flip.shade}) contrast({1 - 0.1 * flip.shade}) saturate({1 - 0.45 * flip.shade})" />
              {:else if flip.foldFull}
                <div class="slot gap-left">
                  {#if flip.outLeft}
                    <img src={flip.outLeft} alt="" class={imgCls} decoding="async" draggable="false"
                      style:filter="brightness({1 + 0.14 * flip.shade}) contrast({1 - 0.1 * flip.shade}) saturate({1 - 0.45 * flip.shade})" />
                  {/if}
                </div>
                <div class="slot gap-right">
                  {#if flip.outRight}
                    <img src={flip.outRight} alt="" class={imgCls} decoding="async" draggable="false"
                      style:filter="brightness({1 + 0.14 * flip.shade}) contrast({1 - 0.1 * flip.shade}) saturate({1 - 0.45 * flip.shade})" />
                  {/if}
                </div>
              {:else if flip.flapSrc}
                <img
                  class="peel-flap-img"
                  class:from-right={flip.fromRight}
                  class:from-left={!flip.fromRight}
                  src={flip.flapSrc}
                  alt=""
                  draggable="false"
                  decoding="async"
                  style:filter="brightness({1 + 0.14 * flip.shade}) contrast({1 - 0.1 * flip.shade}) saturate({1 - 0.45 * flip.shade})"
                />
              {/if}
            </div>
            <div class="peel-flap-paper" style:opacity={flip.shade}></div>
            <svg class="peel-flap-shadow" viewBox="0 0 {flip.geom.boxW} {flip.geom.boxH}" preserveAspectRatio="none" style:opacity={flip.shade} aria-hidden="true">
              <defs>
                <linearGradient id="spread-flap-shade" gradientUnits="userSpaceOnUse"
                  x1={flip.geom.creaseX} y1={flip.geom.creaseY} x2={flip.geom.flapShadeToX} y2={flip.geom.flapShadeToY}>
                  <stop offset="0" stop-color="#000" stop-opacity="0.62"/>
                  <stop offset="0.4" stop-color="#000" stop-opacity="0.34"/>
                  <stop offset="1" stop-color="#000" stop-opacity="0.16"/>
                </linearGradient>
              </defs>
              <rect width="100%" height="100%" fill="url(#spread-flap-shade)"/>
            </svg>
          </div>
        {/if}
      {:else}
        <div class="slot gap-left">
          {@render pageSlot(idle.leftSrc, idle.leftPg, t("reader.pageAlt", { page: String(idle.leftPg) }))}
        </div>
        <div class="slot gap-right">
          {@render pageSlot(idle.rightSrc, idle.rightPg, t("reader.pageAlt", { page: String(idle.rightPg) }))}
        </div>
      {/if}
    </div>
  {:else}
    <div class="center-overlay">
      <div class="page-loader page-loader-single" aria-hidden="true"><PanelSkeleton /></div>
    </div>
  {/if}
</div>

{#snippet pageSlot(src: string | null, pg: number | null, alt: string)}
  {#if src}
    <img {src} {alt} data-page={pg} class={imgCls} decoding="async" draggable="false" onload={(e) => recordAspect(pg, src, e)} onerror={() => onError?.()} />
  {:else if pg != null}
    <div class="page-loader" aria-hidden="true"><PanelSkeleton /></div>
  {:else}
    <div class="spread-void"></div>
  {/if}
{/snippet}

<style>
  .inspect-wrap {
    --spread-h: calc(var(--visual-vh, 100vh) - 80px);
    display: flex;
    align-items: center;
    /* safe: a wider spread overflows to the right, where it can be scrolled to */
    justify-content: safe center;
    width: 100%;
    transform-origin: center center;
    will-change: transform;
  }

  .double-wrap {
    --spread-gap: 2px;
    display: flex;
    align-items: stretch;
    justify-content: center;
    width: max-content;
    height: var(--spread-h);
    max-height: var(--spread-h);
    position: relative;
    background: var(--bg-void);
  }
  .double-wrap.peeling { overflow: hidden; }
  .double-wrap.peeling .slot {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
  }
  .double-wrap.peeling .spread-void {
    width: 100%;
    height: 100%;
    aspect-ratio: auto;
  }

  .slot {
    flex: 0 0 auto;
    height: 100%;
    display: flex;
    align-items: stretch;
    justify-content: center;
    overflow: hidden;
    background: var(--bg-void);
  }
  :global(.viewer.zoomed) .slot { overflow: visible; }
  .gap-left  { margin-right: var(--spread-gap); }
  .gap-right { margin-left: var(--spread-gap); }

  .spread-void {
    height: 100%;
    aspect-ratio: var(--page-aspect, 0.67);
    width: auto;
    flex: 0 0 auto;
  }

  .double-wrap .slot > :global(img) {
    display: block;
    height: 100%;
    width: auto;
    max-width: none;
    max-height: none;
    object-fit: contain;
  }
  .page-full {
    display: block;
    max-height: var(--spread-h);
    width: auto;
    height: auto;
    object-fit: contain;
  }
  .double-wrap.peeling .page-full,
  .double-wrap.peeling .slot > :global(img) {
    max-width: 100%;
    max-height: none;
    height: 100%;
    width: auto;
  }

  .peel-under, .peel-out {
    display: flex;
    align-items: stretch;
  }
  .peel-under {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
  }
  .peel-out {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
  }

  .peel-page-shadow, .peel-flap-shadow {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
  }
  .peel-page-shadow { z-index: 1; }

  .peel-flap-wrap {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }
  .peel-flap-inner {
    position: absolute;
    inset: 0;
    display: flex;
    transform-origin: 0 0;
  }
  .peel-flap-img {
    width: calc(50% - var(--spread-gap));
    height: 100%;
    object-fit: contain;
    transform: scaleX(-1);
  }
  .peel-flap-img.from-right { margin-left: auto; }
  .peel-flap-img.from-left  { margin-right: auto; }
  .peel-flap-img.sheet {
    width: 100%;
    height: 100%;
    transform: none;
  }

  .peel-flap-paper {
    position: absolute;
    inset: 0;
    background: rgba(248, 244, 236, 0.52);
  }

  .center-overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }

  .page-loader {
    border-radius: var(--radius-sm);
    display: flex;
    align-items: stretch;
    aspect-ratio: 2 / 3;
    height: var(--spread-h);
    max-height: var(--spread-h);
    width: auto;
    max-width: calc((var(--effective-width, 100vw) - 4px) / 2);
  }
  .page-loader-single {
    width: min(100%, var(--effective-width, 100%));
    max-width: var(--effective-width, 100%);
    max-height: var(--spread-h);
    aspect-ratio: 2 / 3;
    height: auto;
  }
</style>
