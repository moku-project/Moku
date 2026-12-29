<script lang="ts">
  import { Play, ArrowRight, BookOpen, Clock } from 'phosphor-svelte'
  import { timeAgo, dateTime } from '#lib/core/util.ts'
  import Thumbnail from '#lib/components/shared/manga/Thumbnail.svelte'
  import { historyState } from '#lib/state/history.svelte.ts'
  import type { ReadSession } from '#lib/types/history.ts'
  import { t } from '#lib/i18n/index.svelte.ts'

  let {
    onresume,
    onviewhistory,
    onopenlibrary,
  }: {
    onresume:      (session: ReadSession) => void
    onviewhistory: () => void
    onopenlibrary: () => void
  } = $props()

  const entries = $derived(
    historyState.sessions
      .filter((s, i, arr) => arr.findIndex(x => x.mangaId === s.mangaId) === i)
      .slice(0, 5)
  )
</script>

<div class="section">
  <div class="section-header">
    <span class="section-title"><Clock size={10} weight="bold" /> {t('home.feed.title')}</span>
    {#if entries.length > 0}
      <button class="see-all" onclick={onviewhistory}>
        {t('home.feed.fullHistory')} <ArrowRight size={9} weight="bold" />
      </button>
    {/if}
  </div>

  <div class="list">
    {#if entries.length > 0}
      {#each entries as entry (entry.id)}
        <button class="row" onclick={() => onresume(entry)}>
          <Thumbnail src={entry.thumbnailUrl} alt={entry.mangaTitle} class="row-thumb" width={40} contentType={entry.contentType} />
          <div class="row-info">
            <span class="row-title">{entry.mangaTitle}</span>
            <span class="row-sub">
              {entry.endChapterName}{entry.endPage > 1 ? t('home.feed.pageSuffix', { page: entry.endPage }) : ''}
            </span>
          </div>
          <span class="row-time" title={dateTime(entry.endedAt)}>{timeAgo(entry.endedAt)}</span>
          <span class="row-play"><Play size={10} weight="fill" /></span>
        </button>
      {/each}
    {:else if !historyState.loaded}
      {#each Array(3) as _, i (i)}
        <div class="row row-skeleton" aria-hidden="true">
          <div class="skeleton thumb-skeleton"></div>
          <div class="row-info">
            <div class="skeleton line-skeleton" style:width="60%"></div>
            <div class="skeleton line-skeleton" style:width="35%"></div>
          </div>
        </div>
      {/each}
    {:else}
      <div class="empty">
        <BookOpen size={18} weight="light" />
        <span class="empty-text">{t('home.feed.empty')}</span>
        <button class="empty-cta" onclick={onopenlibrary}>
          <BookOpen size={12} weight="light" /> {t('home.feed.startReading')}
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .section { border-top: 1px solid var(--border-dim); flex-shrink: 0; }

  .section-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: var(--sp-3) var(--sp-4) var(--sp-2);
  }
  .section-title {
    display: inline-flex; align-items: center; gap: var(--sp-2);
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase;
  }
  .see-all {
    display: flex; align-items: center; gap: 4px;
    font-family: var(--font-ui); font-size: var(--text-xs);
    letter-spacing: var(--tracking-wide); text-transform: uppercase;
    color: var(--text-faint); background: none; border: none; cursor: pointer; padding: 0;
    transition: color var(--t-base);
  }
  .see-all:hover { color: var(--accent-fg); }

  .list { display: flex; flex-direction: column; padding: 0 var(--sp-3) var(--sp-2); overflow: hidden; min-height: 188px; }

  .row {
    display: flex; align-items: center; gap: var(--sp-3);
    padding: 7px var(--sp-2); border-radius: var(--radius-md);
    border: 2px solid transparent; background: none;
    text-align: left; cursor: pointer; width: 100%;
    transition: background var(--t-fast), border-color var(--t-fast);
  }
  .row:hover { background: var(--bg-raised); border-color: var(--edge-dim); }
  .row:hover .row-play { color: var(--accent-fg); }
  .row-skeleton { pointer-events: none; }
  .thumb-skeleton { width: 33px; height: 48px; flex-shrink: 0; border-radius: var(--radius-sm); }
  .line-skeleton { height: 12px; border-radius: var(--radius-sm); }

  :where(.row) :global(.row-thumb) {
    width: 33px; height: 48px; border-radius: var(--radius-sm);
    object-fit: cover; flex-shrink: 0; border: 2px solid var(--edge-dim);
  }
  .row-info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; min-width: 0; }
  .row-title {
    font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-secondary);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .row-sub {
    font-family: var(--font-ui); font-size: var(--text-sm); color: var(--text-muted);
    letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .row-time {
    font-family: var(--font-ui); font-size: var(--text-sm);
    color: var(--text-faint); letter-spacing: var(--tracking-wide); flex-shrink: 0;
  }
  /* Color, not opacity or a fade: in WebKit either repaints the whole list per row crossed. */
  .row-play { color: transparent; flex-shrink: 0; }

  .empty {
    flex: 1;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--sp-2); padding: var(--sp-6) var(--sp-4);
    color: var(--text-faint);
  }
  .empty-text {
    font-family: var(--font-ui); font-size: var(--text-sm);
    letter-spacing: var(--tracking-wide);
  }
  .empty-cta {
    display: inline-flex; align-items: center; gap: 6px;
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 6px 14px; border-radius: var(--radius-full);
    background: var(--bg-raised); border: 2px solid var(--edge-dim);
    color: var(--text-muted); cursor: pointer;
    transition: background var(--t-base), color var(--t-base), border-color var(--t-base);
  }
  .empty-cta:hover { color: var(--text-primary); border-color: var(--edge-strong); }
</style>