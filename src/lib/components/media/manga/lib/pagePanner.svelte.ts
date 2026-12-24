import { readerState } from "#lib/state/mangaReader.svelte.ts";
import { inspectPanRange, queryInspectImage } from "#lib/components/media/manga/lib/inspectGestures.ts";
import {
  type PanView, type PanPoint,
  WheelTurnGate, columnStep, entryPoint, readingStep, sidewaysStep, wheelPixels,
} from "#lib/components/media/manga/lib/pagePan.ts";

interface PagePannerOpts {
  getContainer: () => HTMLElement | undefined;
  getZoom:      () => number;
  isPaged:      () => boolean;
  isRtl:        () => boolean;
  // Before a step moves the view, so a held resume position lets go.
  onMove:       () => void;
  // A wheel pushed past the end (1) or start (-1) of the page.
  onTurn:       (dir: 1 | -1) => void;
}

// Of the viewer, how far one tap or turn key moves, and one arrow key.
const STEP = 0.85;
const ARROW_STEP = 0.5;
const GLIDE_MS = 220;

// Moves through a page bigger than the viewer: by scrolling at zoom 1, by the inspect pan otherwise.
export function createPagePanner(o: PagePannerOpts) {
  // A step taken during a smooth scroll starts from where that scroll is going.
  let scrollTarget: { x: number; y: number; until: number } | null = null;
  let glideTimer: ReturnType<typeof setTimeout> | null = null;
  const glide = $state({ on: false });
  const wheelGate = new WheelTurnGate();

  function readView(el: HTMLElement): PanView | null {
    if (!o.isPaged()) return null;
    const zoom = o.getZoom();
    if (zoom === 1) {
      const pending = scrollTarget && performance.now() < scrollTarget.until ? scrollTarget : null;
      return {
        x: { pos: pending?.x ?? el.scrollLeft, min: 0, max: Math.max(0, el.scrollWidth - el.clientWidth) },
        y: { pos: pending?.y ?? el.scrollTop,  min: 0, max: Math.max(0, el.scrollHeight - el.clientHeight) },
      };
    }
    const img = queryInspectImage(el);
    if (!img) return null;
    const r = inspectPanRange(img, el, zoom);
    return {
      x: { pos: -readerState.inspectPanX, min: -r.maxX, max: -r.minX },
      y: { pos: -readerState.inspectPanY, min: -r.maxY, max: -r.minY },
    };
  }

  function applyView(el: HTMLElement, to: PanPoint, smooth: boolean) {
    if (o.getZoom() === 1) {
      // Cleared on scrollend; the deadline covers engines without it.
      scrollTarget = smooth ? { ...to, until: performance.now() + 1000 } : null;
      el.scrollTo({ left: to.x, top: to.y, behavior: smooth ? "smooth" : "instant" });
      return;
    }
    if (smooth) {
      glide.on = true;
      if (glideTimer) clearTimeout(glideTimer);
      glideTimer = setTimeout(() => { glide.on = false; glideTimer = null; }, GLIDE_MS);
    }
    readerState.inspectPanX = -to.x || 0;
    readerState.inspectPanY = -to.y || 0;
  }

  function step(pick: (view: PanView, el: HTMLElement) => PanPoint | null): boolean {
    const el = o.getContainer();
    const view = el && readView(el);
    const to = view && pick(view, el);
    if (!to) return false;
    o.onMove();
    applyView(el, to, true);
    return true;
  }

  return {
    get gliding() { return glide.on; },

    // A tap or turn key: across the row in reading order, then down. False at the end of the page.
    reading(dir: 1 | -1): boolean {
      return step((v, el) => readingStep(v, dir, o.isRtl(), el.clientWidth * STEP, el.clientHeight * STEP));
    },

    // Up, Down, Page Up and Page Down: down the page, then across it. False at the end of the page.
    vertical(dir: 1 | -1, byPage: boolean): boolean {
      const frac = byPage ? STEP : ARROW_STEP;
      return step((v, el) => columnStep(v, dir * el.clientHeight * frac, o.isRtl(), el.clientWidth * frac));
    },

    wheel(e: WheelEvent) {
      const el = o.getContainer();
      if (e.ctrlKey || !el) return;
      if (wheelGate.swallowing(e.timeStamp)) { e.preventDefault(); return; }
      const view = readView(el);
      if (!view) return;
      const [dx, dy] = wheelPixels(e, el.clientHeight);
      const sideways = Math.abs(dx) > Math.abs(dy);
      const to = sideways ? sidewaysStep(view, dx) : columnStep(view, dy, o.isRtl());
      if (!to) {
        e.preventDefault();
        if (!sideways && wheelGate.pushedAtEdge(e.timeStamp, dy)) o.onTurn(dy > 0 ? 1 : -1);
        return;
      }
      wheelGate.panned(e.timeStamp);
      // The viewer scrolls the way the wheel points by itself, and more smoothly.
      if (o.getZoom() === 1 && (sideways || to.y !== view.y.pos)) { scrollTarget = null; return; }
      e.preventDefault();
      applyView(el, to, Math.abs(sideways ? dx : dy) >= 40);
    },

    // Shows a page from its first corner, or its last when reading backward into it.
    enter(atEnd: boolean) {
      const el = o.getContainer();
      if (!el) return;
      scrollTarget = null;
      if (o.getZoom() !== 1) el.scrollTo({ left: 0, top: 0, behavior: "instant" });
      const view = readView(el);
      if (view) applyView(el, entryPoint(view, o.isRtl(), atEnd), false);
    },

    // The user took over the scroll, so the next step starts from where it is now.
    release() { scrollTarget = null; },

    destroy() { if (glideTimer) clearTimeout(glideTimer); },
  };
}
