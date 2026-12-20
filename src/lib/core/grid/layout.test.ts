import { test } from "node:test";
import assert from "node:assert/strict";
import { anchorAt, columnsFor, computeLayout, itemTop, rowOfItem, visibleRows } from "#lib/core/grid/layout.ts";

const one = (count: number) => [{ key: "all", count, header: false }];

test("columns fit like CSS auto-fill with a minimum width", () => {
  assert.equal(columnsFor(1000, 145, 16), 6);
  assert.equal(columnsFor(145, 145, 16), 1);
  assert.equal(columnsFor(100, 145, 16), 1);
  assert.equal(columnsFor(306, 145, 16), 2);
  assert.equal(columnsFor(0, 145, 16), 1);
});

test("items wrap into rows separated by the gap", () => {
  const l = computeLayout({ width: 1000, gap: 16, itemHeight: 250, headerHeight: 30, minItemWidth: 145, segments: one(13) });
  assert.equal(l.columns, 6);
  assert.equal(l.itemWidth, (1000 - 16 * 5) / 6);
  assert.equal(l.rows.length, 3);
  assert.deepEqual(l.rows.map(r => r.top), [0, 266, 532]);
  assert.equal(l.height, 782);
  const last = l.rows[2];
  assert.equal(last.kind === "items" && [last.start, last.end].join(), "12,13");
});

test("a list is one column", () => {
  const l = computeLayout({ width: 800, gap: 8, itemHeight: 70, headerHeight: 0, columns: 1, segments: one(3) });
  assert.equal(l.columns, 1);
  assert.equal(l.itemWidth, 800);
  assert.equal(l.height, 70 * 3 + 8 * 2);
});

test("each section gets a header row and starts on a new row", () => {
  const l = computeLayout({
    width: 1000, gap: 10, itemHeight: 100, headerHeight: 20, minItemWidth: 145,
    segments: [{ key: "a", count: 7, header: true }, { key: "b", count: 2, header: true }],
  });
  assert.deepEqual(l.rows.map(r => r.kind), ["header", "items", "items", "header", "items"]);
  const b = l.rows[4];
  assert.ok(b.kind === "items");
  assert.equal(b.start, 7);
  assert.equal(b.end, 9);
  assert.equal(rowOfItem(l, 6), 2);
  assert.equal(rowOfItem(l, 7), 4);
  assert.equal(rowOfItem(l, 9), -1);
});

test("visible rows cover the viewport plus overscan", () => {
  const l = computeLayout({ width: 1000, gap: 0, itemHeight: 100, headerHeight: 0, minItemWidth: 145, segments: one(6 * 50) });
  assert.deepEqual(visibleRows(l, 0, 250), { first: 0, last: 2 });
  assert.deepEqual(visibleRows(l, 1000, 250), { first: 10, last: 12 });
  assert.deepEqual(visibleRows(l, 1000, 250, 200), { first: 8, last: 14 });
  assert.deepEqual(visibleRows(l, 99999, 250), { first: 0, last: -1 });
  assert.deepEqual(visibleRows(computeLayout({ width: 1000, gap: 0, itemHeight: 100, headerHeight: 0, segments: [] }), 0, 500), { first: 0, last: -1 });
  // A row ending above the top edge, or starting at the bottom edge, is out of view.
  const gapped = computeLayout({ width: 1000, gap: 20, itemHeight: 100, headerHeight: 0, minItemWidth: 145, segments: one(60) });
  assert.deepEqual(visibleRows(gapped, 120, 100), { first: 1, last: 1 });
});

test("an anchor finds the item at the top and where its row sits", () => {
  const l = computeLayout({ width: 1000, gap: 20, itemHeight: 100, headerHeight: 0, minItemWidth: 145, segments: one(60) });
  assert.deepEqual(anchorAt(l, 0), { index: 0, offset: 0 });
  assert.deepEqual(anchorAt(l, 130), { index: 6, offset: -10 });
  assert.deepEqual(anchorAt(l, 115), { index: 6, offset: 5 });
  // A row mostly scrolled past doesn't count as the top one.
  assert.deepEqual(anchorAt(l, 60), { index: 6, offset: 60 });
  assert.equal(anchorAt(l, 99999), null);
  assert.equal(itemTop(l, 13), 240);
  assert.equal(itemTop(l, 60), null);
});

test("a header can sit closer to its items than rows sit to each other", () => {
  const l = computeLayout({
    width: 400, gap: 16, headerGap: 4, itemHeight: 100, headerHeight: 30, columns: 4,
    segments: [{ key: "a", count: 5, header: true }, { key: "b", count: 1, header: true }],
  });
  assert.deepEqual(l.rows.map(r => r.top), [0, 34, 150, 266, 300]);
  assert.equal(l.height, 400);
});
