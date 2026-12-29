import type { ContentType } from "#lib/server-adapters/types.ts";
import type { Chapter } from "#lib/types/index.ts";

// Whether a kind of title is read in chapters or watched in episodes, which picks its wording under media.*.
export type MediaMode = "read" | "watch";
const MODES: Record<ContentType, MediaMode> = { MANGA: "read", NOVEL: "read", ANIME: "watch" };

export function mediaMode(type: string | null | undefined): MediaMode {
  return MODES[type as ContentType] ?? "read";
}

// How far into an unfinished chapter or episode the user is, from 0 to 1; null when unread or finished.
export function unitFraction(ch: Chapter, type: ContentType | null | undefined): number | null {
  if (ch.read) return null;
  const saved = ch.saved;
  const pos = saved?.positionSeconds ?? 0, dur = saved?.durationSeconds ?? 0;
  if (type === "ANIME" && pos > 0 && dur > 0) return Math.min(1, pos / dur);
  const page = ch.lastPageRead ?? 0;
  if (type !== "ANIME" && type !== "NOVEL" && page > 0 && ch.pageCount > 0) return Math.min(1, page / ch.pageCount);
  const f = saved?.fraction ?? 0;
  return f > 0 && f < 1 ? f : null;
}
