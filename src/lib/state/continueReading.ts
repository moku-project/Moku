// Opens the chapter you'd pick up from, the same one Home's hero offers, without visiting the series page first.
import { goto } from "$app/navigation";
import { buildChapterList, pickResume } from "#lib/core/chapterList.ts";
import { seriesState, seriesHref, scanlatorPrefs } from "#lib/state/series.svelte.ts";
import { addToast } from "#lib/state/notifications.svelte.ts";
import { errorMessage } from "#lib/core/runBulk.ts";
import { t } from "#lib/i18n/index.svelte.ts";
import type { Manga } from "#lib/types/index.ts";

export async function continueReading(m: Manga): Promise<void> {
  try {
    await seriesState.loadChapters(m.id);
    const all = buildChapterList(seriesState.chaptersFor(m.id), { ...scanlatorPrefs(seriesState.prefsFor(m.id)), sortMode: "source", sortDir: "asc" });
    const target = pickResume(all, seriesState.resumeFor(m.id));
    if (!target) { await goto(seriesHref(m)); return; }
    await goto(`/media/${encodeURIComponent(m.id)}/${encodeURIComponent(target.chapter.id)}`);
  } catch (e) {
    addToast({ kind: "error", title: t("mediaItem.openFailed"), body: `${m.title}: ${errorMessage(e)}` });
  }
}
