// What a media item shows, as data, so every view gets the same badges and facts from the same rules and MediaItem only draws them.
import type { Manga } from "#lib/types/index.ts";
import type { LibrarySortOption } from "#lib/state/library.svelte.ts";

export type BadgeKind = "saved" | "type" | "unread" | "completed" | "caughtUp" | "downloads";

export interface MediaBadge {
  kind:  BadgeKind;
  // start sits at the top left of a cover, end at the top right; a list row shows them in order at its end.
  place: "start" | "end";
  // Shown only while the item is hovered or focused.
  hover: boolean;
  count?: number;
  contentType?: Manga["contentType"];
}

export interface LibraryBadgeOptions {
  // Show the content type, for when the library mixes manga, novels and anime.
  typeTag:     boolean;
  // Show every badge all the time instead of on hover, for touch screens.
  statsAlways: boolean;
}

// Publication finished, which is not the same as having read everything.
export const isCompleted = (m: Pick<Manga, "status">): boolean => m.status === "COMPLETED" || m.status === "PUBLISHING_FINISHED";

export function isCaughtUp(m: Pick<Manga, "unreadCount" | "chapters">): boolean {
  return !m.unreadCount && (m.chapters?.totalCount ?? 0) > 0;
}

// The unread count is the one number always on the card; the rest waits for hover.
export function libraryBadges(m: Manga, opts: LibraryBadgeOptions): MediaBadge[] {
  const hover = !opts.statsAlways;
  const out: MediaBadge[] = [];
  if (opts.typeTag && m.contentType) out.push({ kind: "type", place: "start", hover: false, contentType: m.contentType });
  if (m.unreadCount) out.push({ kind: "unread", place: "end", hover: false, count: m.unreadCount });
  else if (isCaughtUp(m)) out.push({ kind: "caughtUp", place: "end", hover });
  if (isCompleted(m)) out.push({ kind: "completed", place: "end", hover });
  if (m.downloadCount) out.push({ kind: "downloads", place: "end", hover, count: m.downloadCount });
  return out;
}

export function browseBadges(saved: boolean): MediaBadge[] {
  return saved ? [{ kind: "saved", place: "start", hover: false }] : [];
}

export interface Progress { read: number; total: number; unread: number }

export function progressOf(m: Pick<Manga, "unreadCount" | "chapters">): Progress | null {
  const total = m.chapters?.totalCount ?? 0;
  if (!total) return null;
  const unread = Math.min(m.unreadCount ?? 0, total);
  return { read: total - unread, total, unread };
}

export type SortFactKind = "read" | "added" | "fetched" | "uploaded";

// The value the library is sorted by, when the card doesn't already show it, so every sort is visibly doing something.
export function sortFact(m: Manga, mode: LibrarySortOption | undefined): { kind: SortFactKind; at: number } | null {
  const at = (kind: SortFactKind, v: number | undefined) => (v ? { kind, at: v } : null);
  switch (mode) {
    case "lastRead":       return at("read", m.lastReadAt);
    case "dateAdded":      return at("added", m.addedAt);
    case "latestFetched":  return at("fetched", m.latestChapterSeenAt);
    case "latestUploaded": return at("uploaded", Number(m.latestUploadedChapter?.uploadDate ?? 0) || undefined);
    default:               return null;
  }
}

export type ResumeKind = "start" | "continue" | "reread";

export function resumeKind(p: Progress | null): ResumeKind {
  if (!p || p.read === 0) return "start";
  return p.unread === 0 ? "reread" : "continue";
}
