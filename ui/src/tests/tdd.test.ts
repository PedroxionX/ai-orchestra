import assert from "node:assert/strict";
import { test } from "node:test";
import type { SuiteView } from "../types/SuiteView.ts";
import type { TddChange } from "../types/TddChange.ts";
import type { TestsView } from "../types/TestsView.ts";
import type { TestState } from "../types/TestState.ts";
import { changeOf, jobOf, longWhy, nextOf, openJob, search, shelves, shortWhy, stationOf, stationText, taskOfJob, titleOf } from "./tdd.ts";
import { known } from "./tests.ts";

const now = new Date(2026, 11, 25, 12, 0), at = (h: number) => new Date(2026, 11, 25, h, 0).getTime();
const state = (name: string, came: string): TestState => {
  const last = came.replaceAll("-", "").at(-1), had = came.includes("p");
  return { name, file: "a/test_a.py", line: 3, signal: last === "f" ? (had ? "broke" : "fails") : last === "s" ? "skipped" : "passes", came, since: at(8 + came.length - 1), passed_at: last === "f" && had ? at(8 + came.lastIndexOf("p")) : null, changed: [], wavers: false, left_out: false, from_start: came[0] !== "-", message: null };
};
const suite = (tests: TestState[], changed: string[] = []): SuiteView => ({
  folder: "a", command: "pytest", save: ["pytest"], files: ["a/test_a.py"], changed, tests, runs: [8, 9, 10].map((h) => ({ file: `${h}.md`, at: at(h), result: "failed" })),
  last: { file: "10.md", at: at(10), result: "failed", passed: 1, failed: 1, skipped: 0, unnamed: 0, left_out: 0, cut: false, broken: [] },
});
const view = (s: SuiteView): TestsView => ({ suites: [s], loose: [], usual_ways: [], unreadable: 0 });
const change = (number: number, more: Partial<TddChange>): TddChange => ({ number, kind: "new", text: `Cambio ${number}`, step: "write", why: "no_test", test: null, candidates: [], failed_at: null, passed_at: null, broke: [], ...more });
const its = (name: string) => ({ folder: "a", file: "a/test_a.py", name });

test("lo que se rompió va primero, y lo terminado al final", () => {
  const v = view(suite([state("test_uno", "-ff"), state("test_dos", "pff"), state("test_tres", "ppf"), state("test_listo", "fpp")]));
  const all = [change(1, { step: "done", why: "done", test: its("test_listo"), failed_at: at(8), passed_at: at(9) }), change(2, {}), change(3, { step: "pass", why: "fails", test: its("test_uno"), failed_at: at(9) }), change(4, { step: "fix", why: "fails_again", test: its("test_dos") })];
  const list = shelves(all, v, now);
  assert.deepEqual(list.map(([name, jobs]) => [name, ...jobs.map((j) => j.title)]), [["Se rompió", "Cambio 4", "Tres"], ["En curso", "Cambio 3"], ["Por empezar", "Cambio 2"], ["Terminados", "Cambio 1"]]);
  assert.deepEqual(list.flatMap(([, jobs]) => jobs.map((j) => j.short)), ["Volvió a fallar hoy a las 10:00", "Antes pasaba", "2 corridas en rojo", "Todavía no tiene prueba", "Falló, pasó y se ordenó"]);
  assert.equal(changeOf(all, known(v)[0] as never)?.number, 3);
  // The code changed: nobody knows if it is still broken.
  const old = shelves([], view(suite([state("test_tres", "ppf")], ["a/x.py"])), now);
  assert.equal(old[0]?.[0], "Estaba roto");
  assert.equal(nextOf(old[0]?.[1][0] as never), "run");
});

test("cada paso va en su lugar y dice de dónde salió", () => {
  const v = view(suite([state("test_uno", "-ff"), state("test_dos", "-fp")]));
  const job = (more: Partial<TddChange>) => jobOf(change(7, more), v, now);
  const red = { test: its("test_uno"), failed_at: at(9) }, green = { test: its("test_dos"), failed_at: at(9), passed_at: at(10) };
  assert.deepEqual([job({}), job({ step: "pass", why: "fails", ...red }), job({ step: "tidy", why: "passed", ...green }), job({ step: "done", why: "done", ...green })].map(stationOf), [0, 1, 2, 3]);
  // Running them again is part of where it was.
  assert.deepEqual([job({ step: "run", why: "changed", ...red }), job({ step: "run", why: "changed", ...green }), job({ step: "compile", why: "not_compiled" }), job({ step: "run", why: "no_report", test: its("test_no") })].map(stationOf), [1, 2, 0, 0]);
  const tidy = job({ step: "tidy", why: "passed", ...green });
  assert.deepEqual([0, 1].map((n) => stationText(tidy, n, now)), ["Falló hoy a las 9:00.", "Pasó hoy a las 10:00."]);
  assert.equal(stationText(job({}), 1, now), "Cuando la prueba falle por lo que debe.");
  assert.equal(stationText(job({ step: "done", why: "done" }), 2, now), "Listo. Así se queda.");
  assert.deepEqual(taskOfJob(tidy), { change: { number: 7 } });
  assert.equal(taskOfJob(job({ step: "done", why: "done" })), null);
  const loose = shelves([], view(suite([state("test_tres", "ppf")])), now)[0]?.[1][0] as never;
  assert.deepEqual(taskOfJob(loose), { fix: its("test_tres") });
  assert.equal(stationOf(loose), 1);
  assert.equal(stationText(loose, 0, now), "Ya existe. Pasaba hoy a las 9:00 y ahora falla.");
  // It was open, and somebody fixed it.
  const fixed = openJob({ at: "test", ...its("test_dos") }, [], v, now) as never;
  assert.deepEqual([stationOf(fixed), taskOfJob(fixed), stationText(fixed, 1, now)], [3, null, "Pasa otra vez, desde hoy a las 10:00."]);
  assert.equal(openJob({ at: "test", ...its("test_dos") }, [change(7, green)], v, now)?.change?.number, 7);
  assert.equal(openJob({ at: "change", number: 9 }, [], v, now), null);
});

test("dice por qué sin afirmar lo que no sabe", () => {
  const k = known(view(suite([state("test_uno", "-ff")], ["a/x.py", "a/y.py"])))[0] ?? null;
  const say = (more: Partial<TddChange>) => longWhy(change(1, more), k, now);
  assert.equal(say({ why: "fails", failed_at: at(9) }), "La prueba falló hoy a las 9:00. Si es por lo que debe, falta el código.");
  assert.equal(say({ why: "fails", kind: "bug", failed_at: at(9) }), "La prueba ya repite la falla: falló hoy a las 9:00.");
  assert.equal(say({ why: "changed" }), "Cambiaron `x.py` y `y.py` después de la última corrida. No se sabe si sigue igual.");
  assert.match(say({ why: "several_new", candidates: [its("a"), its("b")] }), /trajo 2 pruebas nuevas/);
  assert.match(say({ why: "several_new", candidates: [its("a")] }), /una prueba nueva\. ¿Es la suya\?/);
  assert.equal(shortWhy(change(1, { why: "fails" }), null, now), "1 corrida en rojo");
  assert.equal(titleOf("Cancelar dos veces:\n- cobra una"), "Cancelar dos veces:");
});

test("una prueba se busca por cualquiera de sus palabras", () => {
  const v = view(suite([state("cancelarTardeCobraUnaNoche", "f"), state("test_número_dos", "p")]));
  const found = (text: string) => search(v, text).map((k) => k.test.name);
  assert.deepEqual(found("noche tarde"), ["cancelarTardeCobraUnaNoche"]);
  assert.deepEqual(found("NUMERO"), ["test_número_dos"]);
  assert.equal(found("").length, 2);
  assert.deepEqual(found("nada"), []);
});
