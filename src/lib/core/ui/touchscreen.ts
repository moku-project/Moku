export interface LongPressOptions {
  onLongPress: (e: PointerEvent) => void;
  duration?:   number;
  moveThreshold?: number;
}

// Touch and pen only: a mouse has right-click, and a slow click shouldn't act like a hold.
export function longPress(node: HTMLElement, opts: LongPressOptions) {
  const { onLongPress, duration = 500, moveThreshold = 8 } = opts;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let startX = 0, startY = 0;
  let fired = false;

  function start(e: PointerEvent) {
    fired = false;
    if (e.pointerType === "mouse") return;
    startX = e.clientX; startY = e.clientY;
    timer = setTimeout(() => { timer = null; fired = true; onLongPress(e); }, duration);
  }
  function move(e: PointerEvent) {
    if (!timer) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.sqrt(dx * dx + dy * dy) > moveThreshold) cancel();
  }
  function cancel() { if (timer) { clearTimeout(timer); timer = null; } }
  // Swallows the click from lifting the finger; a keyboard click has detail 0 and is left alone.
  function swallowClick(e: MouseEvent) {
    if (!fired || !e.detail) return;
    fired = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  node.addEventListener("pointerdown",  start);
  node.addEventListener("pointermove",  move);
  node.addEventListener("pointerup",    cancel);
  node.addEventListener("pointerleave", cancel);
  node.addEventListener("pointercancel",cancel);
  node.addEventListener("click",        swallowClick, true);

  return {
    destroy() {
      cancel();
      node.removeEventListener("pointerdown",  start);
      node.removeEventListener("pointermove",  move);
      node.removeEventListener("pointerup",    cancel);
      node.removeEventListener("pointerleave", cancel);
      node.removeEventListener("pointercancel",cancel);
      node.removeEventListener("click",        swallowClick, true);
    },
  };
}

// A hold sends the element its own contextmenu, so whatever opens its menu on right-click opens it here too.
export function holdForMenu(node: HTMLElement) {
  return longPress(node, {
    onLongPress: (e) => node.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY })),
  });
}

export interface TapOptions {
  onTap:       (e: PointerEvent) => void;
  onDoubleTap?: (e: PointerEvent) => void;
  doubleTapGap?: number;
}

export function tap(node: HTMLElement, opts: TapOptions) {
  const { onTap, onDoubleTap, doubleTapGap = 300 } = opts;
  let lastTap = 0;
  let pending: ReturnType<typeof setTimeout> | null = null;
  let startX = 0, startY = 0;
  const SLOP = 8;

  function down(e: PointerEvent) { startX = e.clientX; startY = e.clientY; }
  function up(e: PointerEvent) {
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.sqrt(dx * dx + dy * dy) > SLOP) return;
    const now = Date.now();
    if (onDoubleTap && now - lastTap < doubleTapGap) {
      if (pending) { clearTimeout(pending); pending = null; }
      onDoubleTap(e);
      lastTap = 0;
    } else {
      lastTap = now;
      if (onDoubleTap) {
        pending = setTimeout(() => { pending = null; onTap(e); }, doubleTapGap);
      } else {
        onTap(e);
      }
    }
  }

  node.addEventListener("pointerdown", down);
  node.addEventListener("pointerup",   up);
  return { destroy() {
    node.removeEventListener("pointerdown", down);
    node.removeEventListener("pointerup",   up);
  }};
}

export interface PinchOptions {
  onPinch:    (scale: number, origin: { x: number; y: number }) => void;
  onPinchEnd?: (scale: number) => void;
}

export interface PinchGestureOptions {
  onPinch:     (scale: number, origin: { x: number; y: number }) => void;
  onPinchEnd?: (scale: number) => void;
}

export interface PinchGesture {
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp:   (e: PointerEvent) => void;
  isPinching:    () => boolean;
}

export function createPinchGesture(opts: PinchGestureOptions): PinchGesture {
  const { onPinch, onPinchEnd } = opts;
  const pointers = new Map<number, PointerEvent>();
  let initDist = 0;

  function pdist(a: PointerEvent, b: PointerEvent) {
    const dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function pmid(a: PointerEvent, b: PointerEvent) {
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  }

  function onPointerDown(e: PointerEvent) {
    pointers.set(e.pointerId, e);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      initDist = pdist(a, b);
    }
  }
  function onPointerMove(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, e);
    if (pointers.size !== 2 || initDist === 0) return;
    const [a, b] = [...pointers.values()];
    onPinch(pdist(a, b) / initDist, pmid(a, b));
  }
  function onPointerUp(e: PointerEvent) {
    if (pointers.size === 2 && onPinchEnd) {
      const [a, b] = [...pointers.values()];
      onPinchEnd(pdist(a, b) / initDist);
    }
    pointers.delete(e.pointerId);
    initDist = 0;
  }

  return { onPointerDown, onPointerMove, onPointerUp, isPinching: () => pointers.size >= 2 };
}

export function pinch(node: HTMLElement, opts: PinchOptions) {
  const gesture = createPinchGesture(opts);
  function down(e: PointerEvent) { node.setPointerCapture(e.pointerId); gesture.onPointerDown(e); }
  node.addEventListener("pointerdown",   down);
  node.addEventListener("pointermove",   gesture.onPointerMove);
  node.addEventListener("pointerup",     gesture.onPointerUp);
  node.addEventListener("pointercancel", gesture.onPointerUp);
  return { destroy() {
    node.removeEventListener("pointerdown",   down);
    node.removeEventListener("pointermove",   gesture.onPointerMove);
    node.removeEventListener("pointerup",     gesture.onPointerUp);
    node.removeEventListener("pointercancel", gesture.onPointerUp);
  }};
}
