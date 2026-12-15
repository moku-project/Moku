<script lang="ts">
  import { X } from "phosphor-svelte";
  import { seriesState } from "#lib/state/series.svelte.ts";
  import type { Chapter } from "#lib/types/index.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    mediaId:    string;
    current?:   { chapterId: string; page: number } | null;
    onOpen:     (chapter: Chapter, page: number) => void;
  }
  const { mediaId, current = null, onOpen }: Props = $props();

  const rows = $derived.by(() => {
    const chapters = new Map(seriesState.chaptersFor(mediaId).map(c => [c.id, c]));
    return seriesState.bookmarks
      .filter(b => b.mangaId === mediaId)
      .map(b => ({ b, chapter: chapters.get(b.chapterId) }))
      .sort((x, y) =>
        (x.chapter?.sourceOrder ?? Infinity) - (y.chapter?.sourceOrder ?? Infinity) || x.b.pageNumber - y.b.pageNumber);
  });
</script>

{#if rows.length}
  <ul class="bm-list">
    {#each rows as { b, chapter } (b.chapterId + ":" + b.pageNumber)}
      <li class="bm-row" class:bm-here={current?.chapterId === b.chapterId && current.page === b.pageNumber}>
        <button class="bm-open" disabled={!chapter} onclick={() => chapter && onOpen(chapter, b.pageNumber)}>
          <span class="bm-chapter">{chapter?.name || b.chapterName}</span>
          {#if b.pageNumber > 0}<span class="bm-page">{t("bookmarks.page", { page: b.pageNumber })}</span>{/if}
        </button>
        <button class="bm-remove" aria-label={t("bookmarks.remove")} title={t("bookmarks.remove")}
          onclick={() => seriesState.removeBookmarks(mediaId, b.chapterId, [b.pageNumber])}>
          <X size={11} weight="regular" />
        </button>
      </li>
    {/each}
  </ul>
{:else}
  <p class="bm-empty">{t("bookmarks.empty")}</p>
{/if}

<style>
  .bm-list { list-style: none; margin: 0; padding: 0; max-height: 280px; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; }
  .bm-row { display: flex; align-items: center; border-radius: var(--radius-md); transition: background var(--t-fast); }
  .bm-row:hover { background: var(--bg-overlay); }
  .bm-open {
    flex: 1; min-width: 0; display: flex; align-items: baseline; gap: var(--sp-2);
    padding: 6px var(--sp-2); background: none; border: none; cursor: pointer; text-align: left;
    font-size: var(--text-sm); color: var(--text-secondary);
  }
  .bm-open:disabled { opacity: 0.4; cursor: default; }
  .bm-row:hover .bm-open:not(:disabled) { color: var(--text-primary); }
  .bm-here .bm-open { color: var(--accent-fg); }
  .bm-chapter { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bm-page { flex-shrink: 0; font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); }
  .bm-remove {
    display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    width: 24px; height: 24px; margin-right: 2px; border: none; border-radius: var(--radius-sm);
    background: none; color: var(--text-faint); cursor: pointer; opacity: 0;
    transition: opacity var(--t-fast), color var(--t-fast);
  }
  .bm-row:hover .bm-remove, .bm-remove:focus-visible { opacity: 1; }
  .bm-remove:hover { color: var(--color-error); }
  .bm-empty { margin: 0; padding: var(--sp-2); font-size: var(--text-xs); color: var(--text-faint); }
</style>
