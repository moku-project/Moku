// Steps through a page bigger than the viewer; the caller reads the view and applies the result.

// pos grows toward the page's right or bottom.
export interface PanAxis { pos: number; min: number; max: number }
export interface PanView { x: PanAxis; y: PanAxis }
export interface PanPoint { x: number; y: number }

// A pixel or two of overflow is rounding, not a part of the page left to see.
const SLACK = 2;

const clamp = (a: PanAxis, v: number) => Math.max(a.min, Math.min(a.max, v));
const roomAfter  = (a: PanAxis) => a.pos < a.max - SLACK;
const roomBefore = (a: PanAxis) => a.pos > a.min + SLACK;

// A page opens at its first corner going forward, its last going back.
export function entryPoint(view: PanView, rtl: boolean, atEnd: boolean): PanPoint {
  const startX = rtl ? view.x.max : view.x.min;
  const endX   = rtl ? view.x.min : view.x.max;
  return atEnd ? { x: endX, y: view.y.max } : { x: startX, y: view.y.min };
}

// Across the row in reading direction, then down to the next row; null at the end of the page.
export function readingStep(view: PanView, dir: 1 | -1, rtl: boolean, stepX: number, stepY: number): PanPoint | null {
  const { x, y } = view;
  const across = (rtl ? -1 : 1) * dir;
  const xRoom = across > 0 ? roomAfter(x) : roomBefore(x);
  if (xRoom) return { x: clamp(x, x.pos + across * stepX), y: y.pos };
  const yRoom = dir > 0 ? roomAfter(y) : roomBefore(y);
  if (!yRoom) return null;
  // A new row starts at the edge reading reaches first; going back, at the one it leaves last.
  const rowX = (dir > 0) === !rtl ? x.min : x.max;
  return { x: rowX, y: clamp(y, y.pos + dir * stepY) };
}

// Down the page, then across it once at the bottom, as a wheel or Up and Down only go one way.
export function columnStep(view: PanView, delta: number, rtl: boolean, across = delta): PanPoint | null {
  const { x, y } = view;
  if (!delta) return null;
  const ny = clamp(y, y.pos + delta);
  if (Math.abs(ny - y.pos) > 0.5) return { x: x.pos, y: ny };
  const nx = clamp(x, x.pos + Math.sign(delta) * (rtl ? -1 : 1) * Math.abs(across));
  return Math.abs(nx - x.pos) > 0.5 ? { x: nx, y: y.pos } : null;
}

export function sidewaysStep(view: PanView, delta: number): PanPoint | null {
  const nx = clamp(view.x, view.x.pos + delta);
  return Math.abs(nx - view.x.pos) > 0.5 ? { x: nx, y: view.y.pos } : null;
}

// In pixels, whatever unit the event came in.
export function wheelPixels(e: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">, pageHeight: number): [number, number] {
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pageHeight : 1;
  return [e.deltaX * k, e.deltaY * k];
}

// A pause this long between wheel events starts a new gesture.
export const WHEEL_GESTURE_GAP_MS = 220;
// How far a wheel has to push against the edge before the page turns.
export const WHEEL_TURN_DISTANCE = 50;

// Only a gesture that starts at the edge turns the page, so a fling's momentum can't skip one.
export class WheelTurnGate {
  private last = -Infinity;
  private armed = false;
  private swallow = false;
  private pushed = 0;

  panned(now: number) {
    this.beginEvent(now);
    this.armed = false;
    this.pushed = 0;
  }

  // The rest of the gesture that turned the page doesn't scroll the new one.
  swallowing(now: number): boolean {
    if (now - this.last > WHEEL_GESTURE_GAP_MS) this.swallow = false;
    if (this.swallow) this.last = now;
    return this.swallow;
  }

  // True when the page should turn.
  pushedAtEdge(now: number, distance: number): boolean {
    if (this.beginEvent(now)) { this.armed = true; this.pushed = 0; }
    if (!this.armed) return false;
    this.pushed += Math.abs(distance);
    if (this.pushed < WHEEL_TURN_DISTANCE) return false;
    this.armed = false;
    this.pushed = 0;
    this.swallow = true;
    return true;
  }

  private beginEvent(now: number): boolean {
    const fresh = now - this.last > WHEEL_GESTURE_GAP_MS;
    this.last = now;
    return fresh;
  }
}
