import assert from "node:assert/strict";
import { test } from "node:test";
import type { NetworkView } from "../types/NetworkView.ts";
import { Desk } from "./desk.ts";
import { sample } from "./sample.ts";

type Core = ConstructorParameters<typeof Desk>[0];
/** What was asked of the core, and what the person read. */
async function made(change: (v: NetworkView) => void = () => {}, more: Record<string, unknown> = {}) {
  const [asked, said, ran]: [string[], string[], string[]] = [[], [], []];
  const view = sample();
  change(view);
  const core = new Proxy({} as Core, { get: (_, name: string) => async (...args: unknown[]) => {
    if (name === "network") return structuredClone(view);
    asked.push([name, ...args.filter((x) => typeof x !== "function")].map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
    const own = more[name];
    return typeof own === "function" ? own(...args) : own;
  } });
  const desk = new Desk(core, (t) => said.push(t), false);
  desk.runs = { start: (a) => ran.push(`start ${a.asked.machines}`), open: (m) => ran.push(`open ${m}`) };
  await desk.reload();
  asked.length = 0;
  return { desk, asked, said, ran, view };
}
const script = (...machines: string[]) => ({ script: "scripts/estado.sh", order: "", machines });
const review = { seal: "x", machines: [], script: null };

test("going from one view to the other leaves everything as it was", async () => {
  const { desk } = await made(undefined, { saveCanvas: undefined });
  desk.goTo("2025-03-08");
  desk.select("frambuesa");
  desk.show("net");
  desk.turnTo("lanes");
  assert.deepEqual([desk.look, desk.sel, desk.tab, desk.at], ["lanes", "frambuesa", "net", "2025-03-08"]);
});

test("nothing runs before the person sees it and accepts it", async () => {
  const { desk, asked, ran } = await made(undefined, { reviewRemote: review });
  await desk.review(script("frambuesa", "tecolote"));
  assert.ok(desk.ask);
  assert.deepEqual(ran, []);
  desk.noAsk();
  await desk.accept();
  assert.deepEqual(ran, []);
  await desk.review(script("frambuesa"));
  await desk.accept();
  assert.deepEqual(ran, ["start frambuesa"]);
  assert.equal(asked.filter((a) => a.startsWith("reviewRemote")).length, 2);
});

test("without a permit it asks for it, with only that marked, and then goes on", async () => {
  const { desk, asked, ran, view } = await made(undefined, { reviewRemote: review });
  await desk.review(script("gorrion"));
  assert.deepEqual([desk.ask, desk.perm?.machine, [...desk.perm!.allow]], [null, "gorrion", ["scripts"]]);
  view.known.permits.find((p) => p.machine === "gorrion")!.level = 2;
  view.known.permits.find((p) => p.machine === "gorrion")!.allows = ["scripts"];
  await desk.permit();
  assert.deepEqual(asked.map((a) => a.split(" ")[0]), ["permitMachine", "reviewRemote"]);
  assert.ok(desk.ask);
  assert.deepEqual(ran, []);
});

test("a machine where nobody gets in is said, and nothing is asked", async () => {
  const { desk, asked, said } = await made();
  await desk.review(script("router"));
  desk.terminal("router");
  assert.deepEqual(asked, []);
  assert.equal(said[0], "router: ahí no se entra por SSH.");
});

test("going up asks first, and going down happens at once", async () => {
  const { desk, asked } = await made();
  await desk.level("gorrion", 2);
  assert.deepEqual(asked, []);
  assert.equal(desk.perm?.to, 2);
  await desk.level("tecolote", 1);
  assert.deepEqual(asked, ["permitMachine tecolote 1 []"]);
  assert.equal(desk.perm, null);
});

test("only the ones that were allowed are checked, and not the one that moved", async () => {
  const { desk, asked } = await made((v) => { v.moved = { tecolote: "192.168.40.61" }; });
  await desk.check();
  assert.deepEqual(asked.sort(), ["checkMachine albatros", "checkMachine colibri", "checkMachine frambuesa", "checkMachine gorrion", "checkMachine router"]);
  assert.equal(desk.checking.size, 0);
});

test("what the person is writing isn't lost by looking at another thing", async () => {
  const { desk, said } = await made(undefined, { tryNetworkChange: (c: unknown) => ({ network: sample().network, lines: [], problem: "", c }) });
  desk.begin("tecolote");
  desk.startWith("git");
  desk.select("frambuesa");
  assert.equal(desk.draft?.machine, "tecolote");
  assert.equal(said.at(-1), "Primero guarda o cancela el cambio.");
  assert.equal(desk.back(), false);
  desk.cancel();
  assert.equal(desk.draft, null);
});

test("restarting isn't sent twice, and a lost connection isn't told as a success", async () => {
  const lost = { end: "cut", inside: true, ran: false, seconds: 3, said: "", why: "Se perdió" };
  const { desk, asked, view } = await made(undefined, { reviewRestart: { seal: "s", command: "", port: 3000 }, restartService: lost });
  await desk.restart("frambuesa", "git");
  await Promise.all([desk.run(), desk.run()]);
  assert.equal(asked.filter((a) => a.startsWith("restartService")).length, 1);
  assert.equal(desk.act?.how?.end, "cut");
  assert.equal(desk.answersAfterAll, false);
  Object.assign(view.known.readings.find((r) => r.machine === "frambuesa")!, { at: desk.act!.at + 5, services: { git: true } });
  await desk.reload();
  assert.equal(desk.answersAfterAll, true);
});

test("what an agent proposes only opens the question", async () => {
  const { desk, ran, asked } = await made(undefined, { reviewRemote: review });
  const w = { id: "1", at: 0, by: "Claude Code", why: "", script: "scripts/estado.sh", machines: ["frambuesa"], restart: null };
  await desk.see(w);
  assert.equal(desk.ask?.wanted?.id, "1");
  assert.deepEqual(ran, []);
  await desk.refuse(w);
  assert.equal(desk.ask, null);
  assert.deepEqual([ran, asked.at(-1)], [[], "refuseWanted 1"]);
});
