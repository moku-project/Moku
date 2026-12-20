import { test } from "node:test";
import assert from "node:assert/strict";
import { CARD_SIZE_DEFAULT, clampCardSize, scaledCardWidth } from "#lib/core/grid/cardSize.ts";

test("card size falls back to the default and stays in range", () => {
  assert.equal(clampCardSize(undefined), CARD_SIZE_DEFAULT);
  assert.equal(clampCardSize(Number.NaN), CARD_SIZE_DEFAULT);
  assert.equal(clampCardSize(40), 100);
  assert.equal(clampCardSize(999), 300);
  assert.equal(clampCardSize(172.6), 173);
});

test("other grids scale their own widths with card size", () => {
  assert.equal(scaledCardWidth(145, 145), 145);
  assert.equal(scaledCardWidth(110, 145), 110);
  assert.equal(scaledCardWidth(110, 290), 220);
  assert.equal(scaledCardWidth(130, 100), 90);
  assert.equal(scaledCardWidth(140, undefined), 140);
});
