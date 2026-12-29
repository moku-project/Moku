import { tick } from "svelte";
import type { SpreadFlip } from "#lib/components/media/manga/viewer/DoubleViewer.svelte";
import {
  type PeelGeometry, type FoldHalf,
  PEEL_MS, FLIP_MS, peelGeometry, peelCorner, easeOutCubic, spreadShade,
} from "#lib/components/media/manga/lib/pagePeel.ts";

type Corner = ReturnType<typeof peelCorner>;

// The animated layers of a page turn: a single page's corner peel, or a spread's flip.
export class PageTurn {
  peel     = $state<PeelGeometry | null>(null);
  incoming = $state<string | null>(null);
  spread   = $state<SpreadFlip | null>(null);
  #stop: (() => void) | null = null;

  // Ends any turn in progress and clears its layers.
  reset() {
    this.#stop?.();
    this.peel = null;
    this.incoming = null;
    this.spread = null;
  }

  async peelTo(src: string, corner: Corner, w: number, h: number) {
    this.incoming = src;
    this.peel = peelGeometry(corner, 0, w, h);
    await this.#animate(PEEL_MS, t => { this.peel = peelGeometry(corner, easeOutCubic(t), w, h); });
  }

  async flip(spread: Omit<SpreadFlip, "geom" | "shade">, corner: Corner, fold: FoldHalf) {
    const { boxW: w, boxH: h } = spread;
    this.spread = { ...spread, geom: peelGeometry(corner, 0, w, h, fold), shade: 1 };
    await tick();
    await this.#animate(FLIP_MS, t => {
      if (this.spread) this.spread = { ...this.spread, geom: peelGeometry(corner, easeOutCubic(t), w, h, fold), shade: spreadShade(t) };
    });
  }

  // Calls frame with progress from 0 to 1 every animation frame, ending at 1 even when frames stall.
  #animate(ms: number, frame: (t: number) => void): Promise<void> {
    return new Promise(resolve => {
      const t0 = performance.now();
      let raf = 0;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf);
        clearTimeout(timer);
        this.#stop = null;
        frame(1);
        resolve();
      };
      const step = (now: number) => {
        const t = (now - t0) / ms;
        if (t >= 1) return finish();
        frame(t);
        raf = requestAnimationFrame(step);
      };
      const timer = setTimeout(finish, ms + 80);
      this.#stop = finish;
      raf = requestAnimationFrame(step);
    });
  }
}
