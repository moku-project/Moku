<script lang="ts">
  import { CheckCircle } from "phosphor-svelte";
  import SeriesGroupCard from "#lib/components/downloads/SeriesGroupCard.svelte";
  import { libraryState } from "#lib/state/library.svelte.ts";
  import { timeAgo, formatBytes } from "#lib/core/util.ts";
  import type { ContentType, Download } from "#lib/server-adapters/types.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    completed: Download[];
    loading:   boolean;
    limit?:    number;
  }
  const { completed, loading, limit }: Props = $props();

  interface HistoryGroup {
    mangaId:      string;
    mangaTitle:   string;
    thumbnailUrl: string;
    contentType:  ContentType | undefined;
    items:        Download[];
    totalBytes:   number;
    lastMs:       number;
  }

  function whenMs(iso: string | null): number {
    const ms = iso ? Date.parse(iso) : NaN;
    return Number.isNaN(ms) ? 0 : ms;
  }

  const groups = $derived((() => {
    const library = new Map(libraryState.items.map(m => [m.id, m]));
    const map = new Map<string, Download[]>();
    for (const item of completed) {
      const mId = item.mediaId ?? "";
      if (!map.has(mId)) map.set(mId, []);
      map.get(mId)!.push(item);
    }
    const out: HistoryGroup[] = [];
    for (const [mangaId, items] of map.entries()) {
      const manga = library.get(mangaId) ?? null;
      out.push({
        mangaId,
        mangaTitle:   manga?.title ?? t("recent.unknownSeries"),
        thumbnailUrl: manga?.thumbnailUrl ?? "",
        contentType:  manga?.contentType,
        items,
        totalBytes:   items.reduce((s, i) => s + (i.finalSizeBytes ?? 0), 0),
        lastMs:       items.reduce((m, i) => Math.max(m, whenMs(i.completedAt)), 0),
      });
    }
    return out.sort((a, b) => b.lastMs - a.lastMs);
  })());

  const shown = $derived(limit != null ? groups.slice(0, limit) : groups);
</script>

{#if loading && completed.length === 0}
  <div class="empty">{t("common.loading")}</div>
{:else if completed.length === 0}
  <div class="empty">{t("downloads.historyEmpty")}</div>
{:else}
  <div class="list">
    {#each shown as group (group.mangaId)}
      <SeriesGroupCard title={group.mangaTitle} thumbnailUrl={group.thumbnailUrl} contentType={group.contentType} count={group.items.length}>
        {#snippet info()}
          <div class="series-meta">
            <span class="check"><CheckCircle size={12} weight="fill" /></span>
            {#if group.totalBytes}<span>{formatBytes(group.totalBytes)}</span>{/if}
            {#if group.lastMs}<span>{timeAgo(group.lastMs)}</span>{/if}
          </div>
        {/snippet}
        {#each group.items as item (item.id || item.chapterId)}
          <div class="sub-row">
            <span class="sub-title">{item.chapter.title ?? t("downloads.chapter")}</span>
            <span class="sub-meta">
              {#if item.finalSizeBytes}<span>{formatBytes(item.finalSizeBytes)}</span>{/if}
              {#if whenMs(item.completedAt)}<span class="sub-when">{timeAgo(whenMs(item.completedAt))}</span>{/if}
            </span>
          </div>
        {/each}
      </SeriesGroupCard>
    {/each}
  </div>
{/if}

<style>
  .list  { display: flex; flex-direction: column; gap: var(--sp-3); }
  .empty { display: flex; align-items: center; justify-content: center; height: 160px; color: var(--text-faint); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); }


  .series-meta { display: flex; align-items: center; gap: var(--sp-2); font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .check { color: var(--color-success, var(--accent-fg)); display: flex; }

  .sub-row {
    display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-2) var(--sp-3);
    background: var(--bg-raised); border: 2px solid var(--edge-dim); border-radius: var(--radius-sm);
  }
  .sub-title { flex: 1; font-size: var(--text-xs); color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub-meta { display: flex; align-items: center; gap: var(--sp-2); flex-shrink: 0; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .sub-when { min-width: 52px; text-align: right; }
</style>
