<script lang="ts">
  import { cardScale } from "#lib/core/ui/cardSize.ts";
  import { untrack }            from "svelte";
  import { browseSource, browseScroll } from "#lib/components/browse/lib/browseState.svelte.ts";
  import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";
  import BrowseCard             from "#lib/components/browse/BrowseCard.svelte";
  import VirtualGrid            from "#lib/components/shared/ui/VirtualGrid.svelte";
  import ExtensionIcon          from "#lib/components/extensions/ExtensionIcon.svelte";
  import ContextMenu            from "#lib/components/shared/ui/ContextMenu.svelte";
  import { PushPin, PushPinSlash, ArrowRight } from "phosphor-svelte";
  import type { Manga, Source } from "#lib/types/index.ts";
  import { canonicalLang, langBadge, LANG_ALL } from "#lib/core/lang.ts";
  import { holdForMenu } from "#lib/core/ui/touchscreen.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    allSources:           Source[];
    availableLangs:       string[];
    loadingSources:       boolean;
    localSource:          Source | null;
    onPreview:            (m: Manga) => void;
    preselectedSourceId?: string;
  }
  let { allSources, availableLangs, loadingSources, localSource, onPreview, preselectedSourceId }: Props = $props();

  const preferredLang = $derived(canonicalLang(settingsState.settings.preferredExtensionLang ?? LANG_ALL));

  const S = browseSource;

  let ctx_x      = $state(0);
  let ctx_y      = $state(0);
  let ctx_source: Source | null = $state(null);

  const pinnedIds     = $derived(settingsState.settings.pinnedSourceIds ?? []);
  const pinnedSources = $derived(
    pinnedIds
      .map((id: string) => allSources.find((s) => s.id === id))
      .filter((s: Source | undefined): s is Source => !!s)
  );

  $effect(() => {
    if (!preselectedSourceId || !allSources.length || S.preselected === preselectedSourceId) return;
    const target = allSources.find((s) => s.id === preselectedSourceId);
    if (target) untrack(() => { S.preselected = preselectedSourceId; S.select(target); });
  });

  $effect(() => {
    const active = S.activeSource;
    if (active && active.id !== localSource?.id && allSources.length && !allSources.some((s) => s.id === active.id)) {
      untrack(() => S.deselect());
    }
  });

  $effect(() => {
    if (!allSources.length) return;
    const langs = new Set(allSources.map((s) => s.lang));
    untrack(() => {
      if (!S.langInitialized) {
        S.langInitialized = true;
        if (S.selectedLang === LANG_ALL && preferredLang !== LANG_ALL && langs.has(preferredLang)) {
          S.selectedLang = preferredLang;
        }
      } else if (S.selectedLang !== LANG_ALL && !langs.has(S.selectedLang)) {
        S.selectedLang = langs.has(preferredLang) ? preferredLang : LANG_ALL;
      }
    });
  });

  const src_visibleSources = $derived.by(() => {
    if (S.selectedLang !== LANG_ALL) {
      return allSources.filter((s) => s.lang === S.selectedLang);
    }
    const map = new Map<string, Source>();
    for (const s of allSources) {
      const existing = map.get(s.name);
      if (!existing) { map.set(s.name, s); continue; }
      const existingPref = existing.lang === preferredLang;
      const newPref      = s.lang === preferredLang;
      if (newPref && !existingPref) map.set(s.name, s);
      else if (!existingPref && !newPref && s.lang < existing.lang) map.set(s.name, s);
    }
    return Array.from(map.values());
  });

  function openCtx(e: MouseEvent, src: Source) {
    e.preventDefault();
    ctx_x = e.clientX; ctx_y = e.clientY; ctx_source = src;
  }
  function closeCtx() { ctx_source = null; }

  function togglePinnedSource(id: string) {
    const current = settingsState.settings.pinnedSourceIds ?? [];
    const next = current.includes(id) ? current.filter((x: string) => x !== id) : [...current, id];
    updateSettings({ pinnedSourceIds: next });
  }
</script>

<div class="splitRoot">
  <div class="splitSidebar">
    <div class="srcLangRow">
      <span class="langPocketLabel">{t("browse.source.language")}</span>
      <select class="langSelect" bind:value={S.selectedLang}>
        <option value={LANG_ALL}>{t("common.all")}</option>
        {#each availableLangs.filter((l) => l !== LANG_ALL) as lang (lang)}
          <option value={lang}>{langBadge(lang)}{lang === preferredLang ? " ★" : ""}</option>
        {/each}
      </select>
    </div>

    {#if loadingSources}
      <div class="splitLoading">
        <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" class="anim-spin" style="color:var(--text-faint)" aria-hidden="true">
          <path d="M232,128a104,104,0,0,1-208,0c0-41,23.81-78.36,60.66-95.27a8,8,0,0,1,6.68,14.54C60.15,61.59,40,93.27,40,128a88,88,0,0,0,176,0c0-34.73-20.15-66.41-51.34-80.73a8,8,0,0,1,6.68-14.54C208.19,49.64,232,87,232,128Z"/>
        </svg>
      </div>
    {:else}
      <div class="splitList">
        {#if localSource}
          <button
            class="splitItem splitItemSource"
            class:splitItemActive={S.activeSource?.id === localSource.id}
            onclick={() => S.select(localSource)}
            oncontextmenu={(e) => openCtx(e, localSource)}
            use:holdForMenu
          >
            <div class="localSourceIcon">
              <svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
                <path d="M128,20A108,108,0,1,0,236,128,108.12,108.12,0,0,0,128,20Zm0,192a84,84,0,1,1,84-84A84.09,84.09,0,0,1,128,212Zm44-84a44,44,0,1,1-44-44A44.05,44.05,0,0,1,172,128Z"/>
              </svg>
            </div>
            <span class="splitItemLabel">{t("extensions.local.name")}</span>
          </button>
          <div class="localDivider"></div>
        {/if}

        {#if pinnedSources.length > 0}
          <p class="sectionLabel">{t("browse.source.pinned")}</p>
          {#each pinnedSources as src (src.id)}
            <button
              class="splitItem splitItemSource"
              class:splitItemActive={S.activeSource?.id === src.id}
              onclick={() => S.select(src)}
              oncontextmenu={(e) => openCtx(e, src)}
              use:holdForMenu
            >
              <ExtensionIcon src={src.iconUrl} alt="" size={20} class="splitSourceIcon" />
              <span class="splitItemLabel">{src.name}</span>
              <span class="pinIndicator" title={t("browse.source.pinned")}>
                <PushPin size={9} weight="fill" />
              </span>
              {#if src.isNsfw}<span class="nsfwBadge">18+</span>{/if}
            </button>
          {/each}
          <div class="localDivider"></div>
          <p class="sectionLabel">{t("browse.source.allSources")}</p>
        {/if}

        {#each src_visibleSources as src (src.id)}
          <button
            class="splitItem splitItemSource"
            class:splitItemActive={S.activeSource?.id === src.id}
            onclick={() => S.select(src)}
            oncontextmenu={(e) => openCtx(e, src)}
            use:holdForMenu
          >
            <ExtensionIcon src={src.iconUrl} alt="" size={20} class="splitSourceIcon" />
            <span class="splitItemLabel">{src.name}</span>
            {#if S.selectedLang === LANG_ALL}
              <span class="sourceLang">{langBadge(src.lang)}</span>
            {/if}
            {#if src.isNsfw}<span class="nsfwBadge">18+</span>{/if}
          </button>
        {/each}
        {#if src_visibleSources.length === 0}
          <p class="splitEmpty">{t("browse.source.noSourcesForLanguage")}</p>
        {/if}
      </div>
    {/if}
  </div>

  <div class="splitContent">
    {#if !S.activeSource}
      <div class="empty">
        <svg width="32" height="32" viewBox="0 0 256 256" fill="currentColor" class="emptyIcon" aria-hidden="true">
          <path d="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z"/>
        </svg>
        <p class="emptyText">{t("browse.source.emptyTitle")}</p>
        <p class="emptyHint">{t("browse.source.emptyHint")}</p>
      </div>
    {:else}
      <div class="splitContentHeader">
        <div class="splitSourceTitle">
          <ExtensionIcon src={S.activeSource.iconUrl} alt="" size={20} class="splitSourceIcon" />
          <span class="splitContentTitle">{S.activeSource.displayName}</span>
          {#if S.loading}
            <svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" class="anim-spin" style="color:var(--text-faint)" aria-hidden="true">
              <path d="M232,128a104,104,0,0,1-208,0c0-41,23.81-78.36,60.66-95.27a8,8,0,0,1,6.68,14.54C60.15,61.59,40,93.27,40,128a88,88,0,0,0,176,0c0-34.73-20.15-66.41-51.34-80.73a8,8,0,0,1,6.68-14.54C208.19,49.64,232,87,232,128Z"/>
            </svg>
          {:else if S.results.length > 0}
            <span class="splitResultCount">{t("browse.source.resultCount", { count: S.results.length })}</span>
          {/if}
        </div>
      </div>

      <div class="sourceBrowseBar">
        <div class="searchBar" style="flex:1">
          <svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" class="searchIcon" aria-hidden="true">
            <path d="M229.66,218.34l-50.07-50.07a88,88,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.31ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>
          </svg>
          <input
            bind:value={S.query}
            class="searchInput"
            placeholder={t("browse.source.searchPlaceholder", { name: S.activeSource.displayName })}
            onkeydown={(e) => e.key === "Enter" && S.search()}
          />
          {#if S.submitted}
            <button class="clearBtn" title={t("browse.source.clearSearch")} onclick={() => S.clearSearch()}>×</button>
          {/if}
        </div>
        <button class="searchBtn" onclick={() => S.search()} disabled={!S.query.trim() || S.loading}>{t("common.search")}</button>
      </div>

      {#if S.loading && S.results.length === 0}
        <div class="tagGrid" style:--card-min="{110 * cardScale(settingsState.settings.libraryCardSize)}px">
          {#each Array(18) as _, i (i)}
            <div class="skCard"><div class="skeleton skCover"></div><div class="skeleton skTitle"></div></div>
          {/each}
        </div>
      {:else if S.results.length > 0}
        <VirtualGrid
          class="resultGrid"
          label={t('browse.resultsLabel')}
          items={S.results}
          key={(m) => m.id}
          minItemWidth={110 * cardScale(settingsState.settings.libraryCardSize)}
          estimateHeight={(w) => w * 1.5 + 44}
          resetKey={`${S.activeSource.id}|${S.submitted}`}
          initialAnchor={browseScroll.source}
          onAnchorChange={(a) => browseScroll.source = a}
        >
          {#snippet item(m, _i, tabindex, width, onScreen)}
            <BrowseCard manga={m} {tabindex} coverWidth={width} {onScreen} onclick={() => onPreview(m)} />
          {/snippet}
          {#snippet footer()}
            {#if S.paging.hasMore || S.moreFailed}
              <div class="showMoreCell">
                <button
                  class="showMoreBtn"
                  disabled={S.loading}
                  onclick={() => S.more()}
                >
                  {S.loading ? t("common.loading") : S.moreFailed ? t("common.retry") : t("browse.common.loadMore")}
                </button>
              </div>
            {/if}
          {/snippet}
        </VirtualGrid>
      {:else if S.error}
        <div class="empty">
          <p class="emptyText">{t("browse.source.loadErrorTitle")}</p>
          <p class="emptyHint">{S.error}</p>
          <button
            class="searchBtn"
            style="margin-top:var(--sp-3)"
            onclick={() => S.retry()}
          >
            {t("common.retry")}
          </button>
        </div>
      {:else if !S.loading}
        <div class="empty">
          <p class="emptyText">{t("browse.common.noResults")}</p>
          <p class="emptyHint">{t("browse.source.noResultsHint")}</p>
        </div>
      {/if}
    {/if}
  </div>
</div>

{#if ctx_source}
  {@const isPinned = pinnedIds.includes(ctx_source.id)}
  <ContextMenu
    x={ctx_x}
    y={ctx_y}
    onClose={closeCtx}
    items={[
      {
        label: isPinned ? t("browse.source.unpin") : t("browse.source.pin"),
        icon: isPinned ? PushPinSlash : PushPin,
        onClick: () => { togglePinnedSource(ctx_source!.id); },
      },
      { separator: true },
      {
        label: t("browse.source.browse"),
        icon: ArrowRight,
        onClick: () => { S.select(ctx_source!); },
      },
    ]}
  />
{/if}

<style>
  .srcLangRow         { display: flex; align-items: center; justify-content: space-between; padding: var(--sp-2) var(--sp-3); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; gap: var(--sp-2); }
  .langPocketLabel    { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; }
  .langSelect         { appearance: none; -webkit-appearance: none; background: var(--bg-overlay); border: 2px solid var(--edge-dim); border-radius: var(--radius-sm); color: var(--text-secondary); font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 4px 24px 4px 8px; cursor: pointer; max-width: 110px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 256 256'%3E%3Cpath fill='%23888' d='M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 7px center; transition: border-color var(--t-base), background var(--t-base), color var(--t-base); }
  .langSelect:hover   { border-color: var(--edge-strong); background-color: var(--bg-raised); color: var(--text-primary); }
  .langSelect:focus   { outline: none; border-color: var(--edge-accent-dim); color: var(--text-primary); }
  .langSelect option  { background: var(--bg-surface); color: var(--text-secondary); }
  .splitLoading       { flex: 1; display: flex; align-items: center; justify-content: center; padding: var(--sp-6); }
  .localSourceIcon    { width: 20px; height: 20px; border-radius: var(--radius-sm); background: var(--accent-muted); border: 2px solid var(--edge-accent-dim); display: flex; align-items: center; justify-content: center; color: var(--accent-fg); flex-shrink: 0; }
  .localDivider       { height: 1px; background: var(--border-dim); margin: var(--sp-1) var(--sp-2); }
  .splitItemSource    { gap: var(--sp-2); }
  .sectionLabel       { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; padding: var(--sp-2) var(--sp-3) var(--sp-1); margin: 0; }
  .pinIndicator       { display: flex; align-items: center; color: var(--accent-fg); opacity: 0.7; flex-shrink: 0; margin-left: auto; margin-right: 2px; }
  .sourceLang         { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); margin-left: auto; margin-right: 4px; }
  .nsfwBadge          { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--color-error); background: var(--color-error-bg, rgba(180,60,60,0.08)); border: 2px solid rgba(180,60,60,0.15); border-radius: var(--radius-sm); padding: 1px 5px; margin-left: auto; flex-shrink: 0; }
  .splitSourceTitle   { display: flex; align-items: center; gap: var(--sp-2); flex: 1; min-width: 0; }
  :global(.splitSourceIcon) { width: 20px; height: 20px; border-radius: var(--radius-sm); object-fit: cover; flex-shrink: 0; background: var(--bg-raised); }
  :global(.splitSourceIcon.ext-icon-fallback) { border-radius: var(--radius-sm); border: none; }
  .sourceBrowseBar    { display: flex; align-items: center; gap: var(--sp-2); padding: var(--sp-2) var(--sp-4); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .searchBar          { display: flex; align-items: center; gap: var(--sp-2); background: var(--bg-raised); border: 2px solid var(--edge-dim); border-radius: var(--radius-lg); padding: var(--sp-2) var(--sp-3); transition: border-color var(--t-base); }
  .searchBar:focus-within { border-color: var(--edge-strong); }
  .searchIcon         { color: var(--text-faint); flex-shrink: 0; }
  .searchInput        { flex: 1; background: none; border: none; outline: none; font-size: var(--text-sm); color: var(--text-primary); min-width: 0; }
  .searchInput::placeholder { color: var(--text-faint); }
  .clearBtn           { color: var(--text-faint); font-size: 16px; line-height: 1; background: none; border: none; cursor: pointer; padding: 2px; transition: color var(--t-base); }
  .clearBtn:hover     { color: var(--text-muted); }
  .searchBtn          { padding: 6px 14px; border-radius: var(--radius-md); border: 2px solid var(--edge-dim); background: var(--bg-raised); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); color: var(--text-muted); cursor: pointer; transition: background var(--t-base), color var(--t-base), border-color var(--t-base); flex-shrink: 0; }
  .searchBtn:hover:not(:disabled) { background: var(--bg-overlay); color: var(--text-secondary); border-color: var(--edge-strong); }
  .searchBtn:disabled { opacity: 0.4; cursor: default; }
  .showMoreCell       { display: flex; justify-content: center; padding: var(--sp-4) 0 var(--sp-2); }
  .showMoreBtn        { display: inline-flex; align-items: center; gap: var(--sp-1); padding: 5px 12px; border-radius: var(--radius-md); border: 2px solid var(--edge-dim); background: none; font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); color: var(--text-muted); cursor: pointer; transition: background var(--t-base), color var(--t-base), border-color var(--t-base); }
  .showMoreBtn:hover:not(:disabled) { background: var(--bg-raised); color: var(--text-secondary); border-color: var(--edge-strong); }
  .showMoreBtn:disabled { opacity: 0.4; cursor: default; }
  .skeleton           { position: relative; overflow: hidden; border-radius: var(--radius-sm); background: var(--bg-raised); }
  .skeleton::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, var(--bg-overlay, color-mix(in srgb, var(--bg-raised) 80%, var(--text-primary) 6%)), transparent); transform: translateX(-100%); animation: gpu-shimmer 1.6s ease-in-out infinite; }
  .skCover            { aspect-ratio: 2/3; width: 100%; border-radius: var(--radius-md); }
  .empty              { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sp-2); padding: var(--sp-8); }
  .emptyHint          { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); margin: 0; }
</style>
