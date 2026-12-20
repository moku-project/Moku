// Splits the sorted library into sections. The sort still applies inside each section; the sections themselves come in a fixed order.
import { progressOf } from "#lib/core/mediaInfo.ts";
import type { Manga } from "#lib/types/index.ts";

export type LibraryGroup = "none" | "reading" | "status" | "lastRead" | "source" | "type";

export const LIBRARY_GROUPS: LibraryGroup[] = ["none", "reading", "status", "lastRead", "source", "type"];

export interface LibrarySection {
  // Stable across loads, for remembering which sections are collapsed. For source sections it's the source's id.
  key:    string;
  // A source's name; the other groupings name their sections from the key.
  name?:  string;
  items:  Manga[];
}

const READING = ["reading", "unstarted", "caughtUp"];
const STATUS  = ["ONGOING", "PUBLISHING_FINISHED", "COMPLETED", "ON_HIATUS", "HIATUS", "CANCELLED", "UNKNOWN"];
const READ    = ["today", "week", "month", "earlier", "never"];
const TYPES   = ["MANGA", "NOVEL", "ANIME"];

const DAY = 86_400_000;

function readingKey(m: Manga): string {
  const p = progressOf(m);
  if (!p || p.read === 0) return "unstarted";
  return p.unread === 0 ? "caughtUp" : "reading";
}

function statusKey(m: Manga): string {
  const s = m.status?.toUpperCase().replace(/\s+/g, "_");
  return s && STATUS.includes(s) ? s : "UNKNOWN";
}

// Today counts from local midnight; the week and month are the last 7 and 30 days.
function lastReadKey(m: Manga, now: Date): string {
  const at = m.lastReadAt ?? 0;
  if (!at) return "never";
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (at >= midnight) return "today";
  const age = now.getTime() - at;
  if (age < 7 * DAY) return "week";
  if (age < 30 * DAY) return "month";
  return "earlier";
}

// Titles without a type are manga, as everywhere else in the app.
const typeKey = (m: Manga) => m.contentType ?? "MANGA";

const sourceKey = (m: Manga) => m.source?.id ?? m.sourceName ?? "unknown";
const sourceName = (m: Manga) => m.source?.displayName ?? m.sourceName ?? "";

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

// Sections in display order, each keeping the items' order, with empty sections left out.
export function groupLibrary(items: Manga[], group: LibraryGroup, now = new Date()): LibrarySection[] {
  if (group === "none") return [{ key: "all", items }];
  const keyOf =
    group === "reading" ? readingKey
      : group === "status" ? statusKey
      : group === "lastRead" ? (m: Manga) => lastReadKey(m, now)
      : group === "type" ? typeKey
      : sourceKey;
  const buckets = new Map<string, LibrarySection>();
  for (const m of items) {
    const key = keyOf(m);
    let s = buckets.get(key);
    if (!s) buckets.set(key, s = { key, items: [], ...(group === "source" ? { name: sourceName(m) } : {}) });
    s.items.push(m);
  }
  const order = group === "reading" ? READING : group === "status" ? STATUS : group === "lastRead" ? READ : group === "type" ? TYPES : null;
  const sections = [...buckets.values()];
  if (order) return sections.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  // Sources read A-Z, with titles whose source is unknown last.
  return sections.sort((a, b) => (a.key === "unknown" ? 1 : 0) - (b.key === "unknown" ? 1 : 0) || collator.compare(a.name ?? "", b.name ?? ""));
}
