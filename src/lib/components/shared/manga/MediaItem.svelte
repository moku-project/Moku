<script lang="ts">
  import type { Snippet } from "svelte";
  import { CheckSquare, ImageSquare, BookOpenText, FilmSlate } from "phosphor-svelte";
  import { pressOnKey } from "#lib/core/ui/pressable.ts";
  import { resolvedCover } from "#lib/core/cover/coverResolver.ts";
  import type { MediaBadge } from "#lib/core/mediaBadges.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import type { Manga } from "#lib/types/index.ts";

  type Layout = "card" | "overlay" | "row";

  interface Props {
    manga:          Manga;
    // card: title under the cover. overlay: title over the bottom of the cover. row: a list row with a small cover.
    layout?:        Layout;
    // A second line under the title, such as the source's name.
    subtitle?:      string | null;
    badges?:        MediaBadge[];
    // contain shows the whole cover instead of cropping it to fill.
    fit?:           "cover" | "contain";
    selectMode?:    boolean;
    selected?:      boolean;
    // Width the cover is requested at; defaults to what the layout shows.
    coverWidth?:    number;
    eager?:         boolean;
    // Extra content: across the bottom of the cover in card and overlay, before the badges in a row. Its own buttons should stop their click from reaching the item.
    accessory?:     Snippet<[Manga]>;
    onclick:        (e: MouseEvent) => void;
    oncontextmenu?: (e: MouseEvent) => void;
  }
  let {
    manga, layout = "card", subtitle = null, badges = [], fit = "cover",
    selectMode = false, selected = false, coverWidth, eager = false,
    accessory, onclick, oncontextmenu,
  }: Props = $props();

  const start = $derived(badges.filter((b) => b.place === "start"));
  const end   = $derived(badges.filter((b) => b.place === "end"));
  const width = $derived(coverWidth ?? (layout === "row" ? 40 : 290));
</script>

{#snippet badge(b: MediaBadge)}
  {#if b.kind === "type"}
    <span class="mi-badge mi-badge-type" class:mi-hover={b.hover} title={b.contentType}>
      {#if b.contentType === "ANIME"}<FilmSlate size={12} weight="fill" />
      {:else if b.contentType === "NOVEL"}<BookOpenText size={12} weight="fill" />
      {:else}<ImageSquare size={12} weight="fill" />{/if}
    </span>
  {:else if b.kind === "saved"}
    <span class="mi-badge mi-badge-saved" class:mi-hover={b.hover}>{t("browse.common.saved")}</span>
  {:else if b.kind === "done"}
    <span class="mi-badge mi-badge-glass" class:mi-hover={b.hover}>{t("library.grid.badgeDone")}</span>
  {:else if b.kind === "downloads"}
    <span class="mi-badge mi-badge-glass" class:mi-badge-fresh={b.fresh} class:mi-hover={b.hover}>↓ {b.count}</span>
  {/if}
{/snippet}

{#snippet check(size: number)}
  <div class="mi-check" class:checked={selected}>
    {#if selected}<CheckSquare {size} weight="fill" />{:else}<div class="mi-check-empty"></div>{/if}
  </div>
{/snippet}

<div
  role="button"
  tabindex="0"
  data-id={manga.id}
  class="mi mi-{layout}"
  class:selected
  class:select-mode={selectMode}
  {onclick}
  {oncontextmenu}
  onkeydown={pressOnKey}
>
  {#if layout === "row"}
    <div class="mi-thumb" class:contain={fit === "contain"}>
      <Thumbnail src={resolvedCover(manga.id, manga.thumbnailUrl)} fallbackSrc={manga.metadata?.coverUrl} alt={manga.title} class="mi-img" {width} id={manga.id} contentType={manga.contentType} loading={eager ? "eager" : undefined} />
    </div>
    <div class="mi-info">
      <span class="mi-title">{manga.title}</span>
      {#if subtitle}<span class="mi-sub">{subtitle}</span>{/if}
      {#if accessory || badges.length}
        <div class="mi-inline">
          {@render accessory?.(manga)}
          {#each badges as b (b.kind)}{@render badge(b)}{/each}
        </div>
      {/if}
    </div>
    {#if selectMode}<div class="mi-row-select" aria-hidden="true">{@render check(18)}</div>{/if}
  {:else}
    <div class="mi-cover" class:contain={fit === "contain"}>
      <Thumbnail src={resolvedCover(manga.id, manga.thumbnailUrl)} fallbackSrc={manga.metadata?.coverUrl} alt={manga.title} class="mi-img" {width} id={manga.id} contentType={manga.contentType} loading={eager ? "eager" : undefined} />
      {#if start.length}<div class="mi-corner mi-start">{#each start as b (b.kind)}{@render badge(b)}{/each}</div>{/if}
      {#if end.length}<div class="mi-corner mi-end">{#each end as b (b.kind)}{@render badge(b)}{/each}</div>{/if}
      {#if layout === "overlay"}
        <div class="mi-gradient"></div>
        <div class="mi-caption">
          <p class="mi-title">{manga.title}</p>
          {#if subtitle}<p class="mi-sub">{subtitle}</p>{/if}
        </div>
      {/if}
      {@render accessory?.(manga)}
      {#if selectMode}<div class="mi-select" aria-hidden="true">{@render check(20)}</div>{/if}
    </div>
    {#if layout === "card"}
      <p class="mi-title">{manga.title}</p>
      {#if subtitle}<p class="mi-sub">{subtitle}</p>{/if}
    {/if}
  {/if}
</div>

<style>
  .mi { min-width: 0; cursor: pointer; text-align: left; outline-offset: 2px; }
  .mi.select-mode { cursor: default; }

  /* Hover effects wait for scrolling to stop, so items passing under the pointer don't each animate. */

  /* Card and overlay */
  .mi-card, .mi-overlay { display: flex; flex-direction: column; }
  .mi-cover {
    position: relative; aspect-ratio: 2/3; overflow: hidden;
    border-radius: var(--radius-md); background: var(--bg-raised); border: 1px solid var(--border-dim);
    transition: transform 0.18s cubic-bezier(0.16,1,0.3,1), border-color var(--t-base), box-shadow 0.18s cubic-bezier(0.16,1,0.3,1);
  }
  .mi-cover :global(.mi-img) { width: 100%; height: 100%; object-fit: cover; display: block; transition: filter var(--t-base); }
  .contain :global(.mi-img) { object-fit: contain; }
  :global(.vg:not(.vg-scrolling)) .mi-card:not(.select-mode):hover .mi-cover { transform: translateY(-3px); border-color: var(--border-strong); box-shadow: 0 6px 20px rgba(0,0,0,0.35); }
  :global(.vg:not(.vg-scrolling)) .mi-card:not(.select-mode):hover > .mi-title { color: var(--text-primary); }
  :global(.vg:not(.vg-scrolling)) .mi-overlay:not(.select-mode):hover .mi-cover :global(.mi-img) { filter: brightness(1.08) saturate(1.05); }
  .mi-card.selected .mi-cover, .mi-overlay.selected .mi-cover { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mi-card.selected > .mi-title { color: var(--accent-fg); }

  /* Two lines tall even for a one-line title, so every row of cards is the same height. */
  .mi-card > .mi-title {
    margin: var(--sp-2) 0 0; font-size: var(--text-sm); color: var(--text-secondary); line-height: var(--leading-snug);
    display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; height: 2lh;
    transition: color var(--t-base);
  }
  .mi-card > .mi-sub { margin: 2px 0 0; }
  .mi-sub { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .mi-gradient { position: absolute; inset: 0; z-index: 1; background: linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.15) 50%, transparent 72%); pointer-events: none; }
  .mi-caption { position: absolute; bottom: 0; left: 0; right: 0; z-index: 2; padding: var(--sp-2); pointer-events: none; }
  .mi-caption .mi-title { margin: 0; font-size: var(--text-xs); font-weight: var(--weight-medium); color: rgba(255,255,255,0.92); line-height: var(--leading-snug); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-shadow: 0 1px 4px rgba(0,0,0,0.7); }
  .mi-caption .mi-sub { margin: 1px 0 0; font-size: 9px; color: rgba(255,255,255,0.45); }

  /* Badges */
  .mi-corner { position: absolute; top: 5px; z-index: 3; display: flex; flex-direction: column; gap: 4px; pointer-events: none; }
  .mi-start { left: 5px; align-items: flex-start; }
  .mi-end { right: 5px; align-items: flex-end; }
  .mi-badge { font-family: var(--font-ui); font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em; line-height: 1; padding: 3px 7px; border-radius: var(--radius-sm); white-space: nowrap; box-shadow: 0 1px 6px rgba(0,0,0,0.5); }
  .mi-badge-glass { background: rgba(0,0,0,0.62); color: rgba(255,255,255,0.9); border: 1px solid rgba(255,255,255,0.2); }
  .mi-badge-fresh { background: var(--color-success, #16a34a); color: #fff; border-color: transparent; }
  .mi-badge-saved { font-size: 9px; font-weight: 400; letter-spacing: var(--tracking-wide); padding: 1px 5px; box-shadow: none; background: var(--accent-muted); color: var(--accent-fg); border: 1px solid var(--accent-dim); }
  .mi-badge-type {
    display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; box-shadow: none;
    color: #fff; background: color-mix(in srgb, var(--bg-void) 80%, transparent); border: 1px solid color-mix(in srgb, #fff 12%, transparent);
  }
  .mi-hover { opacity: 0; transition: opacity 0.18s ease; }
  :global(.vg:not(.vg-scrolling)) .mi:not(.select-mode):hover .mi-hover, .mi:not(.select-mode):focus-visible .mi-hover { opacity: 1; }
  /* A row has room, so nothing waits for hover. */
  .mi-row .mi-hover { opacity: 1; }

  /* Select mode */
  .mi-select { position: absolute; inset: 0; z-index: 4; background: rgba(0,0,0,0.18); display: flex; align-items: flex-start; justify-content: flex-end; padding: 6px; pointer-events: none; }
  .mi-check { color: var(--text-faint); opacity: 0.7; transition: color var(--t-base), opacity var(--t-base); }
  .mi-check.checked { color: var(--accent-fg); opacity: 1; }
  .mi-check-empty { width: 20px; height: 20px; border-radius: 4px; border: 2px solid var(--text-faint); background: rgba(0,0,0,0.3); }

  /* Row */
  .mi-row {
    display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3); width: 100%;
    background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md);
    transition: border-color var(--t-fast), background var(--t-fast);
  }
  :global(.vg:not(.vg-scrolling)) .mi-row:not(.select-mode):hover { border-color: var(--border-strong); background: var(--bg-elevated); }
  .mi-row.selected { background: color-mix(in srgb, var(--accent) 8%, transparent); border-color: var(--accent-dim); }
  .mi-row.selected .mi-title { color: var(--accent-fg); }
  .mi-thumb { width: 36px; height: 54px; border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-overlay); flex-shrink: 0; border: 1px solid var(--border-dim); }
  .mi-thumb :global(.mi-img) { width: 100%; height: 100%; object-fit: cover; }
  .mi-info { flex: 1; display: flex; flex-direction: column; gap: 4px; overflow: hidden; min-width: 0; }
  .mi-row .mi-title { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color var(--t-base); }
  .mi-inline { display: flex; align-items: center; gap: 6px; }
  .mi-row-select { flex-shrink: 0; display: flex; align-items: center; }
</style>
