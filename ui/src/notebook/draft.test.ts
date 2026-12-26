import assert from "node:assert/strict";
import { test } from "node:test";
import { until } from "../lib/timing.ts";
import type { SaveResult } from "../types/SaveResult.ts";
import { Draft } from "./draft.ts";

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function setup(approved = true) {
  const file = { title: "T", command: null as string | null, state: "active" as const, body: "uno", hash: "h0" };
  const log: string[] = [];
  const seen: string[] = [];
  const store = {
    read: async () => ({ ...file }),
    save: async (_o: string, _n: string, title: string, body: string, expected: string): Promise<SaveResult> => {
      await wait(5);
      if (expected !== file.hash) return "changed_outside";
      log.push(body);
      Object.assign(file, { title, body, hash: `h${log.length}` });
      return { saved: file.hash };
    },
  };
  const draft: Draft = new Draft("project", "x", { ...file }, approved, store, () => seen.push(draft.status), 5);
  return { file, log, seen, draft };
}

test("saves by itself, once, with the last version", async () => {
  const { draft, log, seen } = setup();
  draft.edit({ body: "dos" });
  draft.edit({ body: "tres" });
  await until("it saves", () => draft.status === "saved");
  // Enough for another one, if there was one.
  await wait(20);
  assert.deepEqual([log, seen], [["tres"], ["saving", "saved"]]);
  draft.edit({ body: "tres" });
  assert.equal(draft.status, "saved");
});

test("what is written while saving is saved too", async () => {
  const { draft, log } = setup();
  draft.edit({ body: "dos" });
  const done = draft.flush();
  draft.edit({ body: "tres" });
  assert.equal(await done, true);
  assert.deepEqual([log, draft.status], [["dos", "tres"], "saved"]);
});

test("a change from outside is never overwritten without asking", async () => {
  const { draft, file, log } = setup();
  Object.assign(file, { body: "de fuera", hash: "otra" });
  draft.edit({ body: "mío" });
  assert.equal(await draft.flush(), false);
  draft.edit({ body: "mío, más" });
  await wait(20);
  assert.deepEqual([draft.status, file.body, log.length], ["conflict", "de fuera", 0]);
  assert.equal(await draft.keepMine(), true);
  assert.equal(file.body, "mío, más");
});

test("a change from outside comes in when there is nothing pending", async () => {
  const { draft, file } = setup();
  assert.equal(await draft.reload(), false);
  Object.assign(file, { body: "de fuera", hash: "otra" });
  assert.equal(await draft.reload(), true);
  assert.equal(draft.body, "de fuera");
  Object.assign(file, { body: "otra vez", hash: "otra más" });
  draft.edit({ body: "mío" });
  assert.equal(await draft.reload(), false);
  assert.equal(draft.body, "mío");
});

test("nothing is written in a project before it is approved", async () => {
  const { draft, log } = setup(false);
  draft.edit({ body: "dos" });
  assert.equal(await draft.flush(), false);
  assert.deepEqual([draft.status, log.length], ["not_approved", 0]);
  assert.equal(await draft.approve(), true);
  assert.deepEqual(log, ["dos"]);
});
