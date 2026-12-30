import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldHideNsfw, shouldHideSource, type ContentFilterSettings } from "#lib/core/contentFilter.ts";

const strict: ContentFilterSettings = { contentLevel: "strict", sourceOverridesEnabled: false, nsfwAllowedSourceIds: [], nsfwBlockedSourceIds: [] };
const nsfwSrc = { id: "s1", isNsfw: true };

test("an NSFW source is hidden unless it's allowed by an override", () => {
  assert.equal(shouldHideSource(nsfwSrc, strict), true);
  assert.equal(shouldHideSource(nsfwSrc, { ...strict, nsfwAllowedSourceIds: ["s1"] }), true);
  assert.equal(shouldHideSource(nsfwSrc, { ...strict, sourceOverridesEnabled: true, nsfwAllowedSourceIds: ["s1"] }), false);
  assert.equal(shouldHideSource(nsfwSrc, { ...strict, contentLevel: "unrestricted" }), false);
});

test("below strict an NSFW source's titles are judged by their own tags", () => {
  const moderate = { ...strict, contentLevel: "moderate" as const };
  assert.equal(shouldHideSource(nsfwSrc, moderate), false);
  assert.equal(shouldHideNsfw({ genre: ["Action"], source: nsfwSrc }, moderate), false);
  assert.equal(shouldHideNsfw({ genre: ["Hentai"], source: nsfwSrc }, moderate), true);
  assert.equal(shouldHideSource({ id: "s2" }, { ...moderate, sourceOverridesEnabled: true, nsfwBlockedSourceIds: ["s2"] }), true);
});

test("a blocked source is hidden even when it isn't NSFW", () => {
  const settings = { ...strict, sourceOverridesEnabled: true, nsfwBlockedSourceIds: ["s2"] };
  assert.equal(shouldHideSource({ id: "s2", isNsfw: false }, settings), true);
  assert.equal(shouldHideNsfw({ source: { id: "s2" } }, settings), true);
});

test("titles are hidden by their source or by whole-word genre matches", () => {
  assert.equal(shouldHideNsfw({ source: nsfwSrc }, strict), true);
  assert.equal(shouldHideNsfw({ genre: ["Gore"] }, strict), true);
  assert.equal(shouldHideNsfw({ genre: ["Gore"] }, { ...strict, contentLevel: "moderate" }), false);
  assert.equal(shouldHideNsfw({ genre: ["Maturerated"] }, strict), false);
  assert.equal(shouldHideNsfw({ genre: ["Action"], source: { id: "s3", isNsfw: false } }, strict), false);
});
