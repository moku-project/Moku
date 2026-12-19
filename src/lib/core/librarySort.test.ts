import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultSortDir, migrateLibrarySort, LIBRARY_SORT_VERSION } from "#lib/core/librarySort.ts";

test("A-Z starts first to last, number and date sorts start newest or biggest first", () => {
  assert.equal(defaultSortDir("az"), "asc");
  assert.equal(defaultSortDir("lastRead"), "desc");
  assert.equal(defaultSortDir("unreadCount"), "desc");
});

test("saved number sorts flip once so they keep the order they showed before", () => {
  const once = migrateLibrarySort({
    libraryTabSort: {
      library: { mode: "unreadCount", dir: "asc" },
      reading: { mode: "lastRead", dir: "desc" },
      done:    { mode: "az", dir: "desc" },
    },
  });
  assert.deepEqual(once.libraryTabSort, {
    library: { mode: "unreadCount", dir: "desc" },
    reading: { mode: "lastRead", dir: "asc" },
    done:    { mode: "az", dir: "desc" },
  });
  assert.equal(once.librarySortVersion, LIBRARY_SORT_VERSION);
  assert.deepEqual(migrateLibrarySort(once), once);
});

test("settings with no saved sorts just get the version", () => {
  assert.deepEqual(migrateLibrarySort({ theme: "dark" }), { theme: "dark", librarySortVersion: LIBRARY_SORT_VERSION });
});
