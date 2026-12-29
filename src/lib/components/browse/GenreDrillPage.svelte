<script lang="ts">
  import { cardScale } from "#lib/core/ui/cardSize.ts";
  import { untrack }             from "svelte";
  import { tsunagu }             from "#lib/server-adapters/tsunagu/index.ts";
  import { settingsState }       from "#lib/state/settings.svelte.ts";
  import { seriesState }     from "#lib/state/series.svelte.ts";
  import { errorToast }          from "#lib/state/notifications.svelte.ts";
  import { shouldHideNsfw, shouldHideSource } from "#lib/core/contentFilter.ts";
  import { dedupeMangaById } from "#lib/core/titles.ts";
  import BrowseCard              from "#lib/components/browse/BrowseCard.svelte";
  import VirtualGrid             from "#lib/components/shared/ui/VirtualGrid.svelte";
  import { ArrowLeftIcon, CircleNotchIcon } from "phosphor-svelte";
  import type { Manga, Source }  from "#lib/types/index.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { INITIAL_PAGES, MAX_SOURCES, parseTags, tagsLabel, matchesAllTags, toSource, coverFirst, genreSourceSearch, storedToManga, typeOf } from "#lib/components/browse/lib/searchFilter.ts";
  import { SourcePager, type PagerState } from "#lib/core/paging/sourcePager.ts";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";

  interface Props {
    genre:  string;
    onBack: () => void;
  }
  let { genre, onBack }: Props = $props();

  const STORED_PAGE = 100;

  const tags  = $derived(parseTags(genre));
  const contentType = $derived(typeOf(settingsState.settings.contentTypeFilter));
  const label = $derived(tagsLabel(tags));

  let storedManga: Manga[] = $state([]);
  let storedHasMore        = $state(false);
  let storedLoading        = $state(true);
  let storedOffset         = 0;
  let storedRun            = 0;
  let sourceManga:  Manga[] = $state([]);
  let installed = $state<Source[] | null>(null);
  const sources = $derived(installed && installed.filter((s) => !contentType || s.contentType === contentType).slice(0, MAX_SOURCES));
  let paging: PagerState = $state({ loading: false, loadingMore: false, hasMore: false });

  async function loadStored(offset: number) {
    const run = storedRun, want = tags, type = contentType;
    storedLoading = true;
    try {
      const page = await tsunagu.titlesByGenre({ genres: want, matchAll: true, statuses: [], contentType: type }, offset, STORED_PAGE);
      if (run !== storedRun) return;
      const items = page.items.map(storedToManga);
      storedManga = offset === 0 ? items : [...storedManga, ...items];
      storedOffset = offset + page.items.length;
      storedHasMore = page.hasMore;
    } catch (e) {
      if (run === storedRun) { storedHasMore = false; errorToast(t("browse.tag.storedFailed"), e); }
    } finally {
      if (run === storedRun) storedLoading = false;
    }
  }

  const searchSource = genreSourceSearch();
  const pager = new SourcePager<Source, Manga>({
    fetch: (src, page, signal) => searchSource(src, tags, page, signal),
    key: (m) => m.id,
    onItems: (items) => { sourceManga = [...sourceManga, ...items]; },
    onChange: (s) => { paging = s; },
    firstPages: INITIAL_PAGES,
  });

  const loading = $derived((storedLoading && storedManga.length === 0) || sources === null || paging.loading);
  const hasMore = $derived(storedHasMore || paging.hasMore);

  const filtered = $derived.by(() => {
    const hidden = (m: Manga) => shouldHideNsfw(m, settingsState.settings);
    // The source filtered by these genres, so a title listing none is trusted.
    const fromSources = sourceManga.filter((m) => !hidden(m) && ((m.genre ?? []).length === 0 || matchesAllTags(m, tags)));
    return coverFirst(dedupeMangaById([...storedManga.filter((m) => !hidden(m)), ...fromSources]));
  });

  function showMore() {
    if (storedHasMore && !storedLoading) void loadStored(storedOffset);
    void pager.more();
  }

  extensionsState.load().then(() => {
    installed = extensionsState.installed.filter((e) => e.installed).map(toSource)
      .filter((s) => !shouldHideSource(s, settingsState.settings));
  });

  $effect(() => {
    void genre; void contentType;
    untrack(() => {
      storedRun++;
      storedManga = [];
      storedHasMore = false;
      void loadStored(0);
    });
  });

  $effect(() => {
    void genre;
    const srcs = sources;
    if (srcs) untrack(() => { sourceManga = []; pager.start(srcs); });
  });

  $effect(() => () => pager.cancel());

  let innerWidth = $state(0);
  const minCardWidth = $derived(Math.min(140, Math.max(100, innerWidth * 0.13)) * cardScale(settingsState.settings.libraryCardSize));
</script>

<div class="root">
  <div class="header">
    <button class="back" onclick={onBack}>
      <ArrowLeftIcon size={13} weight="light" /><span>{t("common.back")}</span>
    </button>
    <span class="title">{label}</span>
    {#if !loading || filtered.length > 0}
      <span class="result-count">{t("browse.genre.resultCount", { shown: `${filtered.length}${hasMore ? "+" : ""}` })}</span>
    {/if}
    {#if !loading && hasMore}
      <span class="loading-hint">{t("browse.genre.moreLoading")}</span>
    {/if}
  </div>

  {#if loading && filtered.length === 0}
    <div class="grid" style:--card-min="{minCardWidth}px">
      {#each Array(50) as _}
        <div class="card-skeleton">
          <div class="cover-skeleton skeleton"></div>
          <div class="title-skeleton skeleton"></div>
        </div>
      {/each}
    </div>
  {:else if filtered.length === 0}
    <div class="empty">{t("browse.genre.empty", { label })}</div>
  {:else}
    <VirtualGrid
      class="genreGrid"
      label={t('browse.resultsLabel')}
      items={filtered}
      key={(m) => m.id}
      minItemWidth={minCardWidth}
      estimateHeight={(w) => w * 1.5 + 44}
    >
      {#snippet item(m, _i, tabindex, width, onScreen)}
        <BrowseCard manga={m} {tabindex} coverWidth={width} {onScreen} onclick={() => { seriesState.previewManga = m }} />
      {/snippet}
      {#snippet footer()}
        {#if hasMore}
          <div class="show-more-cell">
            <button class="show-more-btn" onclick={showMore} disabled={paging.loadingMore || storedLoading}>
              {#if paging.loadingMore || storedLoading}<CircleNotchIcon size={13} weight="light" class="anim-spin" /> {t("common.loading")}{:else}{t("browse.genre.showMore")}{/if}
            </button>
          </div>
        {/if}
      {/snippet}
    </VirtualGrid>
  {/if}
</div>

<svelte:window bind:innerWidth />


<style>
  .root { display: flex; flex-direction: column; height: 100%; overflow: hidden; animation: screenIn 0.24s var(--ease-out) backwards; }
  .header { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-4) var(--sp-6); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .back { display: flex; align-items: center; gap: var(--sp-2); color: var(--text-muted); font-size: var(--text-xs); font-family: var(--font-ui); letter-spacing: var(--tracking-wide); text-transform: uppercase; background: none; border: none; cursor: pointer; padding: 0; transition: color var(--t-base); flex-shrink: 0; }
  .back:hover { color: var(--text-secondary); }
  .title { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-secondary); letter-spacing: var(--tracking-tight); }
  .result-count, .loading-hint { margin-left: auto; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--card-min), 1fr)); gap: var(--sp-4); padding: var(--sp-5) var(--sp-6) var(--sp-6); overflow-y: auto; scrollbar-gutter: stable; flex: 1; align-content: start; contain: layout style; }
  .cover-skeleton { aspect-ratio: 2/3; border-radius: var(--radius-md); }
  .card-skeleton { display: flex; flex-direction: column; gap: var(--sp-2); font-size: var(--text-sm); line-height: var(--leading-tight); }
  .title-skeleton { height: 11px; width: 75%; margin-bottom: calc(2lh - 11px); }
  .skeleton { position: relative; overflow: hidden; border-radius: var(--radius-sm); background: var(--bg-raised); }
  .skeleton::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, var(--bg-overlay, color-mix(in srgb, var(--bg-raised) 80%, var(--text-primary) 6%)), transparent); transform: translateX(-100%); animation: gpu-shimmer 1.6s ease-in-out infinite; }
  .empty { display: flex; align-items: center; justify-content: center; flex: 1; color: var(--text-faint); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); }
  .root :global(.genreGrid) { flex: 1; padding: var(--sp-5) var(--sp-6) var(--sp-6); --vg-gap: var(--sp-4); }
  .show-more-cell { display: flex; justify-content: center; padding: var(--sp-4) 0 var(--sp-2); }
  .show-more-btn { display: flex; align-items: center; gap: var(--sp-2); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 7px 20px; border-radius: var(--radius-md); background: var(--bg-raised); color: var(--text-muted); border: 2px solid var(--edge-dim); cursor: pointer; transition: color var(--t-base), border-color var(--t-base); }
  .show-more-btn:hover:not(:disabled) { color: var(--text-secondary); border-color: var(--edge-strong); }
  .show-more-btn:disabled { opacity: 0.5; cursor: default; }
</style>