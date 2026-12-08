import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { renderMarkdown } from "../src/lib/core/markdown.ts";

// Provide DOMParser for the markdown sanitizer in Node.
const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.assign(globalThis, { DOMParser: dom.window.DOMParser, Node: dom.window.Node });

test("renders plain text unchanged", () => {
  assert.equal(renderMarkdown("Hello world"), "<p>Hello world</p>\n");
});

test("renders bold and italic", () => {
  const out = renderMarkdown("**bold** and *italic*");
  assert.ok(out.includes("<strong>bold</strong>"));
  assert.ok(out.includes("<em>italic</em>"));
});

test("renders links with href", () => {
  const out = renderMarkdown("[Tsunagu](https://tsunagu.example)");
  assert.ok(out.includes('<a href="https://tsunagu.example">Tsunagu</a>'));
});

test("strips unsafe elements like script", () => {
  const out = renderMarkdown("text <script>alert(1)</script> more");
  assert.ok(!out.includes("<script"));
  assert.ok(out.includes("text"));
  assert.ok(out.includes("more"));
});

test("strips javascript: URLs from links", () => {
  const out = renderMarkdown("[click](javascript:alert(1))");
  assert.ok(!out.includes("javascript:"));
});

test("handles null and undefined", () => {
  assert.equal(renderMarkdown(null), "");
  assert.equal(renderMarkdown(undefined), "");
  assert.equal(renderMarkdown(""), "");
});

test("renders lists", () => {
  const out = renderMarkdown("- one\n- two");
  assert.ok(out.includes("<ul>"));
  assert.ok(out.includes("<li>one</li>"));
  assert.ok(out.includes("<li>two</li>"));
});
