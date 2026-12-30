<script lang="ts">
  import { slide } from "svelte/transition";
  import { ms } from "#lib/core/ui/motion.ts";
  import { CaretUp, CaretDown, Trash, ArrowClockwise, ArrowLineUp, ArrowLineDown, ArrowsDownUp } from "phosphor-svelte";
  import SeriesGroupCard from "#lib/components/downloads/SeriesGroupCard.svelte";
  import DownloadItem    from "#lib/components/downloads/DownloadItem.svelte";
  import ContextMenu, { type MenuEntry } from "#lib/components/shared/ui/ContextMenu.svelte";
  import { askConfirm } from "#lib/state/ask.svelte.ts";
  import { downloadStore } from "#lib/state/downloads.svelte.ts";
  import { libraryState } from "#lib/state/library.svelte.ts";
  import type { ContentType, Download } from "#lib/server-adapters/types.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import type { SelectKeys } from "#lib/core/selection.ts";

  interface Props {
    queue:      Download[];
    loading:    boolean;
    isRunning:  boolean;
    dequeueing: Set<string>;
    selected:   Set<string>;
    limit?:     number;
    onRemove: (chapterId: string) => void;
    onRetry:  (chapterId: string) => void;
    onSelect: (chapterId: string, keys: SelectKeys) => void;
  }

  const {
    queue, loading, isRunning, dequeueing, selected, limit,
    onRemove, onRetry, onSelect,
  }: Props = $props();

  let seriesCtx = $state<{ x: number; y: number; group: SeriesDownloadGroup } | null>(null);

  export interface SeriesDownloadGroup {
    mangaId:           string;
    mangaTitle:        string;
    thumbnailUrl:      string;
    contentType:       ContentType | undefined;
    items:             Download[];
    seriesPct:         number;
    activeChapter:     Download | null;
    activeChapterPct:  number;
    activeChapterName: string;
    isDownloading:     boolean;
    hasError:          boolean;
  }

  const seriesGroups = $derived((() => {
    const map = new Map<string, Download[]>();
    for (const item of queue) {
      const mId = item.mediaId ?? "";
      if (!map.has(mId)) map.set(mId, []);
      map.get(mId)!.push(item);
    }

    const groups: SeriesDownloadGroup[] = [];
    for (const [mangaId, items] of map.entries()) {
      const manga = libraryState.items.find(m => m.id === mangaId) ?? null;
      const title = manga?.title ?? t("downloads.unknownSeries");
      const thumb = manga?.thumbnailUrl ?? "";

      const totalProg = items.reduce((sum, i) => sum + (i.progress ?? 0), 0);
      const seriesPct = Math.round((totalProg / items.length) * 100);

      const downloading = items.find(i => i.status === "DOWNLOADING");
      const active = downloading ?? items.find(i => (i.progress ?? 0) > 0) ?? items[0];
      const activePct = active ? Math.round((active.progress ?? 0) * 100) : 0;

      groups.push({
        mangaId,
        mangaTitle:        title,
        thumbnailUrl:      thumb,
        contentType:       manga?.contentType,
        items,
        seriesPct,
        activeChapter:     active,
        activeChapterPct:  activePct,
        activeChapterName: active ? (active.chapter.title ?? t("downloads.chapter")) : "",
        isDownloading:     items.some(i => i.status === "DOWNLOADING"),
        hasError:          items.some(i => i.status === "FAILED"),
      });
    }

    return groups;
  })());

  const shownGroups = $derived(limit != null ? seriesGroups.slice(0, limit) : seriesGroups);

  function retrySeries(items: Download[], e: MouseEvent) {
    e.stopPropagation();
    items.filter(i => i.status === "FAILED").forEach(i => onRetry(i.chapterId));
  }

  function openSeriesCtx(e: MouseEvent, group: SeriesDownloadGroup) {
    e.preventDefault();
    e.stopPropagation();
    seriesCtx = { x: e.clientX, y: e.clientY, group };
  }

  async function confirmRemoveSeries(group: SeriesDownloadGroup) {
    const ok = await askConfirm({
      title:  t("downloads.removeSeriesConfirmTitle"),
      body:   t("downloads.removeSeriesConfirmBody", { title: group.mangaTitle }),
      action: t("common.remove"),
    });
    if (ok) group.items.forEach((i) => onRemove(i.chapterId));
  }

  function buildSeriesCtxItems(group: SeriesDownloadGroup): MenuEntry[] {
    return [
      {
        label: t("downloads.moveUp"),
        icon: CaretUp,
        onClick: () => downloadStore.moveSeries(group.items, "up"),
      },
      {
        label: t("downloads.moveDown"),
        icon: CaretDown,
        onClick: () => downloadStore.moveSeries(group.items, "down"),
      },
      { separator: true },
      {
        label: t("downloads.moveSeriesToTop"),
        icon: ArrowLineUp,
        onClick: () => downloadStore.moveSeriesToEdge(group.items, "top"),
      },
      {
        label: t("downloads.moveSeriesToBottom"),
        icon: ArrowLineDown,
        onClick: () => downloadStore.moveSeriesToEdge(group.items, "bottom"),
      },
      {
        label: t("downloads.reverseChapterOrder"),
        icon: ArrowsDownUp,
        onClick: () => downloadStore.reverseSeriesOrder(group.items),
      },
      { separator: true },
      {
        label: t("downloads.removeSeriesDownloads"),
        icon: Trash,
        danger: true,
        onClick: () => confirmRemoveSeries(group),
      },
    ];
  }
</script>

{#if loading}
  <div class="list">
    {#each Array(3) as _, i (i)}
      <div class="sk-row">
        <div class="sk-thumb skeleton"></div>
        <div class="sk-info">
          <div class="skeleton sk-title"></div>
          <div class="skeleton sk-chapter"></div>
          <div class="sk-progress-row">
            <div class="skeleton sk-bar"></div>
            <div class="skeleton sk-pages"></div>
          </div>
        </div>
      </div>
    {/each}
  </div>
{:else if queue.length === 0}
  <div class="empty">{t("downloads.queueEmpty")}</div>
{:else}
  <div class="list">
    {#each shownGroups as group (group.mangaId)}
      <div transition:slide={{ duration: ms(160) }}>
        <SeriesGroupCard
          title={group.mangaTitle} thumbnailUrl={group.thumbnailUrl} contentType={group.contentType} count={group.items.length}
          active={group.isDownloading} oncontextmenu={(e) => openSeriesCtx(e, group)}
        >
          {#snippet info()}
            {#if group.activeChapter}
              <div class="series-prog-container">
                <div class="prog-item">
                  <span class="prog-label" title={t("downloads.currentChapterTitle", { name: group.activeChapterName })}>
                    {t("downloads.currentChapter", { name: group.activeChapterName })}
                  </span>
                  <div class="prog-track">
                    <div class="prog-fill" style="transform: scaleX({group.activeChapterPct / 100})"></div>
                  </div>
                  <span class="prog-pct">{group.activeChapterPct}%</span>
                </div>
              </div>
            {/if}
          {/snippet}
          {#snippet actions()}
            <div class="series-actions">
              {#if group.hasError}
                <button class="action-btn retry" onclick={(e) => retrySeries(group.items, e)} title={t("downloads.retryErrors")}>
                  <ArrowClockwise size={12} weight="bold" />
                </button>
              {/if}
              <button
                class="action-btn remove"
                onclick={(e) => { e.stopPropagation(); confirmRemoveSeries(group); }}
                title={t("downloads.removeSeriesDownloads")}
              >
                <Trash size={13} weight="light" />
              </button>
            </div>
          {/snippet}
          {#each group.items as item (item.chapterId)}
            <div transition:slide={{ duration: ms(160) }}>
              <DownloadItem
                {item}
                isActive={isRunning && item.status === "DOWNLOADING"}
                isRemoving={dequeueing.has(item.chapterId)}
                isSelected={selected.has(item.chapterId)}
                {onRemove}
                {onRetry}
                {onSelect}
              />
            </div>
          {/each}
        </SeriesGroupCard>
      </div>
    {/each}
  </div>
{/if}

{#if seriesCtx}
  <ContextMenu
    x={seriesCtx.x}
    y={seriesCtx.y}
    items={buildSeriesCtxItems(seriesCtx.group)}
    onClose={() => seriesCtx = null}
  />
{/if}

<style>
  .list  { display: flex; flex-direction: column; gap: var(--sp-3); }
  .empty { display: flex; align-items: center; justify-content: center; height: 160px; color: var(--text-faint); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); }


  .series-prog-container { display: flex; flex-direction: column; gap: 3px; margin-top: 2px; }
  .prog-item { display: flex; align-items: center; gap: var(--sp-2); }
  .prog-label { font-family: var(--font-ui); font-size: 10px; color: var(--text-muted); min-width: 85px; max-width: 160px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; }
  .prog-track { flex: 1; height: 3px; background: var(--border-base); border-radius: var(--radius-full); overflow: hidden; }
  .prog-fill { height: 100%; background: var(--accent); transform-origin: left center; transition: transform 0.3s ease; }
  .prog-pct { font-family: var(--font-ui); font-size: 10px; font-weight: 600; color: var(--accent-fg); min-width: 28px; text-align: right; flex-shrink: 0; }

  .series-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .action-btn { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: var(--radius-sm); color: var(--text-faint); background: none; border: none; cursor: pointer; padding: 0; transition: color var(--t-base), background var(--t-base); }
  .action-btn:hover { color: var(--text-primary); background: var(--bg-overlay); }
  .action-btn.remove:hover { color: var(--color-error); background: var(--color-error-bg); }
  .action-btn.retry:hover  { color: var(--accent-fg); background: var(--accent-muted); }


  .skeleton {
    border-radius: var(--radius-sm);
    position: relative;
    overflow: hidden;
    background: color-mix(in srgb, var(--bg-overlay) 90%, var(--text-primary) 6%);
  }
  .skeleton::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--bg-overlay) 76%, var(--text-primary) 16%), transparent); transform: translateX(-100%); animation: gpu-shimmer 1.45s ease-in-out infinite; }

  .sk-row          { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3); background: var(--bg-raised); border: 1px solid var(--edge-dim); border-radius: var(--radius-md); pointer-events: none; }
  .sk-thumb        { width: 36px; height: 54px; flex-shrink: 0; }
  .sk-info         { flex: 1; display: flex; flex-direction: column; gap: 5px; overflow: hidden; min-width: 0; }
  .sk-title        { height: 12px; width: clamp(120px, 55%, 280px); }
  .sk-chapter      { height: 10px; width: clamp(80px, 35%, 200px); }
  .sk-progress-row { display: flex; align-items: center; gap: var(--sp-2); }

</style>
