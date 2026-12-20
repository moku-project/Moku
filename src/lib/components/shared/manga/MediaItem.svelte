<script lang="ts">
  import { isInLibrary } from "#lib/state/library.svelte.ts";
  import { resolvedCover } from "#lib/core/cover/coverResolver.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import type { Manga } from "#lib/types/index.ts";

  interface Props {
    manga:          Manga;
    onclick:        (e: MouseEvent) => void;
    oncontextmenu?: (e: MouseEvent) => void;
    // Title over the bottom of the cover instead of under it.
    overlay?:       boolean;
    // A second line under the title, such as the source's name.
    subtitle?:      string | null;
    // Width the cover is requested at.
    coverWidth?:    number;
  }
  let { manga, onclick, oncontextmenu, overlay = false, subtitle = null, coverWidth = 260 }: Props = $props();
</script>

<button class="mi" class:mi-overlay={overlay} {onclick} {oncontextmenu}>
  <div class="mi-cover">
    <Thumbnail
      src={resolvedCover(manga.id, manga.thumbnailUrl)}
      fallbackSrc={manga.metadata?.coverUrl}
      alt={manga.title}
      class="mi-img"
      width={coverWidth}
      id={manga.id}
      contentType={manga.contentType}
    />
    {#if isInLibrary(manga)}<span class="mi-saved">{t("browse.common.saved")}</span>{/if}
    {#if overlay}
      <div class="mi-gradient"></div>
      <div class="mi-footer">
        <p class="mi-title">{manga.title}</p>
        {#if subtitle}<p class="mi-sub">{subtitle}</p>{/if}
      </div>
    {/if}
  </div>
  {#if !overlay}
    <p class="mi-title">{manga.title}</p>
    {#if subtitle}<p class="mi-sub">{subtitle}</p>{/if}
  {/if}
</button>

<style>
  .mi { display: flex; flex-direction: column; gap: var(--sp-2); width: 100%; min-width: 0; background: none; border: none; padding: 0; cursor: pointer; text-align: left; contain: layout style paint; }
  .mi-cover { position: relative; aspect-ratio: 2/3; border-radius: var(--radius-md); clip-path: inset(0 round var(--radius-md)); background: var(--bg-raised); border: 1px solid var(--border-dim); }
  .mi-cover :global(.mi-img) { width: 100%; height: 100%; object-fit: cover; display: block; transition: filter var(--t-base); }
  /* Hover effects wait for scrolling to stop, so cards passing under the pointer don't each repaint. */
  :global(.vg:not(.vg-scrolling)) .mi:hover :global(.mi-img) { filter: brightness(1.06); }
  :global(.vg:not(.vg-scrolling)) .mi:not(.mi-overlay):hover .mi-title { color: var(--text-primary); }
  .mi-title { margin: 0; font-size: var(--text-sm); color: var(--text-secondary); line-height: var(--leading-snug); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; transition: color var(--t-base); }
  .mi-sub { margin: 0; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mi-saved { position: absolute; top: var(--sp-2); left: var(--sp-2); z-index: 2; font-family: var(--font-ui); font-size: 9px; letter-spacing: var(--tracking-wide); background: var(--accent-muted); color: var(--accent-fg); border: 1px solid var(--accent-dim); border-radius: var(--radius-sm); padding: 1px 5px; }

  .mi-gradient { position: absolute; inset: 0; z-index: 1; background: linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.15) 50%, transparent 72%); pointer-events: none; }
  .mi-footer { position: absolute; bottom: 0; left: 0; right: 0; z-index: 2; padding: var(--sp-2); pointer-events: none; }
  .mi-overlay .mi-title { font-size: var(--text-xs); font-weight: var(--weight-medium); color: rgba(255,255,255,0.92); text-shadow: 0 1px 4px rgba(0,0,0,0.7); }
  .mi-overlay .mi-sub { font-size: 9px; color: rgba(255,255,255,0.45); margin-top: 1px; }
</style>
