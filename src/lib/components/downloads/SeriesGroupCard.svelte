<script lang="ts">
  import type { Snippet } from "svelte";
  import { CaretRight, CaretDown } from "phosphor-svelte";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import type { ContentType } from "#lib/server-adapters/types.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    title:         string;
    thumbnailUrl:  string;
    contentType:   ContentType | undefined;
    count:         number;
    active?:       boolean;
    oncontextmenu?: (e: MouseEvent) => void;
    info?:         Snippet;
    actions?:      Snippet;
    children:      Snippet;
  }
  const { title, thumbnailUrl, contentType, count, active = false, oncontextmenu, info, actions, children }: Props = $props();

  let open = $state(false);
</script>

<div class="series-card-wrap">
  <div class="series-card" class:is-downloading={active} role="group" aria-label={title} {oncontextmenu}>
    <button
      class="expand-btn"
      class:expanded={open}
      onclick={(e) => { e.stopPropagation(); open = !open; }}
      title={open ? t("downloads.collapseChapters") : t("downloads.expandChapters")}
    >
      {#if open}<CaretDown size={12} weight="bold" />{:else}<CaretRight size={12} weight="bold" />{/if}
    </button>

    {#if thumbnailUrl}
      <div class="thumb"><Thumbnail src={thumbnailUrl} alt={title} class="thumb-img" width={40} {contentType} /></div>
    {/if}

    <div class="series-info">
      <div class="series-title-row">
        <span class="series-title">{title}</span>
        <span class="series-count-badge">{t("downloads.chapterCount", { count })}</span>
      </div>
      {@render info?.()}
    </div>

    {@render actions?.()}
  </div>

  {#if open}
    <div class="sub-item-list">{@render children()}</div>
  {/if}
</div>

<style>
  .series-card-wrap { display: flex; flex-direction: column; gap: 2px; }
  .series-card {
    display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3);
    background: var(--bg-raised); border: 2px solid var(--edge-dim); border-radius: var(--radius-md);
    transition: border-color var(--t-fast), background var(--t-fast);
  }
  .series-card:hover { border-color: var(--edge-strong); background: var(--bg-elevated); }
  .series-card.is-downloading { border-color: var(--edge-accent-dim); background: color-mix(in srgb, var(--accent) 5%, var(--bg-raised)); }

  .expand-btn {
    display: flex; align-items: center; justify-content: center;
    width: 22px; height: 22px; border-radius: var(--radius-sm);
    border: none; background: none; color: var(--text-faint);
    cursor: pointer; flex-shrink: 0;
    transition: color var(--t-fast), background var(--t-fast);
  }
  .expand-btn:hover { color: var(--text-primary); background: var(--bg-overlay); }
  .expand-btn.expanded { color: var(--accent-fg); }

  .thumb { width: 36px; height: 54px; border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-overlay); flex-shrink: 0; border: 2px solid var(--edge-dim); }
  :where(.thumb) :global(.thumb-img) { width: 100%; height: 100%; object-fit: cover; }

  .series-info { flex: 1; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .series-title-row { display: flex; align-items: center; gap: var(--sp-2); min-width: 0; }
  .series-title { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .series-count-badge { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); opacity: 0.7; flex-shrink: 0; white-space: nowrap; }

  .sub-item-list {
    margin-left: 28px; margin-top: 2px;
    padding-left: var(--sp-3); border-left: 2px solid var(--border-dim);
    display: flex; flex-direction: column; gap: var(--sp-2);
  }
</style>
