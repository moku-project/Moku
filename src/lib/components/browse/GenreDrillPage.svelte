<script lang="ts">
  import { untrack }            from "svelte";
  import { settingsState }      from "#lib/state/settings.svelte.ts";
  import { seriesState }        from "#lib/state/series.svelte.ts";
  import { extensionsState }    from "#lib/state/extensions.svelte.ts";
  import { browseGenre, browseScroll } from "#lib/state/browse.svelte.ts";
  import ResultsGrid            from "#lib/components/browse/ResultsGrid.svelte";
  import { ArrowLeftIcon }      from "phosphor-svelte";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { parseTags, tagsLabel, toSource, typeOf } from "#lib/core/browse.ts";

  interface Props {
    genre:  string;
    onBack: () => void;
  }
  let { genre, onBack }: Props = $props();

  const G = browseGenre;
  const tags        = $derived(parseTags(genre));
  const label       = $derived(tagsLabel(tags));
  const contentType = $derived(typeOf(settingsState.settings.contentTypeFilter));
  const sources     = $derived(extensionsState.installed.map(toSource).filter((s) => !contentType || s.contentType === contentType));

  extensionsState.load();

  // Before render, so a newly opened genre never draws the last one's results first.
  $effect.pre(() => {
    const filter = { tags, mode: "AND" as const, statuses: [], contentType };
    const srcs = sources;
    untrack(() => G.run(filter, srcs));
  });
</script>

<div class="root">
  <div class="header">
    <button class="back" onclick={onBack}>
      <ArrowLeftIcon size={13} weight="light" /><span>{t("common.back")}</span>
    </button>
    <span class="title">{label}</span>
    {#if G.shown.length > 0}
      <span class="result-count">{t("browse.genre.resultCount", { shown: `${G.shown.length}${G.hasMore ? "+" : ""}` })}</span>
    {/if}
  </div>

  <ResultsGrid
    items={G.shown}
    loading={G.loading || extensionsState.loading}
    onEndReached={() => G.more()}
    failed={G.failed}
    onRetry={() => G.retryMore()}
    initialAnchor={browseScroll.genre}
    onAnchorChange={(a) => browseScroll.genre = a}
    onPreview={(m) => { seriesState.previewManga = m }}
  >
    {#snippet empty()}<div class="empty">{t("browse.genre.empty", { label })}</div>{/snippet}
  </ResultsGrid>
</div>

<style>
  .root { display: flex; flex-direction: column; height: 100%; overflow: hidden; animation: screenIn 0.24s var(--ease-out) backwards; }
  .header { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-4) var(--sp-6); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .back { display: flex; align-items: center; gap: var(--sp-2); color: var(--text-muted); font-size: var(--text-xs); font-family: var(--font-ui); letter-spacing: var(--tracking-wide); text-transform: uppercase; background: none; border: none; cursor: pointer; padding: 0; transition: color var(--t-base); flex-shrink: 0; }
  .back:hover { color: var(--text-secondary); }
  .title { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-secondary); letter-spacing: var(--tracking-tight); }
  .result-count { margin-left: auto; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .empty { display: flex; align-items: center; justify-content: center; flex: 1; color: var(--text-faint); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); }
</style>
