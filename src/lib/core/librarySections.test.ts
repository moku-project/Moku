import { test } from "node:test";
import assert from "node:assert/strict";
import { groupLibrary } from "#lib/core/librarySections.ts";
import type { Manga } from "#lib/types/index.ts";

const m = (id: string, extra: Partial<Manga> = {}) => ({ id, title: id, ...extra }) as Manga;
const keys = (s: { key: string; items: Manga[] }[]) => s.map((x) => `${x.key}:${x.items.map((i) => i.id).join(",")}`);
const ch = (total: number, unread: number) => ({ chapters: { totalCount: total }, unreadCount: unread }) as Partial<Manga>;

test("no grouping is one section with every item", () => {
  const items = [m("a"), m("b")];
  assert.deepEqual(keys(groupLibrary(items, "none")), ["all:a,b"]);
});

test("reading state puts titles in progress first, then unstarted, then caught up, keeping the sort inside each", () => {
  const items = [m("done", ch(5, 0)), m("new", ch(5, 5)), m("mid1", ch(5, 2)), m("empty"), m("mid2", ch(9, 1))];
  assert.deepEqual(keys(groupLibrary(items, "reading")), ["reading:mid1,mid2", "unstarted:new,empty", "caughtUp:done"]);
});

test("status follows a fixed order, folds spellings together and sends anything else to unknown", () => {
  const items = [m("c", { status: "CANCELLED" }), m("o", { status: "ongoing" }), m("x", { status: "LICENSED" }), m("f", { status: "PUBLISHING_FINISHED" }), m("n")];
  assert.deepEqual(keys(groupLibrary(items, "status")), ["ONGOING:o", "PUBLISHING_FINISHED:f", "CANCELLED:c", "UNKNOWN:x,n"]);
});

test("last read buckets count today from local midnight", () => {
  const now = new Date(2026, 11, 20, 9, 0);
  const at = (d: Date) => ({ lastReadAt: d.getTime() });
  const items = [
    m("never"),
    m("old", at(new Date(2026, 9, 1))),
    m("morning", at(new Date(2026, 11, 20, 1, 0))),
    m("lastNight", at(new Date(2026, 11, 19, 23, 0))),
    m("twoWeeks", at(new Date(2026, 11, 6))),
  ];
  assert.deepEqual(keys(groupLibrary(items, "lastRead", now)), ["today:morning", "week:lastNight", "month:twoWeeks", "earlier:old", "never:never"]);
});

test("sources read A-Z by name, keyed by id, with unknown sources last", () => {
  const src = (id: string, displayName: string) => ({ source: { id, name: id, displayName } });
  const items = [m("1", src("9", "Zeta")), m("2"), m("3", src("4", "alpha")), m("4", src("9", "Zeta"))];
  const out = groupLibrary(items, "source");
  assert.deepEqual(keys(out), ["4:3", "9:1,4", "unknown:2"]);
  assert.deepEqual(out.map((s) => s.name), ["alpha", "Zeta", ""]);
});

test("content type puts manga, then novels, then anime, counting untyped titles as manga", () => {
  const items = [m("a", { contentType: "ANIME" }), m("n", { contentType: "NOVEL" }), m("x"), m("m", { contentType: "MANGA" })];
  assert.deepEqual(keys(groupLibrary(items, "type")), ["MANGA:x,m", "NOVEL:n", "ANIME:a"]);
});
