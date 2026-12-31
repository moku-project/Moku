<script lang="ts">
  import { untrack } from "svelte";
  import { CircleNotch, GitBranch, PuzzlePiece, X, Plus } from "phosphor-svelte";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";
  import { app } from "#lib/state/app.svelte.ts";
  import { trackerState } from "#lib/state/trackers.svelte.ts";
  import { errorToast } from "#lib/state/notifications.svelte.ts";
  import { t, type MessageKey } from "#lib/i18n/index.svelte.ts";
  import type { ImportItem, ImportJob } from "#lib/server-adapters/types.ts";
  import ExtensionIcon from "#lib/components/extensions/ExtensionIcon.svelte";
  import TrackerLogo from "#lib/components/tracking/TrackerLogo.svelte";
  import Switch from "#lib/components/shared/ui/Switch.svelte";
  import ImportGrid from "./ImportGrid.svelte";
  import { PLANS, SKIP_REASONS, type ImportTag } from "./plans.ts";

  interface Props {
    job: ImportJob;
    onChange: (job: ImportJob) => void;
    onDiscard: () => void;
  }
  let { job, onChange, onDiscard }: Props = $props();

  const FIXES = {
    repos:      { run: tsunagu.addImportRepos,          failed: "import.review.reposFailed" },
    extensions: { run: tsunagu.installImportExtensions, failed: "import.review.installFailed" },
    refresh:    { run: tsunagu.refreshImport,           failed: "import.review.refreshFailed" },
  } as const satisfies Record<string, { run: (id: string) => Promise<ImportJob>; failed: MessageKey }>;

  let busy          = $state<keyof typeof FIXES | "run" | "discard" | null>(null);
  let chosen        = $state<string[] | null>(null);
  let keepUnmatched = $state(untrack(() => job.keepUnmatched));

  const importable = $derived(job.total - job.plans.skip);
  const tabs = $derived([
    { id: null, label: t("import.review.all"), count: job.total },
    ...PLANS.map(p => ({ id: p.id, label: t(p.label), count: job.plans[p.key] })),
  ]);
  const sources = $derived(chosen
    ? chosen.map(id => extensionsState.installed.find(e => e.id === id) ?? job.searchSources.find(e => e.id === id)).filter(e => !!e)
    : job.searchSources);
  const addable = $derived(extensionsState.installed.filter(e => e.enabled && !sources.some(s => s.id === e.id)));
  const extensionNames = $derived(new Map(job.missingExtensions.map(e => [e.packageName, e.name])));
  const hasFixes = $derived(job.missingRepos.length > 0 || job.missingExtensions.length > 0 || job.missingTrackers.length > 0);
  const version = $derived(PLANS.map(p => job.plans[p.key]).join());

  $effect(() => { extensionsState.load(); trackerState.load(); });

  // Back from logging into a tracker in Settings: plan again with the new login.
  let settingsWasOpen = false;
  $effect(() => {
    const open = app.settingsOpen;
    if (settingsWasOpen && !open && job.missingTrackers.length) untrack(() => fix("refresh"));
    settingsWasOpen = open;
  });

  async function fix(step: keyof typeof FIXES) {
    if (busy) return;
    busy = step;
    try {
      onChange(await FIXES[step].run(job.id));
      if (step !== "refresh") extensionsState.load(true);
    } catch (e) {
      errorToast(t(FIXES[step].failed), e);
    } finally {
      busy = null;
    }
  }

  function removeSource(id: string) {
    chosen = sources.map(s => s.id).filter(s => s !== id);
  }

  function addSource(id: string) {
    if (id) chosen = [...sources.map(s => s.id), id];
  }

  async function start() {
    if (busy) return;
    busy = "run";
    try {
      onChange(await tsunagu.runImport(job.id, keepUnmatched, chosen));
    } catch (e) {
      errorToast(t("import.review.startFailed"), e);
      busy = null;
    }
  }

  async function discard() {
    if (busy) return;
    busy = "discard";
    try {
      await tsunagu.deleteImport(job.id);
      onDiscard();
    } catch (e) {
      errorToast(t("import.deleteFailed"), e);
      busy = null;
    }
  }

  function tag(it: ImportItem): ImportTag {
    switch (it.plan) {
      case "LIBRARY":   return { text: t("import.plan.library"), tone: "quiet" };
      case "EXTENSION": return { text: t("import.item.needs", { name: extensionNames.get(it.planDetail ?? "") ?? it.planDetail ?? "" }), tone: "warn" };
      case "SEARCH":    return { text: t("import.item.search"), tone: "quiet" };
      case "SKIP":      return { text: t(SKIP_REASONS[it.planDetail ?? ""] ?? "import.plan.skip"), tone: "bad" };
      default:          return null;
    }
  }
</script>

<div class="page">
  <p class="headline">{t("import.review.headline", { ready: importable, count: job.total })}</p>

  {#if hasFixes}
    <section class="block">
      <h2 class="label">{t("import.review.fixesTitle")}</h2>
      <div class="rows">
        {#if job.missingRepos.length}
          <div class="row">
            <span class="row-icon"><GitBranch size={16} /></span>
            <div class="row-text">
              <span class="row-head">{t("import.review.repos", { count: job.missingRepos.length })}</span>
              {#each job.missingRepos as url (url)}<span class="row-mono">{url}</span>{/each}
            </div>
            <button class="s-btn" disabled={!!busy} onclick={() => fix("repos")}>
              {#if busy === "repos"}<CircleNotch size={12} class="anim-spin" />{/if}{t("import.review.addRepos", { count: job.missingRepos.length })}
            </button>
          </div>
        {/if}

        {#if job.missingExtensions.length}
          <div class="row">
            <span class="row-icon"><PuzzlePiece size={16} /></span>
            <div class="row-text">
              <span class="row-head">{t("import.review.extensions", { count: job.plans.extension })}</span>
              <span class="row-sub">{job.missingExtensions.map(e => t("import.review.extensionCount", { name: e.name, count: e.titles })).join(", ")}</span>
            </div>
            <button class="s-btn" disabled={!!busy} onclick={() => fix("extensions")}>
              {#if busy === "extensions"}<CircleNotch size={12} class="anim-spin" />{t("import.review.installing")}{:else}{t("import.review.install", { count: job.missingExtensions.length })}{/if}
            </button>
          </div>
        {/if}

        {#each job.missingTrackers as tr (tr.trackerKey)}
          <div class="row">
            <span class="row-icon"><TrackerLogo trackerKey={tr.trackerKey} size={16} /></span>
            <div class="row-text">
              <span class="row-head">{t("import.review.tracker", { name: tr.name, count: tr.titles })}</span>
              <span class="row-sub">{t("import.review.trackerHint")}</span>
            </div>
            <button class="s-btn" disabled={!!busy} onclick={() => app.setSettingsOpen(true, "tracking")}>
              {#if busy === "refresh"}<CircleNotch size={12} class="anim-spin" />{/if}{t("import.review.logIn", { name: tr.name })}
            </button>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if job.plans.search + job.plans.extension > 0}
    <section class="block">
      <h2 class="label">{t("import.review.searchTitle")}</h2>
      <p class="desc">
        {#if !job.plans.search}{t("import.review.searchExtensions")}
        {:else if job.plans.extension}{t("import.review.searchDescPlus", { count: job.plans.search })}
        {:else}{t("import.review.searchDesc", { count: job.plans.search })}{/if}
      </p>
      <div class="sources">
        {#each sources as s (s.id)}
          <span class="source">
            <ExtensionIcon src={s.iconUrl} size={16} />
            {s.displayName}
            <button class="source-x" aria-label={t("common.remove")} onclick={() => removeSource(s.id)}><X size={12} /></button>
          </span>
        {/each}
        {#if addable.length}
          <label class="source-add">
            <Plus size={12} />
            <select onchange={(e) => { addSource(e.currentTarget.value); e.currentTarget.value = ""; }}>
              <option value="">{t("import.review.addSource")}</option>
              {#each addable as e (e.id)}<option value={e.id}>{e.displayName}</option>{/each}
            </select>
          </label>
        {/if}
      </div>
      {#if !sources.length}<p class="warn">{t("import.review.noSources")}</p>{/if}
      <div class="keep">
        <div class="row-text">
          <span class="row-head">{t("import.review.keep")}</span>
          <span class="row-sub">{t("import.review.keepDesc")}</span>
        </div>
        <Switch checked={keepUnmatched} onchange={(v) => (keepUnmatched = v)} label={t("import.review.keep")} />
      </div>
    </section>
  {/if}

  <section class="block">
    <ImportGrid jobId={job.id} by="plan" {tabs} {tag} {version} />
  </section>
</div>

<div class="footer">
  <button class="s-btn discard" disabled={!!busy} onclick={discard}>{t("import.review.discard")}</button>
  <span class="footer-note">{t("import.review.footer")}</span>
  <button class="s-btn s-btn-accent start" disabled={!!busy || importable === 0} onclick={start}>
    {#if busy === "run"}<CircleNotch size={12} class="anim-spin" />{/if}{t("import.review.start", { count: importable })}
  </button>
</div>

<style>
  .page { flex: 1; padding: 24px 24px 32px; display: flex; flex-direction: column; gap: 32px; }
  .headline { margin: 0; font-size: var(--text-lg); color: var(--text-primary); }

  .block { display: flex; flex-direction: column; gap: 12px; }
  .label { margin: 0; font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-secondary); }
  .desc { margin: 0; font-size: var(--text-sm); line-height: var(--leading-snug); color: var(--text-muted); }
  .warn { margin: 0; font-size: var(--text-sm); color: var(--color-warning); }

  .rows { display: flex; flex-direction: column; border-top: 1px solid var(--border-dim); }
  .row { display: grid; grid-template-columns: 16px 1fr auto; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--border-dim); }
  .row-icon { display: flex; color: var(--text-muted); }
  .row-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .row-head { font-size: var(--text-sm); color: var(--text-primary); }
  .row-sub { font-size: var(--text-xs); line-height: var(--leading-snug); color: var(--text-muted); }
  .row-mono { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); overflow-wrap: anywhere; }

  .sources { display: flex; flex-wrap: wrap; gap: 8px; }
  .source { display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 4px 0 8px; border-radius: var(--radius-md); border: 1px solid var(--edge-dim); background: var(--bg-raised); font-size: var(--text-sm); color: var(--text-secondary); }
  .source-x { display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: var(--radius-sm); border: none; background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-base), background var(--t-base); }
  .source-x:hover { color: var(--text-primary); background: var(--bg-overlay); }
  .source-add { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; border-radius: var(--radius-md); border: 1px dashed var(--edge-dim); color: var(--text-muted); font-size: var(--text-sm); cursor: pointer; transition: color var(--t-base), border-color var(--t-base); }
  .source-add:hover { color: var(--text-primary); border-color: var(--edge-strong); }
  .source-add select { appearance: none; background: none; border: none; color: inherit; font: inherit; cursor: pointer; outline: none; }
  .source-add option { background: var(--bg-surface); color: var(--text-primary); }

  .keep { display: flex; align-items: center; gap: 16px; padding-top: 4px; }
  .keep .row-text { flex: 1; }

  .footer { position: sticky; bottom: 0; display: flex; align-items: center; gap: 12px; padding: 12px 24px; border-top: 1px solid var(--border-dim); background: var(--bg-base); }
  .footer-note { flex: 1; text-align: right; font-size: var(--text-xs); color: var(--text-faint); }
  .discard { border-color: transparent; }
  .start { height: 32px; padding: 0 16px; }
</style>
