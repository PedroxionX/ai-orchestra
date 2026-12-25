import assert from "node:assert/strict";
import { test } from "node:test";
import { headingsOf } from "../markdown/headings.ts";
import type { Comment } from "../types/Comment.ts";
import type { Spec } from "../types/Spec.ts";
import type { SpecDocument } from "../types/SpecDocument.ts";
import type { SpecsView } from "../types/SpecsView.ts";
import { bare, choiceKey, commentsOn, formName, goes, isKnown, linesOf, lineNow, missing, nameOfDocument, nameToFix, NO_CHOICE, NOWHERE, placedOn, shelves, shortly, specOf, spotsOf, stepOf, stepsFor, suggested, toFix } from "./specs.ts";

const doc = (path: string, role: SpecDocument["role"] = null): SpecDocument => ({ path, role, state: "written", modified: 1 });
const spec = (folder: string, more: Partial<Spec> = {}): Spec => ({
  key: "001", name: folder, folder, active: false, stage: "written", step: "plan", step_name: "Hacer el plan", reason: "", doubts: [], tasks: null, documents: [doc(`${folder}/spec.md`, "spec"), doc(`${folder}/contracts/a.yaml`)], ...more,
});
const choices: SpecsView["steps"] = (["constitution", "specify", "clarify", "plan", "converge"] as const).map((step, n) => ({ step, name: step, about: "", of_spec: n > 1 }));
const view: SpecsView = { steps: choices, forms: [{ start: "/speckit-", agents: ["Claude Code", "Cursor"] }, { start: "/skill:speckit-", agents: ["Kimi Code"] }], kits: [
  { folder: "", form: "/speckit-", constitution: doc(".specify/memory/constitution.md"), loose: ["specs/README.md"], specs: [spec("specs/a", { stage: "in_progress" }), spec("specs/b", { stage: "in_progress" }), spec("specs/b/c"), spec("specs/bc", { active: true })] },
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
  assert.equal(suggested({ ...view, kits: [] }), null);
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

test("se ofrecen los pasos que sirven, y la spec escrita no se escribe otra vez", () => {
  const ids = (s: Spec | null) => stepsFor(view, s).map((x) => x.step);
  assert.deepEqual(ids(null), ["constitution", "specify"]);
  assert.deepEqual(ids(spec("specs/a")), ["clarify", "plan", "converge"]);
  assert.deepEqual(ids(spec("specs/a", { documents: [] })), ["specify", "clarify", "plan", "converge"]);
});

test("se dice qué falta para tener el texto", () => {
  const kit = view.kits[0]!;
  const lost = spec("specs/a", { step: null });
  assert.equal(stepOf(lost, NO_CHOICE), null);
  assert.equal(stepOf(lost, { ...NO_CHOICE, step: "plan" }), "plan");
  assert.equal(stepOf(null, NO_CHOICE), "specify");
  assert.equal(missing(kit, null, NO_CHOICE), "step");
  assert.equal(missing(kit, "specify", { ...NO_CHOICE, ask: "  " }), "ask");
  assert.equal(missing(kit, "plan", NO_CHOICE), null);
  assert.equal(missing({ ...kit, form: null }, "plan", NO_CHOICE), "agent");
  assert.equal(missing({ ...kit, form: null }, "plan", { ...NO_CHOICE, agent: "$speckit-" }), null);
  assert.notEqual(choiceKey(kit, null), choiceKey(kit, lost));
  assert.deepEqual([formName(view, "/speckit-"), formName(view, "/skill:speckit-"), formName(view, "/speckit.")], ["Claude Code y otros", "Kimi Code", "/speckit."]);
});

const said = (id: string, state: Comment["state"], line: number | null, quote: string): Comment => ({ id, path: "specs/a/spec.md", state, line, quote, under: null, text: id });

test("un comentario se pinta solo si su línea dice eso en el texto que se ve", () => {
  const all = [said("a", "placed", 2, "dos"), said("b", "placed", 1, "otra"), said("c", "changed", null, "uno"), said("d", "gone", null, "x"), { ...said("e", "placed", 1, "uno"), path: "specs/b/spec.md" }];
  assert.deepEqual(linesOf("uno\r\ndos  \rtres"), ["uno", "dos  ", "tres"]);
  assert.deepEqual(placedOn(all, "specs/a/spec.md", ["uno", "dos  "]).map((c) => c.id), ["a"]);
  assert.deepEqual(commentsOn(all, "specs/a/spec.md").map((c) => [c.id, goes(c)]), [["a", true], ["b", true], ["c", false]]);
});

test("lo que se está escribiendo sigue a su línea", () => {
  assert.equal(lineNow(["a", "b", "c", "b"], 4, "b"), 4);
  assert.equal(lineNow(["x", "a", "b"], 2, "b"), 3);
  assert.equal(lineNow(["a"], 9, "b"), 1);
});

test("se sabe qué documento se corrige, y cómo se llama", () => {
  const all = [said("a", "placed", 1, "uno")];
  const at = { ...NOWHERE, spec: "specs/a", doc: "specs/a/spec.md" };
  assert.equal(toFix(at, all, true), "specs/a/spec.md");
  assert.equal(toFix(at, all, false), null);
  assert.equal(toFix({ ...at, fix: true }, all, false), "specs/a/spec.md");
  assert.equal(toFix({ ...at, fix: false }, all, true), null);
  assert.equal(toFix({ ...at, fix: true }, [], true), null);
  assert.deepEqual([nameToFix(view, "specs/a/spec.md"), nameToFix(view, "specs/a/contracts/a.yaml")], ["la spec", "contracts/a.yaml"]);
});

test("una línea se reconoce sin sus signos", () => {
  assert.equal(bare("  - [ ] **T001** Usar `a`"), "T001 Usar a");
  assert.equal(bare("## 1. Uno"), "Uno");
  assert.equal(bare("| a | b |"), "| a | b |");
  assert.equal(bare("1.5 litros"), "1.5 litros");
});
