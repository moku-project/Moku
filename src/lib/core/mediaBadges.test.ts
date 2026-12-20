import { test } from "node:test";
import assert from "node:assert/strict";
import { browseBadges, isCompleted, libraryBadges } from "#lib/core/mediaBadges.ts";
import type { Manga } from "#lib/types/index.ts";

const manga = (over: Partial<Manga>): Manga => ({ id: "1", title: "A", thumbnailUrl: "", inLibrary: true, ...over });

test("a series is done when it's marked completed or every chapter it has is read", () => {
  assert.equal(isCompleted({ status: "COMPLETED", unreadCount: 3 }), true);
  assert.equal(isCompleted({ unreadCount: 0, chapters: { totalCount: 5 } }), true);
  assert.equal(isCompleted({ unreadCount: 0, chapters: { totalCount: 0 } }), false);
  assert.equal(isCompleted({ unreadCount: 2, chapters: { totalCount: 5 } }), false);
});

test("library badges: type at the start, done and downloads at the end, on hover unless stats are always shown", () => {
  const m = manga({ contentType: "NOVEL", unreadCount: 1, downloadCount: 4, chapters: { totalCount: 9 } });
  assert.deepEqual(libraryBadges(m, { typeTag: true, statsAlways: false }), [
    { kind: "type", place: "start", hover: false, contentType: "NOVEL" },
    { kind: "downloads", place: "end", hover: true, count: 4, fresh: true },
  ]);
  const done = manga({ status: "COMPLETED", downloadCount: 2, unreadCount: 0 });
  assert.deepEqual(libraryBadges(done, { typeTag: false, statsAlways: true }).map((b) => [b.kind, b.hover, b.fresh]), [
    ["done", false, undefined],
    ["downloads", false, false],
  ]);
});

test("browse shows Saved for titles already in the library", () => {
  assert.deepEqual(browseBadges(true), [{ kind: "saved", place: "start", hover: false }]);
  assert.deepEqual(browseBadges(false), []);
});
