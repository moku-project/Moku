import type { Manga, Chapter } from "#lib/types/index.ts";
import type { ContentType } from "#lib/server-adapters/types.ts";
import { seriesState } from "#lib/state/series.svelte.ts";

class MediaViewState {
  get activeManga(): Manga | null    { return seriesState.activeManga; }
  get activeChapter(): Chapter | null { return seriesState.activeChapter; }
  readonly activeChapterList = $derived(seriesState.readerChapterList);

  get contentType(): ContentType {
    return seriesState.activeManga?.contentType ?? "MANGA";
  }

  uiVisible    = $state(true);
  loading      = $state(true);
  error        = $state<string | null>(null);
  holdUi       = $state(false);

  reset() {
    this.loading = true;
    this.error   = null;
    this.holdUi  = false;
  }

  toggleUi()  { this.uiVisible = !this.uiVisible; }
  showUi()    { this.uiVisible = true; }
}

export const mediaViewState = new MediaViewState();
