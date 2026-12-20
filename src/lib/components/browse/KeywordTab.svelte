<script lang="ts">
  import { cardScale } from "#lib/core/ui/cardSize.ts";
  import { onDestroy, untrack } from "svelte";
  import { tsunagu }            from "#lib/server-adapters/tsunagu/index.ts";
  import { settingsState }      from "#lib/state/settings.svelte.ts";
  import { shouldHideNsfw } from "#lib/core/util.ts";
  import { dedupeMangaById, dedupeMangaByTitle } from "#lib/core/titles.ts";
  import { sourceErrorInfo } from "#lib/core/sourceErrors.ts";
  import BrowseCard             from "#lib/components/browse/BrowseCard.svelte";
  import VirtualGrid            from "#lib/components/shared/ui/VirtualGrid.svelte";
  import type { Manga, Source } from "#lib/types/index.ts";
  import { toBrowseManga, coverFirst } from "#lib/components/browse/lib/searchFilter.ts";
  import { canonicalLang, langBadge, LANG_ALL } from "#lib/core/lang.ts";
  import { t, tSplit } from "#lib/i18n/index.svelte.ts";

  interface Props {
    allSources:        Source[];
    availableLangs:    string[];
    hasMultipleLangs:  boolean;
    loadingSources:    boolean;
    pendingPrefill:    string;
    popularResults:    Manga[];
    popularLoading:    boolean;
    popularExhausted:  boolean;
    onPopularLoadMore: () => void;
    sourceCache:       Map<string, unknown>;
    query:             string;
    onQueryChange:     (q: string) => void;
    onPrefillConsumed: () => void;
    onPreview:         (m: Manga) => void;
  }
  let {
    allSources, availableLangs, hasMultipleLangs, loadingSources,
    pendingPrefill, popularResults, popularLoading, popularExhausted, onPopularLoadMore,
    sourceCache,
    query, onQueryChange,
    onPrefillConsumed, onPreview,
  }: Props = $props();

  const preferredLang = $derived(canonicalLang(settingsState.settings.preferredExtensionLang ?? LANG_ALL));

  let kw_results:       SourceResult[] = $state([]);
  let kw_showAdvanced   = $state(false);
  let kw_selectedLangs: Set<string> = $state(new Set());
  let kw_inputEl:       HTMLInputElement | null = $state(null);
  let kw_abortCtrl:     AbortController | null = null;
  let kw_debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let kw_localQuery     = $state("");
  let kw_pending        = $state(false);

  interface SourceResult {
    source:  Source;
    mangas:  Manga[];
    loading: boolean;
    error:   string | null;
    page:    number;
    hasMore: boolean;
    // Every id this source has returned, hidden ones included.
    seen:    Set<string>;
  }

  let kw_loadingMore = $state(false);



  $effect(() => {
    if (!allSources.length) return;
    const available = new Set(allSources.map((s) => s.lang));
    kw_selectedLangs =
      preferredLang === LANG_ALL
        ? new Set(availableLangs)
        : available.has(preferredLang)
          ? new Set([preferredLang])
          : new Set(availableLangs.slice(0, 1));
  });

  $effect(() => {
    if (!loadingSources && pendingPrefill && allSources.length) {
      const q = pendingPrefill;
      onPrefillConsumed();
      kw_localQuery = q;
      onQueryChange(q);
      kwDoSearch(q);
    }
  });

  $effect(() => {
    allSources;
    const q = untrack(() => kw_localQuery);
    if (q.trim()) untrack(() => kwDoSearch(q));
  });

  function kwHandleInput(value: string) {
    kw_localQuery = value;
    if (kw_debounceTimer) clearTimeout(kw_debounceTimer);
    if (!value.trim()) { kw_abortCtrl?.abort(); kw_results = []; kw_pending = false; onQueryChange(""); return; }
    kw_pending = true;
    kw_debounceTimer = setTimeout(() => {
      kw_pending = false;
      onQueryChange(value);
      kwDoSearch(value);
    }, 2000);
  }

  const kw_visibleSources = $derived.by(() => {
    let srcs = allSources;
    if (kw_selectedLangs.size > 0)
      srcs = srcs.filter((s) => s.lang === LANG_ALL || kw_selectedLangs.has(s.lang));
    return srcs;
  });

  async function kwDoSearch(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    const visible = kw_visibleSources;
    if (!visible.length) return;

    kw_abortCtrl?.abort();
    const ctrl = new AbortController();
    kw_abortCtrl = ctrl;

    kw_results = visible.map((src) => ({ source: src, mangas: [], loading: true, error: null, page: 1, hasMore: false, seen: new Set<string>() }));
    const idxOf = new Map(visible.map((src, i) => [src.id, i]));

    await Promise.allSettled(visible.map(async (src) => {
      const idx = idxOf.get(src.id)!;
      try {
        const pkgName = src.id;
        const result = await tsunagu.search(pkgName, trimmed, 1, undefined, ctrl.signal);
        if (ctrl.signal.aborted) return;
        const all = result.results.map((r) => toBrowseManga(r, pkgName, src.id, src.contentType));
        const mangas = all.filter((m) => !shouldHideNsfw(m as any, settingsState.settings));
        kw_results[idx] = { ...kw_results[idx], mangas, loading: false, page: 1, hasMore: !!result.hasNextPage, seen: new Set(all.map((m) => m.id)) };
      } catch (e: any) {
        if (ctrl.signal.aborted || e?.name === "AbortError") return;
        const info = sourceErrorInfo(e);
        if (info?.code === "SOURCE_NOT_FOUND") {
          kw_results[idx] = { ...kw_results[idx], loading: false, error: null };
        } else {
          kw_results[idx] = { ...kw_results[idx], loading: false, error: info?.label ?? e.message ?? t("common.error") };
        }
      }
    }));
  }

  async function kwLoadMore() {
    if (kw_loadingMore || !kw_allDone) return;
    const ctrl = kw_abortCtrl;
    if (!ctrl || ctrl.signal.aborted) return;
    const targets = kw_results
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.hasMore && !r.loading && !r.error);
    if (!targets.length) return;
    const trimmed = kw_localQuery.trim();
    if (!trimmed) return;
    kw_loadingMore = true;
    await Promise.allSettled(targets.map(async ({ r, i }) => {
      const next = r.page + 1;
      try {
        const result = await tsunagu.search(r.source.id, trimmed, next, undefined, ctrl.signal);
        if (ctrl.signal.aborted) return;
        const seen = kw_results[i].seen;
        const fresh = result.results
          .map((x) => toBrowseManga(x, r.source.id, r.source.id, r.source.contentType))
          .filter((m) => !seen.has(m.id));
        for (const m of fresh) seen.add(m.id);
        kw_results[i] = {
          ...kw_results[i],
          mangas: [...kw_results[i].mangas, ...fresh.filter((m) => !shouldHideNsfw(m as any, settingsState.settings))],
          page: next,
          // A source repeating a page would otherwise be asked forever while the end is in view.
          hasMore: !!result.hasNextPage && fresh.length > 0,
        };
      } catch {
        kw_results[i] = { ...kw_results[i], hasMore: false };
      }
    }));
    kw_loadingMore = false;
  }

  function kwToggleLang(lang: string) {
    const next = new Set(kw_selectedLangs);
    if (next.has(lang)) { if (next.size === 1) return; next.delete(lang); }
    else next.add(lang);
    kw_selectedLangs = next;
  }

  const kw_visibleCount = $derived(kw_visibleSources.length);
  const kw_anyLoading   = $derived(kw_results.some((r) => r.loading));
  const kw_allDone      = $derived(kw_results.length > 0 && kw_results.every((r) => !r.loading));
  const kw_hasResults   = $derived(kw_results.some((r) => r.mangas.length > 0));
  const kw_searchingParts = $derived(tSplit("browse.keyword.searchingSources", "count", { count: kw_visibleCount }));

  const kw_flatResults = $derived.by(() => {
    const all = kw_results.flatMap((r) =>
      r.mangas.map((m) => ({ ...m, _sourceName: r.source.displayName }))
    );
    const deduped = dedupeMangaByTitle(
      dedupeMangaById(all),
      settingsState.settings.mangaLinks,
    ) as (Manga & { _sourceName?: string })[];
    return coverFirst(deduped);
  });

  let innerWidth = $state(0);
  const minCardWidth = $derived(Math.min(130, Math.max(90, innerWidth * 0.11)) * cardScale(settingsState.settings.libraryCardSize));

  onDestroy(() => {
    kw_abortCtrl?.abort();
    if (kw_debounceTimer) clearTimeout(kw_debounceTimer);
  });
</script>

<div class="keywordBar">
  <div class="searchBar">
    <svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor" class="searchIcon" aria-hidden="true">
      <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
    </svg>
    <input
      bind:this={kw_inputEl}
      value={kw_localQuery}
      oninput={(e) => kwHandleInput((e.target as HTMLInputElement).value)}
      class="searchInput"
      placeholder={t("browse.keyword.placeholder")}
    />
    {#if kw_pending || kw_anyLoading}
      <svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" class="anim-spin" style="color:var(--text-faint);flex-shrink:0" aria-hidden="true">
        <path d="M232,128a104,104,0,0,1-208,0c0-41,23.81-78.36,60.66-95.27a8,8,0,0,1,6.68,14.54C60.15,61.59,40,93.27,40,128a88,88,0,0,0,176,0c0-34.73-20.15-66.41-51.34-80.73a8,8,0,0,1,6.68-14.54C208.19,49.64,232,87,232,128Z"/>
      </svg>
    {:else if kw_localQuery}
      <button class="clearBtn" title={t("common.clear")} onclick={() => { kwHandleInput(""); kw_inputEl?.focus(); }}>×</button>
    {/if}
    {#if hasMultipleLangs}
      <button
        class="advancedBtn"
        class:advancedBtnActive={kw_showAdvanced}
        title={t("browse.keyword.advancedOptions")}
        onclick={() => (kw_showAdvanced = !kw_showAdvanced)}
      >
        <svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M40,88H73a32,32,0,0,0,62,0h81a8,8,0,0,0,0-16H135a32,32,0,0,0-62,0H40a8,8,0,0,0,0,16Zm64-24A16,16,0,1,1,88,80,16,16,0,0,1,104,64ZM216,168H183a32,32,0,0,0-62,0H40a8,8,0,0,0,0,16h81a32,32,0,0,0,62,0h33a8,8,0,0,0,0-16Zm-64,24a16,16,0,1,1,16-16A16,16,0,0,1,152,192Z"/>
        </svg>
      </button>
    {/if}
  </div>

  {#if kw_showAdvanced && hasMultipleLangs}
    <div class="advancedPanel">
      <div class="advancedHeader">
        <span class="advancedTitle">{t("browse.keyword.languages")}</span>
        <div class="advancedActions">
          <button class="advancedLink" onclick={() => (kw_selectedLangs = new Set(availableLangs))}>{t("common.all")}</button>
          <button class="advancedLink" onclick={() => (kw_selectedLangs = preferredLang === LANG_ALL ? new Set(availableLangs) : new Set([preferredLang]))}>{t("common.reset")}</button>
        </div>
      </div>
      <div class="langGrid">
        {#each availableLangs as lang (lang)}
          <button class="langChip" class:langChipActive={kw_selectedLangs.has(lang)} onclick={() => kwToggleLang(lang)}>
            {lang === preferredLang ? `${langBadge(lang)} ★` : langBadge(lang)}
          </button>
        {/each}
      </div>
      <div class="advancedDivider"></div>
      <div class="advancedFooter">
        {kw_searchingParts[0]}<strong>{kw_visibleCount}</strong>{kw_searchingParts[1]}
      </div>
    </div>
  {/if}
</div>

{#snippet card(m: Manga & { _sourceName?: string }, i: number, tabindex: number, width: number)}
  <BrowseCard manga={m} index={i} {tabindex} overlay coverWidth={width} subtitle={m._sourceName ?? m.sourceName ?? m.source?.displayName} onclick={() => onPreview(m)} />
{/snippet}

{#snippet skeletonRow(cols: number)}
  <div class="skRow" style:grid-template-columns="repeat({cols}, minmax(0, 1fr))">
    {#each Array(cols) as _, i (i)}<div class="skCard"><div class="skeleton skCover"></div></div>{/each}
  </div>
{/snippet}

<svelte:window bind:innerWidth />

{#if !kw_localQuery.trim()}
  {#if popularLoading && popularResults.length === 0}
    <div class="searchGrid">
      {#each Array(24) as _, i (i)}<div class="skCard"><div class="skeleton skCover"></div></div>{/each}
    </div>
  {:else if popularResults.length > 0}
    <div class="searchHeader">
      <span class="searchLabel">{t("browse.keyword.popular")}</span>
    </div>
    <VirtualGrid
      class="kwGrid"
      items={popularResults}
      key={(m) => m.id}
      minItemWidth={minCardWidth}
      estimateHeight={(w) => w * 1.5}
      onEndReached={onPopularLoadMore}
      loading={popularLoading}
      item={card}
    >
      {#snippet footer(cols)}{#if popularLoading}{@render skeletonRow(cols)}{/if}{/snippet}
    </VirtualGrid>
  {:else}
    <div class="empty">
      <svg width="36" height="36" viewBox="0 0 256 256" fill="currentColor" class="emptyIcon" aria-hidden="true">
        <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
      </svg>
      <p class="emptyText">{t("browse.keyword.emptyTitle")}</p>
      <p class="emptyHint">
        {#if hasMultipleLangs}
          {t("browse.keyword.sourcesAndLanguages", { sources: t("browse.keyword.sourceCount", { count: kw_visibleCount }), languages: t("browse.keyword.languageCount", { count: kw_selectedLangs.size }) })}
        {:else}
          {t("browse.keyword.sourceCount", { count: kw_visibleCount })}
        {/if}
      </p>
    </div>
  {/if}
{:else if kw_pending}
  <div class="searchGrid">
    {#each Array(12) as _, i (i)}<div class="skCard"><div class="skeleton skCover"></div></div>{/each}
  </div>
{:else}
  {#if kw_flatResults.length > 0}
    <div class="searchHeader">
      <span class="searchLabel">{t("browse.keyword.resultsFor", { count: kw_flatResults.length, query: kw_localQuery.trim() })}</span>
    </div>
    <VirtualGrid
      class="kwGrid"
      items={kw_flatResults}
      key={(m) => m.id}
      minItemWidth={minCardWidth}
      estimateHeight={(w) => w * 1.5}
      onEndReached={kwLoadMore}
      loading={kw_anyLoading || kw_loadingMore}
      item={card}
    >
      {#snippet footer(cols)}{#if kw_anyLoading || kw_loadingMore}{@render skeletonRow(cols)}{/if}{/snippet}
    </VirtualGrid>
  {:else if kw_anyLoading}
    <div class="searchGrid">
      {#each Array(12) as _, i (i)}<div class="skCard"><div class="skeleton skCover"></div></div>{/each}
    </div>
  {:else if kw_allDone && !kw_hasResults}
    <div class="empty">
      <svg width="36" height="36" viewBox="0 0 256 256" fill="currentColor" class="emptyIcon" aria-hidden="true">
        <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
      </svg>
      <p class="emptyText">{t("browse.keyword.noResults", { query: kw_localQuery.trim() })}</p>
      <p class="emptyHint">{t("browse.keyword.noResultsHint")}</p>
    </div>
  {/if}
{/if}

<style>
  .keywordBar    { padding: var(--sp-3) var(--sp-4) var(--sp-2); flex-shrink: 0; display: flex; flex-direction: column; gap: var(--sp-2); }
  .searchBar     { display: flex; align-items: center; gap: var(--sp-2); background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-lg); padding: var(--sp-2) var(--sp-3); transition: border-color var(--t-base); }
  .searchBar:focus-within { border-color: var(--border-strong); }
  .searchIcon    { color: var(--text-faint); flex-shrink: 0; }
  .searchInput   { flex: 1; background: none; border: none; outline: none; font-size: var(--text-sm); color: var(--text-primary); min-width: 0; }
  .searchInput::placeholder { color: var(--text-faint); }
  .clearBtn      { color: var(--text-faint); font-size: 16px; line-height: 1; background: none; border: none; cursor: pointer; padding: 2px; transition: color var(--t-base); }
  .clearBtn:hover { color: var(--text-muted); }
  .advancedBtn   { display: flex; align-items: center; padding: 4px; border-radius: var(--radius-sm); border: 1px solid transparent; background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-base), background var(--t-base), border-color var(--t-base); }
  .advancedBtn:hover { color: var(--text-muted); background: var(--bg-overlay); }
  .advancedBtnActive { color: var(--accent-fg); background: var(--accent-muted); border-color: var(--accent-dim); }
  .advancedPanel { background: var(--bg-surface); border: 1px solid var(--border-dim); border-radius: var(--radius-lg); padding: var(--sp-3); display: flex; flex-direction: column; gap: var(--sp-2); }
  .advancedHeader { display: flex; align-items: center; justify-content: space-between; }
  .advancedTitle { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); letter-spacing: var(--tracking-wide); }
  .advancedActions { display: flex; gap: var(--sp-2); }
  .advancedLink  { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--accent-fg); background: none; border: none; cursor: pointer; padding: 0; transition: opacity var(--t-base); }
  .advancedLink:hover { opacity: 0.75; }
  .langGrid      { display: flex; flex-wrap: wrap; gap: var(--sp-1); }
  .langChip      { padding: 3px 8px; border-radius: var(--radius-md); border: 1px solid var(--border-dim); background: none; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); cursor: pointer; transition: color var(--t-base), background var(--t-base), border-color var(--t-base); }
  .langChip:hover { color: var(--text-muted); background: var(--bg-raised); }
  .langChipActive { color: var(--accent-fg); background: var(--accent-muted); border-color: var(--accent-dim); }
  .advancedDivider { height: 1px; background: var(--border-dim); }
  .advancedFooter { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); }
  .searchHeader  { display: flex; align-items: center; justify-content: space-between; padding: var(--sp-3) var(--sp-4) var(--sp-1); flex-shrink: 0; }
  .searchLabel   { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; }
  .searchGrid    { display: grid; grid-template-columns: repeat(auto-fill, minmax(clamp(90px, 11vw, 130px), 1fr)); gap: var(--sp-2); padding: var(--sp-2) var(--sp-4) var(--sp-6); overflow-y: auto; flex: 1; align-content: start; }
  :global(.kwGrid) { flex: 1; padding: var(--sp-2) var(--sp-4) var(--sp-6); --vg-gap: var(--sp-2); }
  .skRow         { display: grid; gap: var(--sp-2); margin-top: var(--sp-2); }
  .skCard        { display: flex; flex-direction: column; gap: var(--sp-2); flex-shrink: 0; width: 100%; }
  .skeleton      { position: relative; overflow: hidden; border-radius: var(--radius-sm); background: var(--bg-raised); }
  .skeleton::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, var(--bg-overlay, color-mix(in srgb, var(--bg-raised) 80%, var(--text-primary) 6%)), transparent); transform: translateX(-100%); animation: gpu-shimmer 1.6s ease-in-out infinite; }
  .skCover       { aspect-ratio: 2 / 3; width: 100%; border-radius: var(--radius-md); }
  .empty         { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sp-2); padding: var(--sp-8); }
  .emptyIcon     { color: var(--text-faint); opacity: 0.5; }
  .emptyText     { font-size: var(--text-sm); color: var(--text-muted); font-weight: var(--weight-medium); margin: 0; }
  .emptyHint     { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); margin: 0; }
  @keyframes anim-spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
  .anim-spin     { animation: anim-spin 0.8s linear infinite; }
</style>
