import { test } from "node:test";
import assert from "node:assert/strict";
import type { TrackerLibraryEntry } from "#lib/server-adapters/types.ts";
import { libraryMatches, librarySourceMatch, type LocalTitle } from "./libraryMatch.ts";

function remote(remoteId: string, title: string, over: Partial<TrackerLibraryEntry> = {}): TrackerLibraryEntry {
  return {
    remoteId, title, titleRomaji: title, titleEnglish: null, titleNative: null, synonyms: [], statusValue: 1,
    progress: 0, score: 0, coverUrl: null, mediaType: "MANGA", url: null, totalChapters: null, ...over,
  };
}

function local(id: string, title: string, over: Partial<LocalTitle> = {}): LocalTitle {
  return { id, title, thumbnailUrl: null, extensionId: "ext", externalId: `x${id}`, trackLinks: [], names: [], ...over };
}

const link = (trackerKey: string, remoteId: string) => ({ trackerKey, remoteId }) as NonNullable<LocalTitle["trackLinks"]>[number];

test("an entry is linked to the library title it names exactly, through any of its names", () => {
  const got = libraryMatches(
    [remote("1", "Shingeki no Kyojin", { synonyms: ["Attack on Titan"] }), remote("2", "Kill the Villainess")],
    [local("a", "Attack on Titan!"), local("b", "Some Other Title", { names: [{ name: "Kill the Villainess" }] as LocalTitle["names"] })],
    "mal",
  );
  assert.deepEqual([...got].map(([r, m]) => `${r}>${m.id}`), ["1>a", "2>b"]);
});

test("a close name is not a match, since it's usually another season", () => {
  const got = libraryMatches([remote("1", "Arifureta")], [local("a", "Arifureta Season 3")], "mal");
  assert.equal(got.size, 0);
});

test("ambiguous matches are left alone", () => {
  const twoTitles = libraryMatches([remote("1", "Solo Leveling")], [local("a", "Solo Leveling"), local("b", "solo leveling")], "mal");
  assert.equal(twoTitles.size, 0, "one entry naming two library titles");
  const twoEntries = libraryMatches(
    [remote("1", "Isekai Smartphone"), remote("2", "Isekai Smartphone 2", { synonyms: ["Isekai Smartphone"] })],
    [local("a", "Isekai Smartphone")],
    "mal",
  );
  assert.equal(twoEntries.size, 0, "two entries naming one library title");
});

test("titles already linked on this tracker are never relinked", () => {
  const got = libraryMatches(
    [remote("1", "Dandadan"), remote("2", "Chainsaw Man")],
    [local("a", "Dandadan", { trackLinks: [link("mal", "99")] }), local("b", "Chainsaw Man", { trackLinks: [link("mal", "2")] })],
    "mal",
  );
  assert.equal(got.size, 0);
  const otherTracker = libraryMatches([remote("1", "Dandadan")], [local("a", "Dandadan", { trackLinks: [link("anilist", "5")] })], "mal");
  assert.equal(otherTracker.get("1")?.id, "a", "a link on another tracker doesn't count");
});

test("a source hit already in the library links unless it belongs to another entry", () => {
  const lib = [local("a", "Dandadan", { extensionId: "src", externalId: "42" }), local("b", "Other", { extensionId: "src", externalId: "7", trackLinks: [link("mal", "99")] })];
  assert.equal(librarySourceMatch(lib, "mal", "1", "src", "42")?.id, "a");
  assert.equal(librarySourceMatch(lib, "mal", "1", "src", "7"), null);
  assert.equal(librarySourceMatch(lib, "mal", "99", "src", "7")?.id, "b");
  assert.equal(librarySourceMatch(lib, "mal", "1", "src", "nope"), null);
});
