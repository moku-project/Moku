<script lang="ts">
  import { cardScale } from "#lib/core/ui/cardSize.ts";
  import { untrack }             from "svelte";
  import { tsunagu }             from "#lib/server-adapters/tsunagu/index.ts";
  import { settingsState }       from "#lib/state/settings.svelte.ts";
  import { seriesState }     from "#lib/state/series.svelte.ts";
  import { shouldHideNsfw } from "#lib/core/contentFilter.ts";
  import { dedupeMangaById } from "#lib/core/titles.ts";
  import BrowseCard              from "#lib/components/browse/BrowseCard.svelte";
  import VirtualGrid             from "#lib/components/shared/ui/VirtualGrid.svelte";
  import { ArrowLeftIcon, CircleNotchIcon } from "phosphor-svelte";
  import type { Manga, Source }  from "#lib/types/index.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { INITIAL_PAGES, MAX_SOURCES, parseTags, tagsLabel, matchesAllTags, toBrowseManga, toSource, coverFirst } from "#lib/components/browse/lib/searchFilter.ts";
  import { SourcePager, type PagerState } from "#lib/core/paging/sourcePager.ts";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";

  interface Props {
    genre:  string;
    onBack: () => void;
  }
  let { genre, onBack }: Props = $props();

  const tags       = $derived(parseTags(genre));
  const primaryTag = $derived(tags[0] ?? "");
  const label      = $derived(tagsLabel(tags));

  let libraryManga: Manga[] = $state([]);
  let sourceManga:  Manga[] = $state([]);
  let sources: Source[] | null = $state(null);
  let paging: PagerState = $state({ loading: false, loadingMore: false, hasMore: false });

  const pager = new SourcePager<Source, Manga>({
    fetch: async (src, page, signal) => {
      const r = await tsunagu.search(src.id, primaryTag, page, undefined, signal);
      return { items: r.results.map((x) => toBrowseManga(x, src.id, undefined, src.contentType)), hasNextPage: r.hasNextPage };
    },
    key: (m) => m.id,
    onItems: (items) => { sourceManga = [...sourceManga, ...items]; },
    onChange: (s) => { paging = s; },
    firstPages: INITIAL_PAGES,
  });

  const loading = $derived(sources === null || paging.loading);

  const filtered = $derived.by(() => {
    const libMatches = libraryManga.filter((m) => matchesAllTags(m, tags) && !shouldHideNsfw(m, settingsState.settings));
    const libIds     = new Set(libMatches.map((m) => m.id));
    return coverFirst(dedupeMangaById([...libMatches, ...sourceManga.filter((m) => !libIds.has(m.id) && !shouldHideNsfw(m, settingsState.settings))]));
  });

  tsunagu.library().then((entries) => {
    libraryManga = entries.map((e) => ({
      id:            e.id,
      title:         e.title,
      thumbnailUrl:  e.thumbnailUrl ?? "",
      inLibrary:     true,
      unreadCount:   e.unreadCount,
      downloadCount: e.downloadCount,
      genre:         e.genres,
      status:        e.status,
      source:        e.source ? { id: e.source.id, name: e.source.name, displayName: e.source.displayName, isNsfw: e.source.isNsfw } : null,
    }));
  }).catch(() => {});

  extensionsState.load().then(() => {
    sources = extensionsState.installed.filter((e) => e.installed).map(toSource).slice(0, MAX_SOURCES);
  });

  $effect(() => {
    void genre;
    const srcs = sources;
    if (srcs) untrack(() => { sourceManga = []; pager.start(srcs); });
  });

  $effect(() => () => pager.cancel());

  let innerWidth = $state(0);
</script>

<div class="root">
  <div class="header">
    <button class="back" onclick={onBack}>
      <ArrowLeftIcon size={13} weight="light" /><span>{t("common.back")}</span>
    </button>
    <span class="title">{label}</span>
    {#if !loading || filtered.length > 0}
      <span class="result-count">{t("browse.genre.resultCount", { shown: `${filtered.length}${paging.hasMore ? "+" : ""}` })}</span>
    {/if}
    {#if !loading && paging.hasMore}
      <span class="loading-hint">{t("browse.genre.moreLoading")}</span>
    {/if}
  </div>

  {#if loading && filtered.length === 0}
    <div class="grid">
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
      minItemWidth={Math.min(140, Math.max(100, innerWidth * 0.13)) * cardScale(settingsState.settings.libraryCardSize)}
      estimateHeight={(w) => w * 1.5 + 44}
    >
      {#snippet item(m, i, tabindex, width)}
        <BrowseCard manga={m} index={i} {tabindex} coverWidth={width} onclick={() => { seriesState.previewManga = m }} />
      {/snippet}
      {#snippet footer()}
        {#if paging.hasMore}
          <div class="show-more-cell">
            <button class="show-more-btn" onclick={() => pager.more()} disabled={paging.loadingMore}>
              {#if paging.loadingMore}<CircleNotchIcon size={13} weight="light" class="anim-spin" /> {t("common.loading")}{:else}{t("browse.genre.showMore")}{/if}
            </button>
          </div>
        {/if}
      {/snippet}
    </VirtualGrid>
  {/if}
</div>

<svelte:window bind:innerWidth />


<style>
  .root { display: flex; flex-direction: column; height: 100%; overflow: hidden; animation: screenIn 0.24s cubic-bezier(0.16, 1, 0.3, 1) both; }
  .header { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-4) var(--sp-6); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .back { display: flex; align-items: center; gap: var(--sp-2); color: var(--text-muted); font-size: var(--text-xs); font-family: var(--font-ui); letter-spacing: var(--tracking-wide); text-transform: uppercase; background: none; border: none; cursor: pointer; padding: 0; transition: color var(--t-base); flex-shrink: 0; }
  .back:hover { color: var(--text-secondary); }
  .title { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-secondary); letter-spacing: var(--tracking-tight); }
  .result-count, .loading-hint { margin-left: auto; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(clamp(100px,13vw,140px),1fr)); gap: var(--sp-4); padding: var(--sp-5) var(--sp-6) var(--sp-6); overflow-y: auto; flex: 1; align-content: start; contain: layout style; }
  .card-skeleton { padding: 0; }
  .cover-skeleton { aspect-ratio: 2/3; border-radius: var(--radius-md); }
  .title-skeleton { height: 11px; margin-top: var(--sp-2); width: 75%; }
  .skeleton { position: relative; overflow: hidden; border-radius: var(--radius-sm); background: var(--bg-raised); }
  .skeleton::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, var(--bg-overlay, color-mix(in srgb, var(--bg-raised) 80%, var(--text-primary) 6%)), transparent); transform: translateX(-100%); animation: gpu-shimmer 1.6s ease-in-out infinite; }
  .empty { display: flex; align-items: center; justify-content: center; flex: 1; color: var(--text-faint); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); }
  .root :global(.genreGrid) { flex: 1; padding: var(--sp-5) var(--sp-6) var(--sp-6); --vg-gap: var(--sp-4); }
  .show-more-cell { display: flex; justify-content: center; padding: var(--sp-4) 0 var(--sp-2); }
  .show-more-btn { display: flex; align-items: center; gap: var(--sp-2); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 7px 20px; border-radius: var(--radius-md); background: var(--bg-raised); color: var(--text-muted); border: 1px solid var(--border-dim); cursor: pointer; transition: color var(--t-base), border-color var(--t-base); }
  .show-more-btn:hover:not(:disabled) { color: var(--text-secondary); border-color: var(--border-strong); }
  .show-more-btn:disabled { opacity: 0.5; cursor: default; }
</style>