import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { seriesState } from "#lib/state/series.svelte.ts";
import { beforeQuit } from "#lib/state/quit.svelte.ts";

type ProgressOpts = { completed?: boolean; positionSeconds?: number; durationSeconds?: number };

function activeMediaId(): string | null {
  const manga = seriesState.activeManga;
  return manga?.id ?? null;
}

function reportProgress(chapterId: string, fraction: number, opts: ProgressOpts = {}, mediaId = activeMediaId()): Promise<unknown> {
  if (!mediaId) return Promise.resolve();
  return tsunagu.updateReadingProgress({
    libraryEntryId: mediaId,
    chapterId,
    progress: Math.max(0, Math.min(1, fraction)),
    completed: opts.completed,
    positionSeconds: opts.positionSeconds,
    durationSeconds: opts.durationSeconds,
  }).catch(console.error);
}

// Reports held back by the throttle, sent at once when the app quits.
const held = new Set<() => Promise<unknown>>();
beforeQuit(() => Promise.all([...held].map(fire => fire())));

export function throttledProgressReporter(minGapMs = 4000) {
  let last = 0;
  let pending: ReturnType<typeof setTimeout> | null = null;
  let send: (() => Promise<unknown>) | null = null;

  const fire = (): Promise<unknown> => {
    held.delete(fire);
    if (pending) { clearTimeout(pending); pending = null; }
    const s = send;
    send = null;
    if (!s) return Promise.resolve();
    last = Date.now();
    return s();
  };

  const report = (chapterId: string, fraction: number, opts?: ProgressOpts) => {
    const mediaId = activeMediaId();
    send = () => reportProgress(chapterId, fraction, opts, mediaId);
    const wait = minGapMs - (Date.now() - last);
    if (wait <= 0) void fire();
    else {
      held.add(fire);
      pending ??= setTimeout(fire, wait);
    }
  };
  return Object.assign(report, { flush: fire });
}
