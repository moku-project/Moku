import { test } from "node:test";
import assert from "node:assert/strict";
import { idsBetween } from "#lib/core/selection.ts";

test("a range covers both ends in either direction, or only the target without an anchor", () => {
  const order = ["a", "b", "c", "d"];
  assert.deepEqual(idsBetween(order, "b", "d"), ["b", "c", "d"]);
  assert.deepEqual(idsBetween(order, "d", "b"), ["b", "c", "d"]);
  assert.deepEqual(idsBetween(order, null, "c"), ["c"]);
  assert.deepEqual(idsBetween(order, "gone", "c"), ["c"]);
  assert.deepEqual(idsBetween(order, "a", "gone"), []);
});
