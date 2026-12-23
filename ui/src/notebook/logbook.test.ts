import assert from "node:assert/strict";
import { test } from "node:test";
import type { LogRow } from "../types/LogRow.ts";
import { added, around, copiesOf, dayOf, matches, plain } from "./logbook.ts";

const row = (cells: LogRow["cells"], prompts: LogRow["prompts"] = []): LogRow => ({ raw: "", cells, prompts });
const used = (file: string) => ({ file, origin: "project" as const, saved_at: 0 });

test("a row is found by any of its words, without accents or marks", () => {
  const r = row({ number: "4", asked: "Escoger la [versión](a.md)", done: "Quedó `init`", commit: "`27fd69d`" });
  for (const q of ["version", "QUEDO init", "27fd", "init escoger", ""]) assert.ok(matches(r, q), q);
  assert.ok(!matches(r, "a.md"));
  assert.equal(plain("Usa **bien** `x` y [esto](b.md)"), "Usa bien x y esto");
});

test("what was searched is marked where it is, near the start", () => {
  assert.deepEqual(around("Recepción escogió", "recepcion"), ["", "Recepción", " escogió"]);
  assert.deepEqual(around("Nada", "x"), ["Nada", "", ""]);
  assert.deepEqual(around("Un instalador nuevo", "linux instalador"), ["Un ", "instalador", " nuevo"]);
  const [before, found] = around(`${"a ".repeat(60)}aquí`, "aqui");
  assert.ok(before.startsWith("…") && before.length < 60 && found === "aquí");
});

test("days are said as people do", () => {
  const now = new Date(2026, 11, 22, 23, 59);
  assert.equal(dayOf("2026-12-22", now), "Hoy");
  assert.equal(dayOf("2026-12-21", now), "Ayer");
  assert.equal(dayOf("2026-12-18", now), "18 de diciembre");
  assert.equal(dayOf("2025-01-02", now), "2 de enero de 2025");
  assert.equal(dayOf("La semana pasada", now), "La semana pasada");
  assert.equal(dayOf("", now), "Sin fecha");
});

test("a row finds the exact texts of its prompt", () => {
  const all = ["2026-12-22-1403-x", "2026-12-22-1403-x-2", "2026-12-20-0900-x", "2026-12-22-1500-x-largo"].map(used);
  const of = (date: string) => copiesOf(row({ date }, [{ origin: "project", name: "x" }]), all).map((u) => u.file);
  assert.deepEqual(of("2026-12-22"), ["2026-12-22-1403-x", "2026-12-22-1403-x-2"]);
  assert.deepEqual(of("2026-12-01"), ["2026-12-22-1403-x", "2026-12-22-1403-x-2", "2026-12-20-0900-x"]);
  assert.deepEqual(copiesOf(row({}, [{ origin: "personal", name: "x" }]), all), []);
});

test("what changes in a row is told apart", () => {
  const parts = added("| a | Bien. |", "| a | Bien. Prompt: x. |");
  assert.equal(parts.join(""), "| a | Bien. Prompt: x. |");
  assert.equal(parts[1].trim(), "Prompt: x.");
  assert.deepEqual(added("| a |", "| a |"), ["| a |", "", ""]);
});
