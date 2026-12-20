// The one preview panel shared by every media item: whichever item is hovered or asked for, the panel moves next to it.
import type { Manga } from "#lib/types/index.ts";
import { settingsState } from "#lib/state/settings.svelte.ts";

// Moving straight from one item to the next keeps the panel up, so it follows the pointer instead of waiting again.
const WARM_DELAY  = 80;
const WARM_WINDOW = 300;

class PeekState {
  manga  = $state.raw<Manga | null>(null);
  anchor = $state.raw<DOMRect | null>(null);
  #el: HTMLElement | null = null;
  #timer = 0;
  #closedAt = 0;

  hoverStart(m: Manga, el: HTMLElement) {
    clearTimeout(this.#timer);
    if (!(settingsState.settings.mediaPeekOnHover ?? true)) return;
    const warm = this.manga !== null || performance.now() - this.#closedAt < WARM_WINDOW;
    this.#timer = window.setTimeout(() => {
      // Items passing under the pointer while scrolling aren't being looked at.
      if (!el.isConnected || el.closest(".vg-scrolling")) return;
      this.show(m, el);
    }, warm ? WARM_DELAY : settingsState.settings.mediaPeekDelay ?? 1500);
  }

  hoverEnd(el: HTMLElement) {
    clearTimeout(this.#timer);
    if (this.#el === el) this.hide();
  }

  toggle(m: Manga, el: HTMLElement) {
    if (this.#el === el && this.manga) this.hide();
    else this.show(m, el);
  }

  show(m: Manga, el: HTMLElement) {
    clearTimeout(this.#timer);
    this.#el = el;
    this.manga = m;
    this.anchor = el.getBoundingClientRect();
  }

  // cold: closed by scrolling or a click, so the next item waits the full delay instead of following straight on.
  hide(cold = false) {
    clearTimeout(this.#timer);
    this.#closedAt = cold ? 0 : this.manga ? performance.now() : this.#closedAt;
    this.#el = null;
    this.manga = null;
    this.anchor = null;
  }

  isFor(el: HTMLElement): boolean {
    return this.#el === el;
  }
}

export const peekState = new PeekState();
