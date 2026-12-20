<script lang="ts">
  import { isInLibrary, setInLibrary } from "#lib/state/library.svelte.ts";
  import { untrack }             from "svelte";
  import { PagedCollection }     from "#lib/core/paging/pagedCollection.ts";
  import { tsunagu }             from "#lib/server-adapters/tsunagu/index.ts";
  import { settingsState }       from "#lib/state/settings.svelte.ts";
  import { scaledCardWidth } from "#lib/core/grid/cardSize.ts";
  import { seriesState }     from "#lib/state/series.svelte.ts";
  import { shouldHideNsfw } from "#lib/core/util.ts";
  import { dedupeMangaById } from "#lib/core/titles.ts";
  import MediaItem from "#lib/components/shared/manga/MediaItem.svelte";
  import { browseBadges } from "#lib/core/mediaInfo.ts";
  import VirtualGrid from "#lib/components/shared/ui/VirtualGrid.svelte";
  import ContextMenu             from "#lib/components/shared/ui/ContextMenu.svelte";
  import { ArrowLeftIcon, BookmarkSimpleIcon, CircleNotchIcon } from "phosphor-svelte";
  import type { Manga, Source }  from "#lib/types/index.ts";
  import { toBrowseManga, toSource, coverFirst } from "#lib/components/browse/lib/searchFilter.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import {
    INITIAL_PAGES, MAX_SOURCES,
    parseTags, tagsLabel, matchesAllTags,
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
  let loadingSources         = $state(true);
  let ctx: { x: number; y: number; manga: Manga } | null = $state(null);
  let abortCtrl: AbortController | null = null;

  // Searches each source for the first tag; the other tags are matched on the results.
  const network = new PagedCollection<Manga>({
    keys:       (m) => [m.id],
    firstPages: INITIAL_PAGES,
    onChange:   (s) => { net = s; },
  });
  let net = $state.raw(network.snapshot);
  const sourceManga    = $derived(net.items);
  const loadingInitial = $derived(loadingSources || net.loading);
  const loadingMore    = $derived(net.loadingMore);

  const filtered = $derived.by(() => {
    const libMatches = libraryManga.filter((m) => matchesAllTags(m, tags) && !shouldHideNsfw(m as any, settingsState.settings));
    const libIds     = new Set(libMatches.map((m) => m.id));
    return coverFirst(dedupeMangaById([...libMatches, ...sourceManga.filter((m) => !libIds.has(m.id) && !shouldHideNsfw(m as any, settingsState.settings))]));
  });

  const hasMoreNetwork = $derived(net.hasMore);

  $effect(() => { const f = genre; if (f) untrack(() => load(f)); });

  function load(filter: string) {
    abortCtrl?.abort();
    const ctrl = new AbortController();
    abortCtrl  = ctrl;
    loadingSources = true;
    libraryManga   = [];
    network.reset();

    const pt = parseTags(filter)[0] ?? "";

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

    tsunagu.installedExtensions().then((exts) => {
      if (ctrl.signal.aborted) return;
      const srcs: Source[] = exts.filter((e) => e.installed).map(toSource).slice(0, MAX_SOURCES);
      network.start(srcs.map((src) => ({
        id: src.id,
        async fetch(page, signal) {
          const result = await tsunagu.search(src.id, pt, page, undefined, signal);
          return { items: result.results.map((r) => toBrowseManga(r, src.id, undefined, src.contentType)), hasNextPage: result.hasNextPage };
        },
      }))).catch(console.error);
    }).catch(() => {}).finally(() => { if (!ctrl.signal.aborted) loadingSources = false; });
  }

  function loadMore() {
    network.loadMore().catch(console.error);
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

  $effect(() => () => { abortCtrl?.abort(); network.dispose(); });

  // Columns follow the Card size setting; covers are requested at the width a column really is.
  const minCardWidth = $derived(scaledCardWidth(140, settingsState.settings.cardSize));
  let cellWidth = $state(0);
</script>

<div class="root">
  <div class="header">
    <button class="back" onclick={onBack}>
      <ArrowLeftIcon size={13} weight="light" /><span>{t("common.back")}</span>
    </button>
    <span class="title">{label}</span>
    {#if !loadingInitial || filtered.length > 0}
      <span class="result-count">{t("browse.genre.resultCount", { shown: filtered.length, total: `${filtered.length}${hasMoreNetwork ? "+" : ""}` })}</span>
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
    {#snippet genreCard(m: Manga)}
      <MediaItem manga={m} badges={browseBadges(isInLibrary(m))} coverWidth={cellWidth || undefined} onclick={() => { seriesState.previewManga = m }} oncontextmenu={(e) => { e.stopPropagation(); openCtx(e, m); }} />
    {/snippet}
    {#snippet genreFooter()}
      {#if hasMoreNetwork}
        <div class="show-more-cell">
          <button class="show-more-btn" onclick={loadMore} disabled={loadingMore}>
            {#if loadingMore}<CircleNotchIcon size={13} weight="light" class="anim-spin" /> {t("common.loading")}{:else}{t("browse.genre.showMore")}{/if}
          </button>
        </div>
      {/if}
    {/snippet}
    <VirtualGrid
      class="genre-vgrid"
      aria-label={genre}
      items={filtered}
      key={(m) => m.id}
      minItemWidth={minCardWidth}
      bind:cellWidth
      estimateHeight={(w) => w * 1.5 + 44}
      item={genreCard}
      footer={genreFooter}
      resetKey={genre}
    />
  {/if}
</div>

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
  :global(.genre-vgrid) { flex: 1; padding: var(--sp-5) var(--sp-6) var(--sp-6); --vg-gap: var(--sp-4); }
  .show-more-cell { grid-column: 1/-1; display: flex; justify-content: center; padding: var(--sp-2) 0 var(--sp-4); }
  .show-more-btn { display: flex; align-items: center; gap: var(--sp-2); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 7px 20px; border-radius: var(--radius-md); background: var(--bg-raised); color: var(--text-muted); border: 1px solid var(--border-dim); cursor: pointer; transition: color var(--t-base), border-color var(--t-base); }
  .show-more-btn:hover:not(:disabled) { color: var(--text-secondary); border-color: var(--border-strong); }
  .show-more-btn:disabled { opacity: 0.5; cursor: default; }
</style>