import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_RANGE, selectRange, startRange, toggleId } from "#lib/core/selection.ts";

const order = ["a", "b", "c", "d", "e"];
const ids = (s: Set<string> | null) => (s ? [...s].sort().join("") : null);

test("a range selects from the anchor in either direction and shrinks when moved back", () => {
  const r = startRange(new Set(), "b");
  assert.equal(ids(selectRange(r, order, "d")), "bcd");
  assert.equal(ids(selectRange(r, order, "c")), "bc");
  assert.equal(ids(selectRange(r, order, "a")), "ab");
});

test("a range keeps what was selected before it began", () => {
  const r = startRange(new Set(["e"]), "a");
  assert.equal(ids(selectRange(r, order, "b")), "abe");
});

test("no range, or an anchor that's gone from the order, selects nothing", () => {
  assert.equal(selectRange(NO_RANGE, order, "c"), null);
  assert.equal(selectRange(startRange(new Set(), "z"), order, "c"), null);
});

test("toggling adds and removes one id", () => {
  assert.equal(ids(toggleId(new Set(["a"]), "b")), "ab");
  assert.equal(ids(toggleId(new Set(["a", "b"]), "a")), "b");
});
