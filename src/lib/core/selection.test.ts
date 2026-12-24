import { test } from "node:test";
import assert from "node:assert/strict";
import { KeyRange, idsBetween } from "#lib/core/selection.ts";

test("a range covers both ends in either direction, or only the target without an anchor", () => {
  const order = ["a", "b", "c", "d"];
  assert.deepEqual(idsBetween(order, "b", "d"), ["b", "c", "d"]);
  assert.deepEqual(idsBetween(order, "d", "b"), ["b", "c", "d"]);
  assert.deepEqual(idsBetween(order, null, "c"), ["c"]);
  assert.deepEqual(idsBetween(order, "gone", "c"), ["c"]);
  assert.deepEqual(idsBetween(order, "a", "gone"), []);
});

test("a keyboard range keeps what was selected before, shrinks moving back, and starts over once focus moved without it", () => {
  const order = ["a", "b", "c", "d", "e"];
  const r = new KeyRange();
  let sel: Set<string> = new Set(["e"]);
  sel = r.extend(sel, order, "b", "c");
  sel = r.extend(sel, order, "c", "d");
  assert.deepEqual([...sel].sort(), ["b", "c", "d", "e"]);
  sel = r.extend(sel, order, "d", "c");
  assert.deepEqual([...sel].sort(), ["b", "c", "e"]);
  sel = r.extend(sel, order, "a", "b");
  assert.deepEqual([...sel].sort(), ["a", "b", "c", "e"]);
  sel = r.extend(new Set(sel).add("d"), order, "b", "a");
  assert.deepEqual([...sel].sort(), ["a", "b", "c", "d", "e"]);
});
