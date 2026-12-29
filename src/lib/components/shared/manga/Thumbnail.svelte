<script lang="ts">
  import { ImageSquare, BookOpenText, FilmSlate } from "phosphor-svelte";
  import { serverImageUrl, isServerUrl } from "#lib/core/net/serverFetch.ts";
  import { coverWidth, withCoverWidth } from "#lib/core/cover/coverSize.ts";
  import { settingsState } from "#lib/state/settings.svelte.ts";
  import { appState } from "#lib/state/app.svelte.ts";
  import { coverBustToken } from "#lib/core/cover/coverBust.svelte.ts";



  let {
    src,
    fallbackSrc = undefined,
    id          = undefined,
    alt         = "",
    class: cls  = "",
    loading     = "lazy",
    // "async" paints cached covers blank for a frame.
    decoding    = "auto",
    // Above zero: on screen, fetched ahead of the rest; below zero: off screen, fetched after them.
    priority    = 0,
    contentType = undefined,
    // Widest the cover is shown, in CSS px; the server then sends a resized copy instead of the full image.
    width       = undefined,
    onerror     = undefined,
    ...rest
  }: {
    src:       string | null | undefined;
    fallbackSrc?: string | null;
    id?:       string | number;
    alt?:      string;
    class?:    string;
    loading?:  "lazy" | "eager";
    decoding?: "async" | "auto" | "sync";
    priority?: number;
    contentType?: string | null;
    width?:    number;
    onerror?:  ((e: Event) => void) | undefined;
    [key: string]: any;
  } = $props();

  let broke   = $derived.by(() => { src; fallbackSrc; return false; });
  let usedAlt = $derived.by(() => { src; fallbackSrc; return false; });

  function handleError(e: Event) {
    if (fallbackSrc && !usedAlt && fallbackSrc !== src) { usedAlt = true; return; }
    broke = true;
    onerror?.(e);
  }

  const FallbackIcon = $derived(
    contentType === "ANIME" ? FilmSlate : contentType === "NOVEL" ? BookOpenText : ImageSquare,
  );


  function coverKey(url: string): string | null {
    if (id != null) return String(id);
    const m = /\/(?:proxy\/cover|cover|thumbnail)\/([^/?#]+)/.exec(url);
    return m ? m[1] : null;
  }

  function withBust(url: string): string {
    const key = coverKey(url);
    if (key == null) return url;
    const sep = url.includes('?') ? '&' : '?';
    const v = coverBustToken(key);
    return `${url}${sep}id=${key}${v ? `&v=${v}` : ''}`;
  }

  // The UI zoom scales CSS pixels without changing devicePixelRatio, so both count.
  const scale = $derived((typeof window === "undefined" ? 1 : window.devicePixelRatio || 1) * (settingsState.settings.uiZoom ?? 1));

  function plainThumbUrl(path: string | null | undefined): string {
    const url = serverImageUrl(path);
    if (!url) return "";
    return withBust(isServerUrl(url) ? withCoverWidth(url, coverWidth(width ?? 0, scale)) : url);
  }

  const plainUrl = $derived(plainThumbUrl(usedAlt && fallbackSrc ? fallbackSrc : src));
  const resolved = $derived(plainUrl || undefined);

  const showFallback = $derived(!!contentType && (!resolved || broke));

  // A cover still loading at the first paint fades in once decoded; one already cached shows at once.
  function reveal(img: HTMLImageElement, _src: string | undefined) {
    let run = 0;
    let frame = 0;
    function arm() {
      const id = ++run;
      cancelAnimationFrame(frame);
      img.classList.remove("cover-loading", "cover-in");
      if (img.complete) return;
      let settled = false;
      frame = requestAnimationFrame(() => { if (!settled && id === run) img.classList.add("cover-loading"); });
      img.decode().catch(() => {}).then(() => {
        if (id !== run) return;
        settled = true;
        cancelAnimationFrame(frame);
        if (img.classList.contains("cover-loading")) img.classList.replace("cover-loading", "cover-in");
      });
    }
    arm();
    return { update: arm, destroy() { run++; cancelAnimationFrame(frame); } };
  }
</script>

{#if showFallback}
  <div class="cover-fallback {cls}" role="img" aria-label={alt}>
    <FallbackIcon size="34cqmin" weight="fill" />
  </div>
{:else}
  <img src={resolved} {alt} class={cls} {loading} {decoding} fetchpriority={priority > 0 ? "high" : priority < 0 ? "low" : "auto"} onerror={handleError} use:reveal={resolved} {...rest} />
{/if}

<style>
  /* No width/height: scoping would outrank the caller's sizing class */
  .cover-fallback {
    display: flex; align-items: center; justify-content: center;
    container-type: size;
    background: var(--bg-raised);
    color: var(--text-faint);
  }

  img:global(.cover-loading) { opacity: 0; }
  img:global(.cover-in) { animation: fadeIn var(--t-slow) backwards; }

  :global(:is(img, div).cover) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
