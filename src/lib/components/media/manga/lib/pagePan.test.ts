import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WHEEL_GESTURE_GAP_MS, WHEEL_TURN_DISTANCE, WheelTurnGate,
  columnStep, entryPoint, readingStep, sidewaysStep, wheelPixels,
  type PanView,
} from "#lib/components/media/manga/lib/pagePan.ts";

const view = (x: number, maxX: number, y: number, maxY: number): PanView =>
  ({ x: { pos: x, min: 0, max: maxX }, y: { pos: y, min: 0, max: maxY } });

test("a page opens at its first corner, and at its last when read backward into", () => {
  const v = view(0, 300, 0, 900);
  assert.deepEqual(entryPoint(v, false, false), { x: 0,   y: 0 });
  assert.deepEqual(entryPoint(v, true,  false), { x: 300, y: 0 });
  assert.deepEqual(entryPoint(v, false, true),  { x: 300, y: 900 });
  assert.deepEqual(entryPoint(v, true,  true),  { x: 0,   y: 900 });
});

test("a tall page reads down, then turns", () => {
  assert.deepEqual(readingStep(view(0, 0, 0, 900), 1, false, 500, 500), { x: 0, y: 500 });
  assert.deepEqual(readingStep(view(0, 0, 500, 900), 1, false, 500, 500), { x: 0, y: 900 });
  assert.equal(readingStep(view(0, 0, 900, 900), 1, false, 500, 500), null);
  assert.deepEqual(readingStep(view(0, 0, 900, 900), -1, false, 500, 500), { x: 0, y: 400 });
  assert.equal(readingStep(view(0, 0, 0, 900), -1, false, 500, 500), null);
});

test("a wide page reads across in reading direction", () => {
  assert.deepEqual(readingStep(view(0, 700, 0, 0), 1, false, 500, 500), { x: 500, y: 0 });
  assert.equal(readingStep(view(700, 700, 0, 0), 1, false, 500, 500), null);
  // Right to left starts at the right edge and moves left
  assert.deepEqual(readingStep(view(700, 700, 0, 0), 1, true, 500, 500), { x: 200, y: 0 });
  assert.equal(readingStep(view(0, 700, 0, 0), 1, true, 500, 500), null);
  assert.deepEqual(readingStep(view(0, 700, 0, 0), -1, true, 500, 500), { x: 500, y: 0 });
});

test("a page too big both ways reads row by row", () => {
  // End of the first row: down to the next, back at the reading-side edge
  assert.deepEqual(readingStep(view(400, 400, 0, 800), 1, false, 500, 500), { x: 0, y: 500 });
  assert.deepEqual(readingStep(view(0, 400, 0, 800), 1, true, 500, 500), { x: 400, y: 500 });
  // Back from the start of a row: up to the end of the one before
  assert.deepEqual(readingStep(view(0, 400, 500, 800), -1, false, 500, 500), { x: 400, y: 0 });
  assert.deepEqual(readingStep(view(400, 400, 500, 800), -1, true, 500, 500), { x: 0, y: 0 });
});

test("a pixel of overflow is not a step", () => {
  assert.equal(readingStep(view(0, 1, 0, 1), 1, false, 500, 500), null);
});

test("the wheel goes down the page, then across it in reading direction", () => {
  assert.deepEqual(columnStep(view(0, 400, 100, 800), 100, false), { x: 0, y: 200 });
  assert.deepEqual(columnStep(view(0, 400, 800, 800), 100, false), { x: 100, y: 800 });
  assert.deepEqual(columnStep(view(400, 400, 800, 800), 100, true), { x: 300, y: 800 });
  assert.deepEqual(columnStep(view(300, 400, 0, 800), -100, true), { x: 400, y: 0 });
  assert.equal(columnStep(view(400, 400, 800, 800), 100, false), null);
  assert.equal(columnStep(view(0, 400, 0, 800), -100, false), null);
  // Keys move across by their own step
  assert.deepEqual(columnStep(view(0, 900, 0, 0), 300, false, 600), { x: 600, y: 0 });
});

test("a sideways wheel only pans", () => {
  assert.deepEqual(sidewaysStep(view(0, 400, 0, 0), 50), { x: 50, y: 0 });
  assert.equal(sidewaysStep(view(400, 400, 0, 0), 50), null);
});

test("wheel deltas come out in pixels", () => {
  assert.deepEqual(wheelPixels({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 800), [0, 48]);
  assert.deepEqual(wheelPixels({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 800), [0, 800]);
  assert.deepEqual(wheelPixels({ deltaX: 5, deltaY: 7, deltaMode: 0 }, 800), [5, 7]);
});

test("only a wheel gesture that starts at the edge turns the page", () => {
  const gate = new WheelTurnGate();
  // Scrolling reaches the bottom; the rest of that fling doesn't turn
  gate.panned(0);
  assert.equal(gate.pushedAtEdge(16, 200), false);
  assert.equal(gate.pushedAtEdge(32, 200), false);
  // A new gesture after a pause does
  const t = 32 + WHEEL_GESTURE_GAP_MS + 1;
  assert.equal(gate.swallowing(t), false);
  assert.equal(gate.pushedAtEdge(t, WHEEL_TURN_DISTANCE - 1), false);
  assert.equal(gate.pushedAtEdge(t + 16, 1), true);
  // and the rest of it is swallowed instead of scrolling the new page
  assert.equal(gate.swallowing(t + 32), true);
  assert.equal(gate.swallowing(t + 32 + WHEEL_GESTURE_GAP_MS + 1), false);
});
