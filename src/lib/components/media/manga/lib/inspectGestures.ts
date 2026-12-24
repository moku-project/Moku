import type { PinchTracker } from "./pinchZoom";

const SWIPE_MIN_DIST = 50;

export interface StripGestureTarget {
  onMouseDown(e: MouseEvent): void;
  onMouseMove(e: MouseEvent): void;
  onMouseUp(): void;
  onPointerDown(e: PointerEvent): void;
  onPointerMove(e: PointerEvent): void;
  onPointerUp(): void;
  onWheel(e: WheelEvent): void;
  consumeTap(): boolean;
}

export interface PageGestureOpts {
  getContainer: () => HTMLElement | undefined;
  isLongstrip:  () => boolean;
  getZoom:      () => number;
  getPan:       () => { x: number; y: number };
  setPan:       (x: number, y: number) => void;
  getPinch:     () => PinchTracker | null;
  onSwipe:      (forward: boolean) => void;
  onWheelZoom:  (e: WheelEvent) => void;
  getStrip:     () => StripGestureTarget | undefined;
}

export function queryInspectImage(container: HTMLElement | null | undefined): HTMLElement | null {
  if (!container) return null;
  return container.querySelector<HTMLElement>(".inspect-wrap .double-wrap")
    ?? container.querySelector<HTMLElement>(".peel-stack > img.peel-front")
    ?? container.querySelector<HTMLElement>(".inspect-wrap img");
}

export interface PanRange { minX: number; maxX: number; minY: number; maxY: number }

// Read back from the DOM, so it matches the page's rect before a render or mid-glide.
function drawnTransform(img: HTMLElement): { scale: number; x: number; y: number } {
  const wrap = img.closest<HTMLElement>(".inspect-wrap");
  const t = wrap ? getComputedStyle(wrap).transform : "none";
  if (!t || t === "none") return { scale: 1, x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(t);
  return { scale: m.a || 1, x: m.e, y: m.f };
}

// The pans that keep the page covering the viewer at `scale`, measured from where it is drawn now.
export function inspectPanRange(img: HTMLElement, container: HTMLElement, scale: number): PanRange {
  const c = container.getBoundingClientRect();
  // The viewer can sit under CSS zoom; rects are in screen pixels, pans in its own.
  const k = container.offsetWidth > 0 && c.width > 0 ? c.width / container.offsetWidth : 1;
  const r = img.getBoundingClientRect();
  const drawn = drawnTransform(img);
  const grow = scale / drawn.scale;
  const axis = (start: number, size: number, viewStart: number, viewSize: number, pan: number) => {
    const offset = (start + size / 2 - (viewStart + viewSize / 2)) / k - pan;
    const reach = Math.max(0, (size / k * grow - viewSize / k) / 2);
    return [-offset - reach, -offset + reach] as const;
  };
  // The paged viewer can keep a scrollbar gutter on both sides, so its client box is centred.
  const viewW = container.clientWidth * k;
  const [minX, maxX] = axis(r.left, r.width, c.left + (c.width - viewW) / 2, viewW, drawn.x);
  const [minY, maxY] = axis(r.top, r.height, c.top, container.clientHeight * k, drawn.y);
  return { minX, maxX, minY, maxY };
}

export function clampInspectPan(
  img: HTMLElement | null,
  container: HTMLElement | undefined,
  scale: number,
  px: number,
  py: number,
): [number, number] {
  if (!img || !container) return [px, py];
  const { minX, maxX, minY, maxY } = inspectPanRange(img, container, scale);
  return [Math.max(minX, Math.min(maxX, px)), Math.max(minY, Math.min(maxY, py))];
}

export function createPageGestures(opts: PageGestureOpts) {
  let dragging       = false;
  let dragMoved      = false;
  let dragStartX     = 0;
  let dragStartY     = 0;
  let panStartX      = 0;
  let panStartY      = 0;
  let swipeActive    = false;
  let swipeStartX    = 0;
  let swipeStartY    = 0;
  let justSwiped     = false;
  let scrolling      = false;
  let scrollStartX   = 0;
  let scrollStartY   = 0;

  function overflows(c: HTMLElement): boolean {
    return c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1;
  }

  function startScrollDrag(e: MouseEvent) {
    const c = opts.getContainer();
    if (!c || !overflows(c)) return;
    scrolling    = true;
    dragMoved    = false;
    dragStartX   = e.clientX;
    dragStartY   = e.clientY;
    scrollStartX = c.scrollLeft;
    scrollStartY = c.scrollTop;
    c.style.cursor = "grabbing";
    e.preventDefault();
  }

  function applyScroll(clientX: number, clientY: number) {
    const c = opts.getContainer();
    if (!c) return;
    const dx = clientX - dragStartX;
    const dy = clientY - dragStartY;
    if (!dragMoved && Math.abs(dx) + Math.abs(dy) > 4) dragMoved = true;
    c.scrollLeft = scrollStartX - dx;
    c.scrollTop  = scrollStartY - dy;
  }

  function startPan(e: MouseEvent | PointerEvent): boolean {
    const container = opts.getContainer();
    if (!container || opts.getZoom() === 1) return false;
    dragging     = true;
    dragMoved    = false;
    dragStartX   = e.clientX;
    dragStartY   = e.clientY;
    const pan = opts.getPan();
    panStartX = pan.x;
    panStartY = pan.y;
    if (e instanceof MouseEvent) e.preventDefault();
    return true;
  }

  function applyPan(clientX: number, clientY: number) {
    const dx = clientX - dragStartX;
    const dy = clientY - dragStartY;
    if (!dragMoved && Math.abs(dx) + Math.abs(dy) > 4) dragMoved = true;
    const [panX, panY] = clampInspectPan(
      queryInspectImage(opts.getContainer()),
      opts.getContainer(),
      opts.getZoom(),
      panStartX + dx,
      panStartY + dy,
    );
    opts.setPan(panX, panY);
  }

  function overflowingContainer(): boolean {
    const c = opts.getContainer();
    return !!c && overflows(c);
  }

  function swipeEligible(): boolean {
    return !opts.isLongstrip() && opts.getZoom() <= 1 && !opts.getPinch()?.isPinching();
  }

  function onInspectMouseDown(e: MouseEvent) {
    if (e.button !== 0 || (e.target as Element).closest(".bar")) return;
    if (opts.isLongstrip()) { opts.getStrip()?.onMouseDown(e); return; }
    if (opts.getZoom() !== 1) startPan(e);
    else startScrollDrag(e);
  }

  function onInspectMouseMove(e: MouseEvent) {
    if (opts.isLongstrip()) { opts.getStrip()?.onMouseMove(e); return; }
    if (dragging) applyPan(e.clientX, e.clientY);
    else if (scrolling) applyScroll(e.clientX, e.clientY);
  }

  function onInspectMouseUp() {
    if (opts.isLongstrip()) { opts.getStrip()?.onMouseUp(); return; }
    dragging = false;
    if (scrolling) {
      scrolling = false;
      const c = opts.getContainer();
      if (c) c.style.cursor = "";
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || (e.target as Element).closest(".bar")) return;
    const pinch = opts.getPinch();
    pinch?.onPointerDown(e);
    if (pinch?.isPinching()) { dragging = false; swipeActive = false; return; }
    if (opts.isLongstrip()) { opts.getStrip()?.onPointerDown(e); return; }
    if (e.pointerType !== "mouse" && opts.getZoom() > 1) startPan(e);
    else if (swipeEligible() && !(e.pointerType === "mouse" && overflowingContainer())) {
      swipeActive = true;
      swipeStartX = e.clientX;
      swipeStartY = e.clientY;
    }
  }

  function onPointerMove(e: PointerEvent) {
    const pinch = opts.getPinch();
    if (pinch?.isPinching()) { pinch.onPointerMove(e); swipeActive = false; return; }
    if (opts.isLongstrip()) { opts.getStrip()?.onPointerMove(e); return; }
    if (dragging) applyPan(e.clientX, e.clientY);
  }

  function onPointerUp(e: PointerEvent) {
    const pinch = opts.getPinch();
    pinch?.onPointerUp(e);
    if (opts.isLongstrip()) { opts.getStrip()?.onPointerUp(); return; }
    dragging = false;
    if (!swipeActive) return;
    swipeActive = false;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    if (Math.abs(dx) >= SWIPE_MIN_DIST && Math.abs(dx) > Math.abs(dy)) {
      justSwiped = true;
      opts.onSwipe(dx < 0);
    }
  }

  function onWheel(e: WheelEvent) {
    if (e.ctrlKey) {
      e.preventDefault();
      opts.onWheelZoom(e);
    } else if (opts.isLongstrip()) {
      opts.getStrip()?.onWheel(e);
    }
  }

  function consumeTap(): boolean {
    if (justSwiped) { justSwiped = false; return true; }
    if (opts.isLongstrip()) return opts.getStrip()?.consumeTap() ?? false;
    if (dragMoved) { dragMoved = false; return true; }
    return false;
  }

  return {
    onInspectMouseDown,
    onInspectMouseMove,
    onInspectMouseUp,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onWheel,
    consumeTap,
  };
}
