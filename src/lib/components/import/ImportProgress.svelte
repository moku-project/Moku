<script lang="ts">
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { importFlow, addedCount } from "#lib/state/imports.svelte.ts";
  import { errorToast } from "#lib/state/notifications.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import type { ImportItem, ImportJob } from "#lib/server-adapters/types.ts";
  import ImportGrid from "./ImportGrid.svelte";
  import { OUTCOMES, SKIP_REASONS, type ImportTag } from "./plans.ts";

  let { job }: { job: ImportJob } = $props();

  let cancelling = $state(false);

  const running = $derived(job.state === "RUNNING");
  const added = $derived(addedCount(job));
  const progress = $derived(job.total ? job.done / job.total : 0);
  const tabs = $derived([
    { id: null, label: t("import.review.all"), count: job.total },
    ...OUTCOMES.map(o => ({ id: o.id, label: t(o.label), count: job.outcomes[o.key] })),
  ]);

  async function cancel() {
    if (cancelling) return;
    cancelling = true;
    try {
      importFlow.set(await tsunagu.cancelImport(job.id));
    } catch (e) {
      errorToast(t("import.progress.cancelFailed"), e);
    } finally {
      cancelling = false;
    }
  }

  function tag(it: ImportItem): ImportTag {
    switch (it.outcome) {
      case null:           return { text: t("import.result.waiting"), tone: "quiet" };
      case "IMPORTED":     return it.foundOn ? { text: t("import.result.foundOn", { name: it.foundOn }), tone: "quiet" } : null;
      case "MERGED":       return { text: t("import.result.mergedTag"), tone: "quiet" };
      case "TRACKER_ONLY": return { text: t("import.result.trackerOnlyTag"), tone: "quiet" };
      case "SKIPPED":      return { text: t(it.plan === "SKIP" ? SKIP_REASONS[it.planDetail ?? ""] ?? "import.result.skipped" : "import.result.notFound"), tone: "bad" };
      case "FAILED":       return { text: it.error ?? t("import.result.failed"), tone: "bad" };
      default:             return null;
    }
  }
</script>

<div class="page">
  <div class="status">
    <p class="headline">
      {#if running}{t("import.progress.running", { done: job.done, total: job.total })}
      {:else if job.state === "DONE"}{t("import.progress.finished", { added, count: job.total })}
      {:else}{t("import.progress.stopped", { added, count: job.total })}{/if}
    </p>
    {#if running}
      <div class="bar" role="progressbar" aria-valuenow={job.done} aria-valuemax={job.total}><span class="fill" style="transform:scaleX({progress})"></span></div>
    {/if}
    {#if job.error}<p class="error">{job.error}</p>{/if}
  </div>

  <section class="block">
    <ImportGrid jobId={job.id} by="outcome" {tabs} {tag} version={job.done} />
  </section>
</div>

<div class="footer">
  {#if running}
    <button class="s-btn" disabled={cancelling} onclick={cancel}>{t("import.progress.stop")}</button>
    <span class="footer-note">{t("import.review.footer")}</span>
  {:else}
    <button class="s-btn s-btn-accent done" onclick={() => importFlow.close()}>{t("common.done")}</button>
  {/if}
</div>

<style>
  .page { flex: 1; padding: 24px 24px 32px; display: flex; flex-direction: column; gap: 32px; }
  .status { display: flex; flex-direction: column; gap: 12px; }
  .headline { margin: 0; font-size: var(--text-lg); color: var(--text-primary); }
  .bar { height: 4px; border-radius: 2px; background: var(--bg-overlay); overflow: hidden; }
  .fill { display: block; height: 100%; background: var(--accent); transform-origin: left; transition: transform var(--t-slow) var(--ease-out); }
  .error { margin: 0; font-size: var(--text-sm); color: var(--color-error); }
  .block { display: flex; flex-direction: column; gap: 12px; }

  .footer { position: sticky; bottom: 0; display: flex; align-items: center; gap: 12px; padding: 12px 24px; border-top: 1px solid var(--border-dim); background: var(--bg-base); }
  .footer-note { flex: 1; text-align: right; font-size: var(--text-xs); color: var(--text-faint); }
  .done { height: 32px; padding: 0 16px; margin-left: auto; }
</style>
