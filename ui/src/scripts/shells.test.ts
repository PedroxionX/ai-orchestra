import assert from "node:assert/strict";
import { test } from "node:test";
import { type Named, shellName } from "./shells.ts";

test("a shell says what it runs, or where it is, and the repeated ones have a number", () => {
  const all: Named[] = [
    { order: null, place: "taller" },
    { order: "npm", place: "web" },
    { order: null, place: "taller" },
    { order: null, place: "web" },
  ];
  assert.deepEqual(all.map((one) => shellName(one, all)), ["taller 1", "npm", "taller 2", "web"]);
  assert.equal(shellName(all[0]!, [all[0]!]), "taller");
});
