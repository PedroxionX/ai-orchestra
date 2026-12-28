import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkEdit } from "../types/WorkEdit.ts";
import { Writing } from "./writing.ts";

interface Note { title: string; about: string; items: string[] }
/** A file that trims what it keeps, as the real one. */
function disk(start: Note) {
  const it = { file: start as Note | undefined, seen: start as Note | undefined, saves: 0, failures: [] as unknown[], hold: null as Promise<void> | null };
  const writing = new Writing<Note>({
    save: async (_, before, after): Promise<WorkEdit> => {
      it.saves++;
      await it.hold;
      if (!it.file) throw new Error("gone");
      const clash: string[] = [];
      const next = { ...it.file };
      for (const f of ["title", "about", "items"] as const) {
        if (JSON.stringify(before[f]) === JSON.stringify(after[f])) continue;
        if (JSON.stringify(before[f]) !== JSON.stringify(it.file[f])) clash.push(f);
        else Object.assign(next, { [f]: typeof after[f] === "string" ? after[f].trim() : after[f].filter(Boolean) });
      }
      if (clash.length) return { clash };
      it.file = next;
      return "saved";
    },
    read: async () => { it.seen = it.file; }, now: () => it.seen, changed: () => {}, failed: (e) => it.failures.push(e),
    ready: (f, v) => f !== "title" || String(v).trim() !== "", delay: 5,
  });
  return { it, writing, shown: () => writing.shown("a", it.seen!) };
}
const START: Note = { title: "Uno", about: "", items: [] };
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test("it is saved by itself, and what was typed doesn't change under the cursor", async () => {
  const { it, writing, shown } = disk(START);
  writing.write("a", { about: "Hola " });
  assert.equal(writing.pending(), true);
  await pause();
  assert.deepEqual([it.file!.about, shown().about, writing.pending(), it.saves], ["Hola", "Hola ", false, 1]);
  writing.write("a", { about: "Hola a todos" });
  await writing.close("a");
  assert.deepEqual([it.file!.about, shown().about, it.saves], ["Hola a todos", "Hola a todos", 2]);
});

test("what somebody else changed in another field stays, and so does what I write", async () => {
  const { it, writing, shown } = disk(START);
  writing.write("a", { title: "Dos" });
  it.file = { ...it.file!, about: "De otro" };
  await writing.flush();
  assert.deepEqual(it.file, { title: "Dos", about: "De otro", items: [] });
  assert.equal(shown().about, "De otro");
});

test("if it is the same field, it asks and nothing is lost", async () => {
  for (const mine of [true, false]) {
    const { it, writing, shown } = disk(START);
    writing.write("a", { title: "Mío", about: "Algo" });
    it.file = { ...it.file!, title: "Suyo" };
    await writing.flush("a");
    assert.deepEqual([writing.clash("a"), shown().title, it.file.title, writing.pending()], [["title"], "Mío", "Suyo", true]);
    await writing.solve("a", mine);
    assert.deepEqual([it.file.title, it.file.about, shown().title, writing.clash("a"), writing.pending()], [mine ? "Mío" : "Suyo", "Algo", mine ? "Mío" : "Suyo", null, false]);
  }
});

test("what is written while it is being saved is saved after", async () => {
  const { it, writing, shown } = disk(START);
  let free = () => {};
  it.hold = new Promise((r) => { free = r; });
  writing.write("a", { about: "Uno " });
  const saving = writing.flush("a");
  writing.write("a", { about: "Uno dos" });
  assert.equal(shown().about, "Uno dos");
  it.hold = null;
  free();
  await saving;
  await pause();
  assert.deepEqual([it.file!.about, shown().about, writing.pending(), writing.clash("a")], ["Uno dos", "Uno dos", false, null]);
});

test("coming back to how it was is not a change", async () => {
  const { it, writing } = disk(START);
  writing.write("a", { title: "Un" });
  writing.write("a", { title: "Uno" });
  await pause();
  assert.deepEqual([it.saves, writing.pending()], [0, false]);
});

test("without a title it waits, and closing brings back the one it had", async () => {
  const { it, writing, shown } = disk(START);
  writing.write("a", { title: " ", about: "Sí" });
  await pause();
  assert.deepEqual([it.file!.title, it.file!.about, shown().title], ["Uno", "Sí", " "]);
  await writing.close("a");
  assert.deepEqual([shown().title, writing.pending()], ["Uno", false]);
});

test("a blank line stays in sight while it is being written", async () => {
  const { it, writing, shown } = disk(START);
  writing.write("a", { items: ["uno", ""] });
  await pause();
  assert.deepEqual([it.file!.items, shown().items], [["uno"], ["uno", ""]]);
  it.file = { ...it.file!, items: ["uno", "de otro"] };
  it.seen = it.file;
  assert.deepEqual(shown().items, ["uno", "de otro"], "if somebody else changes it later, theirs is seen");
});

test("a card that is gone is said, and nothing is left waiting", async () => {
  const { it, writing } = disk(START);
  writing.write("a", { title: "Dos" });
  it.file = undefined;
  await pause();
  assert.deepEqual([it.failures.length, writing.pending()], [1, false]);
});
