<script lang="ts">
  import Switch from "#lib/components/shared/ui/Switch.svelte";
  import { X, CircleNotch, Check, Warning, ArrowsClockwise, Play, TrayArrowDown } from "phosphor-svelte";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import { settingsState } from "#lib/state/settings.svelte.ts";
  import { sourceErrorLabel } from "#lib/core/sourceErrors.ts";
  import { canonicalLang, LANG_ALL } from "#lib/core/lang.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { displayTitle, displaySub } from "./utils";
  import type { EntryStatus } from "./types";
  import type { TrackerImportSession } from "./session.svelte.ts";

  interface Props {
    session: TrackerImportSession;
  }
  let { session }: Props = $props();

  const assignSources = $derived.by(() => {
    const pref = canonicalLang(settingsState.settings.preferredExtensionLang);
    return [...session.allSources].sort((a, b) => {
      if (pref !== LANG_ALL) {
        if (canonicalLang(a.lang) === pref && canonicalLang(b.lang) !== pref) return -1;
        if (canonicalLang(b.lang) === pref && canonicalLang(a.lang) !== pref) return 1;
      }
      return a.displayName.localeCompare(b.displayName);
    });
  });
  const assignRows = $derived.by(() => {
    const rank = (s: EntryStatus) => {
      if (s === "searching") return 0;
      if (s === "failed") return 1;
      if (s === "pending") return 2;
      if (s === "no-match") return 3;
      if (s === "link") return 4;
      if (s === "found") return 4;
      if (s === "imported") return 5;
      if (s === "skipped") return 6;
      return 7;
    };
    return session.entries
      .map((e, idx) => ({ e, idx }))
      .filter(x => x.e.status !== "already")
      .sort((a, b) => rank(a.e.status) - rank(b.e.status));
  });
  const missingCount = $derived(session.missingEntries.length);
</script>

<div class="assign-summary">
  <span class="assign-stats">
    {#if session.foundCount > 0}<span class="stat-ready">{t('trackerImport.readyCount', { count: session.foundCount })}</span>{/if}
    {#if session.foundCount > 0 && missingCount > 0}<span class="stat-dot">·</span>{/if}
    {#if missingCount > 0}<span class="stat-unmatched">{t('trackerImport.unmatchedCount', { count: missingCount })}</span>{/if}
    {#if (session.foundCount > 0 || missingCount > 0) && session.linkCount > 0}<span class="stat-dot">·</span>{/if}
    {#if session.linkCount > 0}<span class="stat-ready">{t('trackerImport.linkCount', { count: session.linkCount })}</span>{/if}
    {#if (session.foundCount > 0 || missingCount > 0 || session.linkCount > 0) && session.alreadyCount > 0}<span class="stat-dot">·</span>{/if}
    {#if session.alreadyCount > 0}<span class="stat-already">{t('trackerImport.alreadyInLibraryCount', { count: session.alreadyCount })}</span>{/if}
  </span>
  {#if assignSources.length > 0 && !session.stubImport}
    <label class="assign-default">
      {t('common.default')}
      <select
        class="src-select"
        value={session.targetSource?.id ?? session.massSourceId}
        onchange={(e) => session.setDefaultSource(e.currentTarget.value)}
      >
        {#each assignSources as src}
          <option value={src.id}>{src.displayName}</option>
        {/each}
      </select>
    </label>
  {/if}
</div>

{#if !session.stubImport}
  <div class="mass-bar">
    <label class="mass-check">
      <input class="s-check" type="checkbox" checked={session.allMissingSelected} onchange={() => session.toggleAllMissing()} />
      {t('trackerImport.selectedCount', { count: session.selectedMissing })}
    </label>
    <button
      class="migrate-btn"
      onclick={() => void session.searchSelected()}
      disabled={session.selectedMissing === 0 || !(session.massSourceId || session.targetSource)}
    >
      <ArrowsClockwise size={12} weight="bold" />
      {t('trackerImport.searchCount', { count: session.selectedMissing })}
    </button>
  </div>
{/if}

<div class="table-wrap">
  <table class="assign-table">
    <thead>
      <tr>
        <th class="col-check"></th>
        <th class="col-title">{t('trackerImport.colTitle')}</th>
        <th class="col-prog">{t(`media.${session.mode}.column`)}</th>
        {#if !session.stubImport}<th class="col-src">{t('trackerImport.colSource')}</th>{/if}
        <th class="col-stat">{session.stubImport ? t('trackerImport.colStatus') : t('trackerImport.colMatch')}</th>
      </tr>
    </thead>
    <tbody>
      {#each assignRows as { e: entry, idx } (entry.remote.remoteId)}
        {@const retrying = session.retryingIds.includes(entry.remote.remoteId)}
        <tr class:row-ok={entry.status === "found" || entry.status === "link" || entry.status === "imported"}>
          <td class="col-check">
            {#if entry.status === "no-match" || entry.status === "searching" || entry.status === "pending"}
              <input
                class="s-check"
                type="checkbox"
                checked={session.selectedIds.includes(entry.remote.remoteId)}
                disabled={entry.status === "searching"}
                onchange={() => session.toggleRow(entry.remote.remoteId)}
              />
            {/if}
          </td>
          <td class="col-title">
            <div class="table-title">
              <div class="entry-cover-wrap">
                <Thumbnail src={entry.remote.coverUrl ?? ""} alt={displayTitle(entry.remote)} class="entry-cover" />
              </div>
              <div class="entry-info">
                <span class="entry-title">
                  <span class="entry-title-text">{displayTitle(entry.remote)}</span>
                  {#if entry.fresh}<span class="new-pill">{t('trackerImport.newPill')}</span>{/if}
                </span>
                {#if entry.libraryMatch && (entry.status === "link" || entry.status === "imported")}
                  <span class="entry-sub">{t(entry.status === "link" ? 'trackerImport.linkToLibrary' : 'trackerImport.linkedToLibrary', { title: entry.libraryMatch.title })}</span>
                {:else if entry.match && (entry.status === "found" || entry.status === "imported")}
                  <span class="entry-sub">{entry.match.title}</span>
                {:else if displaySub(entry.remote)}
                  <span class="entry-sub">{displaySub(entry.remote)}</span>
                {/if}
              </div>
            </div>
          </td>
          <td class="col-prog">{entry.remote.progress}</td>
          {#if !session.stubImport}
            <td class="col-src">
              {#if entry.status === "imported" || entry.status === "link"}
                <span class="src-static">{entry.libraryMatch ? t('trackerImport.yourLibrary') : session.sourceById(entry.sourceId)?.displayName ?? "—"}</span>
              {:else}
                <select
                  class="src-select"
                  value={entry.sourceId ?? session.targetSource?.id ?? ""}
                  disabled={entry.status === "searching" || retrying}
                  onchange={(e) => void session.searchRow(entry.remote.remoteId, e.currentTarget.value)}
                >
                  {#each assignSources as src}
                    <option value={src.id}>{src.displayName}</option>
                  {/each}
                </select>
              {/if}
            </td>
          {/if}
          <td class="col-stat">
            <div class="stat-cell">
              {#if entry.status === "searching" || retrying}
                <CircleNotch size={13} weight="light" class="anim-spin" style="color:var(--text-faint)" />
              {:else if entry.status === "pending"}
                <span class="entry-searching">{t('trackerImport.notSearched')}</span>
              {:else if entry.status === "found"}
                <Check size={13} weight="bold" style="color:var(--color-success)" />
                <span class="entry-done">{session.stubImport ? t('trackerImport.ready') : t('trackerImport.matched')}</span>
                {#if session.stubImport}
                  <button class="entry-exclude-btn" onclick={() => session.excludeEntry(idx)} title={t('trackerImport.skipTitle')}>
                    <X size={10} weight="bold" />
                  </button>
                {/if}
              {:else if entry.status === "link"}
                <Check size={13} weight="bold" style="color:var(--color-success)" />
                <span class="entry-done">{t('trackerImport.ready')}</span>
                <button class="entry-exclude-btn" onclick={() => session.excludeEntry(idx)} title={t('trackerImport.skipTitle')}>
                  <X size={10} weight="bold" />
                </button>
              {:else if entry.status === "imported"}
                <Check size={13} weight="bold" style="color:var(--color-success)" />
                <span class="entry-done">{entry.libraryMatch ? t('trackerImport.linked') : t('trackerImport.imported')}</span>
              {:else if entry.status === "failed"}
                <Warning size={13} weight="light" style="color:var(--color-error)" />
                <span class="entry-fail" title={entry.error}>{sourceErrorLabel(entry.error)}</span>
                <button class="entry-exclude-btn" onclick={() => void session.retryImport(entry.remote.remoteId)} title={t('trackerImport.retryImport')}>
                  <ArrowsClockwise size={11} weight="bold" />
                </button>
              {:else if entry.status === "skipped"}
                <span class="entry-no-match">{t('trackerImport.skipped')}</span>
              {:else}
                <span class="entry-no-match">{t('trackerImport.noMatch')}</span>
                <button class="entry-exclude-btn" onclick={() => session.excludeEntry(idx)} title={t('trackerImport.skipTitle')}>
                  <X size={10} weight="bold" />
                </button>
              {/if}
            </div>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<div class="review-actions">
  <div class="dry-run">
    <span>{t('trackerImport.dryRun')}</span>
    <Switch checked={session.dryRun} label={t('trackerImport.dryRun')} onchange={(v) => (session.dryRun = v)} />
  </div>
  {#if session.pendingCount > 0 && !session.stubImport}
    <button class="back-btn" onclick={() => void session.continueMatching()}>
      <Play size={12} weight="bold" /> {t('trackerImport.resumeSearch')}
    </button>
  {/if}
  <button class="migrate-btn" onclick={() => void session.startImport()} disabled={session.readyCount === 0}>
    <TrayArrowDown size={13} weight="bold" />
    {session.stubImport ? t('trackerImport.importCount', { count: session.readyCount }) : t('trackerImport.importMatchedCount', { count: session.readyCount })}
  </button>
</div>

<style>
  .assign-summary { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .assign-stats { display: flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }
  .stat-ready { color: var(--accent-fg); }
  .stat-unmatched { color: var(--text-secondary); }
  .stat-already { color: var(--text-faint); }
  .stat-dot { color: var(--text-faint); }
  .assign-default { display: flex; align-items: center; gap: 8px; color: var(--text-muted); flex-shrink: 0; }
  .mass-bar { display: flex; align-items: center; gap: var(--sp-2); padding: var(--sp-2) var(--sp-4); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .mass-check { display: flex; align-items: center; gap: 6px; margin-right: var(--sp-5); font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); cursor: pointer; white-space: nowrap; }
  .src-select {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    color: var(--text-secondary);
    background-color: var(--bg-raised);
    border: 1px solid var(--edge-dim);
    border-radius: var(--radius-sm);
    padding: 4px 22px 4px 8px;
    min-width: 0; max-width: 220px; cursor: pointer;
    appearance: none; -webkit-appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5' viewBox='0 0 8 5'%3E%3Cpath d='M1 1l3 3 3-3' stroke='%236e6c68' stroke-width='1.3' fill='none' stroke-linecap='round'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 8px center;
  }
  .src-select:focus { outline: none; border-color: var(--edge-accent-dim); }
  .src-select:disabled { opacity: 0.5; cursor: default; }
  .src-select option { background: var(--bg-surface); color: var(--text-secondary); }

  .table-wrap { flex: 1; overflow: auto; min-height: 0; }
  .assign-table { width: 100%; table-layout: fixed; border-collapse: collapse; }
  .assign-table th {
    position: sticky; top: 0; z-index: 1; background: var(--bg-base);
    font-family: var(--font-ui); font-size: 10px; letter-spacing: var(--tracking-widest); text-transform: uppercase;
    color: var(--text-faint); font-weight: var(--weight-medium); text-align: left;
    padding: 8px var(--sp-3); border-bottom: 1px solid var(--border-dim);
  }
  .assign-table td { padding: 6px var(--sp-3); border-bottom: 1px solid var(--border-dim); vertical-align: middle; }
  .assign-table tbody tr:hover { background: var(--bg-raised); }
  .col-check { width: 32px; }
  .col-prog { width: 44px; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); }
  .col-src { width: 220px; }
  .col-stat { width: 148px; }
  .stat-cell { display: flex; align-items: center; gap: 4px; }
  .col-src .src-select { width: 100%; max-width: none; }
  .src-static { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .row-ok { opacity: 0.85; }
  .table-title { display: flex; align-items: center; gap: var(--sp-3); min-width: 0; }
  .entry-exclude-btn { display: flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: var(--radius-sm); color: var(--text-faint); background: none; border: none; cursor: pointer; transition: color var(--t-base), background var(--t-base); flex-shrink: 0; }
  .entry-exclude-btn:hover { color: var(--color-error); background: var(--bg-raised); }
  .dry-run { display: flex; align-items: center; gap: 8px; margin-right: auto; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
</style>
