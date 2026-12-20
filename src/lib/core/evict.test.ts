import { test } from "node:test";
import assert from "node:assert/strict";
import { evictable } from "#lib/core/evict.ts";

test("drops the oldest keys past the limit and never one in use", () => {
  assert.deepEqual(evictable(["a", "b", "c"], 5, () => false), []);
  assert.deepEqual(evictable(["a", "b", "c", "d"], 2, () => false), ["a", "b"]);
  assert.deepEqual(evictable(["a", "b", "c", "d"], 2, k => k === "a"), ["b", "c"]);
  assert.deepEqual(evictable(["a", "b"], 0, () => true), []);
});
