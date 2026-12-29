import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, inPlainSight, isHalfWritten, keptOf, mayForce, newsOf, outcomeOf, type Run, sayOf, signalOf } from "./run.ts";

const run = (more: Partial<Run> = {}): Run => ({ state: "on", startedAt: 0, endedAt: null, wroteAt: 0, tail: "", asks: false, stopAt: null, stays: false, code: 0, signal: null, kept: null, ...more });
const text = (more: Partial<Run>, now = 1000) => sayOf(run(more), now).text;

test("one that stays open isn't one that is running", () => {
  assert.equal(text({ state: "starting" }), "Preparándolo");
  assert.equal(text({}), "Corriendo");
  assert.equal(text({ stays: true }), "Abierto");
});

test("a password is sure, and another question only seems so", () => {
  assert.equal(text({ asks: true, stays: true }), "Pide tu contraseña");
  const half = { tail: "Borrar todo? (s/n) " };
  assert.equal(text(half, 7999), "Corriendo");
  assert.equal(text(half, 8000), "Parece que espera respuesta");
  assert.equal(text({ ...half, stays: true }, 9000), "Abierto");
  assert.equal(text({ tail: "una línea entera\r\n" }, 9000), "Corriendo");
});

test("a line is half written without its colors", () => {
  assert.ok(isHalfWritten("uno\r\n\x1b[1m¿Seguro?\x1b[0m "));
  assert.ok(!isHalfWritten("uno\r\n\x1b[0m\x1b]0;título\x07"));
  assert.ok(!isHalfWritten(""));
  assert.ok(!isHalfWritten("50%\r"), "a bar that goes back to the start");
});

test("it says how it ended", () => {
  const ended = { state: "ended" as const, endedAt: 900 };
  assert.equal(text(ended), "Terminó bien");
  assert.deepEqual(sayOf(run({ ...ended, code: 2 }), 0), { tone: "bad", text: "Falló", more: "con el código 2" });
  assert.equal(sayOf(run({ ...ended, code: 1, signal: "Killed" }), 0).more, "algo lo terminó: Killed");
  assert.equal(text({ ...ended, code: 1, signal: "Interrupt", stopAt: 800 }), "Lo detuviste");
  assert.equal(text({ ...ended, code: 130 }), "Lo detuviste");
});

test("it can be forced only after it had time to stop", () => {
  assert.equal(text({ stopAt: 1000 }, 5999), "Deteniéndolo");
  assert.ok(!mayForce(run({ stopAt: 1000 }), 5999));
  assert.ok(mayForce(run({ stopAt: 1000 }), 6000));
  assert.equal(text({ stopAt: 1000 }, 6000), "No se detiene");
});

test("the time stops with it", () => {
  assert.equal(clock(run(), 7400), "0:07");
  assert.equal(clock(run({ endedAt: 62000 }), 999999), "1:02");
  assert.equal(clock(run(), 3727000), "1:02:07");
});

test("nothing hides in what is read", () => {
  assert.equal(inPlainSight("echo\tñandú 👍"), "echo\tñandú 👍");
  assert.equal(inPlainSight("a\u202eb\u200bc\x1b[8m"), "a⟨202E⟩b⟨200B⟩c⟨001B⟩[8m");
});

test("what is told of one that nobody looks at", () => {
  const news = (more: Partial<Run>, now = 1000) => newsOf("x.sh", run(more), now);
  assert.equal(news({}), null);
  assert.equal(news({ state: "ended", stopAt: 1 }), null, "they stopped it");
  assert.equal(news({ state: "ended" }), "«x.sh» terminó bien.");
  assert.equal(news({ state: "ended", code: 3 }), "«x.sh» falló con el código 3.");
  assert.equal(news({ state: "ended", code: 1, signal: "Killed" }), "«x.sh» falló: algo lo terminó: Killed.");
  assert.equal(news({ asks: true }), "«x.sh»: pide tu contraseña.");
  assert.equal(news({ tail: "¿Seguro? " }, 9000), "«x.sh»: parece que espera respuesta.");
});

test("a project says first what needs the person", () => {
  const good = { run: run({ state: "ended" }), unseen: true };
  const bad = { run: run({ state: "ended", code: 1 }), unseen: true };
  const on = { run: run(), unseen: false };
  const open = { run: run({ stays: true }), unseen: false };
  const say = (...all: { run: Run; unseen: boolean }[]) => signalOf(all, 1000)?.text ?? null;
  assert.equal(say(good, bad, on, { run: run({ asks: true }), unseen: true }), "1 te espera");
  assert.equal(say(good, bad, on), "1 falló");
  assert.equal(say(good, on, open), "2 corriendo");
  assert.equal(say(good, open), "1 abierto");
  assert.equal(say(good, good), "2 terminaron");
  assert.equal(say({ ...bad, unseen: false }, { ...good, unseen: false }), null, "they were seen");
  assert.equal(say({ run: run({ state: "ended", stopAt: 1 }), unseen: true }), null);
});

test("an agent is told how it went", () => {
  assert.deepEqual(outcomeOf(run()), { state: "running" });
  assert.deepEqual(outcomeOf(run({ state: "ended" })), { state: "good" });
  assert.deepEqual(outcomeOf(run({ state: "ended", stopAt: 1, signal: "Interrupt", code: 1 })), { state: "stopped" });
  assert.deepEqual(outcomeOf(run({ state: "ended", code: 2 })), { state: "failed", code: 2, signal: null });
});

test("how the script ended isn't how its tests came out", () => {
  const says = (kept: Run["kept"]) => keptOf(run({ state: "ended", kept }));
  assert.equal(says(null), null);
  assert.deepEqual(says("reading"), { text: "Leyendo cómo salieron las pruebas…", there: false });
  assert.deepEqual(says({ runs: 1, error: null }), { text: "Ya está en Pruebas.", there: true });
  assert.equal(says({ runs: 2, error: null })?.text, "Ya están en Pruebas: 2 corridas.");
  assert.match(says({ runs: 0, error: null })!.text, /^No dejó un reporte/);
  assert.deepEqual(says({ runs: 0, error: "Sin espacio." }), { text: "No pude guardar cómo salieron. Sin espacio.", there: false });
});
