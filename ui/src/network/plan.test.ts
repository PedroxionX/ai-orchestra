import assert from "node:assert/strict";
import { test } from "node:test";
import { Net } from "./facts.ts";
import { drawn, linksOf, placesOf, roomOf } from "./plan.ts";
import { sample } from "./sample.ts";

const room = (net: Net, more = {}) => roomOf({ net, width: 1200, height: 860, taken: 0, narrow: false, open: true, warned: false, focus: null, pan: null, ...more });

test("no machine is over another, whatever the window is", () => {
  const net = new Net(sample());
  for (const [width, height, narrow] of [[1200, 860, false], [1440, 900, false], [900, 600, true], [660, 560, true]] as const) {
    const { pos, tw, th } = room(net, { width, height, narrow });
    const all = Object.values(pos);
    assert.equal(all.length, 8);
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= tw || Math.abs(a.y - b.y) >= th, `${width}: ${JSON.stringify([a, b])}`)));
  }
});

test("a machine keeps its place when another arrives", () => {
  const { machines } = sample().network;
  const before = placesOf(machines, "colibri", 3);
  const after = placesOf([...machines, { ...machines[1]!, id: "nuevo" }], "colibri", 3);
  for (const [id, at] of before) assert.equal(after.get(id), at);
  assert.equal(new Set(machines.filter((m) => m.place === "home").map((m) => before.get(m.id))).size, 6);
});

test("the lines say who uses what, and what doesn't answer", () => {
  const view = sample();
  const git = () => linksOf(new Net(view), "uses").find((l) => l.text === "Git")!;
  assert.deepEqual([git().a, git().b, git().is], ["colibri", "frambuesa", ""]);
  view.known.readings.find((r) => r.machine === "frambuesa")!.ok = false;
  assert.equal(git().is, "bad");
  assert.ok(linksOf(new Net(view), "cables").every((l) => l.a === "router" || l.b === "router"));
});

test("no label hides another", () => {
  const net = new Net(sample());
  for (const taken of [0, 312]) {
    const { labels } = drawn(linksOf(net, "uses"), room(net, { taken }), null);
    labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= 50 || Math.abs(a.y - b.y) >= 20, `${a.text} ${b.text}`)));
  }
});
