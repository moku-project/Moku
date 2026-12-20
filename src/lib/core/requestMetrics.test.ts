import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { operationName, recordRequest, requestStats, resetRequestStats } from "#lib/core/requestMetrics.ts";

beforeEach(() => resetRequestStats());

test("operation names come from the query, never its arguments", () => {
  assert.equal(operationName("query Library($id: ID!) { media(id: $id) { id } }"), "Library");
  assert.equal(operationName("\n  mutation SetProgress { x }"), "SetProgress");
  assert.equal(operationName("{ media { id } }"), "anonymous");
});

test("one slow outlier doesn't move the median but shows as the max", () => {
  for (let i = 0; i < 19; i++) recordRequest("Chapters", 100, true);
  recordRequest("Chapters", 9000, true);
  const [s] = requestStats();
  assert.equal(s.calls, 20);
  assert.equal(s.medianMs, 100);
  assert.equal(s.maxMs, 9000);
  assert.equal(s.p95Ms, 9000);
});

test("stats sort by total time and count failures", () => {
  recordRequest("Fast", 10, true);
  recordRequest("Slow", 500, false);
  recordRequest("Slow", 700, true);
  const stats = requestStats();
  assert.deepEqual(stats.map(s => s.name), ["Slow", "Fast"]);
  assert.equal(stats[0].failures, 1);
});

test("only the most recent times feed the median", () => {
  for (let i = 0; i < 64; i++) recordRequest("Pages", 1000, true);
  for (let i = 0; i < 64; i++) recordRequest("Pages", 50, true);
  const [s] = requestStats();
  assert.equal(s.medianMs, 50);
  assert.equal(s.maxMs, 1000);
  assert.equal(s.calls, 128);
});
