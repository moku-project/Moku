import { test } from "node:test";
import assert from "node:assert/strict";
import { computeLayout } from "#lib/core/grid/layout.ts";
import { indexRange, moveForKey, moveIndex, rowsPerPage } from "#lib/core/grid/navigation.ts";

// 4 columns, 10 items: rows hold 0-3, 4-7 and 8-9.
const grid = computeLayout({ width: 400, gap: 0, itemHeight: 100, headerHeight: 20, columns: 4, segments: [{ key: "all", count: 10, header: false }] });

test("left and right run through the rows in reading order and stop at the ends", () => {
  assert.equal(moveIndex(grid, 3, "right"), 4);
  assert.equal(moveIndex(grid, 4, "left"), 3);
  assert.equal(moveIndex(grid, 0, "left"), 0);
  assert.equal(moveIndex(grid, 9, "right"), 9);
});

test("up and down keep the column, and a shorter last row takes its last item", () => {
  assert.equal(moveIndex(grid, 1, "down"), 5);
  assert.equal(moveIndex(grid, 5, "up"), 1);
  assert.equal(moveIndex(grid, 7, "down"), 9);
  assert.equal(moveIndex(grid, 9, "down"), 9);
  assert.equal(moveIndex(grid, 2, "up"), 2);
});

test("page moves go a viewport of rows at a time, and to the first or last item at the ends", () => {
  assert.equal(moveIndex(grid, 1, "pageDown", 2), 9);
  assert.equal(moveIndex(grid, 9, "pageUp", 2), 1);
  assert.equal(moveIndex(grid, 1, "pageUp", 2), 0);
  assert.equal(moveIndex(grid, 9, "pageDown", 2), 9);
  assert.equal(moveIndex(grid, 5, "home"), 0);
  assert.equal(moveIndex(grid, 5, "end"), 9);
});

test("moving between sections skips the header and keeps the column", () => {
  const l = computeLayout({
    width: 400, gap: 0, itemHeight: 100, headerHeight: 20, columns: 4,
    segments: [{ key: "a", count: 6, header: true }, { key: "b", count: 3, header: true }],
  });
  // Section a holds 0-3 and 4-5, section b holds 6-8 on its own row.
  assert.equal(moveIndex(l, 5, "down"), 7);
  assert.equal(moveIndex(l, 3, "down"), 5);
  assert.equal(moveIndex(l, 8, "up"), 5);
  assert.equal(moveIndex(l, 5, "right"), 6);
});

test("an empty grid has nowhere to go, and a lost index starts at the first item", () => {
  const empty = computeLayout({ width: 400, gap: 0, itemHeight: 100, headerHeight: 20, columns: 4, segments: [] });
  assert.equal(moveIndex(empty, 0, "down"), -1);
  assert.equal(moveIndex(grid, 42, "down"), 0);
});

test("rows per page counts the gap between rows", () => {
  const gapped = computeLayout({ width: 400, gap: 10, itemHeight: 90, headerHeight: 20, columns: 4, segments: [{ key: "all", count: 40, header: false }] });
  assert.equal(rowsPerPage(gapped, 450), 4);
  assert.equal(rowsPerPage(gapped, 50), 1);
});

test("keys map to moves, leaving Ctrl, Alt and Meta shortcuts alone", () => {
  assert.equal(moveForKey({ key: "ArrowDown" }), "down");
  assert.equal(moveForKey({ key: "PageUp" }), "pageUp");
  assert.equal(moveForKey({ key: "ArrowDown", ctrlKey: true }), null);
  assert.equal(moveForKey({ key: "End", ctrlKey: true }), "end");
  assert.equal(moveForKey({ key: "ArrowLeft", altKey: true }), null);
  assert.equal(moveForKey({ key: "a" }), null);
});

test("a range covers both ends in either direction", () => {
  assert.deepEqual(indexRange(2, 5), [2, 3, 4, 5]);
  assert.deepEqual(indexRange(5, 2), [2, 3, 4, 5]);
  assert.deepEqual(indexRange(3, 3), [3]);
});
