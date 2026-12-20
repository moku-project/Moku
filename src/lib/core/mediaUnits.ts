// What a title is made of, per content type: chapters that are read, or episodes that are watched. Every place that names them or shows how far along one is goes through here.
import type { MessageKey } from "#lib/i18n/index.svelte.ts";
import type { ContentType } from "#lib/server-adapters/types.ts";
import type { Chapter } from "#lib/types/index.ts";

export interface UnitTerms {
  unreadFilter:    MessageKey
  list:            MessageKey
  ref:             MessageKey
  fallback:        MessageKey
  count:           MessageKey
  doneCount:       MessageKey
  progress:        MessageKey
  queued:          MessageKey
  loading:         MessageKey
  none:            MessageKey
  start:           MessageKey
  again:           MessageKey
  markDone:        MessageKey
  markNotDone:     MessageKey
  // The same for a selection of count.
  markManyDone:    MessageKey
  markManyNotDone: MessageKey
  markAboveDone:   MessageKey
  markAboveNotDone: MessageKey
  markBelowDone:   MessageKey
  markBelowNotDone: MessageKey
}

const READ: UnitTerms = {
  unreadFilter:     "series.actions.filterUnread",
  list:             "series.chapterList.labelChapters",
  ref:              "series.header.chapterRef",
  fallback:         "series.header.chapterFallback",
  count:            "shared.preview.chapterCount",
  doneCount:        "shared.preview.readCount",
  progress:         "series.header.progressRead",
  queued:           "shared.preview.chaptersQueued",
  loading:          "shared.preview.loadingChapters",
  none:             "shared.preview.noChapters",
  start:            "series.header.startReading",
  again:            "series.header.readAgain",
  markDone:         "series.menu.markRead",
  markNotDone:      "series.menu.markUnread",
  markManyDone:     "series.menu.markManyRead",
  markManyNotDone:  "series.menu.markManyUnread",
  markAboveDone:    "series.menu.markAboveRead",
  markAboveNotDone: "series.menu.markAboveUnread",
  markBelowDone:    "series.menu.markBelowRead",
  markBelowNotDone: "series.menu.markBelowUnread",
};

const WATCH: UnitTerms = {
  unreadFilter:     "series.actions.filterUnwatched",
  list:             "series.chapterList.labelEpisodes",
  ref:              "series.header.episodeRef",
  fallback:         "shared.preview.episodeFallback",
  count:            "shared.preview.episodeCount",
  doneCount:        "shared.preview.watchedCount",
  progress:         "series.header.progressWatched",
  queued:           "shared.preview.episodesQueued",
  loading:          "shared.preview.loadingEpisodes",
  none:             "shared.preview.noEpisodes",
  start:            "series.header.startWatching",
  again:            "series.header.watchAgain",
  markDone:         "series.menu.markWatched",
  markNotDone:      "series.menu.markUnwatched",
  markManyDone:     "series.menu.markManyWatched",
  markManyNotDone:  "series.menu.markManyUnwatched",
  markAboveDone:    "series.menu.markAboveWatched",
  markAboveNotDone: "series.menu.markAboveUnwatched",
  markBelowDone:    "series.menu.markBelowWatched",
  markBelowNotDone: "series.menu.markBelowUnwatched",
};

// Manga and novels are read; anime is watched. Titles without a type are manga.
export function unitTerms(type: ContentType | null | undefined): UnitTerms {
  return type === "ANIME" ? WATCH : READ;
}

// How far into an unfinished chapter or episode the user is: a page for manga, time left for anime, a percentage for novels, and for manga whose page count isn't known yet.
export type UnitProgress =
  | { kind: "page"; page: number; fraction: number | null }
  | { kind: "time"; secondsLeft: number; fraction: number }
  | { kind: "percent"; fraction: number };

export function unitProgress(ch: Chapter, type: ContentType | null | undefined): UnitProgress | null {
  if (ch.read) return null;
  const saved = ch.saved;
  if (type === "ANIME") {
    const pos = saved?.positionSeconds ?? 0, dur = saved?.durationSeconds ?? 0;
    if (pos > 0 && dur > 0) return { kind: "time", secondsLeft: Math.max(0, dur - pos), fraction: Math.min(1, pos / dur) };
  }
  const page = ch.lastPageRead ?? 0;
  if (type !== "ANIME" && type !== "NOVEL" && page > 0) return { kind: "page", page, fraction: ch.pageCount > 0 ? Math.min(1, page / ch.pageCount) : null };
  const f = saved?.fraction ?? 0;
  if (f > 0 && f < 1) return { kind: "percent", fraction: f };
  return null;
}
