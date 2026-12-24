<script lang="ts">
  import { ArrowRight, Trash, Play } from "phosphor-svelte";
  import SourcePicker from "#lib/components/extensions/SourcePicker.svelte";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { shortDate } from "#lib/core/util.ts";
  import { statusLabel } from "#lib/state/trackers.svelte.ts";
  import { contentTypeIcon, contentTypeLabel } from "#lib/components/shared/contentTypes.ts";
  import type { TrackerImportSession } from "./session.svelte.ts";

  interface Props {
    session: TrackerImportSession;
  }
  let { session }: Props = $props();

  const KindIcon = $derived(contentTypeIcon(session.importKind));

  const statusChips = $derived(session.statuses.map(key => ({ key, label: statusLabel(key, session.tracker, session.importKind) })));
  const statusCounts = $derived.by(() => {
    const prevAll = new Set(Object.values(session.ledger.lastSeen).flat());
    const hasHistory = session.ledger.lastFetchedAt > 0;
    const out: Record<number, { left: number; neu: number; total: number }> = {};
    for (const s of session.statuses) {
      const rows = session.listSnapshot.filter(e => e.statusValue === s);
      const left = rows.filter(e => !session.pulledSet.has(e.remoteId) && !session.linkableSet.has(e.remoteId)).length;
      const neu = hasHistory ? rows.filter(e => !prevAll.has(e.remoteId) && !session.pulledSet.has(e.remoteId)).length : 0;
      out[s] = { left, neu, total: rows.length };
    }
    return out;
  });
  const leftoverTotal = $derived(session.statuses.reduce((n, s) => n + (statusCounts[s]?.left ?? 0), 0));
  const newTotal = $derived(session.statuses.reduce((n, s) => n + (statusCounts[s]?.neu ?? 0), 0));

  function draftSourceName(): string {
    const draft = session.draft;
    if (!draft) return "";
    if (!draft.sourceId) return t('trackerImport.libraryOnly');
    return session.allSources.find(s => s.id === draft.sourceId)?.displayName ?? t('trackerImport.sourceFallback');
  }
</script>

{#if session.draft}
  <div class="resume-banner">
    <div class="resume-copy">
      <span class="resume-title">{t('trackerImport.resumeTitle')}</span>
      <span class="resume-sub">{t('trackerImport.resumeSub', { kind: t(contentTypeLabel(session.importKind)), source: draftSourceName(), done: session.draft.searchDone, total: session.draft.searchTotal })}</span>
    </div>
    <button class="back-btn" onclick={() => session.clearCache()}><Trash size={12} weight="light" /> {t('trackerImport.discard')}</button>
    <button class="migrate-btn" onclick={() => void session.resumeFromDraft()}>
      <Play size={12} weight="bold" /> {t('trackerImport.resume')}
    </button>
  </div>
{/if}
<div class="pick">
  <div class="pick-chrome">
    <div class="phase-label-row">
      <span class="phase-label">{t('trackerImport.typeLabel')}</span>
    </div>
    <div class="kind-seg">
      {#each session.kinds as kind (kind.id)}
        <button class="kind-seg-btn" class:kind-seg-active={session.importKind === kind.id} onclick={() => session.setImportKind(kind.id)}>
          <kind.icon size={12} weight={session.importKind === kind.id ? "fill" : "regular"} /> {t(kind.label)}
        </button>
      {/each}
    </div>
    <div class="phase-label-row">
      <span class="phase-label">{t('trackerImport.statusesLabel')}</span>
    </div>
    <div class="status-chips">
      {#each statusChips as s}
        <button
          class="status-chip"
          class:status-chip-active={session.selectedStatuses.includes(s.key)}
          onclick={() => session.toggleStatus(s.key)}
        >
          {s.label}
          {#if statusCounts[s.key]?.neu}
            <span class="chip-badge chip-badge-new">{t('trackerImport.chipNew', { left: statusCounts[s.key].left, count: statusCounts[s.key].neu })}</span>
          {:else if statusCounts[s.key]?.left}
            <span class="chip-badge">{statusCounts[s.key].left}</span>
          {/if}
        </button>
      {/each}
    </div>
    {#if session.snapshotLoading}
      <p class="list-hint">{t('trackerImport.checkingLists', { tracker: session.trackerName })}</p>
    {:else if session.listSnapshot.length > 0}
      <p class="list-hint">
        {t('trackerImport.notInLibrary', { count: leftoverTotal })}
        {#if newTotal > 0} · {t('trackerImport.newOnTracker', { count: newTotal, tracker: session.trackerName })}{/if}
        {#if session.ledger.lastFetchedAt}
          · {t('trackerImport.lastSync', { date: shortDate(session.ledger.lastFetchedAt) })}
        {/if}
      </p>
    {/if}

    <div class="phase-label-row">
      <span class="phase-label">{t('trackerImport.importIntoLabel')}</span>
    </div>
    <div class="source-list">
      <button class="source-row source-row-library" onclick={() => void session.startMatchRun("stub")}>
        <div class="source-icon-wrap logo">
          <KindIcon size={18} weight="light" />
        </div>
        <div class="source-info">
          <span class="source-name">{t('trackerImport.libraryOnlyNoSource')}</span>
          <span class="source-meta">{t('trackerImport.libraryOnlyDesc', { tracker: session.trackerName })}</span>
        </div>
        <ArrowRight size={13} weight="light" class="source-arrow" />
      </button>
    </div>
  </div>

  <div class="pick-sources">
    <div class="phase-label-row">
      <span class="phase-label">{t('trackerImport.matchOnSourceLabel')}</span>
    </div>
    <SourcePicker sources={session.allSources} loading={extensionsState.loading}
      emptyText={extensionsState.error ?? t(`trackerImport.installSource.${session.importKind}`)}
      onPick={(src) => void session.startMatchRun("search", src)} />
  </div>
</div>

<style>
  .resume-banner {
    display: flex; align-items: center; gap: var(--sp-2);
    padding: var(--sp-3) var(--sp-4);
    border-bottom: 1px solid var(--accent-dim);
    background: var(--accent-muted);
    flex-shrink: 0;
  }
  .resume-copy { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .resume-title { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary); }
  .resume-sub { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }

  .pick { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; --source-row-h: calc(36px + 16px); }
  .pick-chrome { flex: 0 0 auto; }
  .pick-sources { flex: 1 1 auto; min-height: calc(4 * var(--source-row-h)); display: flex; flex-direction: column; }

  .phase-label-row { padding: var(--sp-3) var(--sp-4) var(--sp-2); flex-shrink: 0; }
  .phase-label { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-widest); text-transform: uppercase; }

  .kind-seg { display: flex; margin: 0 var(--sp-4) var(--sp-2); border: 1px solid var(--edge-dim); border-radius: var(--radius-md); overflow: hidden; }
  .kind-seg-btn { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 6px var(--sp-3); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); background: transparent; border: none; cursor: pointer; transition: background var(--t-base), color var(--t-base), transform var(--t-fast); }
  .kind-seg-btn:not(:last-child) { border-right: 1px solid var(--border-dim); }
  .kind-seg-btn:hover:not(.kind-seg-active) { color: var(--text-muted); background: var(--bg-raised); }
  .kind-seg-btn:active { transform: scale(0.97); }
  .kind-seg-active { background: var(--sel-bg); color: var(--sel-fg); }

  .status-chips { display: flex; flex-wrap: wrap; gap: var(--sp-1); padding: 0 var(--sp-4) var(--sp-2); flex-shrink: 0; }
  .status-chip { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 4px 10px; border-radius: var(--radius-md); border: 1px solid var(--edge-dim); background: none; color: var(--text-faint); cursor: pointer; white-space: nowrap; transition: color var(--t-base), border-color var(--t-base), background var(--t-base), transform var(--t-fast); display: inline-flex; align-items: center; gap: 6px; }
  .status-chip:hover { color: var(--text-muted); background: var(--bg-raised); }
  .status-chip:active { transform: scale(0.95); }
  .status-chip-active { color: var(--sel-fg); border-color: var(--sel-edge); background: var(--sel-bg); }
  .chip-badge { font-size: 9px; letter-spacing: var(--tracking-wide); padding: 0 5px; border-radius: var(--radius-sm); border: 1px solid var(--edge-dim); color: var(--text-faint); }
  .chip-badge-new { color: var(--accent-fg); border-color: var(--edge-accent-dim); background: var(--accent-muted); }
  .list-hint { margin: 0; padding: 0 var(--sp-4) var(--sp-2); font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }

  .source-list { padding: var(--sp-2) var(--sp-2) 0; display: flex; flex-direction: column; gap: 1px; }
  .source-row { display: flex; align-items: center; gap: var(--sp-3); padding: 8px var(--sp-3); border-radius: var(--radius-md); border: 1px solid transparent; background: none; text-align: left; width: 100%; cursor: pointer; transition: background var(--t-fast), border-color var(--t-fast); }
  .source-row:hover { background: var(--bg-raised); border-color: var(--edge-dim); }
  .source-row-library { border-color: var(--edge-dim); }
  .source-info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }
  .source-name { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .source-meta { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  :where(.source-row) :global(.source-arrow) { color: var(--text-faint); opacity: 0; transition: opacity var(--t-base); flex-shrink: 0; }
  .source-row:hover :global(.source-arrow) { opacity: 1; }
</style>
