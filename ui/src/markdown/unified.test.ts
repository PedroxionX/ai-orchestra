import assert from "node:assert/strict";
import { test } from "node:test";
import { linesOf, unified, units } from "./unified.ts";

test("what would make no sense cut in half stays together", () => {
  assert.deepEqual(units("+++\na = 1\n+++\n# T\n\n```pieza x\n\nb = 2\n```\n| a |\n| - |\nfin\n"), ["+++\na = 1\n+++", "# T", "", "```pieza x\n\nb = 2\n```", "| a |\n| - |", "fin"]);
  assert.deepEqual(units("```\nsin cerrar"), ["```\nsin cerrar"]);
  assert.deepEqual(units("---\nuna raya, no un encabezado"), ["---", "una raya, no un encabezado"]);
});

test("what leaves goes before what comes in its place", () => {
  assert.deepEqual(unified("uno\ndos\ntres\n", "uno\nDOS\ntres\ncuatro\n"), [
    { kind: "same", units: ["uno"] },
    { kind: "del", units: ["dos"] },
    { kind: "add", units: ["DOS"] },
    { kind: "same", units: ["tres"] },
    { kind: "add", units: ["cuatro"] },
  ]);
  assert.deepEqual(unified(null, "nuevo\n"), [{ kind: "add", units: ["nuevo"] }]);
  assert.deepEqual(unified("igual\r\n", "igual\n"), [{ kind: "same", units: ["igual"] }]);
});

test("both versions can be rebuilt from it", () => {
  const texts = ["a\nb\n\nc\nd", "b\n\nc\nx\nd\nd", "", "a\n\n\nb", "d\nc\nb\na"];
  for (const a of texts) for (const b of texts) {
    const of = (skip: string) => unified(a, b).filter((g) => g.kind !== skip).flatMap((g) => g.units).join("\n");
    assert.deepEqual([of("add"), of("del")], [a, b]);
  }
});

test("counts the lines of what is kept whole, one by one", () => {
  assert.deepEqual(linesOf(unified("uno\n```\na\n```\n", "uno\n```\nb\nc\n```\ndos\n")), { add: 5, del: 3 });
  assert.deepEqual(linesOf(unified("igual\n", "igual\n")), { add: 0, del: 0 });
});
