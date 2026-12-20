import { test } from "node:test";
import assert from "node:assert/strict";
import type { Chapter } from "#lib/types/index.ts";
import { buildChapterList, deriveChapterNumber, filterChapters, oneCopyPerChapter, pickResume, readProgress } from "#lib/core/chapterList.ts";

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

test("resume moves past a last position on a finished chapter", () => {
  const r = pickResume([ch(1, { read: true }), ch(2, { read: true }), ch(3)], { chapterId: "c2", pageNumber: 20 });
  assert.equal(r?.chapter.id, "c3");
  assert.equal(r?.resumePage, null);
});

test("resume continues after a finished last position, not at an older unfinished chapter", () => {
  const r = pickResume([ch(1, { lastPageRead: 3 }), ch(2, { read: true }), ch(3, { lastPageRead: 8 })], { chapterId: "c2", pageNumber: 1 });
  assert.equal(r?.chapter.id, "c3");
  assert.equal(r?.resumePage, 8);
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
  const r = pickResume([sub(1, { read: true }), dub(1), sub(2, { read: true }), dub(2), sub(3), dub(3)], { chapterId: "s2", pageNumber: 1 });
  assert.equal(r?.chapter.chapterNumber, 3);
  const dubFirst = pickResume([dub(2), sub(2, { read: true }), dub(3), sub(3)], { chapterId: "s2", pageNumber: 1 });
  assert.equal(dubFirst?.chapter.id, "s3");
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

test("one copy per chapter keeps the copy you started, else the first", () => {
  const list = [
    ch(1, { id: "a1" }), ch(1, { id: "b1", lastPageRead: 3 }),
    ch(2, { id: "a2" }), ch(2, { id: "b2" }),
    ch(-1, { id: "x" }), ch(-1, { id: "y" }),
  ];
  assert.deepEqual(oneCopyPerChapter(list).map(c => c.id), ["b1", "a2", "x", "y"]);
});
