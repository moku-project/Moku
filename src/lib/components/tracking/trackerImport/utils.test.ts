import { test } from "node:test";
import assert from "node:assert/strict";
import type { TrackerLibraryEntry } from "#lib/server-adapters/types.ts";
import { displaySub, scoreHit, searchQueries } from "./utils.ts";

function entry(over: Partial<TrackerLibraryEntry>): TrackerLibraryEntry {
  return {
    remoteId: "1", title: "Shingeki no Kyojin", titleRomaji: "Shingeki no Kyojin", titleEnglish: "Attack on Titan",
    titleNative: "進撃の巨人", synonyms: ["AoT", "SnK", "Shingeki"], statusValue: 1, progress: 0, score: 0,
    coverUrl: null, mediaType: "MANGA", url: null, totalChapters: null, ...over,
  };
}

test("search starts with the English and romaji titles, then a couple of synonyms, then the native title", () => {
  assert.deepEqual(searchQueries(entry({})), ["Attack on Titan", "Shingeki no Kyojin", "AoT", "SnK", "進撃の巨人"]);
});

test("sources in the title's own language search the native title first", () => {
  assert.equal(searchQueries(entry({}), "ja")[0], "進撃の巨人");
  assert.equal(searchQueries(entry({}), "en")[0], "Attack on Titan");
});

test("a source title matching only a synonym or the native title still scores", () => {
  assert.equal(scoreHit(entry({}), "Shingeki"), 1);
  assert.equal(scoreHit(entry({}), "進撃の巨人"), 1);
  assert.equal(scoreHit(entry({ synonyms: [], titleNative: null }), "進撃の巨人"), 0);
});

test("rows saved before the server sent names still work", () => {
  const old = entry({}) as Partial<TrackerLibraryEntry>;
  delete old.titleNative;
  delete old.synonyms;
  assert.deepEqual(searchQueries(old as TrackerLibraryEntry), ["Attack on Titan", "Shingeki no Kyojin"]);
});

test("a shared medium word alone doesn't make two native titles match", () => {
  const tearmoon = entry({ titleEnglish: null, titleRomaji: null, title: "Tearmoon", titleNative: "ティアムーン帝国物語 @comic", synonyms: [] });
  assert.ok(scoreHit(tearmoon, "元貴族令嬢で未婚の母ですが @COMIC") < 0.3);
});

test("the subtitle falls back to the native title when there is no romaji to show", () => {
  assert.equal(displaySub(entry({ titleEnglish: null, title: "Shingeki no Kyojin" })), "進撃の巨人");
  assert.equal(displaySub(entry({})), "Shingeki no Kyojin");
});
