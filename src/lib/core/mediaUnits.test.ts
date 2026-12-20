import { test } from "node:test";
import assert from "node:assert/strict";
import { unitFraction } from "#lib/core/mediaUnits.ts";
import type { Chapter } from "#lib/types/index.ts";

const ch = (extra: Partial<Chapter> = {}) => ({ id: "c", read: false, pageCount: 20, ...extra }) as Chapter;
const saved = (fraction: number, positionSeconds: number | null = null, durationSeconds: number | null = null) => ({ saved: { fraction, positionSeconds, durationSeconds } });

test("manga uses the page reached, or the saved share while the page count isn't known", () => {
  assert.equal(unitFraction(ch({ lastPageRead: 5 }), "MANGA"), 0.25);
  assert.equal(unitFraction(ch({ lastPageRead: 5, pageCount: 0, ...saved(0.35) }), "MANGA"), 0.35);
  assert.equal(unitFraction(ch(), "MANGA"), null);
});

test("anime uses the saved position, or the saved share without one", () => {
  assert.equal(unitFraction(ch(saved(0.42, 600, 1440)), "ANIME"), 600 / 1440);
  assert.equal(unitFraction(ch(saved(0.5)), "ANIME"), 0.5);
});

test("novels use the saved share", () => {
  assert.equal(unitFraction(ch({ lastPageRead: 3, ...saved(0.4) }), "NOVEL"), 0.4);
});

test("read units show no progress", () => {
  assert.equal(unitFraction(ch({ read: true, lastPageRead: 5 }), "MANGA"), null);
  assert.equal(unitFraction(ch({ read: true, ...saved(0.97, 1400, 1440) }), "ANIME"), null);
});
