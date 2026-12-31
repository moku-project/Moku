<script lang="ts">
  import { untrack }            from "svelte";
  import { page }               from "$app/state";
  import { goto }               from "$app/navigation";
  import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";
  import { seriesState }    from "#lib/state/series.svelte.ts";
  import { toSource }           from "#lib/core/browse.ts";
  import { browsePopular }      from "#lib/state/browse.svelte.ts";
  import type { Source } from "#lib/types/index.ts";
  import { LOCAL_SOURCE_ID } from "#lib/types/extension.ts";
  import { canonicalLang, LANG_ALL } from "#lib/core/lang.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  import KeywordTab from "#lib/components/browse/KeywordTab.svelte";
  import TagTab     from "#lib/components/browse/TagTab.svelte";
  import SourceTab  from "#lib/components/browse/SourceTab.svelte";
  import TabBar     from "#lib/components/shared/ui/TabBar.svelte";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";
  import { contentTypeLabel } from "#lib/components/shared/contentTypes.ts";
  import EmptyState, { type EmptyStateProps } from "#lib/components/shared/ui/EmptyState.svelte";

  interface Props {
    initialTab?:          "keyword" | "tag" | "source";
    preselectedSourceId?: string;
  }
  let { initialTab, preselectedSourceId }: Props = $props();

  const SEARCH_TABS = ["keyword", "tag", "source"] as const;
  type SearchTab = typeof SEARCH_TABS[number];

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


  extensionsState.load();
  const allSourcesRaw = $derived(extensionsState.installed.map(toSource));
  const localSource: Source = $derived({
    id:             LOCAL_SOURCE_ID,
    name:           "Local source",
    lang:           "local",
    displayName:    t("browse.search.localSource"),
    iconUrl:        "",
    isNsfw:         false,
    isConfigurable: false,
    supportsLatest: false,
    contentType:    "MANGA",
  });

  const contentTypeFilter = $derived(settingsState.settings.contentTypeFilter ?? "all");
  const allSources = $derived(
    contentTypeFilter === "all"
      ? allSourcesRaw
      : allSourcesRaw.filter((s) => s.contentType === contentTypeFilter)
  );

  // Searching needs sources, so with none for this type say why instead of showing a blank tab.
  const noSources = $derived.by((): EmptyStateProps | null => {
    if (extensionsState.loading || allSources.length) return null;
    if (extensionsState.error)
      return { title: t("browse.empty.loadFailed"), hint: extensionsState.error, actions: [{ label: t("common.retry"), onclick: () => extensionsState.load(true) }] };
    const getExtensions = { label: t("browse.empty.getExtensions"), onclick: () => goto("/extensions") };
    if (allSourcesRaw.length) {
      const type = t(contentTypeLabel(contentTypeFilter));
      return { title: t("browse.empty.noType", { type }), hint: t("browse.empty.noTypeHint", { count: allSourcesRaw.length }),
        actions: [{ label: t("browse.empty.showAll"), onclick: () => updateSettings({ contentTypeFilter: "all" }) }, getExtensions] };
    }
    return { title: t("browse.empty.none"), hint: t("browse.empty.noneHint"), actions: [getExtensions] };
  });

  const preferredLang    = $derived(canonicalLang(settingsState.settings.preferredExtensionLang ?? LANG_ALL));
  const availableLangs   = $derived(Array.from(new Set<string>(allSources.map((s) => s.lang))).sort());
  const hasMultipleLangs = $derived(availableLangs.length > 1);

  $effect(() => {
    const ct = contentTypeFilter;
    untrack(() => browsePopular.syncContentType(ct));
  });

  $effect(() => {
    if (page.url.pathname !== "/browse") return;
    const tab = urlTab;
    const sources = allSources;
    if (!sources.length) return;
    untrack(() => {
      if (tab === "keyword") browsePopular.start(sources);
    });
  });
</script>

<div class="root">
  <div class="header">
    <span class="heading">{t("common.search")}</span>

    <TabBar tabs={SEARCH_TABS} active={urlTab} onselect={setTab}>
      {#snippet tab(id)}
        {#if id === "keyword"}
          <svg width="11" height="11" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
            <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
          </svg>
          {t("browse.search.tabKeyword")}
        {:else if id === "tag"}
          <svg width="11" height="11" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
            <path d="M224,104H200l8-48a8,8,0,0,0-15.79-2.67L183.79,104H136l8-48a8,8,0,0,0-15.79-2.67L119.79,104H72a8,8,0,0,0,0,16h45.33L105.6,200H56a8,8,0,0,0,0,16H103l-8,48a8,8,0,0,0,15.79,2.67L119.21,216H168l-8,48a8,8,0,0,0,15.79,2.67L184.21,216H232a8,8,0,0,0,0-16H186.67l11.73-80H224a8,8,0,0,0,0-16Zm-69.33,96H101.6L113.33,120h53.07Z"/>
          </svg>
          {t("browse.search.tabTags")}
        {:else}
          <svg width="11" height="11" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
            <path d="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z"/>
          </svg>
          {t("browse.search.tabSources")}
        {/if}
      {/snippet}
    </TabBar>
  </div>

  {#if noSources && urlTab !== "source"}
    <div class="empty"><EmptyState {...noSources} /></div>
  {:else if urlTab === "keyword"}
    <KeywordTab
      {allSources}
      {availableLangs}
      {hasMultipleLangs}
      loadingSources={extensionsState.loading}
      {pendingPrefill}
      popularResults={browsePopular.results}
      popularLoading={browsePopular.loading}
      onPopularLoadMore={() => browsePopular.more()}
      query={urlQuery}
      onQueryChange={setQuery}
      onPrefillConsumed={() => { pendingPrefill = ""; }}
      onPreview={(m) => { seriesState.previewManga = m }}
    />
  {:else if urlTab === "tag"}
    <TagTab
      {allSources}
      onPreview={(m) => { seriesState.previewManga = m }}
    />
  {:else}
    <SourceTab
      {allSources}
      {availableLangs}
      loadingSources={extensionsState.loading}
      {localSource}
      {preselectedSourceId}
      onPreview={(m) => { seriesState.previewManga = m }}
    />
  {/if}
</div>

<style>
  .root   { display: flex; flex-direction: column; height: 100%; overflow: hidden; animation: screenIn 0.24s var(--ease-out) backwards; }
  .header { position: relative; z-index: var(--z-header); display: flex; align-items: center; gap: var(--sp-4); padding: var(--sp-4) var(--sp-6); flex-shrink: 0; border-bottom: 1px solid var(--border-dim); }
  .empty  { flex: 1; display: flex; }
  .heading { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; flex-shrink: 0; margin-right: auto; }
</style>
