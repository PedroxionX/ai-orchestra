import assert from "node:assert/strict";
import { test } from "node:test";
import type { IndexView } from "../types/IndexView.ts";
import type { Zone } from "../types/Zone.ts";
import { EMPTY, parts, splitPaths, wholeText } from "./draft.ts";

const zone = (task: string): Zone => ({ ...EMPTY, task, enter: "a/", raw: `## ${task}\n- Entra a: a/` });
const index = (...zones: Zone[]): IndexView => ({
  path: "i.md", head: "# D", when_empty: "Nada.", zones, reviews: [], unlisted: [], linked_from: null, hash: "1",
});
const reviews = (zones: Zone[]) => zones.map((z) => ({ text: `## ${z.task}\n- Entra a: ${z.enter}`, missing: [] }));
const shown = (i: IndexView, zones: Zone[]) => parts(i, zones, reviews(zones)).map((p) => `${p.state} ${p.zone} ${p.text.split("\n")[0]}`);

test("sin cambios es el archivo tal cual", () => {
  const i = index(zone("Uno"), zone("Dos"));
  assert.deepEqual(shown(i, i.zones), ["same null # D", "same 0 ## Uno", "same 1 ## Dos"]);
  assert.equal(wholeText(parts(i, i.zones, reviews(i.zones))), "# D\n\n## Uno\n- Entra a: a/\n\n## Dos\n- Entra a: a/\n");
});

test("se ve lo que cambia, lo nuevo y lo que se quita en su lugar", () => {
  const [one, two, three] = [zone("Uno"), zone("Dos"), zone("Tres")];
  const i = index(one, two, three);
  const zones = [one, { ...three, enter: "b/" }, { ...EMPTY, task: "Nueva", enter: "c/" }];
  assert.deepEqual(shown(i, zones), ["same null # D", "same 0 ## Uno", "removed null ## Dos", "changed 1 ## Tres", "changed 2 ## Nueva"]);
  assert.ok(!wholeText(parts(i, zones, reviews(zones))).includes("Dos"));
});

test("sin tareas dice lo que dirá el archivo", () => {
  assert.deepEqual(shown(index(), []), ["same null # D", "same null Nada."]);
  assert.deepEqual(shown(index(zone("Uno")), []), ["same null # D", "removed null ## Uno", "changed null Nada."]);
});

test("las rutas van separadas por comas", () => {
  assert.deepEqual(splitPaths(" a.md, b c.md ,, "), ["a.md", "b c.md"]);
});
