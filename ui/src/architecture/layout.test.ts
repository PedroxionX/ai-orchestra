import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchitecturePart } from "../types/ArchitecturePart.ts";
import { arrange, grid, place, routes } from "./layout.ts";

const layer = (name: string) => ({ name, description: "" });
const part = (id: string, of: string): ArchitecturePart => ({ id, name: id, layer: of, technology: "", kind: "own", source: null, icon: null, badge: null, color: "gris" });
const flow = (pair: string) => ({ from: pair.split(">")[0] ?? "", to: pair.split(">")[1] ?? "", text: "" });

const draw = (l: typeof layers, p: ArchitecturePart[], f: typeof flows, width: number) => arrange(l, p, place(l, p, f, grid(width).columns), width);
const layers = ["uso", "pantalla", "servicios", "datos", "fuera"].map(layer);
const parts = [part("rec", "uso"), part("hue", "uso"), part("web", "pantalla"), part("api", "servicios"), part("tar", "servicios"), part("eve", "servicios"), part("cob", "servicios"), part("pg", "datos"), part("pgc", "datos"), part("pas", "fuera")];
const flows = ["rec>web", "hue>web", "web>api", "api>tar", "api>eve", "api>pg", "eve>cob", "cob>pgc", "cob>pas"].map(flow);

test("everything has its place, inside its layer and apart from the rest", () => {
  for (const width of [560, 890, 1400]) {
    const d = draw(layers, parts, flows, width);
    assert.equal(d.boxes.size, parts.length);
    for (const p of parts) {
      const b = d.boxes.get(p.id);
      const band = d.bands.find((x) => x.layer.name === p.layer);
      assert.ok(b && band && b.x >= 0 && b.x + b.w <= width && b.y > band.y && b.y + b.h < band.y + band.h, `${p.id} at ${width}`);
    }
    const list = [...d.boxes.values()];
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `overlap at ${width}`)));
  }
});

test("what talks goes together, whatever the order it was written in", () => {
  for (const list of [parts, [...parts].reverse()]) {
    const c = place(layers, list, flows, 3);
    const column = (id: string) => c.get(id)?.column ?? -9;
    assert.equal(column("web"), column("api"));
    assert.ok(Math.abs(column("api") - column("tar")) <= 1 && Math.abs(column("api") - column("eve")) <= 1);
    assert.equal(c.get("api")?.row, 0, "the one above leads to it");
  }
});

test("a line does not go behind a part when there is another way", () => {
  const some = [part("web", "pantalla"), part("api", "servicios"), part("tar", "servicios"), part("pg", "datos"), part("cob", "fuera")];
  const c = place(layers.slice(1), some, ["web>api", "api>tar", "api>pg", "api>cob"].map(flow), 3);
  const column = (id: string) => c.get(id)?.column ?? -9;
  assert.equal(column("api"), column("cob"));
  assert.notEqual(column("pg"), column("api"));
});

test("a layer grows with its text and pushes the ones below", () => {
  const cells = place(layers, parts, flows, 3);
  const d = arrange(layers, parts, cells, 890, [180]);
  assert.equal(d.bands[0]?.h, 180);
  assert.ok((d.bands[1]?.y ?? 0) > 180);
});

test("one part, one column and no lines are fine too", () => {
  const d = draw([layer("a")], [part("x", "a")], [], 200);
  assert.ok((d.boxes.get("x")?.w ?? 0) > 0);
  assert.deepEqual(routes([], d.boxes), []);
});

test("lines start and end at the edge of their parts and do not share the same point", () => {
  const d = draw(layers, parts, flows, 890);
  const list = routes([...flows, flow("web>rec")], d.boxes);
  assert.equal(list.length, flows.length + 1);
  for (const r of list) {
    const b = d.boxes.get(r.flow.to);
    assert.ok(b);
    const [x, y] = r.end;
    assert.ok(x === b.x || x === b.x + b.w || y === b.y || y === b.y + b.h);
    assert.ok(!r.d.includes("NaN"));
  }
  assert.equal(new Set(list.map((r) => String(r.end))).size, list.length);
});

test("forty parts are arranged in no time", () => {
  const many = Array.from({ length: 40 }, (_, i) => part(`p${i}`, ["uso", "pantalla", "servicios", "datos"][i % 4] ?? "uso"));
  const lines = Array.from({ length: 120 }, (_, i) => flow(`p${i % 40}>p${(i * 7 + 3) % 40}`)).filter((f) => f.from !== f.to);
  const start = performance.now();
  draw(layers.slice(0, 4), many, lines, 890);
  assert.ok(performance.now() - start < 1500, `${performance.now() - start} ms`);
});
