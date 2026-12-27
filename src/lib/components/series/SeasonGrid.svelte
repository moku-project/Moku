<script lang="ts">
  import { goto } from '$app/navigation'
  import { ArrowsClockwise } from 'phosphor-svelte'
  import BrowseCard from '#lib/components/browse/BrowseCard.svelte'
  import { cardWidth } from '#lib/core/ui/cardSize.ts'
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import { seriesHref } from '#lib/state/series.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import type { Manga } from '#lib/types/index.ts'

  interface Props { seasons: Manga[]; refreshing: boolean; onRefresh: () => void }
  let { seasons, refreshing, onRefresh }: Props = $props()

  const width = $derived(cardWidth(settingsState.settings.libraryCardSize))
</script>

<div class="bar">
  <span class="count">{t('series.seasons.count', { count: seasons.length })}</span>
  <button class="icon-btn" onclick={onRefresh} disabled={refreshing} title={t('series.seasons.refresh')}>
    <ArrowsClockwise size={14} weight="light" class={refreshing ? 'anim-spin' : ''} />
  </button>
</div>
<div class="scroll">
  <div class="grid" style:--card-min="{width}px">
    {#each seasons as season, i (season.id)}
      <BrowseCard manga={season} index={i} tabindex={0} coverWidth={width} onclick={() => goto(seriesHref(season))} />
    {/each}
  </div>
</div>

<style>
  .bar { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); padding: var(--sp-2) var(--sp-4); border-bottom: 1px solid var(--border-dim); }
  .count { font-size: var(--text-sm); color: var(--text-muted); }
  .icon-btn {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border-radius: var(--radius-md);
    border: 1px solid var(--border-dim); color: var(--text-muted);
    background: none; cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .icon-btn:hover:not(:disabled) { color: var(--text-secondary); border-color: var(--border-strong); background: var(--bg-raised); }
  .icon-btn:disabled { opacity: 0.3; cursor: default; }
  .scroll { flex: 1; overflow-y: auto; padding: var(--sp-4); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--card-min), 1fr)); gap: var(--sp-4); }
</style>
