// Which badges a media item shows, as data, so every view gets the same badges from the same rules and MediaItem only draws them.
import type { Manga } from "#lib/types/index.ts";

export type BadgeKind = "saved" | "done" | "downloads" | "type";

export interface MediaBadge {
  kind:  BadgeKind;
  // start sits at the top left of a cover, end at the top right; a list row shows them in order after the title.
  place: "start" | "end";
  // Shown only while the item is hovered or focused.
  hover: boolean;
  count?: number;
  // Downloads with unread chapters among them.
  fresh?: boolean;
  contentType?: Manga["contentType"];
}

export function isCompleted(m: Pick<Manga, "status" | "unreadCount" | "chapters">): boolean {
  return m.status === "COMPLETED" || (!m.unreadCount && (m.chapters?.totalCount ?? 0) > 0);
}

export interface LibraryBadgeOptions {
  // Show the content type, for when the library mixes manga, novels and anime.
  typeTag:     boolean;
  // Show Done and downloads all the time instead of on hover.
  statsAlways: boolean;
}

export function libraryBadges(m: Manga, opts: LibraryBadgeOptions): MediaBadge[] {
  const out: MediaBadge[] = [];
  if (opts.typeTag && m.contentType) out.push({ kind: "type", place: "start", hover: false, contentType: m.contentType });
  if (isCompleted(m)) out.push({ kind: "done", place: "end", hover: !opts.statsAlways });
  if (m.downloadCount) out.push({ kind: "downloads", place: "end", hover: !opts.statsAlways, count: m.downloadCount, fresh: !!m.unreadCount });
  return out;
}

export function browseBadges(saved: boolean): MediaBadge[] {
  return saved ? [{ kind: "saved", place: "start", hover: false }] : [];
}
