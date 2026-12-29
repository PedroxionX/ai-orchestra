import assert from "node:assert/strict";
import { test } from "node:test";
import type { OpenedProject } from "@/types/OpenedProject";
import { type Entry, entryOf, GONE, placed, told, troubleOf, unread, wordsOf } from "./entries.ts";

const NONE = { proposals: 0, mockups: 0, work: 0, issues: 0, errors: false, network: false };
const project = (root: string, version = 1, pending = NONE) => ({ view: { root, name: root.split("/").at(-1) }, version, pending }) as unknown as OpenedProject;
const names = (all: readonly Entry[]) => all.map((e) => `${e.root}${e.project ? ` ${e.project.version}` : ""}`);

test("one that is read takes its own place", () => {
  const all = ["/a", "/b", "/c"].map(unread);
  assert.deepEqual(names(placed(all, project("/b"))), ["/a", "/b 1", "/c"]);
  assert.deepEqual(names(placed(all, project("/d"))), ["/a", "/b", "/c", "/d 1"], "a new one goes last");
  assert.deepEqual(names(placed([entryOf(project("/a", 5))], project("/a", 3))), ["/a 5"], "an older answer arrives late");
});

test("a folder that is found in another place keeps its row, and is never twice", () => {
  const all = ["/a", "/b", "/c"].map(unread);
  assert.deepEqual(names(placed(all, project("/x/b"), "/b")), ["/a", "/x/b 1", "/c"]);
  assert.deepEqual(names(placed(all, project("/c"), "/b")), ["/a", "/c 1"], "it was the one below");
});

test("what is told only changes its own row", () => {
  const all = [entryOf(project("/a")), entryOf(project("/b"))];
  const pending = { proposals: 1, mockups: 0, work: 0, issues: 0, errors: false, network: false };
  const next = told(all, { root: "/b", pending, gone: false });
  assert.equal(next[0], all[0]);
  assert.deepEqual(next[1]?.pending, pending);
  assert.equal(told(next, { root: "/b", pending: { ...pending }, gone: false }), next, "nothing new");
  assert.equal(told(all, { root: "/z", pending, gone: false }), all);
  const gone = told(all, { root: "/a", pending: NONE, gone: true });
  assert.equal(gone[0]?.trouble, GONE);
  assert.equal(told(gone, { root: "/a", pending: NONE, gone: false })[0]?.trouble, null, "it is back");
});

test("a row says it with words", () => {
  const say = (e: Entry) => wordsOf(e).map((w) => `${w.kind}: ${w.text}`);
  const a = entryOf(project("/a"));
  assert.deepEqual(say(a), []);
  assert.deepEqual(say(unread("/a")), ["reading: Leyendo"]);
  assert.deepEqual(say({ ...a, trouble: GONE }), ["gone: No se encuentra"]);
  assert.deepEqual(say({ ...unread("/a"), trouble: "AI Orchestra no responde." }), ["gone: No se pudo abrir"]);
  assert.deepEqual(say({ ...a, pending: { proposals: 1, mockups: 0, work: 0, issues: 2, errors: true, network: false } }), ["proposals: 1 propuesta", "errors: 2 problemas"]);
  assert.deepEqual(say({ ...a, pending: { proposals: 2, mockups: 0, work: 0, issues: 1, errors: false, network: false } }), ["proposals: 2 propuestas", "issues: 1 problema"]);
  assert.deepEqual(say({ ...a, pending: { proposals: 1, mockups: 0, work: 0, issues: 0, errors: false, network: false }, sync: { kind: "sync", text: "2 por traer" } }), ["proposals: 1 propuesta", "sync: 2 por traer"]);
  const run = { kind: "running", count: 1, text: "1 corriendo" } as const;
  assert.deepEqual(say({ ...a, run, pending: { proposals: 0, mockups: 0, work: 0, issues: 1, errors: false, network: false } }), ["running: 1 corriendo", "issues: 1 problema"]);
  assert.deepEqual(say({ ...a, run, trouble: GONE }), ["gone: No se encuentra", "running: 1 corriendo"], "it goes on without its folder");
  const drawn = { ...a, pending: { proposals: 0, mockups: 2, work: 3, issues: 0, errors: false, network: false } };
  assert.deepEqual([say(drawn), wordsOf(drawn, ["mockups", "work"])], [["mockups: 2 mockups", "work: 3 tarjetas"], []], "with the section turned off, they are not said");
  assert.equal(unread("C:\\casa\\sitio\\").name, "sitio");
  assert.equal(troubleOf("No encuentro la carpeta «/a»."), GONE);
  assert.equal(troubleOf("AI Orchestra no responde."), "AI Orchestra no responde.");
});
