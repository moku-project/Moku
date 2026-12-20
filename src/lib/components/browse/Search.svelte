<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { page }               from "$app/state";
  import { goto }               from "$app/navigation";
  import { tsunagu }            from "#lib/server-adapters/tsunagu/index.ts";
  import { settingsState }      from "#lib/state/settings.svelte.ts";
  import { seriesState }    from "#lib/state/series.svelte.ts";
  import { toCachedManga, toBrowseManga, toSource, type CachedManga, coverFirst } from "#lib/components/browse/lib/searchFilter.ts";
  import { SourcePager, type PagerState } from "#lib/core/paging/sourcePager.ts";
  import { shouldHideNsfw } from "#lib/core/contentFilter.ts";
  import type { Manga, Source } from "#lib/types/index.ts";
  import { canonicalLang, LANG_ALL } from "#lib/core/lang.ts";
  import { normalizeTitle }     from "#lib/core/titles.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  import KeywordTab from "#lib/components/browse/KeywordTab.svelte";
  import TagTab     from "#lib/components/browse/TagTab.svelte";
  import SourceTab  from "#lib/components/browse/SourceTab.svelte";

  interface Props {
    initialTab?:          "keyword" | "tag" | "source";
    preselectedSourceId?: string;
  }
  let { initialTab, preselectedSourceId }: Props = $props();

  const anims = $derived(settingsState.settings.qolAnimations ?? true);

  type SearchTab = "keyword" | "tag" | "source";

  const urlTab   = $derived((page.url.searchParams.get("tab") as SearchTab | null) ?? initialTab ?? "keyword");
  const urlQuery = $derived(page.url.searchParams.get("q") ?? "");

  function setTab(next: SearchTab) {
    const u = new URL(page.url.href);
    u.searchParams.set("tab", next);
    goto(u.toString(), { replace: true, reset: false });
  }

  function setQuery(next: string) {
    const u = new URL(page.url.href);
    if (next) u.searchParams.set("q", next);
    else u.searchParams.delete("q");
    goto(u.toString(), { replace: true, reset: false });
  }

  let pendingPrefill = $state("");

  let tabsEl       = $state<HTMLDivElement | undefined>(undefined);
  let tabIndicator = $state({ left: 0, width: 0 });

  function updateIndicator() {
    if (!tabsEl) return;
    const active = tabsEl.querySelector<HTMLElement>(".tab.tabActive");
    if (!active) return;
    tabIndicator = { left: active.offsetLeft, width: active.offsetWidth };
  }

  $effect(() => { urlTab; if (anims) requestAnimationFrame(() => requestAnimationFrame(updateIndicator)); });

  const SEARCH_PAGES        = 3;
  const POPULAR_CACHE_PAGES = 3;

  let allSourcesRaw:  Source[] = $state([]);
  let localSource:   Source | null = $state(null);
  let loadingSources             = $state(false);

  const contentTypeFilter = $derived(settingsState.settings.contentTypeFilter ?? "all");
  const allSources = $derived(
    contentTypeFilter === "all"
      ? allSourcesRaw
      : allSourcesRaw.filter((s) => s.contentType === contentTypeFilter)
  );

  const preferredLang    = $derived(canonicalLang(settingsState.settings.preferredExtensionLang ?? LANG_ALL));
  const availableLangs   = $derived(Array.from(new Set<string>(allSources.map((s) => s.lang))).sort());
  const hasMultipleLangs = $derived(availableLangs.length > 1);

  let sourcesAbort: AbortController | null = null;

  $effect(() => {
    sourcesAbort?.abort();
    const ctrl = new AbortController();
    sourcesAbort = ctrl;
    loadingSources = true;
    tsunagu.installedExtensions()
      .then((exts) => {
        if (ctrl.signal.aborted) return;
        localSource = {
          id:             "__local__",
          name:           "Local source",
          lang:           "local",
          displayName:    t("browse.search.localSource"),
          iconUrl:        "",
          isNsfw:         false,
          isConfigurable: false,
          supportsLatest: false,
          contentType:    "MANGA",
        };
        allSourcesRaw = exts.map(toSource);
      })
      .catch(console.error)
      .finally(() => { if (!ctrl.signal.aborted) loadingSources = false; });
    return () => { ctrl.abort(); };
  });

  const POPULAR_CEILING = 3000;
  const idle: PagerState = { loading: false, loadingMore: false, hasMore: false };

  async function popularPage(src: Source, page: number, signal: AbortSignal) {
    const r = await tsunagu.popularManga(src.id, page, signal);
    return { items: r.results.map((x) => toBrowseManga(x, src.id, undefined, src.contentType)), hasNextPage: r.hasNextPage };
  }

  let popular_raw: Manga[] = $state([]);
  let popular_paging: PagerState = $state(idle);
  let popular_seenIds    = new Set<string>();
  let popular_seenTitles = new Set<string>();

  const popular_results   = $derived(coverFirst(popular_raw));
  const popular_loading   = $derived(popular_paging.loading || popular_paging.loadingMore);
  const popular_exhausted = $derived(!popular_paging.hasMore || popular_raw.length >= POPULAR_CEILING);

  function popular_push(incoming: Manga[]) {
    if (popular_raw.length >= POPULAR_CEILING) return;
    const toAdd: Manga[] = [];
    for (const m of incoming) {
      if (shouldHideNsfw(m, settingsState.settings)) continue;
      if (popular_seenIds.has(m.id)) continue;
      const key = normalizeTitle(m.title);
      if (key && popular_seenTitles.has(key)) continue;
      popular_seenIds.add(m.id);
      if (key) popular_seenTitles.add(key);
      toAdd.push(m);
    }
    if (toAdd.length) popular_raw = [...popular_raw, ...toAdd];
  }

  const popular_pager = new SourcePager<Source, Manga>({
    fetch: popularPage,
    key: (m) => m.id,
    onItems: popular_push,
    onChange: (s) => { popular_paging = s; },
    firstPages: SEARCH_PAGES,
    morePages:  SEARCH_PAGES,
  });

  function popularStart(sources: Source[]) {
    if (popular_raw.length > 0) return;
    popular_seenIds.clear();
    popular_seenTitles.clear();
    popular_pager.start(sources);
  }

  function popularLoadMore() {
    if (!popular_exhausted) popular_pager.more();
  }

  const sourceCache    = new Map<string, CachedManga>();
  let sourceCacheReady = $state(false);
  let sourceCachePaging: PagerState = $state(idle);
  let sourceCacheRun   = 0;

  const sourceCachePager = new SourcePager<Source, Manga>({
    fetch: popularPage,
    key: (m) => m.id,
    onItems: (items, src) => { for (const m of items) if (!sourceCache.has(m.id)) sourceCache.set(m.id, toCachedManga(m as any, src.id)); },
    onChange: (s) => { sourceCachePaging = s; },
    firstPages: POPULAR_CACHE_PAGES,
  });

  function startSourceCacheBuild() {
    if (sourceCachePaging.loading || sourceCacheReady) return;
    const run = ++sourceCacheRun;
    sourceCache.clear();
    sourceCachePager.start(allSources).then(() => { if (run === sourceCacheRun) sourceCacheReady = true; });
  }

  let prevContentType = untrack(() => contentTypeFilter);
  $effect(() => {
    const ct = contentTypeFilter;
    if (ct === prevContentType) return;
    prevContentType = ct;
    untrack(() => {
      popular_pager.cancel();
      popular_raw = [];
      sourceCacheRun++;
      sourceCachePager.cancel();
      sourceCache.clear();
      sourceCacheReady = false;
    });
  });

  $effect(() => {
    if (page.url.pathname !== "/browse") return;
    const tab = urlTab;
    const sources = allSources;
    if (!sources.length) return;
    untrack(() => {
      if (tab === "keyword") popularStart(sources);
      else if (tab === "tag") startSourceCacheBuild();
    });
  });

  onDestroy(() => {
    sourcesAbort?.abort();
    popular_pager.cancel();
    sourceCachePager.cancel();
  });
</script>

<div class="root">
  <div class="header">
    <span class="heading">{t("common.search")}</span>

    <div class="tabs" class:tabs-anims={anims} bind:this={tabsEl}>
      {#if anims && tabIndicator.width > 0}
        <div class="tab-slide-indicator" style="transform:translateX({tabIndicator.left}px);width:{tabIndicator.width}px" aria-hidden="true"></div>
      {/if}
      <button class="tab" class:tabActive={urlTab === "keyword"} onclick={() => setTab("keyword")}>
        <svg width="11" height="11" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
        </svg>
        {t("browse.search.tabKeyword")}
      </button>
      <button class="tab" class:tabActive={urlTab === "tag"} onclick={() => setTab("tag")}>
        <svg width="11" height="11" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M224,104H200l8-48a8,8,0,0,0-15.79-2.67L183.79,104H136l8-48a8,8,0,0,0-15.79-2.67L119.79,104H72a8,8,0,0,0,0,16h45.33L105.6,200H56a8,8,0,0,0,0,16H103l-8,48a8,8,0,0,0,15.79,2.67L119.21,216H168l-8,48a8,8,0,0,0,15.79,2.67L184.21,216H232a8,8,0,0,0,0-16H186.67l11.73-80H224a8,8,0,0,0,0-16Zm-69.33,96H101.6L113.33,120h53.07Z"/>
        </svg>
        {t("browse.search.tabTags")}
      </button>
      <button class="tab" class:tabActive={urlTab === "source"} onclick={() => setTab("source")}>
        <svg width="11" height="11" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z"/>
        </svg>
        {t("browse.search.tabSources")}
      </button>
    </div>
  </div>

  {#if urlTab === "keyword"}
    <KeywordTab
      {allSources}
      {availableLangs}
      {hasMultipleLangs}
      {loadingSources}
      {pendingPrefill}
      popularResults={popular_results}
      popularLoading={popular_loading}
      onPopularLoadMore={popularLoadMore}
      {sourceCache}
      query={urlQuery}
      onQueryChange={setQuery}
      onPrefillConsumed={() => { pendingPrefill = ""; }}
      onPreview={(m) => { seriesState.previewManga = m }}
    />
  {:else if urlTab === "tag"}
    <TagTab
      {allSources}
      {sourceCache}
      {sourceCacheReady}
      sourceCacheLoading={sourceCachePaging.loading}
      onPreview={(m) => { seriesState.previewManga = m }}
    />
  {:else}
    <SourceTab
      {allSources}
      {availableLangs}
      {loadingSources}
      {localSource}
      {preselectedSourceId}
      onPreview={(m) => { seriesState.previewManga = m }}
    />
  {/if}
</div>

<style>
  .root   { display: flex; flex-direction: column; height: 100%; overflow: hidden; animation: screenIn 0.24s cubic-bezier(0.16, 1, 0.3, 1) both; }
  .header { position: relative; z-index: var(--z-header); display: flex; align-items: center; gap: var(--sp-4); padding: var(--sp-4) var(--sp-6); flex-shrink: 0; border-bottom: 1px solid var(--border-dim); }
  .heading { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; flex-shrink: 0; }
  .tabs { margin-left: auto; display: flex; gap: 2px; background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md); padding: 2px; position: relative; }
  .tab-slide-indicator { position: absolute; top: 2px; bottom: 2px; left: 0; border-radius: var(--radius-sm); background: var(--accent-muted); border: 1px solid var(--accent-dim); pointer-events: none; z-index: 0; transition: transform 0.22s cubic-bezier(0.16,1,0.3,1), width 0.22s cubic-bezier(0.16,1,0.3,1); }
  .tab { position: relative; z-index: 1; display: flex; align-items: center; gap: 5px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); text-transform: uppercase; padding: 4px 10px; border-radius: var(--radius-sm); color: var(--text-faint); white-space: nowrap; transition: background var(--t-base), color var(--t-base); cursor: pointer; border: 1px solid transparent; }
  .tab:hover { color: var(--text-muted); }
  .tabActive { color: var(--accent-fg); background: var(--accent-muted); border-color: var(--accent-dim); }
  .tabs-anims .tabActive { background: transparent; border-color: transparent; }
  .tabActive:hover { color: var(--accent-fg); }
</style>
