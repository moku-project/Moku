import { test } from "node:test";
import assert from "node:assert/strict";
import { browseBadges, isCaughtUp, isCompleted, libraryBadges, progressOf, resumeKind, sortFact } from "#lib/core/mediaInfo.ts";
import type { Manga } from "#lib/types/index.ts";

const manga = (over: Partial<Manga>): Manga => ({ id: "1", title: "A", thumbnailUrl: "", inLibrary: true, ...over });

test("completed is about publication and caught up is about reading, so they're separate", () => {
  assert.equal(isCompleted({ status: "COMPLETED" }), true);
  assert.equal(isCompleted({ status: "ONGOING" }), false);
  assert.equal(isCaughtUp({ unreadCount: 0, chapters: { totalCount: 5 } }), true);
  assert.equal(isCaughtUp({ unreadCount: 0, chapters: { totalCount: 0 } }), false);
  assert.equal(isCaughtUp({ unreadCount: 2, chapters: { totalCount: 5 } }), false);
});

test("library badges: the unread count always shows, everything else waits for hover unless stats are always shown", () => {
  const m = manga({ contentType: "NOVEL", unreadCount: 3, downloadCount: 4, status: "COMPLETED", chapters: { totalCount: 9 } });
  assert.deepEqual(libraryBadges(m, { typeTag: true, statsAlways: false }), [
    { kind: "type", place: "start", hover: false, contentType: "NOVEL" },
    { kind: "unread", place: "end", hover: false, count: 3 },
    { kind: "completed", place: "end", hover: true },
    { kind: "downloads", place: "end", hover: true, count: 4 },
  ]);
  const caughtUp = manga({ unreadCount: 0, chapters: { totalCount: 9 } });
  assert.deepEqual(libraryBadges(caughtUp, { typeTag: false, statsAlways: true }), [{ kind: "caughtUp", place: "end", hover: false }]);
});

test("browse shows Saved for titles already in the library", () => {
  assert.deepEqual(browseBadges(true), [{ kind: "saved", place: "start", hover: false }]);
  assert.deepEqual(browseBadges(false), []);
});

test("progress and what the read button does follow the chapter counts", () => {
  assert.equal(progressOf({ chapters: { totalCount: 0 } }), null);
  assert.deepEqual(progressOf({ unreadCount: 45, chapters: { totalCount: 120 } }), { read: 75, total: 120, unread: 45 });
  assert.equal(resumeKind(progressOf({ unreadCount: 10, chapters: { totalCount: 10 } })), "start");
  assert.equal(resumeKind(progressOf({ unreadCount: 4, chapters: { totalCount: 10 } })), "continue");
  assert.equal(resumeKind(progressOf({ unreadCount: 0, chapters: { totalCount: 10 } })), "reread");
});

test("the card shows the value the library is sorted by, when it has one", () => {
  const m = manga({ lastReadAt: 100, addedAt: 50, unreadCount: 2 });
  assert.deepEqual(sortFact(m, "lastRead"), { kind: "read", at: 100 });
  assert.deepEqual(sortFact(m, "dateAdded"), { kind: "added", at: 50 });
  assert.equal(sortFact(m, "latestFetched"), null);
  assert.equal(sortFact(m, "unreadCount"), null);
  assert.equal(sortFact(m, "az"), null);
});
