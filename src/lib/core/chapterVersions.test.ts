import { test } from "node:test";
import assert from "node:assert/strict";
import { chapterRows, groupVersions } from "#lib/core/chapterVersions.ts";
import type { Chapter } from "#lib/types/index.ts";

const ch = (id: string, n: number, scanlator: string, extra: Partial<Chapter> = {}) => ({ id, chapterNumber: n, scanlator, read: false, pageCount: 20, ...extra }) as Chapter;
const shape = (gs: ReturnType<typeof groupVersions>) => gs.map(g => `${g.primary.id}[${g.versions.map(v => v.id).join(",")}]`);

test("copies of a chapter number become one group, in the order they first appear", () => {
  const list = [ch("a3", 3, "A"), ch("b3", 3, "B"), ch("a2", 2, "A"), ch("b2", 2, "B"), ch("a1", 1, "A")];
  assert.deepEqual(shape(groupVersions(list)), ["a3[a3,b3]", "a2[a2,b2]", "a1[a1]"]);
});

test("unnumbered chapters are never merged", () => {
  const list = [ch("x", -1, "A"), ch("y", -1, "B")];
  assert.deepEqual(shape(groupVersions(list)), ["x[x]", "y[y]"]);
});

test("the primary is the preferred scanlator, then a copy in progress, then a read copy, then the first", () => {
  assert.equal(groupVersions([ch("a", 1, "A"), ch("b", 1, "B")], ["B"])[0].primary.id, "b");
  assert.equal(groupVersions([ch("a", 1, "A"), ch("b", 1, "B", { lastPageRead: 4 })])[0].primary.id, "b");
  assert.equal(groupVersions([ch("a", 1, "A"), ch("b", 1, "B", { read: true })])[0].primary.id, "b");
  assert.equal(groupVersions([ch("a", 1, "A"), ch("b", 1, "B")])[0].primary.id, "a");
});

test("a group is read when any copy is", () => {
  assert.equal(groupVersions([ch("a", 1, "A"), ch("b", 1, "B", { read: true })])[0].read, true);
  assert.equal(groupVersions([ch("a", 1, "A")])[0].read, false);
});

test("rows show other copies only under expanded groups", () => {
  const groups = groupVersions([ch("a2", 2, "A"), ch("b2", 2, "B"), ch("a1", 1, "A")]);
  assert.deepEqual(chapterRows(groups, new Set()).map(r => r.ch.id), ["a2", "a1"]);
  assert.deepEqual(chapterRows(groups, new Set(["n:2"])).map(r => `${r.ch.id}:${r.depth}`), ["a2:0", "b2:1", "a1:0"]);
});
