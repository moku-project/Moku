<script lang="ts">
  import { isInLibrary, setInLibrary } from "#lib/state/library.svelte.ts";
  import { untrack }             from "svelte";
  import { SvelteMap }           from "svelte/reactivity";
  import { tsunagu }             from "#lib/server-adapters/tsunagu/index.ts";
  import { settingsState }       from "#lib/state/settings.svelte.ts";
  import { seriesState }     from "#lib/state/series.svelte.ts";
  import { shouldHideNsfw } from "#lib/core/util.ts";
  import { dedupeMangaById } from "#lib/core/titles.ts";
  import BrowseCard              from "#lib/components/browse/BrowseCard.svelte";
  import VirtualGrid             from "#lib/components/shared/ui/VirtualGrid.svelte";
  import ContextMenu             from "#lib/components/shared/ui/ContextMenu.svelte";
  import { ArrowLeftIcon, BookmarkSimpleIcon, CircleNotchIcon } from "phosphor-svelte";
  import type { Manga, Source }  from "#lib/types/index.ts";
  import { toBrowseManga, toSource, coverFirst } from "#lib/components/browse/lib/searchFilter.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import {
    INITIAL_PAGES, MAX_SOURCES,
    parseTags, tagsLabel, matchesAllTags, runConcurrent,
  } from "#lib/components/browse/lib/searchFilter.ts";

  interface MenuItem {
    label:      string;
    icon?:      any;
    onClick:    () => void;
    danger?:    boolean;
    disabled?:  boolean;
    separator?: never;
    children?:  MenuEntry[];
  }
  interface MenuSeparator { separator: true }
  type MenuEntry = MenuItem | MenuSeparator;

  interface Props {
    genre:  string;
    onBack: () => void;
  }
  let { genre, onBack }: Props = $props();

  const tags       = $derived(parseTags(genre));
  const primaryTag = $derived(tags[0] ?? "");
  const label      = $derived(tagsLabel(tags));

  let libraryManga: Manga[]  = $state([]);
  let sourceManga:  Manga[]  = $state([]);
  let loadingInitial         = $state(true);
  let loadingMore            = $state(false);
  let ctx: { x: number; y: number; manga: Manga } | null = $state(null);

  const nextPageMap = new SvelteMap<string, number>();
  let sources: Source[]                  = $state([]);
  let abortCtrl: AbortController | null = null;
  // Separate, so Show more doesn't cancel sources still on their first pages.
  let moreCtrl:  AbortController | null = null;

  const filtered = $derived.by(() => {
    const libMatches = libraryManga.filter((m) => matchesAllTags(m, tags) && !shouldHideNsfw(m as any, settingsState.settings));
    const libIds     = new Set(libMatches.map((m) => m.id));
    return coverFirst(dedupeMangaById([...libMatches, ...sourceManga.filter((m) => !libIds.has(m.id) && !shouldHideNsfw(m as any, settingsState.settings))]));
  });

  const hasMoreNetwork = $derived(sources.some((s) => (nextPageMap.get(s.id) ?? -1) > 0));

  $effect(() => { const f = genre; if (f) untrack(() => load(f)); });

  async function load(filter: string) {
    abortCtrl?.abort();
    moreCtrl?.abort();
    loadingMore = false;
    const ctrl = new AbortController();
    abortCtrl  = ctrl;
    loadingInitial = true;
    sourceManga    = [];
    libraryManga   = [];
    nextPageMap.clear();

    const tagList = parseTags(filter);
    const pt      = tagList[0] ?? "";

    tsunagu.library().then((entries) => {
      if (ctrl.signal.aborted) return;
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

    tsunagu.installedExtensions().then(async (exts) => {
      if (ctrl.signal.aborted) return;
      const srcs = exts.filter((e) => e.installed).map(toSource).slice(0, MAX_SOURCES);
      sources    = srcs;
      for (const src of srcs) nextPageMap.set(src.id, -1);

      await runConcurrent(srcs, async (src) => {
        if (ctrl.signal.aborted) return;
        const pageItems: Manga[] = [];
        for (let page = 1; page <= INITIAL_PAGES; page++) {
          if (ctrl.signal.aborted) return;
          let result: Awaited<ReturnType<typeof tsunagu.search>> | null = null;
          try {
            result = await tsunagu.search(src.id, pt, page, undefined, ctrl.signal);
          } catch { break; }
          if (!result || ctrl.signal.aborted) break;
          const mapped = result.results.map((r) => toBrowseManga(r, src.id, undefined, src.contentType));
          pageItems.push(...mapped);
          if (!result.hasNextPage) { nextPageMap.set(src.id, -1); break; }
          else if (page === INITIAL_PAGES) nextPageMap.set(src.id, INITIAL_PAGES + 1);
        }
        if (!ctrl.signal.aborted && pageItems.length > 0) {
          sourceManga    = dedupeMangaById([...sourceManga, ...pageItems]);
          loadingInitial = false;
        }
      }, ctrl.signal);

      if (!ctrl.signal.aborted) loadingInitial = false;
    }).catch(() => { if (!ctrl.signal.aborted) loadingInitial = false; });
  }

  async function loadMore() {
    if (loadingMore) return;
    const srcs = sources.filter((s) => (nextPageMap.get(s.id) ?? -1) > 0);
    if (!srcs.length) return;
    loadingMore = true;
    const ctrl = new AbortController();
    moreCtrl   = ctrl;
    try {
      await runConcurrent(srcs, async (src) => {
        const page = nextPageMap.get(src.id)!;
        if (ctrl.signal.aborted) return;
        let result: Awaited<ReturnType<typeof tsunagu.search>> | null = null;
        try {
          result = await tsunagu.search(src.id, primaryTag, page, undefined, ctrl.signal);
        } catch { if (!ctrl.signal.aborted) nextPageMap.set(src.id, -1); return; }
        if (!result || ctrl.signal.aborted) return;
        const mapped = result.results.map((r) => toBrowseManga(r, src.id, undefined, src.contentType));
        const known  = new Set(sourceManga.map((m) => m.id));
        const fresh  = mapped.filter((m) => !known.has(m.id));
        // Stops a source that keeps returning the same page.
        nextPageMap.set(src.id, result.hasNextPage && fresh.length > 0 ? page + 1 : -1);
        if (fresh.length > 0) sourceManga = [...sourceManga, ...fresh];
      }, ctrl.signal);
    } finally {
      if (!ctrl.signal.aborted) loadingMore = false;
    }
  }

  function openCtx(e: MouseEvent, m: Manga) {
    e.preventDefault();
    ctx = { x: e.clientX, y: e.clientY, manga: m };
  }

  function buildCtxItems(m: Manga): MenuEntry[] {
    return [
      {
        label: isInLibrary(m) ? t("browse.common.inLibrary") : t("browse.common.addToLibrary"),
        icon: BookmarkSimpleIcon,
        disabled: isInLibrary(m),
        onClick: () => setInLibrary(m.id, true).catch(console.error),
      },
    ];
  }

  let innerWidth = $state(0);

  $effect(() => () => { abortCtrl?.abort(); moreCtrl?.abort(); });
</script>

<div class="root">
  <div class="header">
    <button class="back" onclick={onBack}>
      <ArrowLeftIcon size={13} weight="light" /><span>{t("common.back")}</span>
    </button>
    <span class="title">{label}</span>
    {#if !loadingInitial || filtered.length > 0}
      <span class="result-count">{t("browse.genre.resultCount", { shown: `${filtered.length}${hasMoreNetwork ? "+" : ""}` })}</span>
    {/if}
    {#if !loadingInitial && hasMoreNetwork}
      <span class="loading-hint">{t("browse.genre.moreLoading")}</span>
    {/if}
  </div>

  {#if loadingInitial && filtered.length === 0}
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
      items={filtered}
      key={(m) => m.id}
      minItemWidth={Math.min(140, Math.max(100, innerWidth * 0.13))}
      estimateHeight={(w) => w * 1.5 + 44}
    >
      {#snippet item(m, i, tabindex, width)}
        <BrowseCard manga={m} index={i} {tabindex} coverWidth={width} onclick={() => { seriesState.previewManga = m }} oncontextmenu={(e) => { e.stopPropagation(); openCtx(e, m); }} />
      {/snippet}
      {#snippet footer()}
        {#if hasMoreNetwork}
          <div class="show-more-cell">
            <button class="show-more-btn" onclick={loadMore} disabled={loadingMore}>
              {#if loadingMore}<CircleNotchIcon size={13} weight="light" class="anim-spin" /> {t("common.loading")}{:else}{t("browse.genre.showMore")}{/if}
            </button>
          </div>
        {/if}
      {/snippet}
    </VirtualGrid>
  {/if}
</div>

<svelte:window bind:innerWidth />

{#if ctx}
  <ContextMenu x={ctx.x} y={ctx.y} items={buildCtxItems(ctx.manga)} onClose={() => ctx = null} />
{/if}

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