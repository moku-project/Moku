import { test } from "node:test";
import assert from "node:assert/strict";
import type { Chapter } from "#lib/types/index.ts";
import { buildChapterList, chaptersAfter, deriveChapterNumber, filterChapters, pickResume, readProgress, stepChapter } from "#lib/core/chapterList.ts";

function ch(n: number, over: Partial<Chapter> = {}): Chapter {
  return {
    id: `c${n}`, name: `Chapter ${n}`, chapterNumber: n, sourceOrder: n,
    read: false, downloaded: false, bookmarked: false, pageCount: 20, mangaId: "1",
    ...over,
  };
}

test("chapter number comes from the source when it has one", () => {
  assert.equal(deriveChapterNumber(12.5, "whatever"), 12.5);
});

test("chapter number falls back to the title", () => {
  assert.equal(deriveChapterNumber(null, "Vol.2 Chapter 14.5: Return"), 14.5);
  assert.equal(deriveChapterNumber(0, "Ep 7"), 7);
  assert.equal(deriveChapterNumber(null, "Prologue"), -1);
  assert.equal(deriveChapterNumber(null, ""), -1);
});

test("resume starts at the first chapter when nothing is read", () => {
  const r = pickResume([ch(1), ch(2)]);
  assert.equal(r?.chapter.id, "c1");
  assert.equal(r?.type, "start");
});

test("resume picks the last position while its chapter is unread", () => {
  const r = pickResume([ch(1, { read: true }), ch(2), ch(3)], { chapterId: "c3", pageNumber: 9 });
  assert.equal(r?.chapter.id, "c3");
  assert.equal(r?.resumePage, 9);
  assert.equal(r?.type, "continue");
});

test("resume reopens a read chapter left partway, as when re-reading", () => {
  const r = pickResume([ch(1, { read: true }), ch(2, { read: true }), ch(3)], { chapterId: "c2", pageNumber: 20 });
  assert.equal(r?.chapter.id, "c2");
  assert.equal(r?.resumePage, 20);
  assert.equal(r?.type, "continue");
});

test("resume prefers a chapter in progress over the next unread one", () => {
  const r = pickResume([ch(1, { read: true }), ch(2), ch(3, { lastPageRead: 4 })]);
  assert.equal(r?.chapter.id, "c3");
  assert.equal(r?.resumePage, 4);
});

test("resume goes past the last read chapter, not back to an older gap", () => {
  const r = pickResume([ch(1), ch(2, { read: true }), ch(3)]);
  assert.equal(r?.chapter.id, "c3");
});

test("resume skips the other copies of an episode finished in one copy", () => {
  const sub = (n: number, over: Partial<Chapter> = {}) => ch(n, { id: `s${n}`, sourceOrder: n * 2, scanlator: "Sub", ...over });
  const dub = (n: number) => ch(n, { id: `d${n}`, sourceOrder: n * 2 + 1, scanlator: "Dub" });
  const r = pickResume([sub(1, { read: true }), dub(1), sub(2, { read: true }), dub(2), sub(3), dub(3)]);
  assert.equal(r?.chapter.chapterNumber, 3);
});

test("resume offers a reread when everything is read", () => {
  const r = pickResume([ch(1, { read: true }), ch(2, { read: true })]);
  assert.equal(r?.chapter.id, "c1");
  assert.equal(r?.type, "reread");
});

test("resume has nothing for an empty list", () => {
  assert.equal(pickResume([]), null);
});

test("a preferred group's chapters replace other groups' copies", () => {
  const list = buildChapterList([
    ch(1, { id: "a1", scanlator: "A" }), ch(1, { id: "b1", scanlator: "B" }), ch(2, { id: "b2", scanlator: "B" }),
  ], { preferredScanlator: "A" });
  assert.deepEqual(list.map(c => c.id), ["a1", "b2"]);
});

test("a blacklisted group's chapters are hidden", () => {
  const list = buildChapterList([ch(1, { scanlator: "A" }), ch(2, { scanlator: "B" })], { scanlatorBlacklist: ["B"] });
  assert.deepEqual(list.map(c => c.id), ["c1"]);
});

test("the filter keeps one copy per chapter, from the first group listed", () => {
  const list = buildChapterList([
    ch(1, { id: "a1", scanlator: "A" }), ch(1, { id: "b1", scanlator: "B" }), ch(2, { id: "c2", scanlator: "C" }),
  ], { scanlatorFilter: ["B", "A"] });
  assert.deepEqual(list.map(c => c.id), ["b1", "c2"]);
});

test("a forced filter drops chapters from groups not listed", () => {
  const list = buildChapterList([
    ch(1, { id: "a1", scanlator: "A" }), ch(2, { id: "c2", scanlator: "C" }),
  ], { scanlatorFilter: ["A"], scanlatorForce: true });
  assert.deepEqual(list.map(c => c.id), ["a1"]);
});

test("descending order reverses the sorted list", () => {
  const list = buildChapterList([ch(2), ch(1), ch(3)], { sortDir: "desc" });
  assert.deepEqual(list.map(c => c.id), ["c3", "c2", "c1"]);
});

test("copies of a chapter from other scanlators count once and read once any copy is", () => {
  const list = [
    ch(1, { id: "a1", scanlator: "A", read: true }), ch(1, { id: "b1", scanlator: "B" }),
    ch(2, { id: "a2", scanlator: "A" }), ch(2, { id: "b2", scanlator: "B" }),
    ch(-1, { id: "extra" }), ch(-1, { id: "extra2", read: true }),
  ];
  assert.deepEqual(readProgress(list), { read: 2, total: 4 });
});

test("show filters keep only, hide, or ignore each kind of chapter", () => {
  const list = [ch(1, { read: true, downloaded: true }), ch(2, { bookmarked: true }), ch(3, { downloaded: true })];
  assert.deepEqual(filterChapters(list, {}).map(c => c.id), ["c1", "c2", "c3"]);
  assert.deepEqual(filterChapters(list, { unread: "only" }).map(c => c.id), ["c2", "c3"]);
  assert.deepEqual(filterChapters(list, { unread: "only", downloaded: "hide" }).map(c => c.id), ["c2"]);
  assert.deepEqual(filterChapters(list, { bookmarked: "only" }).map(c => c.id), ["c2"]);
});

test("a chapter read in one copy isn't unread in another", () => {
  const list = [ch(1, { id: "a1", read: true }), ch(1, { id: "b1" }), ch(2)];
  assert.deepEqual(filterChapters(list, { unread: "only" }).map(c => c.id), ["c2"]);
});

test("next chapter skips other groups' copies of the one just read", () => {
  const list = [ch(1, { id: "a1", scanlator: "A" }), ch(1, { id: "b1", scanlator: "B" }), ch(2, { id: "a2", scanlator: "A" })];
  assert.equal(stepChapter(list, list[0], 1)?.id, "a2");
  assert.equal(stepChapter(list, list[2], -1)?.id, "a1");
});

test("next chapter stays with the group being read", () => {
  const list = [
    ch(1, { id: "a1", scanlator: "A" }), ch(1, { id: "b1", scanlator: "B" }),
    ch(2, { id: "a2", scanlator: "A" }), ch(2, { id: "b2", scanlator: "B" }), ch(3, { id: "a3", scanlator: "A" }),
  ];
  assert.equal(stepChapter(list, list[1], 1)?.id, "b2");
  assert.deepEqual(chaptersAfter(list, list[1]).map(c => c.id), ["b2", "a3"]);
});

test("unnumbered chapters step by list order", () => {
  const list = [ch(-1, { id: "x" }), ch(-1, { id: "y" })];
  assert.equal(stepChapter(list, list[0], 1)?.id, "y");
  assert.equal(stepChapter(list, list[1], 1), null);
});
