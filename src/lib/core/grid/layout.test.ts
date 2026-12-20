import { test } from "node:test";
import assert from "node:assert/strict";
import { anchorAt, columnsFor, computeLayout, itemTop, visibleRows } from "#lib/core/grid/layout.ts";

test("columns fit like CSS auto-fill with a minimum width", () => {
  assert.equal(columnsFor(1000, 145, 16), 6);
  assert.equal(columnsFor(145, 145, 16), 1);
  assert.equal(columnsFor(100, 145, 16), 1);
  assert.equal(columnsFor(306, 145, 16), 2);
  assert.equal(columnsFor(0, 145, 16), 1);
});

test("items wrap into rows separated by the gap", () => {
  const l = computeLayout(13, 6, 250, 16);
  assert.equal(l.rowCount, 3);
  assert.equal(l.height, 782);
  assert.equal(itemTop(l, 12), 532);
  assert.equal(computeLayout(0, 6, 250, 16).height, 0);
  assert.equal(computeLayout(3, 1, 70, 8).height, 70 * 3 + 8 * 2);
});

test("visible rows cover the viewport plus overscan", () => {
  const l = computeLayout(6 * 50, 6, 100, 0);
  assert.deepEqual(visibleRows(l, 0, 250), { first: 0, last: 2 });
  assert.deepEqual(visibleRows(l, 1000, 250), { first: 10, last: 12 });
  assert.deepEqual(visibleRows(l, 1000, 250, 200), { first: 8, last: 14 });
  assert.deepEqual(visibleRows(l, 99999, 250), { first: 0, last: -1 });
  assert.deepEqual(visibleRows(computeLayout(0, 6, 100, 0), 0, 500), { first: 0, last: -1 });
  // A row ending above the top edge, or starting at the bottom edge, is out of view.
  assert.deepEqual(visibleRows(computeLayout(60, 6, 100, 20), 120, 100), { first: 1, last: 1 });
});

test("an anchor finds the item at the top and where its row sits", () => {
  const l = computeLayout(60, 6, 100, 20);
  assert.deepEqual(anchorAt(l, 0), { index: 0, offset: 0 });
  assert.deepEqual(anchorAt(l, 130), { index: 6, offset: -10 });
  assert.deepEqual(anchorAt(l, 115), { index: 6, offset: 5 });
  // A row mostly scrolled past doesn't count as the top one.
  assert.deepEqual(anchorAt(l, 60), { index: 6, offset: 60 });
  assert.equal(anchorAt(l, 99999), null);
  assert.equal(itemTop(l, 13), 240);
  assert.equal(itemTop(l, 60), null);
});
