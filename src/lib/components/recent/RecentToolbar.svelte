<script lang="ts">
  import { onText } from '#lib/core/ui/ime.ts'
  import {
    ArrowsClockwise, BookOpen, CircleNotch,
    MagnifyingGlass, NewspaperClipping, Trash,
  } from 'phosphor-svelte'
  import { t } from '#lib/i18n/index.svelte.ts'
  import TabBar from '#lib/components/shared/ui/TabBar.svelte'

  interface Props {
    tab:                   'updates' | 'history'
    historySearch:         string
    updatesSearch:         string
    historyConfirmClear:   boolean
    hasHistory:            boolean
    updatesLoading:        boolean
    updaterRunning:        boolean
    onTabChange:           (tab: 'updates' | 'history') => void
    onHistorySearchChange: (v: string) => void
    onUpdatesSearchChange: (v: string) => void
    onHistoryClear:        () => void
    onRefreshUpdates:      () => void
  }

  let {
    tab, historySearch, updatesSearch, historyConfirmClear, hasHistory,
    updatesLoading, updaterRunning,
    onTabChange, onHistorySearchChange, onUpdatesSearchChange,
    onHistoryClear, onRefreshUpdates,
  }: Props = $props()
</script>

{#snippet tabLabel(id: 'history' | 'updates')}
  {#if id === 'history'}
    <BookOpen size={11} weight="bold" />
    {t('recent.toolbar.history')}
  {:else}
    <NewspaperClipping size={11} weight="bold" />
    {t('recent.toolbar.updates')}
  {/if}
{/snippet}

<div class="header">
  <span class="heading">{t('nav.recent')}</span>

  <TabBar tabs={['history', 'updates'] as const} active={tab} onselect={onTabChange} tab={tabLabel} />

  <div class="header-right">
    {#if tab === 'updates'}
      <div class="search-wrap">
        <MagnifyingGlass size={11} class="search-icon" weight="light" />
        <input
          class="search"
          data-page-search
          placeholder={t('recent.toolbar.searchPlaceholder')}
          value={updatesSearch}
          {...onText(onUpdatesSearchChange)}
        />
        {#if updatesSearch}
          <button class="search-clear" onclick={() => onUpdatesSearchChange('')}>×</button>
        {/if}
      </div>

      <button
        class="icon-btn"
        class:running={updaterRunning}
        onclick={onRefreshUpdates}
        disabled={updaterRunning || updatesLoading}
        title={updaterRunning ? t('library.toolbar.updatingLibrary') : t('recent.toolbar.runLibraryUpdate')}
      >
        {#if updaterRunning || updatesLoading}
          <CircleNotch size={14} weight="light" class="anim-spin" />
        {:else}
          <ArrowsClockwise size={14} weight="bold" />
        {/if}
      </button>
    {:else}
      <div class="search-wrap">
        <MagnifyingGlass size={11} class="search-icon" weight="light" />
        <input
          class="search"
          data-page-search
          placeholder={t('recent.toolbar.searchPlaceholder')}
          value={historySearch}
          {...onText(onHistorySearchChange)}
        />
        {#if historySearch}
          <button class="search-clear" onclick={() => onHistorySearchChange('')}>×</button>
        {/if}
      </div>

      {#if hasHistory}
        <button
          class="clear-btn"
          class:confirm={historyConfirmClear}
          onclick={onHistoryClear}
          title={historyConfirmClear ? t('recent.toolbar.clickAgainToConfirm') : t('recent.toolbar.clearHistory')}
        >
          <Trash size={12} weight="light" />
          {#if historyConfirmClear}<span class="clear-label">{t('recent.toolbar.confirmClear')}</span>{/if}
        </button>
      {/if}
    {/if}
  </div>
</div>

<style>
  .header {
    position: relative; z-index: var(--z-header);
    display: flex; align-items: center; gap: var(--sp-4);
    padding: var(--sp-4) var(--sp-6);
    border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0; min-width: 0;
  }

  .heading {
    font-family: var(--font-ui); font-size: var(--text-xs);
    font-weight: var(--weight-medium); color: var(--text-faint);
    letter-spacing: var(--tracking-wider); text-transform: uppercase;
    flex-shrink: 0;
  }

  .header-right {
    display: flex; align-items: center; gap: var(--sp-2);
    margin-left: auto; flex-shrink: 0;
  }

  .icon-btn {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border-radius: var(--radius-md);
    border: 1px solid var(--edge-dim); background: var(--bg-raised);
    color: var(--text-faint); cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .icon-btn:hover:not(:disabled) { color: var(--text-primary); border-color: var(--edge-strong); }
  .icon-btn:disabled { opacity: 0.45; cursor: default; }
  .icon-btn.running { color: var(--color-error); border-color: color-mix(in srgb, var(--color-error) 18%, transparent); background: var(--color-error-bg); }
  .icon-btn.running:hover { color: var(--color-error); border-color: var(--edge-error); }

  .search-wrap { position: relative; display: flex; align-items: center; }
  .search-wrap :global(.search-icon) { position: absolute; left: 8px; color: var(--text-faint); pointer-events: none; }

  .search {
    background: var(--bg-raised); border: 1px solid var(--edge-dim);
    border-radius: var(--radius-md); padding: 4px 26px;
    color: var(--text-primary); font-size: var(--text-xs);
    width: 148px; outline: none;
    transition: border-color var(--t-base), width var(--t-base), background var(--t-base);
  }
  .search::placeholder { color: var(--text-faint); }
  .search:focus { border-color: var(--edge-strong); background: var(--bg-elevated); width: 200px; }

  .search-clear {
    position: absolute; right: 8px; color: var(--text-faint);
    font-size: 13px; line-height: 1; background: none; border: none;
    cursor: pointer; padding: 2px; transition: color var(--t-base);
  }
  .search-clear:hover { color: var(--text-muted); }

  .clear-btn {
    display: flex; align-items: center; gap: 4px;
    height: 28px; padding: 0 var(--sp-2); border-radius: var(--radius-md);
    border: 1px solid var(--edge-dim); background: var(--bg-raised);
    color: var(--text-faint); cursor: pointer;
    font-family: var(--font-ui); font-size: var(--text-2xs);
    letter-spacing: var(--tracking-wide); flex-shrink: 0;
    transition: color var(--t-base), background var(--t-base), border-color var(--t-base);
  }
  .clear-btn:hover {
    color: var(--color-error);
    background: var(--color-error-bg);
    border-color: color-mix(in srgb, var(--color-error) 18%, transparent);
  }
  .clear-btn.confirm {
    color: var(--color-error);
    background: var(--color-error-bg);
    border-color: var(--edge-error);
  }
  .clear-label { font-size: var(--text-2xs); }
</style>