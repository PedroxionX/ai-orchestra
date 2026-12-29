import assert from "node:assert/strict";
import { test } from "node:test";
import { folderOf, Net, readLines, type Said } from "./facts.ts";
import { NOW, sample } from "./sample.ts";

const words = (all: Said[]) => all.map((s) => s.map((x) => (typeof x === "string" ? x : x.machine)).join(""));

test("it says how the network was in a date, and what changed", () => {
  const view = sample();
  const then = new Net(view, "2025-03-08");
  assert.deepEqual(then.doing("frambuesa").map((s) => s.service), ["dns"]);
  assert.deepEqual(new Net(view).doing("frambuesa").map((s) => s.service), ["git"]);
  assert.equal(then.exists(then.machine("albatros")!), false);
  assert.deepEqual(words(then.changes("2026-11-14")), ["frambuesa deja DNS y empieza con Git", "router empieza con DNS"]);
  assert.equal(then.stretches().length, 4);
});

test("in a past date nothing that was checked is shown", () => {
  const then = new Net(sample(), "2025-03-08");
  assert.equal(then.reading("frambuesa"), undefined);
  assert.deepEqual([then.strangers, then.world], [[], []]);
  assert.equal(then.sign(then.machine("gorrion")!).text, "Anotado");
});

test("each machine says one thing about how it is, and the worst first", () => {
  const view = sample();
  const said = (id: string) => { const net = new Net(view); return net.sign(net.machine(id)!, new Set(), NOW).text; };
  assert.equal(said("colibri"), "Esta computadora");
  assert.equal(said("cenzontle"), "Solo anotado");
  assert.equal(said("frambuesa"), "Disco al 94 %");
  view.known.readings.find((r) => r.machine === "frambuesa")!.services = { git: false };
  assert.equal(said("frambuesa"), "Git no responde");
  view.moved = { frambuesa: "192.168.40.61" };
  assert.equal(said("frambuesa"), "Contestó en .61");
  view.known.readings.find((r) => r.machine === "tecolote")!.ok = false;
  assert.match(said("tecolote"), /^No responde/);
});

test("the map has 256 addresses, and offers one that nobody has", () => {
  const net = new Net(sample());
  const [base] = net.blocks as [string];
  const map = net.map(base);
  const of = (is: string) => map.flatMap((c, i) => (c.is === is ? [i] : []));
  assert.equal(map.length, 256);
  assert.deepEqual([of("used"), of("odd"), of("edge")], [[1, 10, 21, 22, 23, 24], [104, 117, 131], [0, 255]]);
  assert.equal(net.free(base), "192.168.40.11");
});

test("a network of another size has its own ends", () => {
  const view = sample();
  view.network.lan.range = "10.0.4.0/23";
  assert.deepEqual(new Net(view).blocks, ["10.0.4.", "10.0.5."]);
  assert.equal(new Net(view).map("10.0.4.")[255]!.is, "");
  view.network.lan.range = "10.0.0.0/8";
  assert.deepEqual(new Net(view).blocks, []);
});

test("a permit is for the address and the user that were seen", () => {
  const view = sample();
  const net = () => new Net(view);
  assert.equal(net().blocked(net().machine("frambuesa")!), "");
  assert.equal(net().blocked(net().machine("gorrion")!), "ask");
  assert.equal(net().blocked(net().machine("router")!), "Ahí no se entra por SSH");
  view.network.machines.find((m) => m.id === "frambuesa")!.address = "192.168.40.11";
  assert.equal(net().level(net().machine("frambuesa")!), 0);
  view.network.machines.find((m) => m.id === "tecolote")!.address = "192.168.40.11";
  assert.equal(net().blocked(net().machine("tecolote")!), "Otro equipo tiene su dirección");
});

test("a line written by hand is understood, and what isn't is said", () => {
  const read = (line: string) => { const [l] = readLines(line, sample()); return [l!.name, l!.kind, l!.service, l!.address]; };
  assert.deepEqual(read("raspi, Raspberry Pi 4, servidor de Git, 192.168.40.10"), ["raspi", "raspberry", "git", "192.168.40.10"]);
  assert.deepEqual(read("albatros, VPS, sitio web"), ["albatros", "vps", "web", null]);
  assert.deepEqual(read("cosa, algo raro"), ["cosa", null, null, null]);
});

test("the folder of a network is said before creating it", () => {
  assert.deepEqual(["Mi red", " Casa Jacaranda! ", "--", "niño.lan"].map(folderOf), ["mi-red", "casa-jacaranda", "", "niño.lan"]);
});
