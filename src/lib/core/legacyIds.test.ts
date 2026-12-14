import { test } from "node:test";
import assert from "node:assert/strict";
import { renameLegacyKeys, type KeyedSettings } from "#lib/core/legacyIds.ts";
import type { ReaderSettings } from "#lib/types/settings.ts";

const empty = (over: Partial<KeyedSettings> = {}): KeyedSettings =>
  ({ mangaPrefs: {}, mangaReaderSettings: {}, mangaLinks: {}, ...over });

test("nothing moves when no old key is present", () => {
  assert.equal(renameLegacyKeys(empty({ mangaPrefs: { "5": { scanlatorForce: true } }, mangaLinks: { "5": ["6"] } }), [["ext:1", "5"]]), null);
});

test("settings under an old key move to the media id, the media id's values winning", () => {
  const out = renameLegacyKeys(
    empty({ mangaPrefs: { "ext:1": { preferredScanlator: "A", scanlatorForce: true }, "5": { preferredScanlator: "B" } } }),
    [["ext:1", "5"]],
  );
  assert.deepEqual(out?.mangaPrefs, { "5": { preferredScanlator: "B", scanlatorForce: true } });
});

test("per-title reader settings move too", () => {
  const rs = { fitMode: "height" } as ReaderSettings;
  const out = renameLegacyKeys(empty({ mangaReaderSettings: { "ext:1": rs } }), [["ext:1", "5"]]);
  assert.deepEqual(out?.mangaReaderSettings, { "5": rs });
});

test("links move on both sides and drop links to themselves", () => {
  const out = renameLegacyKeys(empty({ mangaLinks: { "ext:1": ["9", "5"], "9": ["ext:1"] } }), [["ext:1", "5"]]);
  assert.deepEqual(out?.mangaLinks, { "5": ["9"], "9": ["5"] });
});

test("a pair whose old key is already the media id changes nothing", () => {
  assert.equal(renameLegacyKeys(empty({ mangaPrefs: { "5": {} } }), [["5", "5"]]), null);
});
