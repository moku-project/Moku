<script lang="ts">
  import { isInLibrary, loadLibrary } from "#lib/state/library.svelte.ts";
  import { resolvedCover } from "#lib/core/cover/coverResolver.ts";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import ContextMenu from "#lib/components/shared/ui/ContextMenu.svelte";
  import { browseMenu } from "#lib/components/browse/lib/browseMenu.ts";
  import { holdForMenu } from "#lib/core/ui/touchscreen.ts";
  import type { Manga } from "#lib/types/index.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    manga:          Manga;
    tabindex:       number;
    onclick:        () => void;
    // Title over the cover, with the subtitle under it, for the denser search grid.
    overlay?:       boolean;
    subtitle?:      string | null;
    coverWidth:     number;
    // In a virtual grid: on screen rather than in the overscan, so its cover is fetched first.
    onScreen?:      boolean;
  }
  let { manga, tabindex, onclick, overlay = false, subtitle = null, coverWidth, onScreen }: Props = $props();

  let menuAt = $state<{ x: number; y: number } | null>(null);

  function openMenu(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    menuAt = { x: e.clientX, y: e.clientY };
    // Folders come with the library, which browse doesn't otherwise load.
    void loadLibrary();
  }
</script>

<button class="card" class:overlay {tabindex} {onclick} oncontextmenu={openMenu} use:holdForMenu>
  <div class="frame">
    <Thumbnail
      src={resolvedCover(manga.id, manga.thumbnailUrl)}
      fallbackSrc={manga.metadata?.coverUrl}
      alt={manga.title}
      class="cover"
      width={coverWidth}
      priority={onScreen == null ? 0 : onScreen ? 1 : -1}
      id={manga.id}
      contentType={manga.contentType}
      loading="eager"
    />
    {#if isInLibrary(manga)}<span class="saved">{t("browse.common.saved")}</span>{/if}
    {#if overlay}
      <div class="shade"></div>
      <div class="caption">
        <p class="title">{manga.title}</p>
        {#if subtitle}<p class="sub">{subtitle}</p>{/if}
      </div>
    {/if}
  </div>
  {#if !overlay}<p class="title">{manga.title}</p>{/if}
</button>

{#if menuAt}
  <ContextMenu x={menuAt.x} y={menuAt.y} items={browseMenu(manga, onclick)} onClose={() => menuAt = null} />
{/if}

<style>
  .card    { display: flex; flex-direction: column; gap: var(--sp-2); width: 100%; background: none; border: none; padding: 0; cursor: pointer; text-align: left; contain: layout style; }
  .frame   { position: relative; aspect-ratio: 2/3; border-radius: var(--radius-md); overflow: hidden; background: var(--bg-raised); border: 2px solid var(--edge-dim); transition: border-color var(--t-base); }
  .frame :global(.cover) { transition: filter var(--t-base); }
  .card:hover .frame { border-color: var(--border-strong); }
  .card:hover .frame :global(.cover) { filter: brightness(1.06); }
  .card:focus-visible { outline: none; }
  .card:focus-visible .frame { outline: 2px solid var(--accent); outline-offset: 2px; }
  .title   { margin: 0; height: 2lh; font-size: var(--text-sm); color: var(--text-secondary); line-height: var(--leading-tight); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; transition: color var(--t-base); }
  .card:not(.overlay):is(:hover, :focus-visible) .title { color: var(--text-primary); }
  .saved   { position: absolute; top: var(--sp-2); left: var(--sp-2); z-index: 2; font-family: var(--font-ui); font-size: 9px; letter-spacing: var(--tracking-wide); background: var(--accent-muted); color: var(--accent-fg); border: 2px solid var(--edge-accent-dim); border-radius: var(--radius-sm); padding: 1px 5px; }
  .shade   { position: absolute; inset: 0; z-index: 1; background: linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.15) 50%, transparent 72%); pointer-events: none; }
  .caption { position: absolute; bottom: 0; left: 0; right: 0; z-index: 2; padding: var(--sp-2); pointer-events: none; }
  .overlay .title { height: auto; font-size: var(--text-xs); font-weight: var(--weight-medium); color: rgba(255,255,255,0.92); text-shadow: 0 1px 4px rgba(0,0,0,0.7); }
  .sub     { margin: 1px 0 0; font-family: var(--font-ui); font-size: 9px; color: rgba(255,255,255,0.45); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
