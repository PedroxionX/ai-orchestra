// Where each thing of the Plano goes, in pixels. Nothing is drawn here.
import type { NetworkMachine } from "../types/NetworkMachine.ts";
import type { Layer } from "./desk.ts";
import type { Net } from "./facts.ts";

export interface Box { x: number; y: number; w: number; h: number; }
export interface Room {
  pos: Record<string, { x: number; y: number }>;
  tw: number; th: number; gy: number;
  home: Box; out: Box;
  pan: { x: number; y: number };
  /** How wide the panel is, and whether something of the drawing is under it. */
  side: number; open: boolean; narrow: boolean;
  /** What is left of the width. */
  w: number;
}

/** The first row is the one of this computer; the router goes in the middle, because it joins the others. */
const HOME = [5, 3, 2, 0];
/** In which place of its side each machine is: from left to right, and then below. */
export function placesOf(all: readonly NetworkMachine[], here: string | null, cols: number): Map<string, number> {
  const places = new Map<string, number>();
  const taken = new Set<number>();
  const home = all.filter((m) => m.place === "home");
  const put = (m: NetworkMachine, at: number) => { places.set(m.id, at); taken.add(at); };
  const mine = home.find((m) => m.id === here);
  if (mine) put(mine, 1);
  const router = home.find((m) => m.kind === "router" && m !== mine);
  if (router) put(router, cols + 1);
  const order = cols === 3 ? [...HOME] : [];
  for (const m of home.filter((x) => !places.has(x.id))) {
    let at = order.find((n) => !taken.has(n));
    for (let n = 0; at === undefined; n++) if (!taken.has(n)) at = n;
    put(m, at);
  }
  all.filter((m) => m.place === "out").forEach((m, i) => places.set(m.id, i));
  return places;
}

/** The biggest row of a house: with more, they go below. */
const PER_ROW = 3;
const MANY = 12;

export function roomOf({ net, width: W, height: H, taken, narrow, open, warned, focus, pan }: { net: Net; width: number; height: number; taken: number; narrow: boolean; open: boolean; warned: boolean; focus: string | null; pan: { x: number; y: number } | null }): Room {
  const side = narrow ? 304 : 360;
  const top = 80 + (warned ? 46 : 0);
  const bottom = 76 + taken;
  const w = narrow ? W - 32 : W - side - 48;
  const h = H - top - bottom;
  const all = net.now.machines;
  const many = all.filter((m) => m.place === "home").length;
  const cols = many > MANY && w > 1000 ? PER_ROW + 1 : PER_ROW;
  const tw = Math.max(148, Math.min(188, (w - 148) / (cols + 1)));
  const th = 114;
  const gx = Math.min(64, Math.max(24, (w - (cols + 1) * tw - 96) / (cols - 1)));
  const places = placesOf(all, net.here, cols);
  const rowOf = (m: NetworkMachine) => (m.place === "home" ? Math.floor(places.get(m.id)! / cols) : places.get(m.id)!);
  const rows = Math.max(2, ...all.map((m) => rowOf(m) + 1));
  const gy = Math.max(50, Math.min(180, (h - 54 - rows * th) / (rows - 1)));
  const hw = 32 + cols * tw + (cols - 1) * gx;
  const ow = 28 + tw;
  const hh = 34 + rows * th + (rows - 1) * gy + 18;
  const x0 = 16 + Math.max(0, (w - hw - 36 - ow) / 2);
  const y0 = top + Math.max(0, (h - hh) / 2.4);
  const pos: Room["pos"] = {};
  for (const m of all) {
    const home = m.place === "home";
    const col = home ? places.get(m.id)! % cols : 0;
    pos[m.id] = { x: home ? x0 + 16 + col * (tw + gx) : x0 + hw + 36 + 14, y: y0 + 34 + rowOf(m) * (th + gy) };
  }
  const covered = open || !narrow;
  const seen = covered ? W - side - 24 : W;
  // With little room, or many rows, the chosen one is brought into sight.
  const at = pos[focus ?? net.here ?? ""] ?? Object.values(pos)[0];
  const right = x0 + hw + 36 + ow;
  const x = at && right > seen ? Math.min(0, Math.max(seen - right - 16, seen / 2 - (at.x + tw / 2))) : 0;
  const y = at && y0 + hh > H - bottom ? Math.min(0, Math.max(H - bottom - y0 - hh, top + h / 2 - (at.y + th / 2))) : 0;
  return { pos, tw, th, gy, home: { x: x0, y: y0, w: hw, h: hh }, out: { x: x0 + hw + 36, y: y0, w: ow, h: hh }, pan: pan ?? { x, y }, side, open: covered, narrow, w: seen };
}

export interface Link {
  /** Who uses it, and who gives it. In the cables, only its two ends. */
  a: string; b: string;
  is: string;
  icon?: string; text?: string;
  tone: string;
}

/** Who uses what, or how each one is connected. What the whole house uses is said on its machine, instead of with a line for each one. */
export function linksOf(net: Net, layer: Layer, busy: { machine: string; service: string } | null = null): Link[] {
  const there = net.now.machines.filter((m) => net.exists(m));
  if (layer === "cables") {
    const router = there.find((m) => net.joins(m));
    return router ? there.filter((m) => m !== router).map((m) => (m.place === "out" ? { a: router.id, b: m.id, is: "far", tone: "gray" } : { a: m.id, b: router.id, is: m.wire ?? "unknown", tone: "gray" })) : [];
  }
  return net.now.spans.filter((s) => !s.everyone && net.doing(s.machine).includes(s)).flatMap((s) => {
    const v = net.service(s.service);
    const r = net.reading(s.machine);
    const bad = r && !net.moved(s.machine) && (!r.ok || r.services[s.service] === false);
    const is = [bad && "bad", !bad && busy?.machine === s.machine && busy.service === s.service && "busy", net.isNew(s) && "new"].filter(Boolean).join(" ");
    return net.users(s).filter((u) => u !== s.machine).map((u) => ({ a: u, b: s.machine, is, icon: bad ? "unplug" : v.icon, text: v.short, tone: v.tone }));
  });
}

/** About how much a label takes. */
const wide = (text: string) => text.length * 7.5 + 36;

/** The lines and what they say. Each side of a machine shares its edge among the ones that leave from it, in the order they go. */
export function drawn(links: readonly Link[], R: Pick<Room, "pos" | "tw" | "th" | "gy" | "home">, focus: string | null) {
  const { pos, tw, th, gy, home } = R;
  const ports = new Map<string, number[]>();
  const side = (id: string, up: boolean, x: number) => {
    const key = `${up ? "up" : "down"} ${id}`;
    const at = ports.get(key) ?? [];
    ports.set(key, at);
    at.push(x);
    return { id, up, x, at };
  };
  const ends = links.filter((l) => pos[l.a] && pos[l.b]).map((l) => {
    const [A, B] = [pos[l.a]!, pos[l.b]!];
    const same = Math.abs(A.y - B.y) < 2;
    const down = same ? A.y + th < home.y + home.h - 30 : B.y > A.y;
    return { l, same, p: side(l.a, !down, B.x), q: side(l.b, same ? !down : down, A.x) };
  });
  for (const at of ports.values()) at.sort((a, b) => a - b);
  const point = ({ id, up, x, at }: ReturnType<typeof side>): [number, number] => {
    const i = at.indexOf(x);
    // Two that go to the same place leave from different points.
    at[i] = Number.NaN;
    const box = pos[id]!;
    return [box.x + (tw * (i + 1)) / (at.length + 1), up ? box.y : box.y + th];
  };
  const lines: { key: string; is: string; tone: string; d: string; end: [number, number] }[] = [];
  const labels: { key: string; is: string; tone: string; x: number; y: number; icon: string; text: string }[] = [];
  [...ends].sort((a, b) => a.p.x - b.p.x).forEach(({ l, same, p, q }, n) => {
    const [[x1, y1], [x2, y2]] = [point(p), point(q)];
    const far = Math.abs(x1 - x2);
    const mid = gy * (same ? (far > tw * 2 ? 0.98 : 0.8) : 0.62);
    const [c1, c2] = [y1 + (p.up ? -mid : mid), y2 + (q.up ? -mid : mid)];
    const t = same ? 0.5 : far > tw * 1.4 ? 0.66 : 0.5;
    const u = 1 - t;
    const is = [l.is, focus && l.a !== focus && l.b !== focus && "dim"].filter(Boolean).join(" ");
    const key = `${l.a} ${l.b} ${l.text ?? ""} ${n}`;
    lines.push({ key, is, tone: l.tone, d: `M${x1} ${y1}C${x1} ${c1} ${x2} ${c2} ${x2} ${y2}`, end: [x2, y2] });
    if (l.text && l.icon) labels.push({ key, is, tone: l.tone, icon: l.icon, text: l.text, x: u ** 3 * x1 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x2, y: u ** 3 * y1 + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t ** 3 * y2 });
  });
  // One that would hide another goes below it.
  labels.sort((a, b) => a.y - b.y).forEach((l, i) => {
    for (const o of labels.slice(0, i)) if (Math.abs(o.x - l.x) < (wide(o.text) + wide(l.text)) / 2 && Math.abs(o.y - l.y) < 23) l.y = o.y + 23;
  });
  return { lines, labels };
}
