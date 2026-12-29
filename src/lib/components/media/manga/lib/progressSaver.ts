import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";

export interface ReadPosition { mediaId: string; chapterId: string; page: number; offset: number; total: number }

const SAVE_AFTER_MS = 2_000;

// Sends reading progress once the reader rests on a position, and at once when they move to another chapter.
export class ProgressSaver {
  #pending: ReadPosition | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;

  queue(pos: ReadPosition) {
    if (this.#pending && this.#pending.chapterId !== pos.chapterId) void this.flush();
    this.#clearTimer();
    this.#pending = pos;
    this.#timer = setTimeout(() => this.flush(), SAVE_AFTER_MS);
  }

  // A chapter read to the end has no position left to save; one held for another chapter is still sent.
  finished(chapterId: string) {
    if (this.#pending?.chapterId !== chapterId) void this.flush();
    this.#clearTimer();
    this.#pending = null;
  }

  flush(): Promise<unknown> | undefined {
    this.#clearTimer();
    const p = this.#pending;
    this.#pending = null;
    if (!p) return;
    return tsunagu.updateReadingProgress({
      libraryEntryId: p.mediaId,
      chapterId:      p.chapterId,
      progress:       Math.min(1, (p.page - 1 + p.offset) / p.total),
      page:           p.page,
    }).catch(console.error);
  }

  #clearTimer() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }
}
