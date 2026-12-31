import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { addToast, errorToast } from "#lib/state/notifications.svelte.ts";
import { loadLibrary } from "#lib/state/library.svelte.ts";
import { t } from "#lib/i18n/index.svelte.ts";
import type { ImportJob } from "#lib/server-adapters/types.ts";

const POLL_MS = 1500;

export function addedCount(job: ImportJob): number {
  return job.outcomes.imported + job.outcomes.merged + job.outcomes.trackerOnly;
}

class ImportFlow {
  open    = $state(false);
  // The import the modal shows; null is the first step, picking what to import.
  job     = $state<ImportJob | null>(null);
  tracker = $state<string | null>(null);

  private watched = new Set<string>();

  show(opts: { jobId?: string; tracker?: string } = {}) {
    this.tracker = opts.tracker ?? null;
    this.job = null;
    this.open = true;
    if (opts.jobId) void this.load(opts.jobId);
  }

  close() {
    this.open = false;
  }

  back() {
    this.job = null;
  }

  set(job: ImportJob) {
    this.job = job;
    if (job.state === "RUNNING") this.watch(job.id);
  }

  async load(id: string) {
    try {
      const job = await tsunagu.importJob(id);
      if (job) this.set(job);
    } catch (e) {
      errorToast(t("import.loadFailed"), e);
    }
  }

  // Imports run on the server; this keeps one in view after the modal closes, and says when it ends.
  watch(id: string) {
    if (this.watched.has(id)) return;
    this.watched.add(id);
    const timer = setInterval(async () => {
      const job = await tsunagu.importJob(id).catch(() => undefined);
      if (job === undefined) return;
      if (this.job?.id === id && job) this.job = job;
      if (job?.state === "RUNNING") return;
      clearInterval(timer);
      this.watched.delete(id);
      if (!job) return;
      void loadLibrary(true);
      if (!(this.open && this.job?.id === id)) this.announce(job);
    }, POLL_MS);
  }

  // Imports a restart picked back up on the server.
  async watchRunning() {
    const jobs = await tsunagu.importJobs().catch(() => []);
    for (const job of jobs) if (job.state === "RUNNING") this.watch(job.id);
  }

  private announce(job: ImportJob) {
    addToast({
      kind: job.state === "DONE" ? "success" : "info",
      title: t(job.state === "DONE" ? "import.toast.done" : "import.toast.stopped", { label: job.label }),
      body: t("import.toast.body", { count: addedCount(job), total: job.total }),
      duration: 8000,
      onclick: () => this.show({ jobId: job.id }),
    });
  }
}

export const importFlow = new ImportFlow();
