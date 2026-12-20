// Words for what mediaInfo works out, shared by media items and the preview panel so both say it the same way.
import { t, type MessageKey } from "#lib/i18n/index.svelte.ts";
import { timeAgo } from "#lib/core/util.ts";
import { trackerState, statusLabel } from "#lib/state/trackers.svelte.ts";
import { progressOf, resumeKind, type Progress, type SortFactKind } from "#lib/core/mediaInfo.ts";
import type { Manga } from "#lib/types/index.ts";

const STATUS: Record<string, MessageKey> = {
  ONGOING:             "series.status.ongoing",
  COMPLETED:           "series.status.completed",
  HIATUS:              "series.status.hiatus",
  ON_HIATUS:           "series.status.onHiatus",
  CANCELLED:           "series.status.cancelled",
  PUBLISHING_FINISHED: "series.status.publishingFinished",
};

export function statusText(status: string | null | undefined): string | null {
  const key = status ? STATUS[status] : undefined;
  return key ? t(key) : null;
}

const SORT_FACT: Record<SortFactKind, MessageKey> = {
  read:     "mediaItem.readAgo",
  added:    "mediaItem.addedAgo",
  fetched:  "mediaItem.newChapterAgo",
  uploaded: "mediaItem.uploadedAgo",
};

export function sortFactText(fact: { kind: SortFactKind; at: number } | null): string | null {
  return fact ? t(SORT_FACT[fact.kind], { when: timeAgo(fact.at) }) : null;
}

export function progressText(p: Progress): string {
  return p.unread
    ? t("mediaItem.progressUnread", { read: p.read, total: p.total, unread: p.unread })
    : t("mediaItem.progress", { read: p.read, total: p.total });
}

export interface TrackerFact { key: string; iconUrl: string | null; text: string }

export function trackerFacts(m: Manga): TrackerFact[] {
  return (m.trackLinks ?? []).map((link) => {
    const tracker = trackerState.byKey(link.trackerKey);
    const total = link.totalChapters || m.chapters?.totalCount || 0;
    return {
      key:     link.trackerKey,
      iconUrl: tracker?.iconUrl ?? null,
      text:    t("library.grid.trackStatus", { status: statusLabel(link.status, tracker, m.contentType), read: link.lastChapterRead, total: total || "?" }),
    };
  });
}

const RESUME: Record<"start" | "continue" | "reread", [MessageKey, MessageKey]> = {
  start:    ["mediaItem.start", "mediaItem.startWatching"],
  continue: ["mediaItem.continue", "mediaItem.continueWatching"],
  reread:   ["mediaItem.reread", "mediaItem.rewatch"],
};

export function resumeLabel(m: Manga): string {
  return t(RESUME[resumeKind(progressOf(m))][m.contentType === "ANIME" ? 1 : 0]);
}
