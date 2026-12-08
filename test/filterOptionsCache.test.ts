import assert from "node:assert/strict";
import test from "node:test";
import { getCachedFilterOptions, getTagSearchRoute } from "../src/lib/components/browse/lib/filterOptionsCache.ts";

test("does not turn a failed filter-options request into an empty result", async () => {
  const cache = new Map<string, string[]>();
  let calls = 0;

  const failed = await getCachedFilterOptions(cache, "source", async () => {
    calls++;
    throw new Error("temporary failure");
  });
  assert.equal(failed.kind, "failed");
  assert.equal(getTagSearchRoute(failed, false), "skip");

  const recovered = await getCachedFilterOptions(cache, "source", async () => {
    calls++;
    return [];
  });

  assert.deepEqual(recovered, { kind: "loaded", options: [] });
  assert.equal(getTagSearchRoute(recovered, false), "keyword");
  assert.equal(calls, 2);
});

test("caches a successful empty filter list", async () => {
  const cache = new Map<string, string[]>();
  let calls = 0;
  const fetchOptions = async () => {
    calls++;
    return [] as string[];
  };

  const first = await getCachedFilterOptions(cache, "source", fetchOptions);
  const second = await getCachedFilterOptions(cache, "source", fetchOptions);

  assert.deepEqual(first, { kind: "loaded", options: [] });
  assert.deepEqual(second, { kind: "loaded", options: [] });
  assert.equal(calls, 1);
});

test("uses source filters when matching controls exist", () => {
  assert.equal(getTagSearchRoute({ kind: "loaded", options: [] }, true), "source-filter");
});
