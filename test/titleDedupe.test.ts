import assert from "node:assert/strict";
import test from "node:test";
import { dedupeMangaByTitle, normalizeTitle } from "../src/lib/core/titleDedupe.ts";

test("keeps unrelated titles in non-Latin scripts separate", () => {
  assert.equal(normalizeTitle("進撃の巨人"), null);

  const results = dedupeMangaByTitle([
    { id: "jp-1", title: "進撃の巨人" },
    { id: "jp-2", title: "葬送のフリーレン" },
    { id: "kr-1", title: "나 혼자만 레벨업" },
  ]);

  assert.deepEqual(results.map(({ id }) => id), ["jp-1", "jp-2", "kr-1"]);
});

test("preserves existing Latin title normalization and matching", () => {
  assert.equal(normalizeTitle("The Great Adventure (Webtoon)"), "great adventure");

  const results = dedupeMangaByTitle([
    { id: "source-1", title: "The Great Adventure" },
    { id: "source-2", title: "Great Adventure (Webtoon)" },
  ]);

  assert.deepEqual(results.map(({ id }) => id), ["source-1"]);
});

test("still deduplicates entries connected by explicit links", () => {
  const results = dedupeMangaByTitle(
    [
      { id: "work-1", title: "進撃の巨人" },
      { id: "work-2", title: "別のタイトル" },
    ],
    { "work-2": ["work-1"] },
  );

  assert.deepEqual(results.map(({ id }) => id), ["work-1"]);
});
