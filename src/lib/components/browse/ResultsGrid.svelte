<script lang="ts">
  import type { Snippet } from "svelte";
  import { cardScale } from "#lib/core/ui/cardSize.ts";
  import { settingsState } from "#lib/state/settings.svelte.ts";
  import type { GridAnchor } from "#lib/core/grid/layout.ts";
  import BrowseCard from "#lib/components/browse/BrowseCard.svelte";
  import VirtualGrid from "#lib/components/shared/ui/VirtualGrid.svelte";
  import type { Manga } from "#lib/types/index.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  // Every browse and search view lists its results here, so they look and scroll the same.
  interface Props {
    items:           Manga[];
    loading:         boolean;
    onEndReached?:   () => void;
    // The last page failed, so scrolling stops asking until it's retried.
    failed?:         boolean;
    onRetry?:        () => void;
    initialAnchor?:  GridAnchor;
    onAnchorChange?: (a: GridAnchor) => void;
    subtitle?:       (m: Manga) => string | null | undefined;
    onPreview:       (m: Manga) => void;
    empty?:          Snippet;
  }
  let {
    items, loading, onEndReached, failed = false, onRetry, initialAnchor, onAnchorChange,
    subtitle = (m) => m.sourceName ?? m.source?.displayName, onPreview, empty,
  }: Props = $props();

  let innerWidth = $state(0);
  const minCardWidth = $derived(Math.min(130, Math.max(90, innerWidth * 0.11)) * cardScale(settingsState.settings.libraryCardSize));
</script>

<svelte:window bind:innerWidth />

{#snippet skeletonCard()}<div class="skeleton cover"></div>{/snippet}

{#if items.length > 0}
  <VirtualGrid
    class="browseResults"
    label={t("browse.resultsLabel")}
    {items}
    key={(m) => m.id}
    minItemWidth={minCardWidth}
    estimateHeight={(w) => w * 1.5}
    onEndReached={failed ? undefined : onEndReached}
    {loading}
    {initialAnchor}
    {onAnchorChange}
  >
    {#snippet item(m, _i, tabindex, width, onScreen)}
      <BrowseCard manga={m} {tabindex} overlay coverWidth={width} {onScreen} subtitle={subtitle(m)} onclick={() => onPreview(m)} />
    {/snippet}
    {#snippet footer(cols)}
      {#if loading}
        <div class="row" style:grid-template-columns="repeat({cols}, minmax(0, 1fr))">
          {#each Array(cols) as _, i (i)}{@render skeletonCard()}{/each}
        </div>
      {:else if failed}
        <div class="failed">
          <span>{t("browse.common.moreFailed")}</span>
          <button class="retry" onclick={onRetry}>{t("common.retry")}</button>
        </div>
      {/if}
    {/snippet}
  </VirtualGrid>
{:else if loading}
  <div class="placeholder" style:--card-min="{minCardWidth}px">
    {#each Array(24) as _, i (i)}{@render skeletonCard()}{/each}
  </div>
{:else}
  {@render empty?.()}
{/if}

<style>
  :global(.browseResults) { flex: 1; padding: var(--sp-2) var(--sp-4) var(--sp-6); --vg-gap: var(--sp-2); }
  .placeholder {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--card-min), 1fr)); gap: var(--sp-2);
    padding: var(--sp-2) var(--sp-4) var(--sp-6); overflow: hidden; flex: 1; align-content: start;
  }
  .row { display: grid; gap: var(--sp-2); margin-top: var(--sp-2); }
  .skeleton { position: relative; overflow: hidden; background: var(--bg-raised); }
  .skeleton::after {
    content: ""; position: absolute; inset: 0; transform: translateX(-100%); animation: gpu-shimmer 1.6s ease-in-out infinite;
    background: linear-gradient(90deg, transparent, var(--bg-overlay, color-mix(in srgb, var(--bg-raised) 80%, var(--text-primary) 6%)), transparent);
  }
  .cover { aspect-ratio: 2 / 3; width: 100%; border-radius: var(--radius-md); }
  .failed {
    display: flex; align-items: center; justify-content: center; gap: var(--sp-3); padding: var(--sp-4) 0 var(--sp-2);
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide);
  }
  .retry {
    font: inherit; color: var(--accent-fg); background: none; border: none; padding: 0; cursor: pointer;
    transition: opacity var(--t-base);
  }
  .retry:hover { opacity: 0.75; }
</style>
