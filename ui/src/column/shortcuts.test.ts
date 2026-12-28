import assert from "node:assert/strict";
import { test } from "node:test";
import { shortcut } from "./shortcuts.ts";

const press = (key: string, more = {}) => ({ key, code: key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...more });

test("the window has all of them", () => {
  assert.deepEqual(shortcut(press("t"), 1, true), { do: "open" });
  assert.deepEqual(shortcut(press("W"), 1, true), { do: "close" });
  assert.deepEqual(shortcut(press("Tab"), 3, true), { do: "turn", by: 1 });
  assert.deepEqual(shortcut(press("Unidentified", { code: "Tab", shiftKey: true }), 3, true), { do: "turn", by: -1 }, "as the window on Linux says it");
  assert.deepEqual(shortcut(press("4", { ctrlKey: false, metaKey: true }), 3, true), { do: "go", to: 4 });
});

test("a browser keeps the ones of its tabs", () => {
  for (const key of ["t", "w", "Tab"]) assert.equal(shortcut(press(key), 3, false), null);
  assert.deepEqual(shortcut(press("2"), 3, false), { do: "go", to: 2 });
});

test("other keys stay with whoever has them", () => {
  // Titles in the editor, and what AltGr writes.
  assert.equal(shortcut(press("1", { altKey: true }), 3, true), null);
  assert.equal(shortcut(press("t", { shiftKey: true }), 3, true), null);
  assert.equal(shortcut(press("1", { ctrlKey: false }), 3, true), null);
  assert.equal(shortcut(press("0"), 3, true), null);
  assert.equal(shortcut(press("w", { repeat: true }), 3, true), null, "holding it down doesn't close them all");
});

test("with one there is nowhere to go", () => {
  assert.equal(shortcut(press("Tab"), 1, true), null);
  assert.equal(shortcut(press("1"), 1, true), null);
});

test("with the focus in the terminal, the shell has them, except changing of project", () => {
  for (const key of ["t", "w", "2"]) assert.equal(shortcut(press(key), 3, true, true), null);
  assert.deepEqual(shortcut(press("Tab"), 3, true, true), { do: "turn", by: 1 });
  assert.deepEqual(shortcut(press("w", { ctrlKey: false, metaKey: true }), 3, true, true), { do: "close" }, "on a Mac");
});
