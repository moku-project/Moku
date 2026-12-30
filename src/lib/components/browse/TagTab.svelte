<script lang="ts">
  import { untrack }             from "svelte";
  import { settingsState }       from "#lib/state/settings.svelte.ts";
  import { typeOf }              from "#lib/core/browse.ts";
  import { browseTag, browseScroll, tagFilter } from "#lib/state/browse.svelte.ts";
  import { errorToast }          from "#lib/state/notifications.svelte.ts";
  import { tsunagu }             from "#lib/server-adapters/tsunagu/index.ts";
  import ResultsGrid             from "#lib/components/browse/ResultsGrid.svelte";
  import type { Manga, Source }  from "#lib/types/index.ts";
  import type { ContentType, TitleTag } from "#lib/server-adapters/types.ts";
  import { t }                   from "#lib/i18n/index.svelte.ts";
  import { SERIES_STATUSES, seriesStatusLabel } from "#lib/core/util.ts";

  interface Props {
    allSources: Source[];
    onPreview:  (m: Manga) => void;
  }
  let { allSources, onPreview }: Props = $props();

  const T = browseTag;
  const F = tagFilter;
  const THEMES_SHOWN = 12;
  let tagQuery = $state("");
  let allTags  = $state<TitleTag[]>([]);
  let found    = $state<TitleTag[] | null>(null);

  const contentType = $derived(typeOf(settingsState.settings.contentTypeFilter));
  const genres = $derived(allTags.filter((g) => g.kind === "GENRE" || g.kind === "DEMOGRAPHIC"));
  const themes = $derived(allTags.filter((g) => g.kind === "THEME").slice(0, THEMES_SHOWN));
  const hasFilters = $derived(F.tags.length > 0 || F.statuses.length > 0);

  function loadTags(type: ContentType | undefined, search: string, limit: number, set: (tags: TitleTag[]) => void, delay = 0) {
    const ac = new AbortController();
    const timer = setTimeout(() => {
      tsunagu.titleTags(type, search, limit, ac.signal).then(set, (e) => {
        if (!ac.signal.aborted) errorToast(t("browse.tag.tagsFailed"), e);
      });
    }, delay);
    return () => { clearTimeout(timer); ac.abort(); };
  }

  $effect(() => loadTags(contentType, "", 500, (tags) => allTags = tags));

  $effect(() => {
    const q = tagQuery.trim();
    if (!q) { found = null; return; }
    return loadTags(contentType, q, 40, (tags) => found = tags, 200);
  });

  $effect(() => {
    const filter  = { tags: F.tags, statuses: F.statuses, contentType };
    const sources = allSources;
    untrack(() => T.run(filter, sources));
  });

  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
</script>

{#snippet option(label: string, on: boolean, onclick: () => void, count = 0)}
  <button class="splitItem" class:splitItemActive={on} {onclick}>
    <span class="splitItemLabel">{label}</span>
    {#if on}<span class="tagCheckMark">✓</span>{:else if count > 0}<span class="tagCount">{count}</span>{/if}
  </button>
{/snippet}

{#snippet tagList(label: string, tags: TitleTag[])}
  <div class="splitDivider"></div>
  <p class="splitSectionLabel">{label}</p>
  {#each tags as tag (tag.name)}
    {@render option(tag.name, F.tags.includes(tag.name), () => F.tags = toggle(F.tags, tag.name), tag.count)}
  {/each}
  {#if tags.length === 0}
    <p class="splitEmpty">{t("browse.tag.noMatchingGenres")}</p>
  {/if}
{/snippet}

{#snippet pill(label: string, onremove: () => void)}
  <span class="tagPill">
    {label}
    <button class="tagPillRemove" title={t("browse.tag.removeFilter", { name: label })} onclick={onremove}>×</button>
  </span>
{/snippet}

<div class="splitRoot">
  <div class="splitSidebar">
    <div class="splitSearchWrap">
      <svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" class="splitSearchIcon" aria-hidden="true">
        <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
      </svg>
      <input bind:value={tagQuery} class="splitSearchInput" placeholder={t("browse.tag.filterPlaceholder")} />
      {#if tagQuery}
        <button class="splitSearchClear" title={t("common.clear")} onclick={() => (tagQuery = "")}>×</button>
      {/if}
    </div>
    <div class="splitList">
      <p class="splitSectionLabel">{t("browse.tag.status")}</p>
      {#each SERIES_STATUSES as value (value)}
        {@render option(seriesStatusLabel(value) ?? value, F.statuses.includes(value), () => F.statuses = toggle(F.statuses, value))}
      {/each}
      {#if found}
        {@render tagList(t("browse.tag.matches"), found)}
      {:else}
        {@render tagList(t("browse.tag.genre"), genres)}
        {#if themes.length}{@render tagList(t("browse.tag.themes"), themes)}{/if}
      {/if}
    </div>
  </div>

  <div class="splitContent">
    {#if !hasFilters}
      <div class="emptyState">
        <svg width="32" height="32" viewBox="0 0 256 256" fill="currentColor" class="emptyIcon" aria-hidden="true">
          <path d="M224,104H200l8-48a8,8,0,0,0-15.79-2.67L183.79,104H136l8-48a8,8,0,0,0-15.79-2.67L119.79,104H72a8,8,0,0,0,0,16h45.33L105.6,200H56a8,8,0,0,0,0,16H103l-8,48a8,8,0,0,0,15.79,2.67L119.21,216H168l-8,48a8,8,0,0,0,15.79,2.67L184.21,216H232a8,8,0,0,0,0-16H186.67l11.73-80H224a8,8,0,0,0,0-16Zm-69.33,96H101.6L113.33,120h53.07Z"/>
        </svg>
        <p class="emptyText">{t("browse.tag.emptyTitle")}</p>
        <p class="emptyHint">{t("browse.tag.emptyHint")}</p>
      </div>
    {:else}
      <div class="splitContentHeader">
        <div class="tagPillRow">
          {#each F.statuses as status (status)}
            {@render pill(seriesStatusLabel(status) ?? status, () => F.statuses = toggle(F.statuses, status))}
          {/each}
          {#each F.tags as tag (tag)}
            {@render pill(tag, () => F.tags = toggle(F.tags, tag))}
          {/each}
        </div>
        {#if T.loading && T.shown.length === 0}
          <svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" class="anim-spin" style="color:var(--text-faint)" aria-hidden="true">
            <path d="M232,128a104,104,0,0,1-208,0c0-41,23.81-78.36,60.66-95.27a8,8,0,0,1,6.68,14.54C60.15,61.59,40,93.27,40,128a88,88,0,0,0,176,0c0-34.73-20.15-66.41-51.34-80.73a8,8,0,0,1,6.68-14.54C208.19,49.64,232,87,232,128Z"/>
          </svg>
        {:else}
          <span class="splitResultCount">{t("browse.tag.resultCount", { shown: `${T.shown.length}${T.hasMore ? "+" : ""}` })}</span>
        {/if}
      </div>

      <ResultsGrid
        items={T.shown}
        loading={T.loading}
        onEndReached={() => T.more()}
        failed={T.failed}
        onRetry={() => T.retryMore()}
        initialAnchor={browseScroll.tag}
        onAnchorChange={(a) => browseScroll.tag = a}
        {onPreview}
      >
        {#snippet empty()}
          <div class="emptyState">
            <p class="emptyText">{t("browse.common.noResults")}</p>
            <p class="emptyHint">{t(F.tags.length > 1 ? "browse.tag.noResultsHintAnd" : "browse.tag.noResultsHint")}</p>
          </div>
        {/snippet}
      </ResultsGrid>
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
  .splitSectionLabel    { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wider); text-transform: uppercase; color: var(--text-faint); padding: var(--sp-2) var(--sp-3) var(--sp-1); margin: 0; user-select: none; }
  .splitDivider         { height: 1px; background: var(--border-dim); margin: var(--sp-2) var(--sp-2) var(--sp-1); }
  .tagCount             { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); margin-left: auto; font-variant-numeric: tabular-nums; }
  .tagCheckMark         { font-size: var(--text-xs); color: var(--accent-fg); margin-left: auto; }
  .tagPillRow           { display: flex; flex-wrap: wrap; gap: var(--sp-1); flex: 1; min-width: 0; }
  .tagPill              { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; background: var(--accent-muted); border: 2px solid var(--edge-accent-dim); border-radius: var(--radius-sm); font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--accent-fg); }
  .tagPillRemove        { color: currentColor; opacity: 0.6; font-size: 13px; line-height: 1; background: none; border: none; cursor: pointer; padding: 0; transition: opacity var(--t-base); }
  .tagPillRemove:hover  { opacity: 1; }
</style>
