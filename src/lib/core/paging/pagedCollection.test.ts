import { test } from "node:test";
import assert from "node:assert/strict";
import { PagedCollection, type Feed, type Page } from "#lib/core/paging/pagedCollection.ts";

interface Item { id: string; title?: string }

// A feed serving fixed pages, recording which pages were asked for.
function feed(id: string, pages: Item[][], asked: number[] = []): Feed<Item> {
  return {
    id,
    async fetch(page) {
      asked.push(page);
      return { items: pages[page - 1] ?? [], hasNextPage: page < pages.length };
    },
  };
}

const items = (prefix: string, n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${from + i}` }));
const ids = (c: PagedCollection<Item>) => c.snapshot.items.map((m) => m.id);

test("pages one feed until it runs out", async () => {
  const asked: number[] = [];
  const c = new PagedCollection<Item>({ keys: (m) => [m.id] });
  await c.start([feed("a", [items("a", 2), items("a", 2, 2)], asked)]);
  assert.deepEqual(ids(c), ["a0", "a1"]);
  assert.equal(c.snapshot.hasMore, true);
  await c.loadMore();
  assert.deepEqual(ids(c), ["a0", "a1", "a2", "a3"]);
  assert.equal(c.snapshot.hasMore, false);
  await c.loadMore();
  assert.deepEqual(asked, [1, 2]);
});

test("merges feeds and drops items already added under any key", async () => {
  const c = new PagedCollection<Item>({ keys: (m) => [m.id, m.title] });
  await c.start([
    feed("a", [[{ id: "1", title: "x" }, { id: "2", title: "y" }]]),
    feed("b", [[{ id: "2" }, { id: "3", title: "x" }, { id: "4", title: "z" }]]),
  ]);
  assert.deepEqual(ids(c).sort(), ["1", "2", "4"]);
});

test("loads several pages per feed on the first load and on each load after", async () => {
  const asked: number[] = [];
  const c = new PagedCollection<Item>({ keys: (m) => [m.id], firstPages: 3, pagesPerLoad: 2 });
  await c.start([feed("a", Array.from({ length: 10 }, (_, p) => items("a", 1, p)), asked)]);
  await c.loadMore();
  assert.deepEqual(asked, [1, 2, 3, 4, 5]);
});

test("stops a feed whose page has nothing new, so a source repeating its last page can't loop", async () => {
  const asked: number[] = [];
  const repeat: Feed<Item> = { id: "r", async fetch(p) { asked.push(p); return { items: items("r", 2), hasNextPage: true }; } };
  const c = new PagedCollection<Item>({ keys: (m) => [m.id] });
  await c.start([repeat]);
  await c.loadMore();
  assert.equal(c.snapshot.hasMore, false);
  await c.loadMore();
  assert.deepEqual(asked, [1, 2]);
});

test("a feed's own filter drops items without stopping the feed", async () => {
  const f = { ...feed("a", [items("a", 2), items("a", 2, 2)]), accept: (m: Item) => m.id !== "a0" && m.id !== "a1" };
  const c = new PagedCollection<Item>({ keys: (m) => [m.id] });
  await c.start([f]);
  assert.deepEqual(ids(c), []);
  assert.equal(c.snapshot.hasMore, true);
  await c.loadMore();
  assert.deepEqual(ids(c), ["a2", "a3"]);
});

test("stops at the limit", async () => {
  const c = new PagedCollection<Item>({ keys: (m) => [m.id], limit: 3 });
  await c.start([feed("a", [items("a", 2), items("a", 2, 2), items("a", 2, 4)])]);
  await c.loadMore();
  assert.deepEqual(ids(c), ["a0", "a1", "a2"]);
  assert.equal(c.snapshot.hasMore, false);
});

test("a failed feed stops, the others carry on, and retry picks up from the failed page", async () => {
  let fail = true;
  const flaky: Feed<Item> = {
    id: "f",
    async fetch(p) {
      if (p === 2 && fail) throw new Error("down");
      return { items: items("f", 1, p), hasNextPage: p < 3 };
    },
  };
  const c = new PagedCollection<Item>({ keys: (m) => [m.id] });
  await c.start([flaky, feed("a", [items("a", 1), items("a", 1, 1)])]);
  await c.loadMore();
  assert.deepEqual(ids(c).sort(), ["a0", "a1", "f1"]);
  assert.equal(c.snapshot.failed, true);
  assert.equal(c.snapshot.hasMore, false);
  fail = false;
  await c.retry();
  assert.equal(c.snapshot.failed, false);
  assert.deepEqual(ids(c).sort(), ["a0", "a1", "f1", "f2"]);
  assert.equal(c.snapshot.hasMore, true);
});

test("starting again cancels the old run, and its late pages are thrown away", async () => {
  let release!: (p: Page<Item>) => void;
  let seenSignal!: AbortSignal;
  const slow: Feed<Item> = { id: "s", fetch: (_p, signal) => { seenSignal = signal; return new Promise((r) => { release = r; }); } };
  const c = new PagedCollection<Item>({ keys: (m) => [m.id] });
  const first = c.start([slow]);
  assert.equal(c.snapshot.loading, true);
  await c.start([feed("a", [items("a", 1)])]);
  assert.equal(seenSignal.aborted, true);
  release({ items: items("old", 3), hasNextPage: true });
  await first;
  assert.deepEqual(ids(c), ["a0"]);
  assert.equal(c.snapshot.loading, false);
});

test("loadMore does nothing while a load is running", async () => {
  const asked: number[] = [];
  const c = new PagedCollection<Item>({ keys: (m) => [m.id] });
  const first = c.start([feed("a", [items("a", 1), items("a", 1, 1), items("a", 1, 2)], asked)]);
  await c.loadMore();
  await first;
  assert.deepEqual(asked, [1]);
  assert.equal(c.snapshot.loadingMore, false);
});

test("reports each change, with loading only during the first load", async () => {
  const seen: string[] = [];
  const c = new PagedCollection<Item>({
    keys: (m) => [m.id],
    onChange: (s) => seen.push(`${s.items.length}${s.loading ? "L" : ""}${s.loadingMore ? "M" : ""}`),
  });
  await c.start([feed("a", [items("a", 1), items("a", 1, 1)])]);
  await c.loadMore();
  assert.deepEqual(seen, ["0L", "1L", "1L", "1", "1M", "2M", "2M", "2"]);
  c.reset();
  assert.deepEqual(c.snapshot.items, []);
  assert.equal(c.snapshot.hasMore, false);
});
