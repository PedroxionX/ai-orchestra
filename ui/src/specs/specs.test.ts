import assert from "node:assert/strict";
import { test } from "node:test";
import { headingsOf } from "../markdown/headings.ts";
import type { Spec } from "../types/Spec.ts";
import type { SpecDocument } from "../types/SpecDocument.ts";
import type { SpecsView } from "../types/SpecsView.ts";
import { isKnown, nameOfDocument, shelves, shortly, specOf, spotsOf, suggested } from "./specs.ts";

const doc = (path: string, role: SpecDocument["role"] = null): SpecDocument => ({ path, role, state: "written", modified: 1 });
const spec = (folder: string, more: Partial<Spec> = {}): Spec => ({
  key: "001", name: folder, folder, active: false, stage: "written", step: "plan", step_name: "Hacer el plan", reason: "", doubts: [], tasks: null, documents: [doc(`${folder}/spec.md`, "spec"), doc(`${folder}/contracts/a.yaml`)], ...more,
});
const view: SpecsView = { kits: [
  { folder: "", constitution: doc(".specify/memory/constitution.md"), loose: ["specs/README.md"], specs: [spec("specs/a", { stage: "in_progress" }), spec("specs/b", { stage: "in_progress" }), spec("specs/b/c"), spec("specs/bc", { active: true })] },
] };

test("un documento es de la spec más cercana", () => {
  assert.equal(specOf(view, "specs/b/c/spec.md")?.folder, "specs/b/c");
  assert.equal(specOf(view, "specs/b/plan.md")?.folder, "specs/b");
  assert.equal(specOf(view, "specs/bc")?.folder, "specs/bc");
  assert.equal(specOf(view, "specs/README.md"), null);
});

test("cada documento tiene su nombre", () => {
  assert.equal(nameOfDocument(view, "specs/a/spec.md"), "Spec");
  assert.equal(nameOfDocument(view, "specs/a/contracts/a.yaml"), "contracts/a.yaml");
  assert.equal(nameOfDocument(view, "specs/README.md"), "README.md");
  assert.equal(nameOfDocument(view, ".specify/memory/constitution.md"), "Constitución");
  assert.ok(isKnown(view, "specs/README.md") && !isKnown(view, "specs/a/no.md"));
});

test("las specs van por avance, y la activa es la sugerida", () => {
  assert.deepEqual(shelves(view.kits[0]!).map(([s, l]) => [s, l.length]), [["in_progress", 2], ["written", 2]]);
  assert.equal(suggested(view)?.folder, "specs/bc");
  assert.equal(suggested({ kits: [] }), null);
});

test("sin casillas no se dice cuánto va", () => {
  const list = doc("specs/a/tasks.md", "tasks");
  assert.deepEqual(shortly(spec("specs/a", { step: null, documents: [list] })), ["Tareas sin casillas", true]);
  assert.deepEqual(shortly(spec("specs/a", { step: null, documents: [{ ...list, state: "unreadable" }] })), ["Sin avance claro", true]);
  const tasks = { done: 1, total: 1, phases: [], next: null };
  assert.deepEqual(shortly(spec("specs/a", { step: "converge", tasks })), ["1 de 1 tarea", false]);
});

test("se marca la tarea que sigue y cada duda en su lugar", () => {
  const text = "# T\r\n\r\n- [x] T1\r\n- [ ] T2 [D: a] y [D: a]\r\n";
  const path = "specs/a/tasks.md";
  const doubt = { path, line: 4, text: "a", mark: "[D: a]" };
  const s = spec("specs/a", {
    documents: [doc(path, "tasks")], doubts: [doubt, doubt, { ...doubt, line: 99 }],
    tasks: { done: 1, total: 2, phases: [], next: { id: "T2", text: "", line: 4, phase: 0 } },
  });
  const whole = text.replaceAll("\r\n", "\n");
  const spots = spotsOf(text, s, path);
  assert.deepEqual(spots.map((x) => [x.css, whole.slice(x.from, x.to)]), [["md-now", ""], ["md-doubt", "[D: a]"], ["md-doubt", "[D: a]"]]);
  assert.equal(spots[0]?.from, whole.indexOf("- [ ] T2"));
  assert.notEqual(spots[1]?.from, spots[2]?.from);
  assert.deepEqual(spotsOf(text, s, "specs/a/spec.md"), []);
});

test("los títulos dicen su línea, sin signos y sin lo que está en código", () => {
  const text = "---\ndescription: x\n---\n\n# Uno\n\n```\n# No\n```\n\n## `Dos` y **tres** ##\n\nCuatro\n------\n";
  assert.deepEqual(headingsOf(text), [{ level: 1, text: "Uno", line: 5 }, { level: 2, text: "Dos y tres", line: 11 }, { level: 2, text: "Cuatro", line: 13 }]);
});
