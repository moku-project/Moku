import { test } from "node:test";
import assert from "node:assert/strict";
import { unitProgress, unitTerms } from "#lib/core/mediaUnits.ts";
import type { Chapter } from "#lib/types/index.ts";

const ch = (extra: Partial<Chapter> = {}) => ({ id: "c", read: false, pageCount: 20, ...extra }) as Chapter;
const saved = (fraction: number, positionSeconds: number | null = null, durationSeconds: number | null = null) => ({ saved: { fraction, positionSeconds, durationSeconds } });

test("anime is watched; manga, novels and untyped titles are read", () => {
  assert.equal(unitTerms("ANIME").markDone, "series.menu.markWatched");
  assert.equal(unitTerms("NOVEL").markDone, "series.menu.markRead");
  assert.equal(unitTerms(undefined).ref, "series.header.chapterRef");
  assert.equal(unitTerms("ANIME").fallback, "shared.preview.episodeFallback");
});

test("manga shows the page reached, as a share of the chapter when the page count is known", () => {
  assert.deepEqual(unitProgress(ch({ lastPageRead: 5 }), "MANGA"), { kind: "page", page: 5, fraction: 0.25 });
  assert.deepEqual(unitProgress(ch({ lastPageRead: 5, pageCount: 0 }), "MANGA"), { kind: "page", page: 5, fraction: null });
  assert.equal(unitProgress(ch(), "MANGA"), null);
});

test("manga whose page count isn't known yet shows a percentage", () => {
  assert.deepEqual(unitProgress(ch({ pageCount: 0, ...saved(0.35) }), "MANGA"), { kind: "percent", fraction: 0.35 });
});

test("anime shows the time left from the saved position, or a percentage without one", () => {
  assert.deepEqual(unitProgress(ch(saved(0.42, 600, 1440)), "ANIME"), { kind: "time", secondsLeft: 840, fraction: 600 / 1440 });
  assert.deepEqual(unitProgress(ch(saved(0.5)), "ANIME"), { kind: "percent", fraction: 0.5 });
});

test("novels show a percentage", () => {
  assert.deepEqual(unitProgress(ch(saved(0.4)), "NOVEL"), { kind: "percent", fraction: 0.4 });
});

test("read units show no progress", () => {
  assert.equal(unitProgress(ch({ read: true, lastPageRead: 5 }), "MANGA"), null);
  assert.equal(unitProgress(ch({ read: true, ...saved(0.97, 1400, 1440) }), "ANIME"), null);
});
