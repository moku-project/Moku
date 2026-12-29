<script lang="ts">
  import { MagnifyingGlass, ArrowsClockwise, Plus, GitBranch, ArrowCircleUp, CheckCircle, Rows, Globe, Heartbeat, CircleNotch, WarningCircle } from "phosphor-svelte";
  import { FILTERS, type Filter, type Panel } from "#lib/components/extensions/lib/extensionHelpers.ts";
  import { langBadge, LANG_ALL } from "#lib/core/lang.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import TabBar from "#lib/components/shared/ui/TabBar.svelte";

  interface Props {
    filter:         Filter;
    search:         string;
    panel:          Panel;
    refreshing:     boolean;
    updateCount:    number;
    updatingAll:    boolean;
    availableLangs: string[];
    langFilter:     string | null;
    onFilter:       (f: Filter) => void;
    onSearch:       (q: string) => void;
    onLang:         (lang: string | null) => void;
    onPanel:        (p: Panel) => void;
    onRefresh:      () => void;
    onUpdateAll:    () => void;
    checkProgress:  { done: number; total: number } | null;
    problemCount:   number;
    onlyProblems:   boolean;
    onCheckAll:     () => void;
    onStopChecks:   () => void;
    onToggleProblems: () => void;
  }

  let {
    filter, search, panel, refreshing, updateCount, updatingAll,
    availableLangs, langFilter,
    onFilter, onSearch, onLang, onPanel, onRefresh, onUpdateAll,
    checkProgress, problemCount, onlyProblems, onCheckAll, onStopChecks, onToggleProblems,
  }: Props = $props();
</script>

<div class="header">
  <h1 class="heading">{t("nav.extensions")}</h1>

  <TabBar tabs={FILTERS} active={filter} onselect={onFilter}>
    {#snippet tab(id)}
      {#if id === "installed"}
        <CheckCircle size={11} weight="bold" />
        {t("extensions.filters.installed")}
      {:else if id === "available"}
        <Globe size={11} weight="bold" />
        {t("extensions.filters.available")}
      {:else if id === "updates"}
        <ArrowCircleUp size={11} weight="bold" />
        {updateCount > 0 ? t("extensions.filters.updatesCount", { count: updateCount }) : t("extensions.filters.updates")}
      {:else}
        <Rows size={11} weight="bold" />
        {t("common.all")}
      {/if}
    {/snippet}
  </TabBar>

  <div class="header-right">
    <div class="search-wrap">
      <MagnifyingGlass size={12} class="search-icon" weight="light" />
      <input class="search" placeholder={t("common.search")} value={search} oninput={(e) => onSearch((e.target as HTMLInputElement).value)} />
    </div>
    <button class="icon-btn" class:active={panel === "repos"} data-tour="add-source" onclick={() => onPanel("repos")} title={t("extensions.filters.manageRepos")}>
      <Plus size={14} weight="light" />
    </button>
    <button class="icon-btn" class:active={panel === "apk"} onclick={() => onPanel("apk")} title={t("extensions.filters.installExtension")}>
      <GitBranch size={14} weight="light" />
    </button>
    {#if problemCount > 0}
      <button class="problems-btn" class:active={onlyProblems} onclick={onToggleProblems} title={t("extensions.check.showProblems")}>
        <WarningCircle size={12} weight="fill" />
        {t("extensions.check.notWorking", { count: problemCount })}
      </button>
    {/if}
    {#if checkProgress}
      <button class="check-progress" onclick={onStopChecks} title={t("extensions.check.stop")}>
        <CircleNotch size={12} weight="bold" class="anim-spin" />
        {checkProgress.done}/{checkProgress.total}
      </button>
    {:else}
      <button class="icon-btn" onclick={onCheckAll} title={t("extensions.check.checkAll")}>
        <Heartbeat size={14} weight="light" />
      </button>
    {/if}
    <button class="icon-btn" onclick={onRefresh} disabled={refreshing} title={t("extensions.filters.refreshRepo")}>
      <ArrowsClockwise size={14} weight="light" class={refreshing ? "anim-spin" : ""} />
    </button>
    {#if updateCount > 0}
      <button class="icon-btn update-badge" onclick={onUpdateAll} disabled={updatingAll} title={t("extensions.filters.updateAll", { count: updateCount })}>
        <ArrowCircleUp size={14} weight="fill" class={updatingAll ? "anim-spin" : ""} />
      </button>
    {/if}
  </div>
</div>

{#if availableLangs.length > 1}
  <div class="lang-bar">
    <button class="lang-pill" class:active={langFilter === null} onclick={() => onLang(null)}>{t("common.all")}</button>
    {#each availableLangs.filter((l) => l !== LANG_ALL) as lang}
      <button class="lang-pill" class:active={langFilter === lang} onclick={() => onLang(langFilter === lang ? null : lang)}>
        {langBadge(lang)}
      </button>
    {/each}
  </div>
{/if}

<style>
  .heading { font-family: var(--font-ui); font-size: var(--text-xs); font-weight: var(--weight-normal); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; }
  .header { display: flex; align-items: center; gap: var(--sp-4); padding: var(--sp-4) var(--sp-6); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .header-right { display: flex; align-items: center; gap: var(--sp-2); margin-left: auto; }
  .icon-btn { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex-shrink: 0; border-radius: var(--radius-md); border: 2px solid var(--edge-dim); background: var(--bg-raised); color: var(--text-muted); transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  .icon-btn:hover:not(:disabled) { color: var(--text-primary); border-color: var(--edge-strong); }
  .icon-btn:disabled { opacity: 0.4; }
  .icon-btn.active { color: var(--accent-fg); background: var(--accent-muted); }
  .search-wrap { position: relative; display: flex; align-items: center; }
  .search-wrap :global(.search-icon) { position: absolute; left: 9px; color: var(--text-faint); pointer-events: none; }
  .search { background: var(--bg-raised); border: 2px solid var(--edge-dim); border-radius: var(--radius-md); padding: 5px 10px 5px 26px; color: var(--text-primary); font-size: var(--text-sm); width: 160px; outline: none; transition: border-color var(--t-base); }
  .search::placeholder { color: var(--text-faint); }
  .search:focus { border-color: var(--edge-strong); }
  .problems-btn, .check-progress { display: flex; align-items: center; gap: 5px; height: 28px; padding: 0 9px; flex-shrink: 0; border-radius: var(--radius-md); border: 2px solid var(--edge-dim); background: var(--bg-raised); font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-muted); white-space: nowrap; font-variant-numeric: tabular-nums; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  .problems-btn { color: var(--color-error); }
  .problems-btn:hover, .check-progress:hover { border-color: var(--edge-strong); }
  .problems-btn.active { background: color-mix(in srgb, var(--color-error) 10%, var(--bg-raised)); border-color: color-mix(in srgb, color-mix(in srgb, var(--color-error) 40%, var(--border-dim)) 60%, transparent); }
  .icon-btn.update-badge { color: var(--accent-fg); }
  .icon-btn.update-badge:hover:not(:disabled) { background: var(--accent-muted); }
  .lang-bar { display: flex; align-items: center; gap: 4px; padding: var(--sp-2) var(--sp-6); flex-shrink: 0; flex-wrap: wrap; border-bottom: 1px solid var(--border-dim); }
  .lang-pill { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wider); text-transform: uppercase; padding: 3px 9px; border-radius: var(--radius-sm); border: 2px solid var(--edge-dim); background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-fast), background var(--t-fast), border-color var(--t-fast); }
  .lang-pill:hover { color: var(--text-muted); border-color: var(--edge-strong); background: var(--bg-raised); }
  .lang-pill.active { background: var(--accent-muted); border-color: var(--edge-accent-dim); color: var(--accent-fg); }
</style>