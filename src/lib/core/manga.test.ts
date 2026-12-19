import { test } from "node:test";
import assert from "node:assert/strict";
import { mapEntryToManga } from "#lib/core/manga.ts";
import type { LibraryEntry } from "#lib/server-adapters/types.ts";

const entry = (over: Partial<LibraryEntry>): LibraryEntry => ({
  id: "1", extensionId: null, extensionName: "", externalId: "/a", contentType: "MANGA", title: "A",
  thumbnailUrl: null, inLibrary: true, description: null, status: null, author: null, artist: null,
  extensionRemovedAt: null, addedAt: "2026-01-02T03:04:05Z", unreadCount: 0, downloadCount: 0, source: null,
  chapters: [], readingProgress: [], tags: [], genres: [], folders: [],
  ...over,
} as LibraryEntry);

test("library sorts and the bookmarked filter get their values from the entry", () => {
  const m = mapEntryToManga(entry({
    bookmarkedCount: 3,
    lastReadAt: "2026-05-06T07:08:09Z",
    latestChapterSeenAt: "2026-04-01T00:00:00Z",
  }));
  assert.equal(m.addedAt, Date.parse("2026-01-02T03:04:05Z"));
  assert.equal(m.lastReadAt, Date.parse("2026-05-06T07:08:09Z"));
  assert.equal(m.latestChapterSeenAt, Date.parse("2026-04-01T00:00:00Z"));
  assert.equal(m.bookmarkCount, 3);
});

test("missing or unreadable times stay unset instead of becoming 0 or NaN", () => {
  const m = mapEntryToManga(entry({ addedAt: "not a time", lastReadAt: null }));
  assert.equal(m.addedAt, undefined);
  assert.equal(m.lastReadAt, undefined);
  assert.equal(m.latestChapterSeenAt, undefined);
});
