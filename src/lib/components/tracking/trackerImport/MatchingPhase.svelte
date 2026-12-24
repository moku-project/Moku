<script lang="ts">
  import { ArrowRight, Pause, Sparkle, CircleNotch, Check, Warning, Books } from "phosphor-svelte";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import ExtensionIcon from "#lib/components/extensions/ExtensionIcon.svelte";
  import TrackerLogo from "#lib/components/tracking/TrackerLogo.svelte";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { contentTypeIcon } from "#lib/components/shared/contentTypes.ts";
  import { statusLabel } from "#lib/state/trackers.svelte.ts";
  import { displayTitle, displaySub } from "./utils";
  import type { TrackerImportSession } from "./session.svelte.ts";

  interface Props {
    session: TrackerImportSession;
  }
  let { session }: Props = $props();

  const progressWord = $derived(t(`media.${session.mode}.abbr`));
  const KindIcon = $derived(contentTypeIcon(session.importKind));
  const search = $derived(session.searchProgress);
  const imports = $derived(session.importProgress);
</script>

<div class="review-header">
  <div class="review-route">
    <div class="review-source">
      <TrackerLogo trackerKey={session.trackerKey} size={16} />
      <span class="review-source-name">{session.trackerName}</span>
    </div>
    <ArrowRight size={14} weight="light" style="color:var(--text-faint);flex-shrink:0" />
    {#if session.targetSource}
      <div class="review-source">
        <div class="source-icon-wrap small">
          <ExtensionIcon src={session.targetSource.iconUrl} alt={session.targetSource.name} class="source-icon" size={20} />
        </div>
        <span class="review-source-name">{session.targetSource.displayName}</span>
      </div>
    {:else if session.stubImport}
      <div class="review-source">
        <div class="source-icon-wrap small logo">
          <KindIcon size={12} weight="light" />
        </div>
        <span class="review-source-name">{t('trackerImport.libraryOnly')}</span>
      </div>
    {/if}
  </div>

  {#if session.phase === "matching"}
    <div class="review-progress-row">
      <div class="review-progress-bar">
        <div class="review-progress-fill" style="transform:scaleX({search.total ? search.done / search.total : 0})"></div>
      </div>
      <span class="review-progress-label">
        {#if search.done < search.total}
          {t('trackerImport.searchingProgress', { done: search.done, total: search.total })}
        {:else}
          {t('trackerImport.matchSummary', { found: session.foundCount, link: session.linkCount, already: session.alreadyCount, missing: session.noMatchCount })}
        {/if}
      </span>
      <button class="stop-btn" onclick={() => session.stopWork()} title={t('trackerImport.stopMatching')}>
        <Pause size={11} weight="fill" /> {t('trackerImport.stop')}
      </button>
    </div>
  {:else}
    <div class="review-progress-row">
      <div class="review-progress-bar">
        <div class="review-progress-fill" style="transform:scaleX({imports.total ? imports.done / imports.total : 0})"></div>
      </div>
      <span class="review-progress-label">{session.dryRun ? t('trackerImport.dryRunProgress', { done: imports.done, total: imports.total }) : t('trackerImport.importingProgress', { done: imports.done, total: imports.total })}</span>
      <button class="stop-btn" onclick={() => session.stopWork()} title={t('trackerImport.stopImport')}>
        <Pause size={11} weight="fill" /> {t('trackerImport.stop')}
      </button>
    </div>
  {/if}
</div>

<div class="entry-list">
  {#each session.entries as entry}
    <div class="entry-row" class:entry-imported={entry.status === "imported"} class:entry-failed={entry.status === "failed"} class:entry-already={entry.status === "already"}>
      <div class="entry-cover-wrap">
        <Thumbnail src={entry.remote.coverUrl ?? ""} alt={displayTitle(entry.remote)} class="entry-cover" />
      </div>
      <div class="entry-info">
        <span class="entry-title">
          <span class="entry-title-text">{displayTitle(entry.remote)}</span>
          {#if entry.fresh}<span class="new-pill">{t('trackerImport.newPill')}</span>{/if}
        </span>
        {#if displaySub(entry.remote)}
          <span class="entry-sub">{displaySub(entry.remote)}</span>
        {/if}
        {#if (entry.status === "link" || entry.status === "imported") && entry.libraryMatch}
          <span class="entry-match">
            <Books size={9} weight="fill" style="color:var(--accent-fg);flex-shrink:0" />
            {t(entry.status === "link" ? 'trackerImport.linkToLibrary' : 'trackerImport.linkedToLibrary', { title: entry.libraryMatch.title })}
          </span>
        {:else if entry.status === "found" && entry.match}
          <span class="entry-match">
            <Sparkle size={9} weight="fill" style="color:var(--accent-fg);flex-shrink:0" />
            {entry.match.title}
            <span class="entry-sim">{Math.round(entry.similarity * 100)}%</span>
            <span class="entry-prog">{progressWord} {entry.remote.progress}</span>
          </span>
        {:else if entry.status === "found"}
          <span class="entry-match">{t('trackerImport.libraryStub', { unit: progressWord, progress: entry.remote.progress })}</span>
        {:else if entry.status === "no-match"}
          <span class="entry-no-match">{t('trackerImport.noMatchFound')}</span>
        {:else if entry.status === "already"}
          <span class="entry-already-label">{t('trackerImport.alreadyInLibrary')}</span>
        {:else if entry.status === "skipped"}
          <span class="entry-no-match">{t('trackerImport.skipped')}</span>
        {:else if entry.status === "searching"}
          <span class="entry-searching">{t('trackerImport.searching')}</span>
        {:else if entry.status === "imported"}
          <span class="entry-done">{session.dryRun ? t('trackerImport.wouldImport') : t('trackerImport.imported')}</span>
        {:else if entry.status === "failed"}
          <span class="entry-fail">{entry.error ?? t('trackerImport.failed')}</span>
        {:else if !displaySub(entry.remote)}
          <span class="entry-searching">{statusLabel(entry.remote.statusValue, session.tracker, session.importKind)} · {progressWord} {entry.remote.progress}</span>
        {/if}
      </div>
      <div class="entry-status">
        {#if entry.status === "searching"}
          <CircleNotch size={13} weight="light" class="anim-spin" style="color:var(--text-faint)" />
        {:else if (entry.status === "found" && entry.match) || (entry.status === "link" && entry.libraryMatch)}
          <div class="entry-cover-match">
            <Thumbnail src={entry.libraryMatch?.thumbnailUrl ?? entry.match?.thumbnailUrl ?? ""} alt={entry.libraryMatch?.title ?? entry.match?.title ?? ""} class="entry-match-cover" />
          </div>
        {:else if entry.status === "imported"}
          <Check size={13} weight="bold" style="color:var(--color-success)" />
        {:else if entry.status === "failed"}
          <Warning size={13} weight="light" style="color:var(--color-error)" />
        {:else if entry.status === "already"}
          <Check size={13} weight="light" style="color:var(--text-faint)" />
        {/if}
      </div>
    </div>
  {/each}
</div>

<style>
  .review-header { padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; display: flex; flex-direction: column; gap: var(--sp-2); }
  .review-route { display: flex; align-items: center; gap: var(--sp-2); }
  .review-source { display: flex; align-items: center; gap: var(--sp-2); min-width: 0; }
  .review-source-name { font-size: var(--text-xs); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: var(--weight-medium); }
  .review-progress-row { display: flex; align-items: center; gap: var(--sp-3); }
  .review-progress-bar { flex: 1; height: 3px; background: var(--bg-overlay); border-radius: var(--radius-full); overflow: hidden; }
  .review-progress-fill { height: 100%; background: var(--accent); border-radius: var(--radius-full); transform-origin: left center; transition: transform 0.3s ease; }
  .review-progress-label { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; flex-shrink: 0; }
  .stop-btn { display: flex; align-items: center; gap: 4px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 3px 8px; border-radius: var(--radius-sm); background: none; color: var(--text-muted); border: 1px solid var(--edge-dim); cursor: pointer; flex-shrink: 0; }
  .stop-btn:hover { color: var(--color-error); border-color: var(--edge-error); background: var(--bg-raised); }

  .entry-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: var(--sp-2); display: flex; flex-direction: column; gap: 1px; }
  .entry-row { display: flex; align-items: center; gap: var(--sp-3); padding: 7px var(--sp-3); border-radius: var(--radius-md); border: 1px solid transparent; transition: background var(--t-fast); }
  .entry-row:hover { background: var(--bg-raised); }
  .entry-imported { opacity: 0.5; }
  .entry-already { opacity: 0.65; }
  .entry-failed { border-color: color-mix(in srgb, var(--color-error) 15%, transparent); background: color-mix(in srgb, var(--color-error) 4%, transparent); }
  .entry-match { display: flex; align-items: center; gap: 4px; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .entry-sim { background: var(--bg-overlay); border: 1px solid var(--edge-dim); border-radius: var(--radius-sm); padding: 0 4px; font-size: 9px; flex-shrink: 0; }
  .entry-prog { flex-shrink: 0; }
  .entry-status { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
  .entry-cover-match { width: 24px; height: 36px; border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-raised); border: 1px solid var(--edge-dim); flex-shrink: 0; }
  :where(.entry-cover-match) :global(.entry-match-cover) { width: 100%; height: 100%; object-fit: cover; }
</style>
