<script lang="ts">
  import { Check, DownloadSimple } from "phosphor-svelte";
  import { t } from "#lib/i18n/index.svelte.ts";
  import type { TrackerImportSession } from "./session.svelte.ts";

  interface Props {
    session: TrackerImportSession;
    onDone: () => void;
  }
  let { session, onDone }: Props = $props();

  const helloName = $derived((session.username ?? "").trim());
</script>

<div class="welcome">
  <div class="welcome-check"><Check size={22} weight="bold" /></div>
  <h2 class="welcome-title">{helloName ? t('trackerImport.welcomeNamed', { name: helloName }) : t('trackerImport.welcome')}</h2>
  <p class="welcome-sub">
    {t('trackerImport.doneImported', { count: session.importedCount - session.linkedCount })}
    {#if session.linkedCount > 0} · {t('trackerImport.doneLinked', { count: session.linkedCount })}{/if}
    {#if session.alreadyCount > 0} · {t('trackerImport.alreadyInLibraryCount', { count: session.alreadyCount })}{/if}
    {#if session.skippedCount > 0} · {t('trackerImport.doneSkipped', { count: session.skippedCount })}{/if}
    {#if session.failedCount > 0} · {t('trackerImport.doneFailed', { count: session.failedCount })}{/if}
    {#if session.dryRun} · {t('trackerImport.doneDryRun')}{/if}
  </p>
</div>
<div class="review-actions">
  {#if session.noMatchCount + session.failedCount + session.skippedCount > 0}
    <button class="back-btn" onclick={() => session.exportFailed()}>
      <DownloadSimple size={12} weight="light" /> {t('trackerImport.exportLeftover')}
    </button>
  {/if}
  <button class="migrate-btn" onclick={onDone}><Check size={13} weight="bold" /> {t('common.done')}</button>
</div>

<style>
  .welcome { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sp-3); padding: var(--sp-8) var(--sp-5); text-align: center; }
  .welcome-check { width: 48px; height: 48px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent-muted); border: 1px solid var(--edge-accent-dim); color: var(--accent-fg); }
  .welcome-title { margin: 0; font-size: var(--text-lg); font-weight: var(--weight-medium); color: var(--text-primary); letter-spacing: var(--tracking-tight); }
  .welcome-sub { margin: 0; font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
</style>
