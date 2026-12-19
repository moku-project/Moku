import { test } from "node:test";
import assert from "node:assert/strict";
import { coverWidth, withCoverWidth } from "#lib/core/cover/coverSize.ts";

test("cover width covers the on-screen size in device pixels", () => {
  assert.equal(coverWidth(290, 1), 384);
  assert.equal(coverWidth(145, 2), 384);
  assert.equal(coverWidth(40, 1.5), 128);
  assert.equal(coverWidth(256, 1), 256);
  assert.equal(coverWidth(290, 3), null);
  assert.equal(coverWidth(0, 1), null);
  assert.equal(coverWidth(100, 0), 128);
});

test("only server cover routes get a width", () => {
  assert.equal(withCoverWidth("http://s:4567/proxy/cover/12", 256), "http://s:4567/proxy/cover/12?w=256");
  assert.equal(withCoverWidth("http://s/proxy/img/aGk=?token=t#x", 128), "http://s/proxy/img/aGk=?token=t&w=128#x");
  assert.equal(withCoverWidth("https://cdn.example.com/c.jpg", 256), "https://cdn.example.com/c.jpg");
  assert.equal(withCoverWidth("http://s/proxy/cover/12", null), "http://s/proxy/cover/12");
});
