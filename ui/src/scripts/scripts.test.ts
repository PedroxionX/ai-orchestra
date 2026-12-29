import assert from "node:assert/strict";
import { test } from "node:test";
import type { Script } from "../types/Script.ts";
import { EMPTY, groupsOf, linesOf, same, saysOf, shelves, titleOf, turned } from "./scripts.ts";

const script = (id: string, more: Partial<Script> = {}): Script => {
  const [file = "", name] = id.split("#");
  return { id, file, name: name ?? file.split("/").at(-1) ?? "", command: "", folder: "", adds: [], comment: null, runs: null, note: EMPTY, chosen: false, gone: false, review: "never", ...more };
};

test("the groups of the person go first, and the rest say where they come from", () => {
  const all = [
    script("Makefile#avisos"), script("run.sh"), script("a/b/x.sh", { note: { ...EMPTY, group: "Datos" } }), script("a/b/y.sh"),
    script("web/package.json#dev", { note: { ...EMPTY, group: "Cada día" } }), script("web/package.json#build"),
  ];
  assert.deepEqual(shelves(all).map((s) => [s.name, s.own, s.scripts.map((x) => x.name)]), [
    ["Cada día", true, ["dev"]], ["Datos", true, ["x.sh"]],
    ["Makefile", false, ["avisos"]], ["Carpeta del proyecto", false, ["run.sh"]], ["a/b/", false, ["y.sh"]], ["web/package.json", false, ["build"]],
  ]);
  assert.deepEqual(groupsOf(all), ["Cada día", "Datos"]);
});

test("a group called as a file isn't mixed with it", () => {
  const all = [script("Makefile#a"), script("run.sh", { note: { ...EMPTY, group: "Makefile" } })];
  assert.deepEqual(shelves(all).map((s) => s.own), [true, false]);
});

test("the words of the person go before the ones of the file, and nothing is guessed", () => {
  const s = script("run.sh", { comment: "\nAbre el taller.\nY más.", runs: "node ." });
  assert.deepEqual(saysOf({ ...s, note: { ...EMPTY, about: "Lo abro cada día.\nOtra cosa" } }), { text: "Lo abro cada día.", from: "person" });
  assert.deepEqual(saysOf(s), { text: "Abre el taller.", from: "file" });
  assert.deepEqual(saysOf({ ...s, comment: null }), { text: "node .", from: "order" });
  assert.equal(saysOf(script("run.sh")), null);
  assert.equal(titleOf(s), "run.sh");
  assert.equal(titleOf({ ...s, note: { ...EMPTY, title: "Abrir" } }), "Abrir");
});

test("each line keeps the number that it has in its file", () => {
  assert.deepEqual(linesOf([{ file: "a", line: 5, text: "x" }, { file: "a", line: 9, text: "y\n\nz\n" }]), [[5, "x"], [9, "y"], [10, ""], [11, "z"]]);
});

test("there is something to save only if it says something else", () => {
  const note = { title: "Abrir", group: "", about: "Uno", marks: ["careful", "tests"] as const };
  assert.ok(same({ ...note, marks: ["careful", "tests"] }, { ...note, title: " Abrir ", marks: ["tests", "careful"] }));
  assert.ok(!same({ ...note, marks: ["careful"] }, { ...note, marks: [] }));
  assert.deepEqual(turned(turned([], "tests"), "careful"), ["tests", "careful"]);
  assert.deepEqual(turned(["tests", "careful"], "tests"), ["careful"]);
});
