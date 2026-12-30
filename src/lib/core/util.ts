import { t, currentLocale, type MessageKey } from "#lib/i18n/index.svelte.ts";

// The statuses Tsunagu stores, one spelling each, which titles are filtered by.
export const SERIES_STATUSES = ["ONGOING", "COMPLETED", "HIATUS", "CANCELLED", "UPCOMING"] as const;
export type SeriesStatus = typeof SERIES_STATUSES[number];

const STATUS_LABELS: Record<string, MessageKey> = {
  ONGOING:   "series.status.ongoing",
  COMPLETED: "series.status.completed",
  HIATUS:    "series.status.hiatus",
  CANCELLED: "series.status.cancelled",
  UPCOMING:  "series.status.upcoming",
  UNKNOWN:   "common.unknown",
};

// Tsunagu stores "Hiatus" and filters take "HIATUS", so the two are compared through this.
export const statusKey = (status: string) => status.trim().toUpperCase().replace(/\s+/g, "_");

export function seriesStatusLabel(status: string | null | undefined): string | null {
  if (!status) return null;
  const key = STATUS_LABELS[statusKey(status)];
  return key ? t(key) : status.charAt(0) + status.slice(1).toLowerCase();
}

export function errorMessage(e: unknown): string {
  return e instanceof Error && e.message ? e.message : String(e);
}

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
  return shortDate(ts);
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

export function formatBytes(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = Math.max(0, n), i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i > 0 && v < 10 ? 1 : 0)} ${units[i]}`;
}

function toDate(v: string | number | Date): Date {
  if (v instanceof Date) return v;
  // Sources send dates as ISO text or as epoch seconds or milliseconds.
  const n = typeof v === "number" ? v : /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isNaN(n) ? new Date(v) : new Date(n > 1e10 ? n : n * 1000);
}

// "Mar 4" in the app's language, with the year when it isn't this one.
export function shortDate(v: string | number | Date | null | undefined): string {
  if (v == null || v === "") return "";
  const d = toDate(v);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } as const : {};
  return d.toLocaleDateString(currentLocale(), { month: "short", day: "numeric", ...year });
}

// The time for a moment today, else shortDate.
export function dateOrTime(v: string | number | Date): string {
  const d = toDate(v);
  if (d.toDateString() !== new Date().toDateString()) return shortDate(d);
  return d.toLocaleTimeString(currentLocale(), { timeStyle: "short" });
}

export function dateTime(v: string | number | Date): string {
  return toDate(v).toLocaleString(currentLocale(), { dateStyle: "medium", timeStyle: "short" });
}

// The UI scale +layout applies as CSS zoom, which getBoundingClientRect and window sizes don't include.
export function uiZoom(): number {
  return parseFloat(document.documentElement.style.zoom) || 1;
}
