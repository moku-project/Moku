<script lang="ts">
  import { cardScale } from "#lib/core/ui/cardSize.ts";
  import { untrack }             from "svelte";
  import { settingsState }       from "#lib/state/settings.svelte.ts";
  import { dedupeMangaById, dedupeMangaByTitle } from "#lib/core/titles.ts";
  import { COMMON_GENRES, type TagMode, coverFirst, typeOf } from "#lib/components/browse/lib/searchFilter.ts";
  import { browseTag, browseScroll } from "#lib/components/browse/lib/browseState.svelte.ts";
  import BrowseCard              from "#lib/components/browse/BrowseCard.svelte";
  import VirtualGrid             from "#lib/components/shared/ui/VirtualGrid.svelte";
  import type { Manga, Source }  from "#lib/types/index.ts";
  import { t }                   from "#lib/i18n/index.svelte.ts";
  import { SERIES_STATUSES, seriesStatusLabel } from "#lib/core/util.ts";

  interface Props {
    allSources: Source[];
    onPreview:  (m: Manga) => void;
  }
  let { allSources, onPreview }: Props = $props();

  const T = browseTag;
  let tag_tagFilter = $state("");

  const tag_filteredGenres   = $derived.by(() => {
    const q = tag_tagFilter.trim().toLowerCase();
    return q ? COMMON_GENRES.filter((g) => g.toLowerCase().includes(q)) : [...COMMON_GENRES];
  });
  const tag_hasActiveFilters = $derived(T.activeTags.length > 0 || T.activeStatuses.length > 0);

  $effect(() => {
    const tags     = T.activeTags;
    const mode     = T.tagMode;
    const statuses = T.activeStatuses;
    const type     = typeOf(settingsState.settings.contentTypeFilter);
    const sources  = allSources;
    void sources.length;
    untrack(() => T.run(tags, mode, statuses, type, sources));
  });

  const tag_mergedResults = $derived(coverFirst(dedupeMangaByTitle(
    dedupeMangaById([...T.stored, ...T.fanOut]),
    settingsState.settings.mangaLinks,
  )));

  const tag_totalVisible = $derived(tag_mergedResults.length);

  function tagToggleTag(tag: string) {
    T.activeTags = T.activeTags.includes(tag)
      ? T.activeTags.filter((x) => x !== tag)
      : [...T.activeTags, tag];
  }

  function tagToggleStatus(status: string) {
    T.activeStatuses = T.activeStatuses.includes(status)
      ? T.activeStatuses.filter((s) => s !== status)
      : [...T.activeStatuses, status];
  }

  function modeLabel(mode: TagMode): string {
    return mode === "AND" ? t("browse.tag.modeAnd") : t("browse.tag.modeOr");
  }
</script>

<div class="splitRoot">

  <div class="splitSidebar">
    <div class="splitSearchWrap">
      <svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" class="splitSearchIcon" aria-hidden="true">
        <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
      </svg>
      <input bind:value={tag_tagFilter} class="splitSearchInput" placeholder={t("browse.tag.filterPlaceholder")} />
      {#if tag_tagFilter}
        <button class="splitSearchClear" title={t("common.clear")} onclick={() => (tag_tagFilter = "")}>×</button>
      {/if}
    </div>
    <div class="splitList">
      <div class="splitSectionLabel">{t("browse.tag.status")}</div>
      {#each SERIES_STATUSES as value (value)}
        <button class="splitItem" class:splitItemActive={T.activeStatuses.includes(value)} onclick={() => tagToggleStatus(value)}>
          <span class="splitItemLabel">{seriesStatusLabel(value)}</span>
          {#if T.activeStatuses.includes(value)}<span class="tagCheckMark">✓</span>{/if}
        </button>
      {/each}
      <div class="splitSectionLabel splitSectionLabelSpaced">{t("browse.tag.genre")}</div>
      {#each tag_filteredGenres as tag (tag)}
        <button class="splitItem" class:splitItemActive={T.activeTags.includes(tag)} onclick={() => tagToggleTag(tag)}>
          <span class="splitItemLabel">{tag}</span>
          {#if T.activeTags.includes(tag)}<span class="tagCheckMark">✓</span>{/if}
        </button>
      {/each}
      {#if tag_filteredGenres.length === 0}
        <p class="splitEmpty">{t("browse.tag.noMatchingGenres")}</p>
      {/if}
    </div>
  </div>

  <div class="splitContent">
    {#if !tag_hasActiveFilters}
      <div class="empty">
        <svg width="32" height="32" viewBox="0 0 256 256" fill="currentColor" class="emptyIcon" aria-hidden="true">
          <path d="M224,104H200l8-48a8,8,0,0,0-15.79-2.67L183.79,104H136l8-48a8,8,0,0,0-15.79-2.67L119.79,104H72a8,8,0,0,0,0,16h45.33L105.6,200H56a8,8,0,0,0,0,16H103l-8,48a8,8,0,0,0,15.79,2.67L119.21,216H168l-8,48a8,8,0,0,0,15.79,2.67L184.21,216H232a8,8,0,0,0,0-16H186.67l11.73-80H224a8,8,0,0,0,0-16Zm-69.33,96H101.6L113.33,120h53.07Z"/>
        </svg>
        <p class="emptyText">{t("browse.tag.emptyTitle")}</p>
        <p class="emptyHint">{t("browse.tag.emptyHint")}</p>
      </div>
    {:else}

      <div class="tagActiveBar">
        <div class="tagPillRow">
          {#each T.activeStatuses as status (status)}
            <span class="tagPill tagPillStatus">
              {seriesStatusLabel(status)}
              <button class="tagPillRemove" title={t("browse.tag.removeFilter", { name: status })} onclick={() => tagToggleStatus(status)}>×</button>
            </span>
          {/each}
          {#each T.activeTags as tag (tag)}
            <span class="tagPill">
              {tag}
              <button class="tagPillRemove" title={t("browse.tag.removeFilter", { name: tag })} onclick={() => tagToggleTag(tag)}>×</button>
            </span>
          {/each}
        </div>
        <div class="tagBarRight">
          {#if T.activeTags.length > 1}
            <div class="tagModeToggle">
              <button class="tagModeBtn" class:tagModeBtnActive={T.tagMode === "AND"} title={t("browse.tag.matchAll")} onclick={() => (T.tagMode = "AND")}>{t("browse.tag.modeAnd")}</button>
              <button class="tagModeBtn" class:tagModeBtnActive={T.tagMode === "OR"}  title={t("browse.tag.matchAny")}  onclick={() => (T.tagMode = "OR")}>{t("browse.tag.modeOr")}</button>
            </div>
          {/if}
          <button class="tagClearAll" onclick={() => { T.activeTags = []; T.activeStatuses = []; }}>{t("browse.tag.clearAll")}</button>
        </div>
      </div>

      <div class="splitContentHeader">
        <span class="splitContentTitle">
          {#if T.activeStatuses.length > 0 && T.activeTags.length === 0}
            {T.activeStatuses.map(seriesStatusLabel).join(" · ")}
          {:else if T.activeTags.length === 1 && T.activeStatuses.length === 0}
            {T.activeTags[0]}
          {:else}
            {[...T.activeStatuses.map(seriesStatusLabel), ...T.activeTags].join(` ${modeLabel(T.tagMode)} `)}
          {/if}
        </span>
        {#if T.loading}
          <svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" class="anim-spin" style="color:var(--text-faint)" aria-hidden="true">
            <path d="M232,128a104,104,0,0,1-208,0c0-41,23.81-78.36,60.66-95.27a8,8,0,0,1,6.68,14.54C60.15,61.59,40,93.27,40,128a88,88,0,0,0,176,0c0-34.73-20.15-66.41-51.34-80.73a8,8,0,0,1,6.68-14.54C208.19,49.64,232,87,232,128Z"/>
          </svg>
        {:else}
          <span class="splitResultCount">
            {t("browse.tag.resultCount", { shown: `${tag_totalVisible}${T.hasMore ? "+" : ""}` })}
          </span>
        {/if}
      </div>

      {#if T.loading && tag_mergedResults.length === 0}
        <div class="tagGrid" style:--card-min="{110 * cardScale(settingsState.settings.libraryCardSize)}px">
          {#each Array(48) as _, i (i)}
            <div class="skCard"><div class="skeleton skCover"></div><div class="skeleton skTitle"></div></div>
          {/each}
        </div>
      {:else if tag_mergedResults.length > 0}
        <VirtualGrid
          class="resultGrid"
          label={t('browse.resultsLabel')}
          items={tag_mergedResults}
          key={(m) => m.id}
          minItemWidth={110 * cardScale(settingsState.settings.libraryCardSize)}
          estimateHeight={(w) => w * 1.5 + 44}
          resetKey={`${T.activeTags.join()}|${T.activeStatuses.join()}|${T.tagMode}`}
          initialAnchor={browseScroll.tag}
          onAnchorChange={(a) => browseScroll.tag = a}
        >
          {#snippet item(m, _i, tabindex, width, onScreen)}
            <BrowseCard manga={m} {tabindex} coverWidth={width} {onScreen} onclick={() => onPreview(m)} />
          {/snippet}
          {#snippet footer(cols)}
            {#if T.paging.loadingMore || (T.storedLoading && T.stored.length > 0)}
              <div class="skRow" style:grid-template-columns="repeat({cols}, minmax(0, 1fr))">
                {#each Array(cols) as _, i (i)}
                  <div class="skCard"><div class="skeleton skCover"></div><div class="skeleton skTitle"></div></div>
                {/each}
              </div>
            {:else if T.hasMore}
              <div class="loadMoreRow">
                <button class="loadMoreBtn" onclick={() => T.loadMore()}>{t("browse.common.loadMore")}</button>
              </div>
            {/if}
          {/snippet}
        </VirtualGrid>
      {:else}
        <div class="empty">
          <p class="emptyText">{t("browse.common.noResults")}</p>
          <p class="emptyHint">
            {#if T.activeTags.length > 1 && T.tagMode === "AND"}{t("browse.tag.noResultsHintAnd")}
            {:else}{t("browse.tag.noResultsHint")}
            {/if}
          </p>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .splitSearchWrap      { display: flex; align-items: center; gap: var(--sp-1); padding: var(--sp-2) var(--sp-3); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .splitSearchIcon      { color: var(--text-faint); flex-shrink: 0; }
  .splitSearchInput     { flex: 1; background: none; border: none; outline: none; font-size: var(--text-xs); color: var(--text-primary); font-family: var(--font-ui); min-width: 0; }
  .splitSearchInput::placeholder { color: var(--text-faint); }
  .splitSearchClear     { color: var(--text-faint); font-size: 13px; line-height: 1; background: none; border: none; cursor: pointer; padding: 2px; transition: color var(--t-base); }
  .splitSearchClear:hover { color: var(--text-muted); }
  .splitSectionLabel    { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wider); text-transform: uppercase; color: var(--text-faint); padding: var(--sp-2) var(--sp-3) var(--sp-1); pointer-events: none; user-select: none; }
  .splitSectionLabelSpaced { margin-top: var(--sp-2); border-top: 1px solid var(--border-dim); padding-top: var(--sp-3); }
  .tagActiveBar         { display: flex; align-items: flex-start; gap: var(--sp-2); padding: var(--sp-2) var(--sp-4); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; flex-wrap: wrap; }
  .tagPillRow           { display: flex; flex-wrap: wrap; gap: var(--sp-1); flex: 1; min-width: 0; }
  .tagPill              { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; background: var(--accent-muted); border: 2px solid var(--edge-accent-dim); border-radius: var(--radius-sm); font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--accent-fg); }
  .tagPillStatus        { background: color-mix(in srgb, var(--color-info, #4a90d9) 12%, transparent); border-color: color-mix(in srgb, var(--color-info, #4a90d9) 30%, transparent); color: var(--color-info, #4a90d9); }
  .tagPillRemove        { color: currentColor; opacity: 0.6; font-size: 13px; line-height: 1; background: none; border: none; cursor: pointer; padding: 0; transition: opacity var(--t-base); }
  .tagPillRemove:hover  { opacity: 1; }
  .tagBarRight          { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .tagModeToggle        { display: flex; border: 2px solid var(--edge-dim); border-radius: var(--radius-md); overflow: hidden; }
  .tagModeBtn           { display: flex; align-items: center; gap: 4px; padding: 4px 8px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); background: none; border: none; border-right: 1px solid var(--border-dim); cursor: pointer; transition: color var(--t-base), background var(--t-base); }
  .tagModeBtn:last-child { border-right: none; }
  .tagModeBtn:hover     { color: var(--text-muted); background: var(--bg-raised); }
  .tagModeBtnActive     { color: var(--accent-fg); background: var(--accent-muted); }
  .tagModeBtnActive:hover { color: var(--accent-fg); background: var(--accent-muted); }
  .tagClearAll          { display: flex; align-items: center; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); padding: 4px 8px; border-radius: var(--radius-md); border: 2px solid var(--edge-dim); background: none; cursor: pointer; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  .tagClearAll:hover    { color: var(--color-error); border-color: color-mix(in srgb, var(--color-error) 24%, transparent); background: var(--color-error-bg, color-mix(in srgb, var(--color-error) 8%, transparent)); }
  .tagCheckMark         { font-size: var(--text-xs); color: var(--accent-fg); margin-left: auto; }
  .skRow                { display: grid; gap: var(--sp-4); margin-top: var(--sp-4); }
  .loadMoreRow          { display: flex; justify-content: center; padding: var(--sp-4) 0 var(--sp-2); }
  .loadMoreBtn          { font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); background: none; border: 2px solid var(--edge-dim); border-radius: var(--radius-md); padding: 6px 20px; cursor: pointer; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  .loadMoreBtn:hover    { color: var(--text-muted); border-color: var(--edge-strong); background: var(--bg-raised); }
  .skeleton             { position: relative; overflow: hidden; border-radius: var(--radius-sm); background: var(--bg-raised); }
  .skeleton::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, var(--bg-overlay, color-mix(in srgb, var(--bg-raised) 80%, var(--text-primary) 6%)), transparent); transform: translateX(-100%); animation: gpu-shimmer 1.6s ease-in-out infinite; }
  .skCover              { aspect-ratio: 2/3; width: 100%; border-radius: var(--radius-md); }
  .empty                { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sp-2); padding: var(--sp-8); }
  .emptyHint            { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); margin: 0; }
</style>
