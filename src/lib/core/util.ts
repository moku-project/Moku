import type { Manga, Source } from "#lib/types/index.ts";
import type { Settings }      from "#lib/types/index.ts";
import { t, currentLocale } from "#lib/i18n/index.svelte.ts";
export { normalizeTitle, dedupeMangaByTitle } from "#lib/core/titleDedupe.ts";

/** The URL if it is http(s), else null: extension-supplied links are never opened as javascript:, file: or the like. */
export function httpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

export function timeAgo(ts: number): string {
  const diff = Date.now() - ts, m = Math.floor(diff / 60000);
  if (m < 1)  return t("time.justNow");
  if (m < 60) return t("time.minutesAgo", { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("time.hoursAgo", { count: h });
  const d = Math.floor(h / 24);
  if (d < 7)  return t("time.daysAgo", { count: d });
  return new Date(ts).toLocaleDateString(currentLocale(), { month: "short", day: "numeric" });
}

export function dayLabel(ts: number): string {
  const d = new Date(ts), now = new Date();
  if (d.toDateString() === now.toDateString()) return t("time.today");
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return t("time.yesterday");
  return d.toLocaleDateString(currentLocale(), { weekday: "long", month: "long", day: "numeric" });
}

export function formatReadTime(mins: number): string {
  if (mins < 1)  return t("time.durationSeconds", { s: Math.round(mins * 60) });
  if (mins < 60) return t("time.durationMinutes", { m: Math.round(mins) });
  const h = Math.floor(mins / 60), r = Math.round(mins % 60);
  if (h < 24) return r === 0 ? t("time.durationHours", { h }) : t("time.durationHoursMinutes", { h, m: r });
  const d = Math.floor(h / 24), rh = h % 24;
  return rh === 0 ? t("time.durationDays", { d }) : t("time.durationDaysHours", { d, h: rh });
}

const STRICT_TAGS: string[] = [
  "adult", "mature", "hentai", "ecchi", "erotic", "pornograph",
  "18+", "smut", "explicit", "sexual violence",
  "gore", "guro", "graphic violence", "torture", "body horror",
];

const MODERATE_TAGS: string[] = [
  "adult", "mature", "hentai", "ecchi", "erotic", "pornograph",
  "18+", "smut", "explicit", "sexual violence",
];

type ContentFilterSettings = Pick<
  Settings,
  "contentLevel" | "sourceOverridesEnabled" | "nsfwAllowedSourceIds" | "nsfwBlockedSourceIds"
>;

function blockedTagsForSettings(settings: ContentFilterSettings): string[] {
  if (settings.contentLevel === "strict")   return STRICT_TAGS;
  if (settings.contentLevel === "moderate") return MODERATE_TAGS;
  return [];
}

function genreMatchesBlocklist(genre: string[], blockedTags: string[]): boolean {
  if (!blockedTags.length) return false;
  return genre.some(g => {
    const norm = g.toLowerCase().trim();
    return blockedTags.some(tag => {
      const idx = norm.indexOf(tag);
      if (idx === -1) return false;
      const before = idx === 0 || /\W/.test(norm[idx - 1]);
      const after  = idx + tag.length === norm.length || /\W/.test(norm[idx + tag.length]);
      return before && after;
    });
  });
}

export function shouldHideNsfw(
  manga: Pick<Manga, "genre" | "source">,
  settings: ContentFilterSettings,
): boolean {
  if (settings.contentLevel === "unrestricted") return false;

  const srcId   = manga.source?.id;
  const blocked = settings.sourceOverridesEnabled ? (settings.nsfwBlockedSourceIds ?? []) : [];
  const allowed = settings.sourceOverridesEnabled ? (settings.nsfwAllowedSourceIds ?? []) : [];

  if (srcId && blocked.includes(srcId)) return true;

  const sourceAllowed = !!(srcId && allowed.includes(srcId));

  if (!sourceAllowed && manga.source?.isNsfw) return true;

  return genreMatchesBlocklist(manga.genre ?? [], blockedTagsForSettings(settings));
}

export function dedupeMangaById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const m of items) {
    if (!seen.has(m.id)) { seen.add(m.id); out.push(m); }
  }
  return out;
}