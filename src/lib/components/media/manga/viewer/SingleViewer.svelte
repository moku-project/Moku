<script lang="ts">
  import { readerState } from "#lib/state/mangaReader.svelte.ts";
  import type { PeelGeometry } from "#lib/components/media/manga/lib/pagePeel.ts";
  import PanelSkeleton from "#lib/components/media/manga/viewer/PanelSkeleton.svelte";
  import { getCachedAspect } from "#lib/components/media/manga/lib/pageLoader.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    imgCls:       string;
    src:          string | null;
    zoom:         number;
    incomingSrc?: string | null;
    peel?:        PeelGeometry | null;
    onError?:     () => void;
  }

  const { imgCls, src, zoom, incomingSrc = null, peel = null, onError }: Props = $props();

  // Fit screen needs the page's aspect ratio to size it without CSS percentages
  let loaded = $state<{ src: string; aspect: number } | null>(null);
  const aspect = $derived.by(() => {
    if (src && loaded?.src === src) return loaded.aspect;
    const url = readerState.pageUrls[readerState.pageNumber - 1];
    return url ? getCachedAspect(url) : undefined;
  });

  function recordAspect(e: Event) {
    const img = e.currentTarget as HTMLImageElement;
    if (src && img.naturalHeight > 0) loaded = { src, aspect: img.naturalWidth / img.naturalHeight };
  }
</script>

<div
  class="inspect-wrap"
  style={`transform:scale(${zoom}) translate(${readerState.inspectPanX / zoom}px,${readerState.inspectPanY / zoom}px)`}
>
  {#if src}
    <div
      class="peel-stack"
      class:peeling={!!peel}
    >
      {#if peel && incomingSrc}
        <img
          class="peel-under"
          src={incomingSrc}
          alt=""
          draggable="false"
          decoding="async"
          style:clip-path={peel.holeClip}
        />
        <svg class="peel-page-shadow" viewBox="0 0 {peel.boxW} {peel.boxH}" preserveAspectRatio="none" style:clip-path={peel.holeClip} aria-hidden="true">
          <defs>
            <linearGradient id="peel-page-shade" gradientUnits="userSpaceOnUse"
              x1={peel.creaseX} y1={peel.creaseY} x2={peel.pageShadeToX} y2={peel.pageShadeToY}>
              <stop offset="0" stop-color="#000" stop-opacity="0.46"/>
              <stop offset="0.45" stop-color="#000" stop-opacity="0.14"/>
              <stop offset="1" stop-color="#000" stop-opacity="0"/>
            </linearGradient>
          </defs>
          <rect width="100%" height="100%" fill="url(#peel-page-shade)"/>
        </svg>
      {/if}
      <img
        {src}
        alt={t("reader.pageAlt", { page: readerState.pageNumber })}
        data-page={readerState.pageNumber}
        class="peel-front {imgCls}"
        class:sized={aspect != null}
        style:--page-aspect={aspect}
        decoding="async"
        draggable="false"
        onload={recordAspect}
        onerror={() => onError?.()}
        style:clip-path={peel?.outgoingClip ?? "none"}
      />
      {#if peel && peel.creaseLength > 4}
        <div class="peel-flap-wrap" style:clip-path={peel.flapClip}>
          <img
            class="peel-flap-img"
            {src}
            alt=""
            draggable="false"
            decoding="async"
            style:transform={peel.flapTransform}
          />
          <div class="peel-flap-paper"></div>
          <svg class="peel-flap-shadow" viewBox="0 0 {peel.boxW} {peel.boxH}" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="peel-flap-shade" gradientUnits="userSpaceOnUse"
                x1={peel.creaseX} y1={peel.creaseY} x2={peel.flapShadeToX} y2={peel.flapShadeToY}>
                <stop offset="0" stop-color="#000" stop-opacity="0.62"/>
                <stop offset="0.4" stop-color="#000" stop-opacity="0.34"/>
                <stop offset="1" stop-color="#000" stop-opacity="0.16"/>
              </linearGradient>
            </defs>
            <rect width="100%" height="100%" fill="url(#peel-flap-shade)"/>
          </svg>
        </div>
      {/if}
    </div>
  {:else}
    <div class="page-loader page-loader-single" aria-hidden="true"><PanelSkeleton /></div>
  {/if}
</div>

<style>
  .inspect-wrap { --page-h: calc(var(--visual-vh, 100vh) - 80px); display: flex; align-items: center; justify-content: center; transform-origin: center center; will-change: transform; }

  .peel-stack { position: relative; display: flex; align-items: center; justify-content: center; background: var(--bg-void); }
  .peel-stack.peeling { overflow: hidden; }

  .peel-front { position: relative; z-index: 2; }

  /* The wrappers shrink to fit the page, so width: 100% has no width to resolve
     against and a small page kept its natural size. Size against the viewer's
     measured width (--effective-width) and the page height instead. */
  .peel-front:global(.fit-width)  { width: var(--effective-width, 100%); max-width: none; height: auto; }
  .peel-front:global(.fit-height) { height: var(--page-h); width: auto; max-width: none; max-height: none; }
  .peel-front.sized:global(.fit-screen) {
    width: min(var(--effective-width, 100%), calc(var(--page-h) * var(--page-aspect)));
    height: auto;
    max-width: none;
    max-height: none;
  }

  .peel-under {
    position: absolute;
    inset: 0;
    z-index: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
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

  .peel-flap-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    transform-origin: 0 0;
    filter: brightness(1.14) contrast(0.9) saturate(0.55);
  }

  .peel-flap-paper {
    position: absolute;
    inset: 0;
    background: rgba(248, 244, 236, 0.52);
  }

  .page-loader { border-radius: var(--radius-sm); display: flex; align-items: stretch; }
  .page-loader-single {
    width: min(100%, var(--effective-width, 100%));
    max-width: var(--effective-width, 100%);
    max-height: calc(var(--visual-vh, 100vh) - 80px);
    aspect-ratio: 2 / 3;
  }
</style>
