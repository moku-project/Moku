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

export function clampInspectPan(
  img: HTMLElement | null,
  container: HTMLElement | undefined,
  scale: number,
  px: number,
  py: number,
): [number, number] {
  if (!img || !container) return [px, py];
  const maxX = Math.max(0, (img.offsetWidth * scale - container.clientWidth) / 2);
  const maxY = Math.max(0, (img.offsetHeight * scale - container.clientHeight) / 2);
  return [Math.max(-maxX, Math.min(maxX, px)), Math.max(-maxY, Math.min(maxY, py))];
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

  function startPan(e: MouseEvent | PointerEvent): boolean {
    const container = opts.getContainer();
    if (!container || opts.getZoom() <= 1) return false;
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

  function swipeEligible(): boolean {
    return !opts.isLongstrip() && opts.getZoom() <= 1 && !opts.getPinch()?.isPinching();
  }

  function onInspectMouseDown(e: MouseEvent) {
    if (e.button !== 0 || (e.target as Element).closest(".bar")) return;
    if (opts.isLongstrip()) { opts.getStrip()?.onMouseDown(e); return; }
    if (opts.getZoom() > 1) startPan(e);
  }

  function onInspectMouseMove(e: MouseEvent) {
    if (opts.isLongstrip()) { opts.getStrip()?.onMouseMove(e); return; }
    if (dragging) applyPan(e.clientX, e.clientY);
  }

  function onInspectMouseUp() {
    if (opts.isLongstrip()) { opts.getStrip()?.onMouseUp(); return; }
    dragging = false;
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || (e.target as Element).closest(".bar")) return;
    const pinch = opts.getPinch();
    pinch?.onPointerDown(e);
    if (pinch?.isPinching()) { dragging = false; swipeActive = false; return; }
    if (opts.isLongstrip()) { opts.getStrip()?.onPointerDown(e); return; }
    if (e.pointerType !== "mouse" && opts.getZoom() > 1) startPan(e);
    else if (swipeEligible()) {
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
