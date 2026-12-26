import assert from "node:assert/strict";
import { test } from "node:test";
import type { SuiteView } from "../types/SuiteView.ts";
import type { TestState } from "../types/TestState.ts";
import type { TestsView } from "../types/TestsView.ts";
import { cellsOf, columnsOf, failing, fileRows, fileState, fit, groupOf, headline, listed, moment, reportOf, settle, snippetOf, stageOf, stateName, story, taskOf, threadOf, words, zonesOf } from "./tests.ts";

const NOW = new Date(2026, 11, 25, 12, 0);
const at = (hours: number, minutes = 0, day = 25) => new Date(2026, 11, day, hours, minutes).getTime();
const one = (name: string, came: string, more: Partial<TestState> = {}): TestState => ({
  name, came, file: "a/test_uno.py", line: null, signal: { p: "passes", f: "fails", s: "skipped" }[came.replaceAll("-", "").at(-1) ?? "p"] as TestState["signal"],
  since: at(9), passed_at: null, changed: [], wavers: false, left_out: false, from_start: true, message: null, ...more,
});
const suite = (folder: string, times: number[], tests: TestState[], more: Partial<SuiteView> = {}): SuiteView => {
  const failed = tests.filter((t) => t.signal === "fails" || t.signal === "broke").length;
  const runs = times.map((t) => ({ file: `${folder}-${t}.md`, at: t, result: "passed" as const }));
  const last = runs.at(-1);
  return { folder, command: "pytest", save: [], files: [], runs, changed: [], tests, last: last ? { ...last, result: failed ? "failed" : "passed", passed: tests.length - failed, failed, skipped: 0, unnamed: 0, left_out: 0, cut: false, broken: [] } : null, ...more };
};
const view = (...suites: SuiteView[]): TestsView => ({ suites, loose: [], usual_ways: [], unreadable: 0 });

test("el nombre de una prueba se lee en palabras", () => {
  assert.equal(words("test_cobra_por_noche"), "Cobra por noche");
  assert.equal(words("tests::says_which_one_broke"), "Says which one broke");
  assert.equal(words("noEnseñaCuartosOcupados()"), "No enseña cuartos ocupados");
  assert.equal(words("sube30PorCiento"), "Sube 30 por ciento");
  assert.equal(words("test_cobra[media-3]"), "Cobra [media-3]");
  assert.equal(words("Reservas > cancela sin URL"), "Cancela sin URL");
  assert.equal(words("testPaga"), "Paga");
  assert.equal(words("test"), "Test");
  assert.equal(words("ñandú_corre"), "Ñandú corre");
  assert.deepEqual([groupOf("A > B > c"), groupOf("tests::a"), groupOf("orden::tests::a"), groupOf("test_a")], ["A, B", null, "orden", null]);
});

test("dice cuándo como se dice", () => {
  assert.equal(moment(at(9, 5), NOW), "hoy a las 9:05");
  assert.equal(moment(at(1, 20, 24), NOW), "ayer a la 1:20");
  assert.equal(reportOf(at(16, 20, 18), NOW), "Reporte del 18 de diciembre a las 16:20");
  assert.equal(reportOf(at(9), NOW), "Reporte de hoy a las 9:00");
});

test("el encabezado dice cuántas fallan, y si eso es de antes", () => {
  const [a, b] = [one("a", "pf"), one("b", "pp")];
  assert.deepEqual(headline(view(suite("a", [at(8), at(9)], [a, b])), NOW), ["1 de 2 falla", "Última corrida: hoy a las 9:00"]);
  assert.equal(headline(view(suite("a", [at(9)], [a, b], { changed: ["x.py"] })), NOW)[0], "1 de 2 fallaba");
  assert.equal(headline(view(suite("a", [at(9)], [b, one("c", "p")])), NOW)[0], "Las 2 pasan");
  assert.equal(headline(view(suite("a", [at(9)], [b, one("c", "p")], { changed: ["x.py"] })), NOW)[0], "Las 2 pasaban");
  assert.equal(headline(view(suite("a", [at(9)], [b])), NOW)[0], "La única prueba pasa");
  assert.equal(headline(view(suite("a", [at(9)], [b, one("c", "s")])), NOW)[0], "1 pasa y 1 se salta");
  // One folder that changed doesn't make the failure of another an old one.
  assert.equal(headline(view(suite("a", [at(9)], [a]), suite("b", [at(8)], [b], { changed: ["x.py"] })), NOW)[0], "1 de 2 falla");
  assert.equal(headline(view(suite("a", [at(9)], [])), NOW)[0], "No se pudo correr ninguna prueba");
  const unread = { ...view(suite("a", [], [], { files: ["a/test_uno.py"] })), loose: ["b.test.js"] };
  assert.deepEqual([stageOf(unread), headline(unread)[0]], ["unread", "2 archivos con pruebas, sin ningún reporte"]);
  assert.equal(stageOf(view(suite("a", [], []))), "none");
});

test("cuenta desde cuándo falla y qué cambió antes", () => {
  const say = (t: TestState, more: Partial<SuiteView> = {}, times = [at(8), at(9)]) => story({ suite: suite("a", times, [t], more), test: t }, NOW);
  assert.deepEqual(say(one("a", "pf", { signal: "broke", passed_at: at(8), changed: ["a/precio.py", "a/modelos.py"] })), ["Pasaba hoy a las 8:00 y falló hoy a las 9:00. Entre las dos cambió `precio.py` y `modelos.py`."]);
  assert.match(say(one("a", "pf", { signal: "broke", passed_at: at(8), wavers: true })).join(" "), /no cambió ningún archivo.*ha pasado y ha fallado/);
  assert.deepEqual(say(one("a", "f"), {}, [at(9)]), ["Falla en la única corrida guardada. Todavía no se sabe si antes pasaba."]);
  assert.match(say(one("a", "ff"))[0] ?? "", /^Falla en todas las corridas guardadas/);
  assert.match(say(one("a", "-f", { from_start: false }))[0] ?? "", /^Falla desde que se escribió, hoy a las 9:00/);
  assert.equal(say(one("a", "fp"))[0], "Falló por última vez hoy a las 8:00 y desde entonces pasa.");
  assert.equal(say(one("a", "fp"), { changed: ["x"] })[0], "Falló por última vez hoy a las 8:00 y después pasó.");
  assert.equal(say(one("a", "pp"))[0], "No ha fallado en las 2 corridas guardadas.");
  assert.match(say(one("a", "p-", { left_out: true }))[1] ?? "", /^No salió en la última corrida/);
  assert.deepEqual([stateName("broke", false), stateName("broke", true), stateName("passes", true)], ["Se rompió", "Estaba rota", "Pasaba"]);
  assert.deepEqual([listed([]), listed(["a/b"]), listed(["a", "b", "c", "d", "e"])], ["", "`b`", "`a`, `b`, `c` y 2 más"]);
});

test("el hilo va de una corrida a la siguiente que tuvo la prueba", () => {
  const [a, b] = [suite("a", [at(8), at(10)], [one("x", "pf"), one("y", "-f")]), suite("b", [at(9)], [one("z", "s")])];
  const columns = columnsOf(view(a, b));
  assert.deepEqual(columns.map((c) => c.suite.folder), ["a", "b", "a"]);
  assert.deepEqual(cellsOf(columns, a, a.tests), [{ came: "p", failed: 0 }, { came: "-", failed: 0 }, { came: "f", failed: 2 }]);
  assert.deepEqual(threadOf(cellsOf(columns, a, a.tests), 0), [{ from: 0.5, to: 2.5, came: "p", end: false }, { from: 2.5, to: 3, came: "f", end: true }]);
  // What doesn't fit is known anyway.
  assert.deepEqual(threadOf(cellsOf(columns, a, a.tests), 1), [{ from: 0, to: 1.5, came: "p", end: false }, { from: 1.5, to: 2, came: "f", end: true }]);
  assert.deepEqual(threadOf(cellsOf(columns, b, b.tests), 2), [{ from: 0, to: 1, came: "s", end: true }]);
  assert.deepEqual(threadOf([], 0), []);
});

test("caben las que caben, y con pocas se abren", () => {
  assert.deepEqual(fit(520, 100), { shown: 10, width: 52 });
  assert.deepEqual(fit(520, 6), { shown: 6, width: 86 });
  assert.deepEqual(fit(520, 1), { shown: 1, width: 104 });
  assert.deepEqual(fit(90, 9), { shown: 2, width: 52 });
  assert.equal(fit(520, 0).shown, 0);
});

test("cada archivo dice cómo está, también el que nadie ha corrido", () => {
  const s = suite("a", [at(9)], [one("a", "f"), one("b", "p"), one("c", "p", { file: null })], { files: ["a/test_dos.py", "a/test_uno.py"] });
  const rows = fileRows({ ...view(s), loose: ["z.test.js"] });
  assert.deepEqual(rows.map((r) => [r.path, r.tests.length, fileState(r).text]), [["a/test_dos.py", 0, "No se sabe"], ["a/test_uno.py", 2, "1 de 2 falla"], ["z.test.js", 0, "No se sabe"], [null, 1, "Pasa"]]);
  assert.equal(fileState({ path: "x", suite: { ...s, changed: ["x"] }, tests: s.tests }).text, "1 de 3 fallaba");
});

test("cada archivo de código tiene las pruebas de los suyos", () => {
  const s = suite("a", [at(9)], [one("a", "p"), one("b", "f"), one("c", "p", { file: "a/test_dos.py" })]);
  const care = [{ folder: "a/x", files: [{ path: "a/x/precio.py", tests: ["a/test_uno.py"] }, { path: "a/x/todo.py", tests: ["a/test_uno.py", "a/test_dos.py"] }, { path: "a/x/solo.py", tests: [] }, { path: "a/x/nuevo.py", tests: ["a/test_nuevo.py"] }], apart: [] }];
  const [zone] = zonesOf(view(s), care);
  assert.deepEqual(zone?.cards.map((c) => [c.path, c.tests.map((k) => k.test.name).join(""), c.unread]), [["a/x/precio.py", "ba", false], ["a/x/todo.py", "bac", false], ["a/x/nuevo.py", "", true]]);
  assert.deepEqual([zone?.bare, zone?.tests, zone?.suite?.folder], [["a/x/solo.py"], 3, "a"]);
});

test("al abrir se ve lo que más falta hace", () => {
  const [bad, broke] = [one("a", "f"), one("b", "pf", { signal: "broke" })];
  const full = view(suite("a", [at(8), at(9)], [bad, broke]));
  const yes = () => true;
  assert.deepEqual(failing(full).map((k) => k.test.name), ["b", "a"]);
  assert.deepEqual(settle(full, null, yes), { kind: "test", folder: "a", file: "a/test_uno.py", name: "b" });
  const gone = { kind: "test", folder: "a", file: "a/test_uno.py", name: "ya no" } as const;
  assert.deepEqual(settle(full, gone, yes), settle(full, null, yes));
  assert.deepEqual(settle(full, { kind: "bare", path: "x" }, () => false), settle(full, null, yes));
  const stuck = suite("b", [at(9)], []);
  if (stuck.last) stuck.last.broken = [{ file: "b.rs", line: 1, message: "mal" }];
  assert.deepEqual(settle(view(stuck, ...full.suites), null, yes), { kind: "stuck", folder: "b" });
  assert.deepEqual(settle(view(suite("a", [at(9)], [one("a", "p")])), null, yes), { kind: "report", folder: "a", file: `a-${at(9)}.md` });
  assert.deepEqual(settle(view(suite("a", [], [], { files: ["x"] })), null, yes), { kind: "run" });
  assert.deepEqual(settle(view(), null, yes), { kind: "start" });
  assert.deepEqual(taskOf(full, settle(full, null, yes)), { fix: { folder: "a", file: "a/test_uno.py", name: "b" } });
  assert.equal(taskOf(view(suite("a", [at(9)], [one("a", "p")])), { kind: "test", folder: "a", file: "a/test_uno.py", name: "a" }), null);
});

test("enseña el código alrededor de donde falló", () => {
  const text = "import x\n\n\ndef test_cobra_de_mas():\n    pass\n\ndef test_cobra():\n    a = 1\n\n    assert a == 2\n\ndef test_z():\n";
  const cut = snippetOf(text, one("test_cobra", "f", { line: 10 }));
  assert.deepEqual([cut?.line, cut?.bad, cut?.lines.map(([n]) => n)], [10, true, [7, 8, 9, 10]]);
  assert.deepEqual(snippetOf(text, one("test_cobra", "p"))?.lines[0], [7, "def test_cobra():"]);
  assert.deepEqual(snippetOf(text, one("test_cobra", "p"))?.lines.map(([n]) => n), [7, 8, 9, 10]);
  assert.equal(snippetOf(text, one("otra", "p")), null);
  // It says a line that the file no longer has.
  assert.equal(snippetOf(text, one("otra", "f", { line: 400 })), null);
  assert.deepEqual(snippetOf("  a\n    b\n  c\n", one("otra", "f", { line: 2 }))?.lines, [[1, "a"], [2, "  b"], [3, "c"]]);
});
