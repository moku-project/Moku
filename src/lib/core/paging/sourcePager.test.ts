import { test } from "node:test";
import assert from "node:assert/strict";
import { SourcePager, type PageResult, type PagerState } from "#lib/core/paging/sourcePager.ts";

type Pages = Record<string, (PageResult<string> | Error)[]>;

function pager(pages: Pages, opts: { firstPages?: number; morePages?: number } = {}) {
  const got: string[] = [];
  const asked: string[] = [];
  const errors: string[] = [];
  let state: PagerState = { loading: false, loadingMore: false, hasMore: false };
  const p = new SourcePager<string, string>({
    fetch: async (src, page) => {
      asked.push(`${src}${page}`);
      const r = pages[src][page - 1] ?? { items: [], hasNextPage: false };
      if (r instanceof Error) throw r;
      return r;
    },
    key: (x) => x,
    onItems: (items) => got.push(...items),
    onChange: (s) => { state = s; },
    onError: (_e, src, page) => errors.push(`${src}${page}`),
    ...opts,
  });
  return { p, got, asked, errors, state: () => state };
}

test("each source pages on until it has no next page", async () => {
  const t = pager({
    a: [{ items: ["a1"], hasNextPage: true }, { items: ["a2"], hasNextPage: false }],
    b: [{ items: ["b1"], hasNextPage: false }],
  });
  await t.p.start(["a", "b"]);
  assert.deepEqual(t.state(), { loading: false, loadingMore: false, hasMore: true });
  await t.p.more();
  assert.deepEqual(t.asked, ["a1", "b1", "a2"]);
  assert.deepEqual(t.got, ["a1", "b1", "a2"]);
  assert.equal(t.state().hasMore, false);
});

test("a source repeating a page is stopped and its repeats are dropped", async () => {
  const t = pager({ a: [{ items: ["x", "y"], hasNextPage: true }, { items: ["x", "y"], hasNextPage: true }] }, { firstPages: 3 });
  await t.p.start(["a"]);
  assert.deepEqual(t.asked, ["a1", "a2"]);
  assert.deepEqual(t.got, ["x", "y"]);
  assert.equal(t.state().hasMore, false);
});

test("a failed page stops that source until retried", async () => {
  const t = pager({ a: [{ items: ["a1"], hasNextPage: true }, new Error("down"), { items: ["a3"], hasNextPage: false }] });
  await t.p.start(["a"]);
  await t.p.more();
  assert.deepEqual(t.errors, ["a2"]);
  assert.equal(t.state().hasMore, false);
  await t.p.more();
  assert.deepEqual(t.asked, ["a1", "a2"]);
});

test("starting again drops the old run's results", async () => {
  let release!: () => void;
  const slow = new Promise<void>((r) => { release = r; });
  const got: string[] = [];
  const p = new SourcePager<string, string>({
    fetch: async (src) => { if (src === "old") await slow; return { items: [src], hasNextPage: false }; },
    key: (x) => x,
    onItems: (items) => got.push(...items),
    onChange: () => {},
  });
  const old = p.start(["old"]);
  await p.start(["new"]);
  release();
  await old;
  assert.deepEqual(got, ["new"]);
});
