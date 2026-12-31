<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Archive, CircleNotch, Trash } from "phosphor-svelte";
  import { platformService } from "#lib/platform-service/index.ts";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { trackerState, statusesFor } from "#lib/state/trackers.svelte.ts";
  import { app } from "#lib/state/app.svelte.ts";
  import { addedCount } from "#lib/state/imports.svelte.ts";
  import { errorToast } from "#lib/state/notifications.svelte.ts";
  import { contentTypeIcon, contentTypeLabel } from "#lib/components/shared/contentTypes.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { shortDate } from "#lib/core/util.ts";
  import type { ContentType, ImportJob, Tracker } from "#lib/server-adapters/types.ts";
  import TrackerLogo from "#lib/components/tracking/TrackerLogo.svelte";

  let { tracker: preselected, onOpen }: { tracker: string | null; onOpen: (id: string) => void } = $props();

  let jobs      = $state<ImportJob[]>([]);
  let uploading = $state(false);
  let reading   = $state(false);
  let deleting  = $state<string | null>(null);

  let picked   = $state<string | null>(untrack(() => preselected));
  let kind     = $state<ContentType>("MANGA");
  let skipped  = $state<number[]>([]);

  const trackers = $derived(trackerState.list.filter(tr => tr.supportsLibraryImport));
  const tracker  = $derived(trackers.find(tr => tr.key === picked) ?? null);
  const statuses = $derived(tracker ? statusesFor(tracker, kind) : []);

  onMount(() => {
    trackerState.load(true);
    tsunagu.importJobs().then(j => (jobs = j)).catch(() => {});
  });

  async function importBackup() {
    if (uploading) return;
    try {
      const file = await platformService.pickMihonBackup();
      if (!file) return;
      uploading = true;
      onOpen(await tsunagu.uploadMihonBackup(file.name, file.bytes));
    } catch (e) {
      errorToast(t("import.backupFailed"), e);
    } finally {
      uploading = false;
    }
  }

  function pickTracker(tr: Tracker) {
    if (!tr.isLoggedIn) { app.setSettingsOpen(true, "tracking"); return; }
    picked = picked === tr.key ? null : tr.key;
    kind = tr.contentTypes.includes(kind) ? kind : tr.contentTypes[0] ?? "MANGA";
    skipped = [];
  }

  function toggleStatus(v: number) {
    skipped = skipped.includes(v) ? skipped.filter(s => s !== v) : [...skipped, v];
  }

  async function readList() {
    if (!tracker || reading) return;
    reading = true;
    try {
      const wanted = skipped.length ? statuses.map(s => s.value).filter(v => !skipped.includes(v)) : [];
      const job = await tsunagu.startTrackerImport(tracker.key, kind, wanted);
      onOpen(job.id);
    } catch (e) {
      errorToast(t("import.trackerFailed", { name: tracker.name }), e);
    } finally {
      reading = false;
    }
  }

  async function remove(job: ImportJob) {
    if (deleting) return;
    deleting = job.id;
    try {
      await tsunagu.deleteImport(job.id);
      jobs = jobs.filter(j => j.id !== job.id);
    } catch (e) {
      errorToast(t("import.deleteFailed"), e);
    } finally {
      deleting = null;
    }
  }

  function jobSummary(job: ImportJob): string {
    if (job.state === "REVIEW") return t("import.state.review", { count: job.total });
    if (job.state === "RUNNING") return t("import.state.running", { done: job.done, total: job.total });
    return t(job.state === "DONE" ? "import.state.done" : "import.state.cancelled", { count: addedCount(job), total: job.total });
  }
</script>

<div class="page">
  <p class="intro">{t("import.intro")}</p>

  <div class="rows">
    <div class="row">
      <span class="row-icon"><Archive size={20} /></span>
      <div class="row-text">
        <span class="row-head">{t("import.mihon.name")}</span>
        <span class="row-sub">{t("import.mihon.desc")}</span>
      </div>
      <button class="s-btn s-btn-accent" disabled={uploading} onclick={importBackup}>
        {#if uploading}<CircleNotch size={12} class="anim-spin" />{t("import.mihon.reading")}{:else}{t("import.mihon.choose")}{/if}
      </button>
    </div>

    {#each trackers as tr (tr.key)}
      <div class="row">
        <span class="row-icon"><TrackerLogo trackerKey={tr.key} size={20} /></span>
        <div class="row-text">
          <span class="row-head">{t("import.tracker.name", { name: tr.name })}</span>
          <span class="row-sub">
            {tr.isLoggedIn ? t("import.tracker.desc", { user: tr.username ?? tr.name }) : t("import.tracker.loggedOut", { name: tr.name })}
          </span>
        </div>
        <button class="s-btn" onclick={() => pickTracker(tr)}>
          {tr.isLoggedIn ? (picked === tr.key ? t("common.cancel") : t("import.tracker.choose")) : t("import.tracker.logIn")}
        </button>

        {#if picked === tr.key}
          <div class="opts">
            {#if tr.contentTypes.length > 1}
              <div class="opt">
                <span class="opt-label">{t("import.tracker.kind")}</span>
                <div class="seg">
                  {#each tr.contentTypes as ct (ct)}
                    {@const Icon = contentTypeIcon(ct)}
                    <button class="seg-btn" class:on={kind === ct} onclick={() => { kind = ct; skipped = []; }}>
                      <Icon size={14} /> {t(contentTypeLabel(ct))}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}
            <div class="opt">
              <span class="opt-label">{t("import.tracker.lists")}</span>
              <div class="chips">
                {#each statuses as s (s.value)}
                  <button class="chip" class:on={!skipped.includes(s.value)} aria-pressed={!skipped.includes(s.value)} onclick={() => toggleStatus(s.value)}>{s.label}</button>
                {/each}
              </div>
            </div>
            <div class="opt-actions">
              <button class="s-btn s-btn-accent" disabled={reading || skipped.length === statuses.length} onclick={readList}>
                {#if reading}<CircleNotch size={12} class="anim-spin" />{t("import.tracker.reading")}{:else}{t("import.tracker.read")}{/if}
              </button>
            </div>
          </div>
        {/if}
      </div>
    {/each}
  </div>

  {#if jobs.length}
    <section class="earlier">
      <h2 class="label">{t("import.earlier")}</h2>
      <div class="jobs">
        {#each jobs as job (job.id)}
          <div class="job">
            <button class="job-open" onclick={() => onOpen(job.id)}>
              <span class="dot dot-{job.state.toLowerCase()}"></span>
              <span class="job-label">{job.label}</span>
              <span class="job-meta">{jobSummary(job)} · {shortDate(job.createdAt)}</span>
            </button>
            {#if job.state !== "RUNNING"}
              <button class="icon-btn" title={t("common.delete")} aria-label={t("common.delete")} disabled={deleting === job.id} onclick={() => remove(job)}>
                <Trash size={16} />
              </button>
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {/if}
</div>

<style>
  .page { padding: 24px; display: flex; flex-direction: column; gap: 24px; }
  .intro { margin: 0; font-size: var(--text-sm); color: var(--text-muted); }
  .label { margin: 0; font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-secondary); }

  .rows { display: flex; flex-direction: column; border: 1px solid var(--edge-dim); border-radius: var(--radius-lg); background: var(--bg-raised); }
  .row { display: grid; grid-template-columns: 20px 1fr auto; align-items: center; gap: 16px; padding: 16px; }
  .row + .row { border-top: 1px solid var(--border-dim); }
  .row-icon { display: flex; color: var(--text-muted); }
  .row-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .row-head { font-size: var(--text-sm); color: var(--text-primary); }
  .row-sub { font-size: var(--text-xs); line-height: var(--leading-snug); color: var(--text-muted); }

  .opts { grid-column: 2 / -1; display: flex; flex-direction: column; gap: 12px; padding-top: 4px; }
  .opt { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .opt-label { width: 48px; flex-shrink: 0; font-size: var(--text-xs); color: var(--text-muted); }
  .opt-actions { display: flex; justify-content: flex-end; }

  .seg { display: flex; gap: 4px; }
  .seg-btn { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--radius-md); background: none; color: var(--text-muted); font-size: var(--text-sm); cursor: pointer; transition: color var(--t-base), background var(--t-base); }
  .seg-btn:hover { color: var(--text-primary); }
  .seg-btn.on { color: var(--text-primary); background: var(--bg-overlay); border-color: var(--edge-dim); }

  .chips { display: flex; flex-wrap: wrap; gap: 4px; flex: 1; }
  .chip { height: 28px; padding: 0 12px; border-radius: var(--radius-md); border: 1px solid var(--edge-dim); background: none; color: var(--text-faint); font-size: var(--text-sm); cursor: pointer; transition: color var(--t-base), background var(--t-base), border-color var(--t-base); }
  .chip:hover { color: var(--text-secondary); }
  .chip.on { color: var(--text-primary); background: var(--bg-overlay); border-color: var(--edge-strong); }

  .earlier { display: flex; flex-direction: column; gap: 8px; }
  .jobs { display: flex; flex-direction: column; }
  .job { display: flex; align-items: center; gap: 8px; border-radius: var(--radius-md); transition: background var(--t-base); }
  .job:hover { background: var(--bg-raised); }
  .job-open { flex: 1; min-width: 0; display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; align-items: center; gap: 12px; height: 40px; padding: 0 12px; background: none; border: none; text-align: left; cursor: pointer; }
  .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--text-faint); }
  .dot-review { background: var(--color-warning); }
  .dot-running { background: var(--accent); }
  .job-label { font-size: var(--text-sm); color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .job-meta { font-size: var(--text-xs); color: var(--text-muted); white-space: nowrap; }
  .icon-btn { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin-right: 4px; border-radius: var(--radius-md); border: none; background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-base); }
  .icon-btn:hover:not(:disabled) { color: var(--color-error); }
</style>
