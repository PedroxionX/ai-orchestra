// Arranges the drawing: layers from top to bottom, and in each one the parts next to what they talk to.
import type { Flow } from "../types/Flow.ts";
import type { Layer } from "../types/Layer.ts";
import type { ArchitecturePart } from "../types/ArchitecturePart.ts";

export interface Box { x: number; y: number; w: number; h: number }
export interface Band extends Box { layer: Layer }
export interface Drawing { bands: Band[]; boxes: Map<string, Box>; height: number }
export interface Route { flow: Flow; d: string; x: number; y: number; end: [number, number]; angle: number }

const PART = 60;
const ROW_GAP = 34;
const BAND_GAP = 16;
const PAD = 20;
const COLUMN_GAP = 30;
const WIDEST = 190;
const NARROWEST = 138;
/** With more parts than this, one try is enough: more take too long. */
const FEW = 20;

export interface Cell { layer: number; row: number; column: number }

/** How many parts fit side by side, and where. */
export function grid(width: number) {
  const label = width < 720 ? 124 : 210;
  const inner = width - label - PAD;
  const fit = (w: number) => Math.min(4, Math.floor((inner + COLUMN_GAP) / (w + COLUMN_GAP)));
  const columns = Math.max(1, fit(WIDEST) > 1 ? fit(WIDEST) : fit(NARROWEST));
  const w = Math.min(WIDEST, (inner - COLUMN_GAP * (columns - 1)) / columns);
  return { label, columns, w, step: columns > 1 ? (inner - w) / (columns - 1) : 0 };
}

/** `labels` is how tall the text of each layer is: a layer is never shorter than its text. */
export function arrange(layers: Layer[], parts: ArchitecturePart[], cells: Map<string, Cell>, width: number, labels: number[] = []): Drawing {
  const { label, w, step } = grid(width);
  const boxes = new Map<string, Box>();
  const bands: Band[] = [];
  let y = 0;
  layers.forEach((layer, n) => {
    const mine = parts.filter((p) => p.layer === layer.name);
    const rows = Math.max(1, ...mine.map((p) => (cells.get(p.id)?.row ?? 0) + 1));
    const h = Math.max(100, labels[n] ?? 0, PAD * 2 + rows * PART + (rows - 1) * ROW_GAP);
    bands.push({ layer, x: 0, y, w: width, h });
    for (const p of mine) {
      const c = cells.get(p.id) ?? { layer: n, row: 0, column: 0 };
      boxes.set(p.id, { x: label + c.column * step, y: y + PAD + c.row * (PART + ROW_GAP), w, h: PART });
    }
    y += h + BAND_GAP;
  });
  return { bands, boxes, height: Math.max(0, y - BAND_GAP) };
}

/** The simplest of a few tries: each one can get stuck in a different way. */
export function place(layers: Layer[], parts: ArchitecturePart[], flows: Flow[], columns: number): Map<string, Cell> {
  const starts = parts.length > FEW ? [parts] : [parts, [...parts].reverse(), [...parts].sort((a, b) => a.id.localeCompare(b.id))];
  return starts.map((p) => improve(layers, p, flows, columns)).reduce((a, b) => (b.cost < a.cost - 1e-9 ? b : a)).cells;
}

/** Swaps the parts of a layer while that makes the lines simpler. */
function improve(layers: Layer[], parts: ArchitecturePart[], flows: Flow[], columns: number): { cells: Map<string, Cell>; cost: number } {
  const cells = new Map<string, Cell>();
  const spots: Cell[][] = layers.map((layer, n) => {
    const mine = parts.filter((p) => p.layer === layer.name);
    const rows = Math.ceil(mine.length / columns);
    const free = Array.from({ length: rows * columns }, (_, i) => ({ layer: n, row: Math.floor(i / columns), column: i % columns }));
    // A few parts look better in the middle than against the side.
    const start = mine.length < columns ? Math.floor((columns - mine.length) / 2) : 0;
    mine.forEach((p, i) => cells.set(p.id, free[start + i] as Cell));
    return free;
  });
  const pins = new Map([...cells].map(([id, c]) => [id, pin(c)]));
  const all = [...pins.values()];
  const lines = flows.flatMap((f): Line[] => {
    const [from, to] = [pins.get(f.from), pins.get(f.to)];
    return from && to ? [[from, to]] : [];
  });
  const owners = new Map([...cells].map(([id, c]) => [c, id]));
  const move = (id: string, to: Cell) => {
    cells.set(id, to);
    owners.set(to, id);
    Object.assign(pins.get(id) as Pin, pin(to));
  };
  let best = cost(all, lines);
  for (let turn = 0; turn < 12; turn++) {
    const before = best;
    for (const [n, layer] of layers.entries()) {
      for (const p of parts.filter((x) => x.layer === layer.name)) {
        for (const spot of spots[n] ?? []) {
          const mine = cells.get(p.id) as Cell;
          if (spot === mine) continue;
          const other = owners.get(spot);
          const swap = (to: Cell, from: Cell) => {
            owners.delete(from);
            move(p.id, to);
            if (other) move(other, from);
          };
          swap(spot, mine);
          const now = cost(all, lines);
          if (now < best - 1e-9) best = now;
          else swap(mine, spot);
        }
      }
    }
    if (best === before) break;
  }
  return { cells, cost: best };
}

/** Where a part is, in numbers. There is one for each part, and it changes when the part moves. */
interface Pin { x: number; y: number }
type Line = readonly [Pin, Pin];
/** Every layer is several rows below the one before. */
const pin = (c: Cell): Pin => ({ x: c.column, y: c.layer * 4 + c.row });

/** Long lines, lines that cross and lines that go behind another part make it harder to read. It is asked thousands of
 * times for one drawing: nothing is created in here. */
function cost(pins: Pin[], lines: Line[]): number {
  let total = 0;
  for (let i = 0; i < lines.length; i++) {
    const [a, b] = lines[i] as Line;
    total += Math.abs(a.x - b.x) + Math.abs(a.y - b.y) * 0.1;
    for (const t of pins) if (between(a, b, t)) total += 3;
    for (let j = i + 1; j < lines.length; j++) {
      const [c, d] = lines[j] as Line;
      if (crosses(a, b, c, d)) total += 2;
    }
  }
  return total;
}

const side = (a: Pin, b: Pin, c: Pin) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const crosses = (a: Pin, b: Pin, c: Pin, d: Pin) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
/** Is `t` on the way from `a` to `b`, or almost? Neither of the two is. */
function between(a: Pin, b: Pin, t: Pin): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  const along = ((t.x - a.x) * dx + (t.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  if (along <= 0 || along >= 1) return false;
  // Curves stay in their column longer than a straight line would.
  return Math.abs(a.x + dx * along - t.x) < 0.65 && Math.abs(a.y + dy * along - t.y) < 0.45;
}

type Side = "left" | "right" | "top" | "bottom";
const OUT: Record<Side, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

/** Curves that leave from the closest side. Those that share a side spread along it. */
export function routes(flows: Flow[], boxes: Map<string, Box>): Route[] {
  const all = [...boxes.values()];
  const list = flows.flatMap((flow) => {
    const [a, b] = [boxes.get(flow.from), boxes.get(flow.to)];
    if (!a || !b) return [];
    const sameRow = a.y === b.y;
    const blocked = sameRow && all.some((c) => c.y === a.y && c.x > Math.min(a.x, b.x) && c.x < Math.max(a.x, b.x));
    const sides: [Side, Side] = blocked ? ["bottom", "bottom"] : sameRow ? (b.x > a.x ? ["right", "left"] : ["left", "right"]) : b.y > a.y ? ["bottom", "top"] : ["top", "bottom"];
    return [{ flow, a, b, sides, from: [0, 0] as [number, number], to: [0, 0] as [number, number] }];
  });
  const ports = new Map<string, { box: Box; side: Side; toward: number; set: (p: [number, number]) => void }[]>();
  const add = (id: string, box: Box, s: Side, other: Box, set: (p: [number, number]) => void) => {
    const key = `${id} ${s}`;
    const toward = OUT[s][0] ? other.y + other.h / 2 : other.x + other.w / 2;
    ports.set(key, [...(ports.get(key) ?? []), { box, side: s, toward, set }]);
  };
  for (const r of list) {
    add(r.flow.from, r.a, r.sides[0], r.b, (p) => { r.from = p; });
    add(r.flow.to, r.b, r.sides[1], r.a, (p) => { r.to = p; });
  }
  for (const group of ports.values()) {
    group.sort((x, y) => x.toward - y.toward).forEach(({ box, side: s, set }, i) => {
      const f = (i + 1) / (group.length + 1);
      set(OUT[s][0] ? [s === "left" ? box.x : box.x + box.w, box.y + box.h * f] : [box.x + box.w * f, s === "top" ? box.y : box.y + box.h]);
    });
  }
  return list.map(({ flow, sides, from: p, to: q }) => {
    const across = OUT[sides[0]][0] !== 0;
    const reach = sides[0] === sides[1] ? ROW_GAP * 0.8 : Math.max(12, (across ? Math.abs(q[0] - p[0]) : Math.abs(q[1] - p[1])) / 2);
    const [u, v] = [OUT[sides[0]], OUT[sides[1]]];
    const [c1, c2] = [[p[0] + u[0] * reach, p[1] + u[1] * reach], [q[0] + v[0] * reach, q[1] + v[1] * reach]] as const;
    const middle = (i: 0 | 1) => (p[i] + 3 * c1[i] + 3 * c2[i] + q[i]) / 8;
    return { flow, d: `M${p}C${c1} ${c2} ${q}`, x: middle(0), y: middle(1), end: q, angle: Math.atan2(-v[1], -v[0]) * (180 / Math.PI) };
  });
}
