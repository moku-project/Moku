import { test } from "node:test";
import assert from "node:assert/strict";
import { dedupeMangaByTitle, normalizeTitle, titleSimilarity } from "#lib/core/titles.ts";

test("titles match across case, width, punctuation and leading articles", () => {
  assert.equal(normalizeTitle("The Beginning After the End!"), normalizeTitle("beginning after the end"));
  assert.equal(normalizeTitle("ＯＮＥ　ＰＩＥＣＥ"), normalizeTitle("One Piece"));
  assert.equal(normalizeTitle("Solo Leveling (Official)"), normalizeTitle("Solo Leveling"));
});

test("non-Latin titles keep their letters, so different works stay apart", () => {
  assert.notEqual(normalizeTitle("나 혼자만 레벨업"), normalizeTitle("전지적 독자 시점"));
  assert.equal(normalizeTitle("进击的巨人"), "进击的巨人");
});

test("a title with no letters or digits gives an empty key", () => {
  assert.equal(normalizeTitle("!!! ???"), "");
});

test("same title from two sources collapses to one, preferring the library copy", () => {
  const out = dedupeMangaByTitle([
    { id: "1", title: "Omniscient Reader" },
    { id: "2", title: "omniscient reader", inLibrary: true },
  ]);
  assert.deepEqual(out.map(m => m.id), ["2"]);
});

test("titles that normalize to nothing are never merged", () => {
  const out = dedupeMangaByTitle([{ id: "1", title: "???" }, { id: "2", title: "!!!" }]);
  assert.deepEqual(out.map(m => m.id), ["1", "2"]);
});

test("linked titles collapse even when their names differ", () => {
  const out = dedupeMangaByTitle(
    [{ id: "1", title: "Jeonjijeok Dokja Sijeom" }, { id: "2", title: "Omniscient Reader's Viewpoint" }],
    { "2": ["1"] },
  );
  assert.equal(out.length, 1);
});

test("title similarity works for titles in any script", () => {
  assert.equal(titleSimilarity("進撃の巨人", "進撃の巨人"), 1);
  assert.ok(titleSimilarity("進撃の巨人", "進撃の巨人 外伝") > 0.5);
  assert.equal(titleSimilarity("進撃の巨人", "葬送のフリーレン"), 0);
  assert.equal(titleSimilarity("나 혼자만 레벨업", "나 혼자만 레벨업"), 1);
  assert.equal(titleSimilarity("Solo Leveling", "solo leveling!"), 1);
  assert.equal(titleSimilarity("???", "Solo Leveling"), 0);
});
