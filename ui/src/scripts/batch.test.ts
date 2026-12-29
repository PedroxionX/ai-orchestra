import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf, batchOf, type Far, howOf, stateOf, worst } from "./batch.ts";
import type { Run } from "./run.ts";

const run = (more: Partial<Run>) => ({ state: "ended", code: 0, signal: null, stopAt: null, ...more }) as Run;
const far = (end: Far["end"], why: string | null = null): Far => ({ end, why });

test("each machine ends in its own way", () => {
  assert.equal(stateOf(run({ state: "on" }), null), "live");
  assert.equal(stateOf(run({}), far("ok")), "ok");
  assert.equal(stateOf(run({ code: 2 }), far("fail")), "bad");
  assert.equal(stateOf(run({ code: 255 }), far("fail", "No contestó")), "gone");
  assert.equal(stateOf(run({ code: 255 }), far("cut")), "gone");
  assert.equal(stateOf(run({ code: 130 }), far("fail")), "stop");
});

test("all of them are said in a few words, and what went wrong isn't hidden", () => {
  assert.equal(allOf(["ok"]), "Listo");
  assert.equal(allOf(["ok", "ok", "bad", "gone", "live"]), "1 corriendo, 2 listos, 2 fallaron");
  assert.equal(worst(["ok", "gone", "ok"]), "gone");
  assert.equal(worst(["ok", "bad", "live"]), "live");
  assert.equal(worst(["ok"]), "ok");
});

test("an order by itself is called as it was written, and a script by its file", () => {
  assert.equal(batchOf({ script: null, order: "df -h /var/log", machines: [] }, {}).title, "df -h /var/log");
  assert.equal(batchOf({ script: "scripts/estado.sh", order: "", machines: [] }, {}).title, "estado.sh");
});

test("an agent reads why it didn't get there", () => {
  assert.equal(howOf(run({ code: 255 }), far("fail", "No contestó.")), "No llegó a correr, o se perdió. No contestó.");
  assert.equal(howOf(run({ code: 1 }), far("fail")), "Falló, con el código 1.");
});
