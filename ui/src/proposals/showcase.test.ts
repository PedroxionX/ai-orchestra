import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mockup } from "@/types/Mockup";
import { lit, wordsOf } from "../lib/words.ts";
import { endingOf, foundBy, heard, lacks, matches, projectsOf, type Said } from "./showcase.ts";

const mockup = (more: Partial<Mockup>): Mockup => ({
  id: "menu", title: "El menú para construir", about: "Tres maneras de escoger piso.", options: ["A. El estante", "C. Por capas"], author: "", created_at: 0, state: "pending", approved: null, why: "", versions: [], prompt: "",
  project: "casa", file: "docs/mockups/menu/index.html", page: "docs/mockups/menu/index.html", problem: null, run: null, ...more,
});

test("finds without accents, in any order and in everything it says", () => {
  const m = mockup({});
  for (const query of ["", "MENU", "construir menú", "capas", "piso", "casa", "docs/mock", "menu capas"]) assert.ok(matches(m, query), query);
  assert.ok(!matches(m, "menu azotea"));
});

test("says what it was found by when the name doesn't show it", () => {
  const m = mockup({});
  assert.equal(foundBy(m, "menu"), null);
  assert.equal(foundBy(m, "menu cápas"), "Opción: C. Por capas");
  assert.equal(foundBy(m, "piso"), "Tres maneras de escoger piso.");
  assert.equal(foundBy(m, "docs"), "Archivo: docs/mockups/menu/index.html");
  assert.equal(foundBy(m, "casa"), null);
});

test("finds by what a person said about it", () => {
  const point = null;
  const m = mockup({ why: "Muy cargado", versions: [{ id: "x", number: 1, created_at: 0, page: null, problem: null, notes: [{ text: "Botones más grandes", point, did: null }] }] });
  assert.equal(foundBy(m, "botones"), "Comentario: Botones más grandes");
  assert.equal(foundBy(m, "cargado"), "La descartaste: Muy cargado");
  assert.ok(matches(m, "grandes menu"));
});

test("what was pointed at is only numbers and short texts", () => {
  assert.deepEqual(heard({ mockup: "that", x: 140, y: -3, on: "a".repeat(90), path: "main > b" }), { mockup: "that", point: { x: 100, y: 0, on: "a".repeat(60), path: "main > b" } });
  assert.equal(heard({ mockup: "that", x: "1", y: 2 }), null);
  assert.deepEqual(heard({ mockup: "places", at: [[1, 2], null, ["a", 2], [Number.NaN, 1]] }), { mockup: "places", at: [[1, 2], null, null, null] });
  assert.equal(heard({ mockup: "places", at: "all" }), null);
});

test("marks what was searched for, with its accents", () => {
  assert.deepEqual(lit("El menú, menú", wordsOf("MENU")), [["El ", false], ["menú", true], [", ", false], ["menú", true]]);
  assert.deepEqual(lit("cafe\u0301s", wordsOf("fes")), [["ca", false], ["fe\u0301s", true]]);
  assert.deepEqual(lit("hola", []), [["hola", false]]);
  assert.deepEqual(lit("", ["a"]), []);
});

test("orders the projects as a person would", () => {
  assert.deepEqual(projectsOf(["zeta", "Árbol", "beta", "zeta"].map((project) => mockup({ project }))), ["Árbol", "beta", "zeta"]);
});

test("names a kind of file by its ending", () => {
  assert.deepEqual(["a/b.fig", "a.b/LEEME", "x/.env", "y.tar.gz"].map(endingOf), [".fig", "LEEME", ".env", ".gz"]);
});

test("only hears what it knows, and never too much of it", () => {
  for (const data of [null, 3, "ready", {}, { mockup: "accept" }, { mockup: "missing", from: 4 }, []]) assert.equal(heard(data), null);
  assert.deepEqual(heard({ mockup: "ready", more: 1 }), { mockup: "ready" });
  assert.deepEqual(heard({ mockup: "empty", why: { a: 1 } }), { mockup: "empty", why: "" });
  assert.equal((heard({ mockup: "missing", from: "x".repeat(9999) }) as { from: string }).from.length, 200);
});

test("says what it lacks in one line", () => {
  const web = "http://127.0.0.1:8080/mockup/pase/";
  const say = (...said: Said[]) => lacks(said, web);
  const blocked = (what: string, from: string): Said => ({ mockup: "blocked", what, from });
  assert.equal(say({ mockup: "ready" }), null);
  assert.equal(say(blocked("style-src-elem", "https://fonts.googleapis.com/css2"), blocked("font-src", "https://x.example/a.woff2"), { mockup: "missing", font: "Inter" }), "Pide letras de internet, y aquí no se conecta. Puede verse distinto.");
  assert.equal(say(blocked("script-src-elem", "https://cdn.example/a.js"), blocked("img-src", "https://x.example/a.png")), "Pide programas e imágenes de internet, y aquí no se conecta. Puede verse distinto.");
  assert.equal(say(blocked("connect-src", "wss")), "Pide datos de internet, y aquí no se conecta. Puede verse distinto.");
  // From the root there is nothing: it is one of its files that is missing.
  assert.equal(say(blocked("img-src", "http://127.0.0.1:8080/logo.svg")), "No encontró /logo.svg. Puede verse distinto.");
  assert.equal(say(...["a", "b", "c", "d"].map((from): Said => ({ mockup: "missing", from }))), "No encontró a, b y otros 2. Puede verse distinto.");
  assert.equal(say({ mockup: "missing", font: '"Jersey 25"' }), "No encontró la letra Jersey 25. Puede verse distinto.");
  // A link says where it was going, and only the last one.
  assert.equal(say(blocked("link", "/a"), blocked("link", "https://x.example")), "El enlace a https://x.example no se abre aquí: solo lo que entregó el agente.");
  assert.equal(say(blocked("img-src", "https://x.example/a.png"), blocked("link", "/a")), "Pide imágenes de internet, y aquí no se conecta. Puede verse distinto. El enlace a /a no se abre aquí: solo lo que entregó el agente.");
  assert.equal(say(blocked("form-action", "http://127.0.0.1:8080/mockup/pase/x?")), null);
  // What it can use of its own says nothing.
  assert.equal(say(blocked("connect-src", "blob"), blocked("script-src", "eval")), null);
});
