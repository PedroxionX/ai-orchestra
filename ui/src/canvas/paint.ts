// What is drawn instead of mounted: connections always, and tiles when they are far away or not ready.
import { lookOf, toneVariable } from "@/lib/look";
import { nameOf, type Project } from "@/lib/project";
import type { Edge, Tile } from "./layout";

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const touches = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Resolves CSS variables once per theme: asking for them on every frame is slow. */
export class Palette {
  private style: CSSStyleDeclaration;
  private known = new Map<string, string>();
  constructor(host: Element) {
    this.style = getComputedStyle(host);
  }
  get(name: string): string {
    let value = this.known.get(name);
    if (value === undefined) {
      value = this.style.getPropertyValue(name).trim();
      // Custom properties may hold `var()` or `color-mix()`, which a canvas cannot use.
      if (value.includes("(")) {
        const probe = document.createElement("i");
        probe.style.color = `var(${name})`;
        document.body.append(probe);
        value = getComputedStyle(probe).color;
        probe.remove();
      }
      this.known.set(name, value);
    }
    return value;
  }
}

/** Cuts what does not fit. The canvas would squeeze the letters instead. */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number) {
  const full = g.measureText(text).width;
  g.fillText(full <= width ? text : `${text.slice(0, Math.max(1, Math.floor((text.length * width) / full) - 1))}…`, x, y);
}

/** Below this zoom a tile is a few pixels tall: a plain block says the same and is much cheaper. */
const TINY = 0.2;

export function paintTile(g: CanvasRenderingContext2D, project: Project, tile: Tile, palette: Palette, zoom: number, selected: boolean, dimmed: boolean) {
  const { content: c, x, y, w, h } = tile;
  g.globalAlpha = dimmed ? 0.32 : 1;
  if (c.type === "open" || c.type === "outside-box") {
    g.strokeStyle = palette.get(selected ? "--brand" : "--line-2");
    g.lineWidth = selected ? Math.max(3, 2 / zoom) : 1.5;
    g.strokeRect(x, y, w, h);
    if (zoom > 0.2) {
      g.fillStyle = palette.get("--soft");
      g.font = `600 ${Math.min(30, 13 / zoom)}px "Onest Variable", sans-serif`;
      fitText(g, c.type === "open" ? c.node.name : "Fuera del proyecto", x + 12, y + 24, w - 24);
    }
    g.globalAlpha = 1;
    return;
  }
  const look = c.type === "file" ? lookOf(project, c.file) : undefined;
  const context = look?.shape === "lleno" || c.type === "outside";
  const tone = c.type === "missing" ? "--error" : toneVariable(look?.color ?? (c.type === "group" ? project.view.kinds[c.group.kind]?.color : "gris"));
  if (zoom < TINY && !selected) {
    g.globalAlpha = dimmed ? 0.12 : context ? 1 : 0.5;
    g.fillStyle = palette.get(context ? "--context" : tone);
    g.fillRect(x, y, w, h);
    g.globalAlpha = 1;
    return;
  }
  g.fillStyle = palette.get(context ? "--context" : c.type === "missing" ? "--error-soft" : "--surface");
  g.beginPath();
  g.roundRect(x, y, w, h, context ? 14 : 4);
  g.fill();
  g.strokeStyle = palette.get(context ? "--context" : tone);
  g.lineWidth = selected ? Math.max(3, 2 / zoom) : 1;
  g.stroke();
  g.fillStyle = palette.get(context ? "--context-ink" : tone);
  g.fillRect(x + 10, y + 13, 28, 28);
  if (zoom > 0.25) {
    const name = c.type === "file" ? nameOf(c.file.path) : c.type === "closed" ? c.node.name : c.type === "group" ? nameOf(c.group.folder) : c.type === "missing" ? nameOf(c.connection.to) : nameOf(c.path);
    g.fillStyle = palette.get(context ? "--context-ink" : "--ink");
    g.font = '600 15px "Onest Variable", sans-serif';
    fitText(g, name, x + 47, y + 32, w - 56);
  }
  g.globalAlpha = 1;
}

type Side = "left" | "right" | "top" | "bottom";
const OUT: Record<Side, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

export interface Wire {
  edge: Edge;
  /** Start, two control points and end of a curve. */
  points: [number, number, number, number, number, number, number, number];
}

/** Curves leave from the closest side and share it evenly, so arrows do not pile up. */
export function route(edges: Edge[]): Wire[] {
  interface End { tile: Tile; side: Side; toward: number; at: [number, number] }
  const ends = new Map<string, End[]>();
  const end = (tile: Tile, side: Side, other: Tile): End => {
    const e: End = { tile, side, toward: side === "left" || side === "right" ? other.y + other.h / 2 : other.x + other.w / 2, at: [0, 0] };
    const key = `${tile.id}|${side}`;
    const list = ends.get(key);
    if (list) list.push(e);
    else ends.set(key, [e]);
    return e;
  };
  const pairs = edges.map((edge) => {
    const { from: a, to: b } = edge;
    const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
    const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
    const across = dx >= dy || dx > 24;
    const after = across ? b.x > a.x : b.y > a.y;
    const [out, into]: [Side, Side] = across ? (after ? ["right", "left"] : ["left", "right"]) : after ? ["bottom", "top"] : ["top", "bottom"];
    return { edge, across, start: end(a, out, b), finish: end(b, into, a) };
  });
  for (const list of ends.values()) {
    list.sort((p, q) => p.toward - q.toward).forEach((e, i) => {
      // An open folder is tall: its arrows stay near the title.
      const { x, y, w } = e.tile;
      const h = e.tile.content.type === "open" ? Math.min(e.tile.h, 60) : e.tile.h;
      const share = (i + 1) / (list.length + 1);
      e.at = e.side === "left" ? [x, y + h * share] : e.side === "right" ? [x + w, y + h * share] : e.side === "top" ? [x + w * share, y] : [x + w * share, y + e.tile.h];
    });
  }
  return pairs.map(({ edge, across, start, finish }) => {
    const [ax, ay] = start.at;
    const [bx, by] = finish.at;
    const reach = Math.max(18, (across ? Math.abs(bx - ax) : Math.abs(by - ay)) / 2);
    const [ux, uy] = OUT[start.side];
    const [vx, vy] = OUT[finish.side];
    return { edge, points: [ax, ay, ax + ux * reach, ay + uy * reach, bx + vx * reach, by + vy * reach, bx, by] };
  });
}

export function paintWire(g: CanvasRenderingContext2D, { edge, points: p }: Wire, palette: Palette, strong: boolean, zoom: number) {
  g.strokeStyle = palette.get(edge.broken ? "--error" : strong ? "--brand" : "--line-2");
  g.lineWidth = strong ? 2.25 : 1.75;
  g.setLineDash(edge.broken ? [5, 5] : []);
  g.beginPath();
  g.moveTo(p[0], p[1]);
  g.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
  g.stroke();
  if (zoom < 0.3) return;
  const angle = Math.atan2(p[7] - p[5], p[6] - p[4]);
  g.setLineDash([]);
  g.fillStyle = g.strokeStyle;
  g.beginPath();
  g.moveTo(p[6], p[7]);
  for (const turn of [0.42, -0.42]) g.lineTo(p[6] - 9 * Math.cos(angle + turn), p[7] - 9 * Math.sin(angle + turn));
  g.fill();
  if (strong && edge.kind === "imports" && Math.hypot(p[6] - p[0], p[7] - p[1]) > 70) {
    const mid = (a: number, b: number, c: number, d: number) => (a + 3 * b + 3 * c + d) / 8;
    const x = mid(p[0], p[2], p[4], p[6]);
    const y = mid(p[1], p[3], p[5], p[7]);
    g.font = '550 12px "Onest Variable", sans-serif';
    g.textAlign = "center";
    g.fillStyle = palette.get("--canvas");
    g.fillRect(x - 25, y - 9, 50, 18);
    g.fillStyle = palette.get("--soft");
    g.fillText("importa", x, y + 4);
    g.textAlign = "start";
  }
}
