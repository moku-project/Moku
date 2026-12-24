import { test } from "node:test";
import assert from "node:assert/strict";
import { upgradeCache, upgradeLedger } from "./storage.ts";
import { CACHE_VER, LEDGER_VER } from "./types.ts";
import { legacyStatusValue, legacyStatusWord } from "#lib/core/trackerStatus.ts";

test("AniList status words map to status values and back", () => {
  const words = ["CURRENT", "PLANNING", "COMPLETED", "PAUSED", "DROPPED", "REPEATING"];
  words.forEach((w, i) => {
    assert.equal(legacyStatusValue(w), i + 1);
    assert.equal(legacyStatusWord(i + 1), w);
  });
  assert.equal(legacyStatusValue(" current "), 1);
  assert.equal(legacyStatusValue("something else"), 2, "unknown words fall back to plan to read, as before");
});

test("a version 1 ledger keeps its history under status values", () => {
  const l = upgradeLedger({ v: 1, lastStatuses: ["CURRENT", "REPEATING"], lastSeen: { CURRENT: ["10", "11"], PAUSED: ["12"] }, lastFetchedAt: 5 });
  assert.deepEqual(l, { v: LEDGER_VER, lastStatuses: [1, 6], lastSeen: { 1: ["10", "11"], 4: ["12"] }, lastFetchedAt: 5 });
  assert.equal(upgradeLedger({ v: 99 }), null);
  assert.equal(upgradeLedger("nonsense"), null);
});

test("a version 1 import draft resumes with status values on its entries", () => {
  const remote = { remoteId: "1", title: "A", titleRomaji: null, titleEnglish: null, titleNative: null, synonyms: [], status: "COMPLETED", progress: 3, score: 0, coverUrl: null, mediaType: null, url: null, totalChapters: null };
  const c = upgradeCache({
    v: 1, trackerKey: "anilist", contentType: "MANGA", sourceId: "s", statuses: ["COMPLETED"],
    entries: [{ remote, match: null, similarity: 0, status: "pending", sourceId: null }],
    searchDone: 0, searchTotal: 1,
  });
  assert.ok(c);
  assert.equal(c.v, CACHE_VER);
  assert.deepEqual(c.statuses, [3]);
  assert.equal(c.entries[0].remote.statusValue, 3);
  assert.equal("status" in c.entries[0].remote, false);
  assert.equal(upgradeCache({ v: 1, statuses: "x", entries: [] }), null);
});
