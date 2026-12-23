import assert from "node:assert/strict";
import test from "node:test";
import type { Symbol } from "../types/Symbol.ts";
import { describe, visible } from "./structure.ts";

const symbol = (label: string, line: number, children: Symbol[] = []): Symbol => ({ kind: children.length ? "class" : "method", visibility: "publico", label, line, children });

test("lists what is open, each with its own key", () => {
  const list = [symbol("Faro", 1, [symbol("leer()", 2), symbol("leer()", 3)]), symbol("suma()", 9)];
  const rows = visible(list, new Set());
  assert.deepEqual(rows.map((r) => [r.symbol.line, r.depth]), [[1, 0], [2, 1], [3, 1], [9, 0]]);
  assert.equal(new Set(rows.map((r) => r.key)).size, 4);
  assert.deepEqual(visible(list, new Set([rows[0]?.key ?? ""])).map((r) => r.symbol.line), [1, 9]);
  // Adding lines above does not open it again.
  assert.equal(visible([symbol("Faro", 40, list[0]?.children)], new Set())[0]?.key, rows[0]?.key);
});

test("says what it is, who can use it and where", () => {
  assert.equal(describe(symbol("suma()", 9)), "suma()\nMétodo, se puede usar desde cualquier parte. Línea 9");
  assert.equal(describe({ ...symbol("Roja", 3), kind: "variant", visibility: null }), "Roja\nOpción. Línea 3");
});
