<script lang="ts">
  import { onMount }                          from "svelte";
  import { X, LinkSimple, LinkBreak, Sparkle } from "phosphor-svelte";
  import { settingsState, updateSettings }      from "#lib/state/settings.svelte.ts";
  import { addToast }                           from "#lib/state/notifications.svelte.ts";
  import { GraphQLError }                       from "#lib/graphql/client.ts";
  import Thumbnail                              from "#lib/components/shared/manga/Thumbnail.svelte";
  import type { Manga }                         from "#lib/types/index.ts";
  import type { DuplicateTitle }                from "#lib/server-adapters/types.ts";
  import { t }                                  from "#lib/i18n/index.svelte.ts";

  interface Props {
    manga:    Manga;
    allManga: Manga[];
    onClose:  () => void;
    /**
     * Merging titles on the server, given by servers that keep several sources per title: the same series
     * on two sources becomes one title instead of a link on this device. The server suggests titles that
     * look like the same work, and refuses titles matched to different works unless forced.
     */
    merge?: {
      suggest: () => Promise<DuplicateTitle[]>;
      dismiss: (otherMediaId: string) => Promise<void>;
      merge:   (otherMediaId: string, force: boolean) => Promise<void>;
    };
  }

  let { manga, allManga, onClose, merge: titleMerge }: Props = $props();

  const mergeMode = $derived(!!titleMerge);
  let pendingMerge = $state<string | null>(null);
  let merging      = $state<string | null>(null);
  // The server said this one is matched to a different work; the next click merges anyway.
  let forceMerge   = $state<string | null>(null);
  let serverSuggestions = $state<DuplicateTitle[]>([]);

  onMount(() => {
    titleMerge?.suggest().then(s => { serverSuggestions = s; }).catch(() => {});
  });

  function mediaIdOf(m: Manga): string | null {
    return m.mediaId ?? m.libraryEntryId ?? (/^\d+$/.test(m.id) ? m.id : null);
  }

  async function merge(other: Manga) {
    const id = mediaIdOf(other);
    if (!titleMerge || !id) return;
    const force = forceMerge === other.id;
    if (!force && pendingMerge !== other.id) { pendingMerge = other.id; forceMerge = null; return; }
    merging = other.id;
    try {
      await titleMerge.merge(id, force);
      // The two are one title now; a link between them on this device says nothing more.
      unlinkManga(manga.id, other.id);
      onClose();
    } catch (e) {
      if (e instanceof GraphQLError && e.code === "DIFFERENT_WORKS") forceMerge = other.id;
      else addToast({ kind: "error", title: t("series.sources.failed"), body: e instanceof Error ? e.message : String(e) });
    } finally {
      merging = null;
      pendingMerge = null;
    }
  }

  async function dismiss(other: Manga) {
    const id = mediaIdOf(other);
    if (!titleMerge || !id) return;
    try {
      await titleMerge.dismiss(id);
      serverSuggestions = serverSuggestions.filter(s => s.mediaId !== id);
    } catch (e) {
      addToast({ kind: "error", title: t("series.sources.failed"), body: e instanceof Error ? e.message : String(e) });
    }
  }

  let query = $state("");

  function titleSimilarity(a: string, b: string): number {
    const norm = (s: string) =>
      s.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(Boolean);
    const wa = new Set(norm(a));
    const wb = new Set(norm(b));
    if (!wa.size || !wb.size) return 0;
    const intersection = [...wa].filter(w => wb.has(w)).length;
    return intersection / new Set([...wa, ...wb]).size;
  }

  function linkManga(idA: string, idB: string) {
    if (idA === idB) return;
    const links = { ...settingsState.settings.mangaLinks };
    links[idA] = [...new Set([...(links[idA] ?? []), idB])];
    links[idB] = [...new Set([...(links[idB] ?? []), idA])];
    updateSettings({ mangaLinks: links });
  }

  function unlinkManga(idA: string, idB: string) {
    const links = { ...settingsState.settings.mangaLinks };
    links[idA] = (links[idA] ?? []).filter(id => id !== idB);
    links[idB] = (links[idB] ?? []).filter(id => id !== idA);
    if (!links[idA].length) delete links[idA];
    if (!links[idB].length) delete links[idB];
    updateSettings({ mangaLinks: links });
  }

  const linkedIds = $derived(settingsState.settings.mangaLinks?.[manga.id] ?? []);

  const others = $derived(allManga.filter(m => m.id !== manga.id));

  // When merging, the server's suggestions: matched to the same metadata entry, or a name alike enough.
  const mergeSuggestions = $derived.by(() => {
    const byMediaId = new Map(others.map(m => [mediaIdOf(m), m]));
    return serverSuggestions.flatMap(s => {
      const m = byMediaId.get(s.mediaId);
      return m ? [{ manga: m, score: s.score, certain: s.certain }] : [];
    });
  });

  const suggestions = $derived.by(() => {
    if (mergeMode) return mergeSuggestions;
    if (linkedIds.length === others.length) return [];
    return others
      .filter(m => !linkedIds.includes(m.id))
      .map(m => ({ manga: m, score: titleSimilarity(manga.title, m.title), certain: false }))
      .filter(r => r.score >= 0.65)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  });

  const searchResults = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return others
      .filter(m => m.title.toLowerCase().includes(q))
      .slice(0, 30);
  });

  const linked = $derived(others.filter(m => linkedIds.includes(m.id)));

  function toggle(other: Manga) {
    if (mergeMode) { void merge(other); return; }
    if (linkedIds.includes(other.id)) unlinkManga(manga.id, other.id);
    else linkManga(manga.id, other.id);
  }
</script>

{#snippet rowIcon(m: Manga, isLinked: boolean)}
  <span class="row-icon">
    {#if mergeMode && merging === m.id}…
    {:else if mergeMode && forceMerge === m.id}<span class="confirm-merge">{t("shared.seriesLink.confirmForce")}</span>
    {:else if mergeMode && pendingMerge === m.id}<span class="confirm-merge">{t("shared.seriesLink.confirmMerge")}</span>
    {:else if isLinked && !mergeMode}<LinkBreak size={14} />
    {:else}<LinkSimple size={14} />{/if}
  </span>
{/snippet}

<div
  class="backdrop"
  role="presentation"
  onclick={(e) => { if (e.target === e.currentTarget) onClose(); }}
  onkeydown={(e) => e.key === "Escape" && onClose()}
>
  <div class="modal" role="dialog" aria-label={mergeMode ? t("shared.seriesLink.mergeTitle") : t("shared.seriesLink.title")}>
    <div class="header">
      <span class="title">{mergeMode ? t("shared.seriesLink.mergeTitle") : t("shared.seriesLink.title")}</span>
      <button class="close-btn" onclick={onClose}><X size={14} weight="light" /></button>
    </div>

    <p class="hint">{mergeMode ? t("shared.seriesLink.mergeHint") : t("shared.seriesLink.hint")}</p>

    <div class="search-wrap">
      <input class="search" placeholder={t("shared.seriesLink.searchPlaceholder")} bind:value={query} />
    </div>

    <div class="list">
      {#if query.trim()}
        {#if searchResults.length === 0}
          <p class="empty">{t("shared.seriesLink.noResults")}</p>
        {:else}
          {#each searchResults as m (`${m.extensionId}-${m.sourceEntryId}`)}
            {@const isLinked = linkedIds.includes(m.id)}
            <button class="row" class:row-linked={isLinked} onclick={() => toggle(m)}>
              <Thumbnail src={m.thumbnailUrl} alt={m.title} class="thumb" contentType={m.contentType} />
              <div class="info">
                <span class="manga-title">{m.title}</span>
                {#if m.sourceName || m.source?.displayName}<span class="source">{m.sourceName ?? m.source?.displayName}</span>{/if}
              </div>
              {@render rowIcon(m, isLinked)}
            </button>
          {/each}
        {/if}

      {:else}
        {#if linked.length > 0}
          <p class="section-label">{t("shared.seriesLink.linked")}</p>
          {#each linked as m (m.id)}
            <button class="row row-linked" onclick={() => toggle(m)}>
              <Thumbnail src={m.thumbnailUrl} alt={m.title} class="thumb" contentType={m.contentType} />
              <div class="info">
                <span class="manga-title">{m.title}</span>
                {#if m.sourceName || m.source?.displayName}<span class="source">{m.sourceName ?? m.source?.displayName}</span>{/if}
              </div>
              {@render rowIcon(m, true)}
            </button>
          {/each}
        {/if}

        {#if suggestions.length > 0}
          <p class="section-label">
            <Sparkle size={10} weight="fill" style="color:var(--accent)" />
            {t("shared.seriesLink.suggested")}
          </p>
          {#each suggestions as { manga: m, score, certain } (m.id)}
            <div class="row-wrap">
              <button class="row" onclick={() => toggle(m)}>
                <Thumbnail src={m.thumbnailUrl} alt={m.title} class="thumb" contentType={m.contentType} />
                <div class="info">
                  <span class="manga-title">{m.title}</span>
                  {#if m.sourceName || m.source?.displayName}<span class="source">{m.sourceName ?? m.source?.displayName}</span>{/if}
                </div>
                {#if certain}
                  <span class="same-work" title={t("shared.seriesLink.sameWorkHint")}>{t("shared.seriesLink.sameWork")}</span>
                {:else}
                  <span class="sim-bar">
                    <span class="sim-fill" style="width:{Math.round(score * 100)}%"></span>
                  </span>
                {/if}
                {@render rowIcon(m, false)}
              </button>
              {#if mergeMode}
                <button class="not-same" onclick={() => dismiss(m)} title={t("shared.seriesLink.notSameHint")}>{t("shared.seriesLink.notSame")}</button>
              {/if}
            </div>
          {/each}
        {/if}

        {#if linked.length === 0 && suggestions.length === 0}
          <p class="empty">{t("shared.seriesLink.noSuggestions")}</p>
        {/if}
      {/if}
    </div>
  </div>
</div>

<style>
  .confirm-merge { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--accent-fg); white-space: nowrap; }
  .row-wrap { display: flex; align-items: center; gap: var(--sp-1); }
  .row-wrap > .row { flex: 1; min-width: 0; }
  .same-work {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); white-space: nowrap;
    padding: 1px 6px; border-radius: var(--radius-full);
    background: var(--accent-muted); border: 1px solid var(--accent-dim); color: var(--accent-fg);
  }
  .not-same {
    flex-shrink: 0; margin-right: var(--sp-3);
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); white-space: nowrap;
    padding: 3px 8px; border-radius: var(--radius-sm);
    border: 1px solid var(--border-dim); background: none; color: var(--text-faint); cursor: pointer;
  }
  .not-same:hover { color: var(--text-primary); border-color: var(--border-strong); }
  .backdrop {
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.72);
    z-index: var(--z-settings);
    display: flex; align-items: center; justify-content: center;
    backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
    animation: fadeIn 0.12s ease both;
  }
  .modal {
    width: min(460px, calc(100vw - 48px));
    max-height: 70vh;
    display: flex; flex-direction: column;
    background: var(--bg-surface);
    border: 1px solid var(--border-base); border-radius: var(--radius-xl);
    overflow: hidden;
    box-shadow: 0 24px 64px rgba(0,0,0,0.6);
    animation: scaleIn 0.14s ease both;
  }
  .header {
    display: flex; align-items: center; justify-content: space-between;
    padding: var(--sp-4) var(--sp-5);
    border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0;
  }
  .title {
    font-size: var(--text-sm); font-weight: var(--weight-medium);
    color: var(--text-secondary);
  }
  .close-btn {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border-radius: var(--radius-sm);
    color: var(--text-faint); background: none; border: none; cursor: pointer;
    transition: color var(--t-base), background var(--t-base);
  }
  .close-btn:hover { color: var(--text-muted); background: var(--bg-raised); }
  .hint {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: var(--text-faint); letter-spacing: var(--tracking-wide);
    line-height: var(--leading-snug);
    padding: var(--sp-3) var(--sp-5) 0;
    flex-shrink: 0;
  }
  .search-wrap {
    padding: var(--sp-3) var(--sp-4);
    border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0;
  }
  .search {
    width: 100%; background: var(--bg-raised);
    border: 1px solid var(--border-dim); border-radius: var(--radius-md);
    padding: 6px 10px; color: var(--text-primary);
    font-size: var(--text-sm); outline: none;
    transition: border-color var(--t-base);
  }
  .search:focus { border-color: var(--border-strong); }
  .list {
    flex: 1; overflow-y: auto;
    padding: var(--sp-2);
    scrollbar-width: none;
  }
  .list::-webkit-scrollbar { display: none; }
  .section-label {
    display: flex; align-items: center; gap: var(--sp-1);
    font-family: var(--font-ui); font-size: 9px;
    color: var(--text-faint); letter-spacing: var(--tracking-wider);
    text-transform: uppercase;
    padding: var(--sp-3) var(--sp-3) var(--sp-1);
  }
  .empty {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: var(--text-faint); padding: var(--sp-4) var(--sp-3);
    text-align: center; letter-spacing: var(--tracking-wide);
  }
  .row {
    display: flex; align-items: center; gap: var(--sp-3);
    width: 100%; padding: 8px var(--sp-3);
    border-radius: var(--radius-md); border: none;
    background: none; text-align: left; cursor: pointer;
    transition: background var(--t-fast);
  }
  .row:hover { background: var(--bg-raised); }
  .row-linked { background: var(--accent-muted) !important; }
  :where(.row) :global(.thumb) { width: 34px; height: 48px; border-radius: var(--radius-sm); object-fit: cover; flex-shrink: 0; border: 1px solid var(--border-dim); }
  .info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; min-width: 0; }
  .manga-title { font-size: var(--text-sm); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .source { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .sim-bar {
    width: 36px; height: 3px;
    background: var(--bg-overlay); border-radius: var(--radius-full);
    overflow: hidden; flex-shrink: 0;
  }
  .sim-fill { display: block; height: 100%; background: var(--accent); border-radius: var(--radius-full); }
  .row-icon { display: flex; align-items: center; color: var(--text-faint); flex-shrink: 0; opacity: 0.6; transition: opacity var(--t-base); }
  .row:hover .row-icon { opacity: 1; }
  .row-linked .row-icon { color: var(--accent-fg); opacity: 1; }

  @keyframes fadeIn  { from { opacity: 0 }                         to { opacity: 1 } }
  @keyframes scaleIn { from { opacity: 0; transform: scale(0.97) } to { opacity: 1; transform: scale(1) } }
</style>