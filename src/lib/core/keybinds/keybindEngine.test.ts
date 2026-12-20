import { test } from "node:test";
import assert from "node:assert/strict";
import { keybindLabel } from "#lib/core/keybinds/keybindEngine.ts";

test("binds are shown with capitalised keys and named modifiers", () => {
  assert.equal(keybindLabel("r"), "R");
  assert.equal(keybindLabel(" "), "Space");
  assert.equal(keybindLabel("shift+F10"), "Shift+F10");
  assert.equal(keybindLabel("ctrl+ArrowLeft"), "Ctrl+ArrowLeft");
  assert.equal(keybindLabel("ctrl++"), "Ctrl++");
  assert.equal(keybindLabel("ContextMenu"), "Menu");
});
