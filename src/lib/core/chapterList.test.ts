import { test } from "node:test";
import assert from "node:assert/strict";
import type { Chapter } from "#lib/types/index.ts";
import { buildChapterList, deriveChapterNumber, filterChapters, lastRead, pickResume, readProgress } from "#lib/core/chapterList.ts";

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

test("resume picks the last position while its chapter is unfinished", () => {
  const r = pickResume([ch(1, { read: true }), ch(2), ch(3)], { chapterId: "c3", pageNumber: 9, finished: false });
  assert.equal(r?.chapter.id, "c3");
  assert.equal(r?.resumePage, 9);
  assert.equal(r?.type, "continue");
});

test("resume moves past a last position on a finished chapter", () => {
  const r = pickResume([ch(1, { read: true }), ch(2, { read: true }), ch(3)], { chapterId: "c2", pageNumber: 20, finished: true });
  assert.equal(r?.chapter.id, "c3");
  assert.equal(r?.resumePage, null);
});

test("resume continues after a finished last position, not at an older unfinished chapter", () => {
  const r = pickResume([ch(1, { lastPageRead: 3 }), ch(2, { read: true }), ch(3, { lastPageRead: 8 })], { chapterId: "c2", pageNumber: 20, finished: true });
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
  const r = pickResume([sub(1, { read: true }), dub(1), sub(2, { read: true }), dub(2), sub(3), dub(3)], { chapterId: "s2", pageNumber: 20, finished: true });
  assert.equal(r?.chapter.chapterNumber, 3);
  const dubFirst = pickResume([dub(2), sub(2, { read: true }), dub(3), sub(3)], { chapterId: "s2", pageNumber: 20, finished: true });
  assert.equal(dubFirst?.chapter.id, "s3");
});

// Read to 5 once, then re-read 1 and 2 (on another device): carry on at 3, not at 6.
test("resume carries on a re-read after the chapter just finished, not at the first unread", () => {
  const all = [ch(1, { read: true }), ch(2, { read: true }), ch(3, { read: true }), ch(4, { read: true }), ch(5, { read: true }), ch(6)];
  const r = pickResume(all, { chapterId: "c2", pageNumber: 0, finished: true });
  assert.equal(r?.chapter.id, "c3");
  assert.equal(r?.resumePage, null);
  assert.equal(r?.type, "continue");
});

test("resume stays inside a read chapter being re-read", () => {
  const r = pickResume([ch(1, { read: true }), ch(2, { read: true }), ch(3)], { chapterId: "c1", pageNumber: 7, finished: false });
  assert.equal(r?.chapter.id, "c1");
  assert.equal(r?.resumePage, 7);
});

test("resume falls back to the first unread after finishing the newest chapter", () => {
  const r = pickResume([ch(1), ch(2, { read: true }), ch(3, { read: true })], { chapterId: "c3", pageNumber: 0, finished: true });
  assert.equal(r?.chapter.id, "c1");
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

const row = (chapterId: string, progress: number, updatedAt: string) => ({ chapterId, progress, updatedAt });

test("last read is the newest progress, finished when it reached the end", () => {
  assert.deepEqual(lastRead([row("c1", 1, "2026-12-01T10:00:00Z"), row("c2", 0.4, "2026-12-01T10:05:00Z")]),
    { kind: "reading", chapterId: "c2", finished: false, at: Date.parse("2026-12-01T10:05:00Z") });
  assert.deepEqual(lastRead([row("c2", 0.4, "2026-12-01T10:00:00Z"), row("c3", 1, "2026-12-01T10:05:00Z")]),
    { kind: "reading", chapterId: "c3", finished: true, at: Date.parse("2026-12-01T10:05:00Z") });
});

test("chapters marked together only say you moved on, whichever comes first", () => {
  const at = "2026-12-13T12:14:37Z";
  assert.deepEqual(lastRead([row("c8", 0.1, "2026-12-05T08:28:07Z"), row("c1", 1, at), row("c2", 1, at), row("c3", 1, at)]),
    { kind: "marked", at: Date.parse(at) });
});

test("finishing a chapter and starting the next in one second is read as the next", () => {
  const at = "2026-12-16T18:06:08Z";
  assert.deepEqual(lastRead([row("c7", 1, at), row("c8", 0.1, at)]), { kind: "reading", chapterId: "c8", finished: false, at: Date.parse(at) });
});

test("a chapter only marked unread gives no position, and no progress gives nothing", () => {
  assert.equal(lastRead([row("c1", 1, "2026-12-01T10:00:00Z"), row("c4", 0, "2026-12-02T10:00:00Z")])?.kind, "marked");
  assert.equal(lastRead([]), null);
});
