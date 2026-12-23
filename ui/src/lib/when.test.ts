import assert from "node:assert/strict";
import { test } from "node:test";
import { when } from "./when.ts";

test("says the day as a person would", () => {
  const now = new Date(2026, 0, 1, 9, 0);
  const at = (...d: [number, number, number, number, number]) => when(new Date(...d).getTime(), now);
  assert.equal(at(2026, 0, 1, 0, 5), "hoy 0:05");
  assert.equal(at(2025, 11, 31, 18, 5), "ayer 18:05");
  assert.equal(at(2025, 11, 30, 18, 5), "30 de diciembre de 2025");
});
