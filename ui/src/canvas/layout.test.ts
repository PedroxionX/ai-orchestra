import assert from "node:assert/strict";
import { test } from "node:test";
import { spent } from "../lib/timing.ts";
import type { ProjectView } from "../types/ProjectView.ts";
import { Project } from "../lib/project.ts";
import { edges, initialOpen, layout, type LayoutOptions, missingId, shift, slack, type Tile } from "./layout.ts";

function project(paths: string[], extra: Partial<ProjectView> = {}): Project {
  const folders = new Set([""]);
  for (const p of paths) for (let i = p.indexOf("/"); i > 0; i = p.indexOf("/", i + 1)) folders.add(p.slice(0, i));
  return new Project({
    name: "x", root: "/x", folders: [...folders], connections: [], issues: [], groups: [], class_cards: {}, kinds: {}, languages: {}, hidden_files: 0, network: false,
    files: paths.map((path) => ({
      path, kind: path.endsWith("CLAUDE.md") ? "contexto" : "codigo", reason: { level: "general", rule: "" },
      language: null, size: 1, modified: 1, points_to: null, ignored_by_git: false,
    })),
    ...extra,
  });
}
const options = (o: Partial<LayoutOptions> = {}): LayoutOptions => ({ open: new Set(), moved: {}, uml: true, outside: [], ...o });
const all = (p: Project) => new Set(p.folders.keys());
const overlap = (a: Tile, b: Tile) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("siblings never overlap and children stay inside their folder", () => {
  const card = (n: number) => [{ name: "A", kind: "class" as const, line: 1, fields: Array(n).fill("- a"), methods: Array(n).fill("+ b()"), omitted: 0 }];
  const paths = Array.from({ length: 300 }, (_, i) => `s${i % 7}/m${i % 3}/un-nombre-bastante-largo-${i}.ts`).concat("CLAUDE.md", "s1/CLAUDE.md");
  const p = project(paths, { class_cards: Object.fromEntries(paths.map((x, i) => [x, card(i % 5)])) });
  const tiles = layout(p, options({ open: all(p), outside: ["/a/CLAUDE.md"] }));
  const byId = new Map(tiles.map((t) => [t.id, t]));
  assert.equal(byId.size, tiles.length);
  for (const [i, a] of tiles.entries()) {
    const box = a.parent ? byId.get(a.parent) : undefined;
    if (box) assert.ok(a.x >= box.x && a.y >= box.y && a.x + a.w <= box.x + box.w && a.y + a.h <= box.y + box.h, a.id);
    for (const b of tiles.slice(i + 1)) if (a.parent === b.parent) assert.ok(!overlap(a, b), `${a.id} / ${b.id}`);
  }
});

test("a folder that only holds another one is merged with it", () => {
  const p = project(["src/main/java/A.java", "src/main/java/B.java"]);
  assert.deepEqual(p.root.children.map((c) => [c.name, c.path, c.total]), [["src/main/java", "src/main/java", 2]]);
  assert.equal(p.find("src/main")?.id, "src/main/java");
  assert.deepEqual(p.ancestors("src/main/java/A.java").map((n) => n.path), ["src/main/java"]);
});

test("moving a tile leaves the others in place and stretches its folder", () => {
  const p = project(["a/1.ts", "a/2.ts", "a/3.ts"]);
  const before = layout(p, options({ open: all(p) }));
  const after = layout(p, options({ open: all(p), moved: { "a/2.ts": [900, 40] } }));
  const at = (tiles: Tile[], id: string) => tiles.find((t) => t.id === id)!;
  assert.deepEqual(at(after, "a/3.ts"), at(before, "a/3.ts"));
  assert.equal(at(after, "a/2.ts").x, at(before, "a/2.ts").x + 900);
  assert.ok(at(after, "a").w > at(before, "a").w + 500);
});

test("dragging shows the same place the tile ends up in", () => {
  const p = project(["a/b/1.ts", "a/b/2.ts", "a/3.ts", "c.ts"]);
  const before = layout(p, options({ open: all(p) }));
  const at = (tiles: Tile[], id: string) => tiles.find((t) => t.id === id)!;
  const [left, up] = slack(at(before, "a/b"), at(before, "a"));
  for (const by of [[70, 30], [-left, -up]] as [number, number][]) {
    const dragging = shift(before, "a/b", ...by);
    const dropped = layout(p, options({ open: all(p), moved: { "a/b": by } }));
    for (const id of ["a/b", "a/b/1.ts", "a/b/2.ts", "a/3.ts"]) assert.deepEqual([at(dragging, id).x, at(dragging, id).y], [at(dropped, id).x, at(dropped, id).y], id);
  }
});

test("a broken link hangs below the file that has it and moves with it", () => {
  const broken = { from: "CLAUDE.md", to: "no.md", kind: "mentions" as const, line: 1, status: "missing" as const };
  const p = project(["CLAUDE.md", "a.ts"], { connections: [broken] });
  const at = (tiles: Tile[], id: string) => tiles.find((t) => t.id === id)!;
  const tiles = layout(p, options());
  const [file, missing] = [at(tiles, "CLAUDE.md"), at(tiles, missingId(broken))];
  assert.ok(missing.x === file.x && missing.y > file.y + file.h);
  assert.equal(at(layout(p, options({ moved: { "CLAUDE.md": [50, 0] } })), missing.id).x, missing.x + 50);
  assert.equal(edges(p, tiles)[0]?.broken, true);
});

test("similar files show as one group until it is opened", () => {
  const paths = Array.from({ length: 80 }, (_, i) => `data/${i}.json`).concat("data/leeme.ts");
  const p = project(paths, { groups: [{ folder: "data", kind: "codigo", extension: "json", count: 80 }] });
  const id = "data|codigo|json";
  assert.deepEqual(layout(p, options({ open: new Set(["data"]) })).map((t) => t.id), ["data", "data/leeme.ts", id]);
  assert.equal(layout(p, options({ open: new Set(["data", id]) })).length, 82);
});

test("a connection to something hidden goes to what stands in for it", () => {
  const link = (from: string, to: string, status: "exists" | "missing" | "outside" = "exists") => ({ from, to, kind: "mentions" as const, line: 1, status });
  const p = project(["CLAUDE.md", "docs/a.ts", "docs/deep/b.ts"], {
    connections: [link("CLAUDE.md", "docs/a.ts"), link("CLAUDE.md", "docs/deep/b.ts"), link("docs/a.ts", "docs/deep/b.ts"), link("CLAUDE.md", "no.md", "missing"), link("CLAUDE.md", "~/x.md", "outside")],
  });
  const ids = (open: string[]) => edges(p, layout(p, options({ open: new Set(open) }))).map((e) => [e.from.id, e.to.id]);
  assert.deepEqual(ids([]), [["CLAUDE.md", "docs"], ["CLAUDE.md", "missing:CLAUDE.md>no.md"]]);
  assert.deepEqual(ids(["docs"])[1], ["CLAUDE.md", "docs/deep"]);
});

test("the first time it opens folders with guides and stops at the budget", () => {
  const many = Array.from({ length: 30 }, (_, i) => `big/${i}.ts`);
  const p = project([...many, "guided/CLAUDE.md", "guided/a.ts", "small/a.ts"]);
  assert.deepEqual(initialOpen(p, 10), ["guided", "small"]);
});

test("5,000 files are laid out quickly", () => {
  const p = project(Array.from({ length: 5000 }, (_, i) => `s${i % 60}/f${i}.ts`));
  const o = options({ open: all(p) });
  const took = spent(() => layout(p, o));
  assert.ok(took < 400, `${took} ms`);
});
