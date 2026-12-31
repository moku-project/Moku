<script lang="ts">
  import EmptyState from "#lib/components/shared/ui/EmptyState.svelte";
  import { onText } from "#lib/core/ui/ime.ts";
  import { onDestroy, untrack } from "svelte";
  import { settingsState }      from "#lib/state/settings.svelte.ts";
  import ResultsGrid            from "#lib/components/browse/ResultsGrid.svelte";
  import type { Manga, Source } from "#lib/types/index.ts";
  import { browseKeyword, browseScroll, type KeywordManga } from "#lib/state/browse.svelte.ts";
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
    onPopularLoadMore: () => void;
    query:             string;
    onQueryChange:     (q: string) => void;
    onPrefillConsumed: () => void;
    onPreview:         (m: Manga) => void;
  }
  let {
    allSources, availableLangs, hasMultipleLangs, loadingSources,
    pendingPrefill, popularResults, popularLoading, onPopularLoadMore,
    query, onQueryChange,
    onPrefillConsumed, onPreview,
  }: Props = $props();

  const preferredLang = $derived(canonicalLang(settingsState.settings.preferredExtensionLang ?? LANG_ALL));

  const kw = browseKeyword;
  let kw_showAdvanced   = $state(false);
  let kw_inputEl:       HTMLInputElement | null = $state(null);
  let kw_debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let kw_pending        = $state(false);

  $effect(() => {
    if (!allSources.length) return;
    const key = `${preferredLang}|${availableLangs.join()}`;
    untrack(() => {
      if (key === kw.langsKey) return;
      kw.langsKey = key;
      const available = new Set(allSources.map((s) => s.lang));
      kw.selectedLangs =
        preferredLang === LANG_ALL
          ? new Set(availableLangs)
          : available.has(preferredLang)
            ? new Set([preferredLang])
            : new Set(availableLangs.slice(0, 1));
    });
  });

  $effect(() => {
    if (!loadingSources && pendingPrefill && allSources.length) {
      const q = pendingPrefill;
      onPrefillConsumed();
      kw.localQuery = q;
      onQueryChange(q);
      kwDoSearch(q);
    }
  });

  $effect(() => {
    const sources = allSources;
    const q = untrack(() => kw.localQuery);
    if (q.trim() && !untrack(() => kw.searchedFor(q, sources))) untrack(() => kwDoSearch(q));
  });

  function kwHandleInput(value: string) {
    kw.localQuery = value;
    if (kw_debounceTimer) clearTimeout(kw_debounceTimer);
    if (!value.trim()) { kw.clear(); kw_pending = false; onQueryChange(""); return; }
    kw_pending = true;
    kw_debounceTimer = setTimeout(() => {
      kw_pending = false;
      onQueryChange(value);
      kwDoSearch(value);
    }, 2000);
  }

  const kw_visibleSources = $derived.by(() => {
    let srcs = allSources;
    if (kw.selectedLangs.size > 0)
      srcs = srcs.filter((s) => s.lang === LANG_ALL || kw.selectedLangs.has(s.lang));
    return srcs;
  });

  function kwDoSearch(q: string) {
    kw.search(q, kw_visibleSources, allSources);
  }

  function kwToggleLang(lang: string) {
    const next = new Set(kw.selectedLangs);
    if (next.has(lang)) { if (next.size === 1) return; next.delete(lang); }
    else next.add(lang);
    kw.selectedLangs = next;
  }

  const kw_visibleCount = $derived(kw_visibleSources.length);
  const kw_anyLoading   = $derived(kw.paging.loading);
  const kw_allDone      = $derived(kw.started && !kw.paging.loading);
  const kw_hasResults   = $derived(kw.shown.length > 0);
  const kw_searchingParts = $derived(tSplit("browse.keyword.searchingSources", "count", { count: kw_visibleCount }));

  onDestroy(() => {
    if (kw_debounceTimer) clearTimeout(kw_debounceTimer);
  });
</script>

<div class="keywordBar">
  <div class="searchBar">
    <svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor" class="searchIcon" aria-hidden="true">
      <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
    </svg>
    <input
      data-page-search
      bind:this={kw_inputEl}
      value={kw.localQuery}
      {...onText(kwHandleInput)}
      class="searchInput"
      placeholder={t("browse.keyword.placeholder")}
    />
    {#if kw_pending || kw_anyLoading}
      <svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" class="anim-spin" style="color:var(--text-faint);flex-shrink:0" aria-hidden="true">
        <path d="M232,128a104,104,0,0,1-208,0c0-41,23.81-78.36,60.66-95.27a8,8,0,0,1,6.68,14.54C60.15,61.59,40,93.27,40,128a88,88,0,0,0,176,0c0-34.73-20.15-66.41-51.34-80.73a8,8,0,0,1,6.68-14.54C208.19,49.64,232,87,232,128Z"/>
      </svg>
    {:else if kw.localQuery}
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
          <button class="advancedLink" onclick={() => (kw.selectedLangs = new Set(availableLangs))}>{t("common.all")}</button>
          <button class="advancedLink" onclick={() => (kw.selectedLangs = preferredLang === LANG_ALL ? new Set(availableLangs) : new Set([preferredLang]))}>{t("common.reset")}</button>
        </div>
      </div>
      <div class="langGrid">
        {#each availableLangs as lang (lang)}
          <button class="langChip" class:langChipActive={kw.selectedLangs.has(lang)} onclick={() => kwToggleLang(lang)}>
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

{#if !kw.localQuery.trim()}
  {#if popularResults.length > 0}
    <div class="searchHeader"><span class="searchLabel">{t("browse.keyword.popular")}</span></div>
  {/if}
  <ResultsGrid
    items={popularResults}
    loading={popularLoading}
    onEndReached={onPopularLoadMore}
    initialAnchor={browseScroll.popular}
    onAnchorChange={(a) => browseScroll.popular = a}
    {onPreview}
  >
    {#snippet empty()}
      <div class="emptyState">
      <svg width="36" height="36" viewBox="0 0 256 256" fill="currentColor" class="emptyIcon" aria-hidden="true">
        <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
      </svg>
        <p class="emptyText">{t("browse.keyword.emptyTitle")}</p>
        <p class="emptyHint">
          {#if hasMultipleLangs}
            {t("browse.keyword.sourcesAndLanguages", { sources: t("browse.keyword.sourceCount", { count: kw_visibleCount }), languages: t("browse.keyword.languageCount", { count: kw.selectedLangs.size }) })}
          {:else}
            {t("browse.keyword.sourceCount", { count: kw_visibleCount })}
          {/if}
        </p>
      </div>
    {/snippet}
  </ResultsGrid>
{:else}
  {#if !kw_pending && kw.shown.length > 0}
    <div class="searchHeader">
      <span class="searchLabel">{t("browse.keyword.resultsFor", { count: kw.shown.length, query: kw.localQuery.trim() })}</span>
      {#if kw.failed > 0}<span class="searchFailed" title={kw.firstError ?? ""}>{t("browse.keyword.someFailed", { count: kw.failed })}</span>{/if}
    </div>
  {/if}
  <ResultsGrid
    items={kw_pending ? [] : kw.shown}
    loading={kw_pending || kw_anyLoading || kw.paging.loadingMore}
    onEndReached={() => kw.more()}
    initialAnchor={browseScroll.keyword}
    onAnchorChange={(a) => browseScroll.keyword = a}
    subtitle={(m) => (m as KeywordManga)._sourceName ?? m.sourceName ?? m.source?.displayName}
    {onPreview}
  >
    {#snippet empty()}
      {#if kw_allDone && !kw_hasResults && kw.failed > 0 && kw.failed === kw.searched}
        <EmptyState title={t("browse.keyword.allFailed")} hint={kw.firstError ?? undefined}
          actions={[{ label: t("common.retry"), onclick: () => kwDoSearch(kw.localQuery) }]} />
      {:else if kw_allDone && !kw_hasResults}
        <div class="emptyState">
        <svg width="36" height="36" viewBox="0 0 256 256" fill="currentColor" class="emptyIcon" aria-hidden="true">
        <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
      </svg>
          <p class="emptyText">{t("browse.keyword.noResults", { query: kw.localQuery.trim() })}</p>
          <p class="emptyHint">{t("browse.keyword.noResultsHint")}</p>
        </div>
      {/if}
    {/snippet}
  </ResultsGrid>
{/if}

<style>
  .keywordBar    { padding: var(--sp-3) var(--sp-4) var(--sp-2); flex-shrink: 0; display: flex; flex-direction: column; gap: var(--sp-2); }
  .searchBar     { display: flex; align-items: center; gap: var(--sp-2); background: var(--bg-raised); border: 1px solid var(--edge-dim); border-radius: var(--radius-lg); padding: var(--sp-2) var(--sp-3); transition: border-color var(--t-base); }
  .searchBar:focus-within { border-color: var(--edge-strong); }
  .searchIcon    { color: var(--text-faint); flex-shrink: 0; }
  .searchInput   { flex: 1; background: none; border: none; outline: none; font-size: var(--text-sm); color: var(--text-primary); min-width: 0; }
  .searchInput::placeholder { color: var(--text-faint); }
  .clearBtn      { color: var(--text-faint); font-size: 16px; line-height: 1; background: none; border: none; cursor: pointer; padding: 2px; transition: color var(--t-base); }
  .clearBtn:hover { color: var(--text-muted); }
  .advancedBtn   { display: flex; align-items: center; padding: 4px; border-radius: var(--radius-sm); border: 1px solid transparent; background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-base), background var(--t-base), border-color var(--t-base); }
  .advancedBtn:hover { color: var(--text-muted); background: var(--bg-overlay); }
  .advancedBtnActive { color: var(--sel-fg); background: var(--sel-bg); border-color: var(--sel-edge); }
  .advancedPanel { background: var(--bg-surface); border: 1px solid var(--edge-dim); border-radius: var(--radius-lg); padding: var(--sp-3); display: flex; flex-direction: column; gap: var(--sp-2); }
  .advancedHeader { display: flex; align-items: center; justify-content: space-between; }
  .advancedTitle { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); letter-spacing: var(--tracking-wide); }
  .advancedActions { display: flex; gap: var(--sp-2); }
  .advancedLink  { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--accent-fg); background: none; border: none; cursor: pointer; padding: 0; transition: opacity var(--t-base); }
  .advancedLink:hover { opacity: 0.75; }
  .langGrid      { display: flex; flex-wrap: wrap; gap: var(--sp-1); }
  .langChip      { padding: 3px 8px; border-radius: var(--radius-md); border: 1px solid var(--edge-dim); background: none; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); cursor: pointer; transition: color var(--t-base), background var(--t-base), border-color var(--t-base); }
  .langChip:hover { color: var(--text-muted); background: var(--bg-raised); }
  .langChipActive { color: var(--sel-fg); background: var(--sel-bg); border-color: var(--sel-edge); }
  .advancedDivider { height: 1px; background: var(--border-dim); }
  .advancedFooter { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); }
  .searchHeader  { display: flex; align-items: center; justify-content: space-between; padding: var(--sp-3) var(--sp-4) var(--sp-1); flex-shrink: 0; }
  .searchLabel   { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; }
  .searchFailed  { margin-left: auto; font-size: var(--text-xs); color: var(--color-warning); }
</style>
