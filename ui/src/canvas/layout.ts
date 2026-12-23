// Decides where each tile goes. Pure: same input, same positions.
import type { ClassCard } from "../types/ClassCard.ts";
import type { Connection } from "../types/Connection.ts";
import type { FileGroup } from "../types/FileGroup.ts";
import type { ProjectFile } from "../types/ProjectFile.ts";
import { type FolderNode, groupId, nameOf, type Project } from "../lib/project.ts";

export const TILE_WIDTH = 216;
/** Wide enough for the marks on the corners of two neighbors. */
const GAP = 22;
const HEADER = 38;
const PADDING = 16;
/** Members of each section shown on a tile. */
export const MEMBERS = 3;
/** Longer names take two lines. */
const NAME_LINE = 21;

export type TileContent =
  | { type: "file"; file: ProjectFile; card: ClassCard | undefined }
  | { type: "open"; node: FolderNode }
  | { type: "closed"; node: FolderNode }
  | { type: "group"; group: FileGroup }
  | { type: "missing"; connection: Connection }
  | { type: "outside"; path: string }
  | { type: "outside-box" };

export interface Tile {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  parent: string | null;
  content: TileContent;
}

export interface LayoutOptions {
  open: ReadonlySet<string>;
  /** Offsets the user gave to some tiles by dragging them. */
  moved: Readonly<Record<string, [number, number] | undefined>>;
  uml: boolean;
  /** Instruction files from outside the project, shown in a box of their own. */
  outside: readonly string[];
}

/** A tile with everything inside it, positioned as a single piece. */
interface Piece {
  w: number;
  h: number;
  /** The first one is the piece itself; the rest are relative to it. */
  tiles: Tile[];
}

export const missingId = (c: Connection) => `missing:${c.from}>${c.to}`;
export const outsideId = (path: string) => `outside:${path}`;

const nameHeight = (name: string) => (name.length > NAME_LINE ? 70 : 54);

export function fileHeight(path: string, card: ClassCard | undefined, uml: boolean): number {
  const header = nameHeight(nameOf(path));
  if (!card || !uml) return header;
  const section = (n: number) => (n ? 11 + Math.min(MEMBERS, n) * 18.6 : 0);
  const body = section(card.fields.length) + section(card.methods.length);
  return Math.ceil(header + body);
}

export function layout(project: Project, options: LayoutOptions): Tile[] {
  const single = (id: string, h: number, content: TileContent): Piece => ({
    w: TILE_WIDTH,
    h,
    tiles: [{ id, x: 0, y: 0, w: TILE_WIDTH, h, parent: null, content }],
  });

  const fileTiles = (files: ProjectFile[]): Piece[] =>
    files.flatMap((file) => {
      const card = project.view.class_cards[file.path]?.[0];
      const broken = (project.outgoing.get(file.path) ?? []).filter((c) => c.status === "missing");
      const own = single(file.path, fileHeight(file.path, card, options.uml), { type: "file", file, card });
      // What it points to and does not exist hangs below it, and moves along with it.
      for (const c of broken) {
        const h = fileHeight(c.to, undefined, false);
        own.tiles.push({ id: missingId(c), x: 0, y: own.h + GAP, w: TILE_WIDTH, h, parent: file.path, content: { type: "missing", connection: c } });
        own.h += GAP + h;
      }
      return [own];
    });

  const contents = (node: FolderNode): Piece[] => {
    const context = node.files.filter((f) => f.kind === "contexto");
    const others = project.loose(node).filter((f) => f.kind !== "contexto");
    return [
      ...fileTiles(context),
      ...fileTiles(others),
      ...node.groups.flatMap((group) => {
        const id = groupId(group);
        return options.open.has(id) ? fileTiles(project.filesIn(group)) : [single(id, fileHeight(group.folder, undefined, false), { type: "group", group })];
      }),
      ...node.children.map((child) =>
        options.open.has(child.path) ? box(child.path, { type: "open", node: child }, contents(child)) : single(child.path, nameHeight(child.name), { type: "closed", node: child }),
      ),
    ];
  };

  const place = (pieces: Piece[], ratio: number): Piece => {
    const spots = pack(pieces, ratio);
    let w = 0;
    let h = 0;
    const tiles: Tile[] = [];
    pieces.forEach((piece, i) => {
      const [self, ...inner] = piece.tiles;
      const spot = spots[i];
      if (!self || !spot) return;
      const [dx, dy] = options.moved[self.id] ?? [0, 0];
      const x = Math.max(0, spot.x + dx);
      const y = Math.max(0, spot.y + dy);
      tiles.push({ ...self, x, y }, ...inner);
      w = Math.max(w, x + piece.w);
      h = Math.max(h, y + piece.h);
    });
    return { w, h, tiles };
  };

  const box = (id: string, content: TileContent, pieces: Piece[]): Piece => {
    const inner = place(pieces, 1.35);
    const w = Math.max(TILE_WIDTH, inner.w) + 2 * PADDING;
    const h = Math.max(20, inner.h) + HEADER + PADDING;
    const children = inner.tiles.map((t) => (t.parent === null ? { ...t, x: t.x + PADDING, y: t.y + HEADER, parent: id } : t));
    return { w, h, tiles: [{ id, x: 0, y: 0, w, h, parent: null, content }, ...children] };
  };

  const pieces = contents(project.root);
  if (options.outside.length) {
    const outside = options.outside.map((path) => single(outsideId(path), fileHeight(path, undefined, false), { type: "outside", path }));
    pieces.unshift(box("outside", { type: "outside-box" }, outside));
  }
  return toAbsolute(place(pieces, 1.7).tiles);
}

/** Parents always come before their children. */
function toAbsolute(tiles: Tile[]): Tile[] {
  const byId = new Map<string, Tile>();
  return tiles.map((t) => {
    const parent = t.parent === null ? undefined : byId.get(t.parent);
    const tile = parent ? { ...t, x: t.x + parent.x, y: t.y + parent.y } : t;
    byId.set(t.id, tile);
    return tile;
  });
}

/** Moves one tile and what it contains, leaving the rest alone: enough while it is being dragged. */
export function shift(tiles: Tile[], id: string, dx: number, dy: number): Tile[] {
  const moving = new Set([id]);
  return tiles.map((t) => {
    if (t.parent !== null && moving.has(t.parent)) moving.add(t.id);
    return moving.has(t.id) ? { ...t, x: t.x + dx, y: t.y + dy } : t;
  });
}

/** How far a tile can go to the left and up before leaving what contains it. */
export function slack(tile: Tile, parent: Tile | undefined): [number, number] {
  return parent ? [tile.x - parent.x - PADDING, tile.y - parent.y - HEADER] : [tile.x, tile.y];
}

/** Puts each piece at the lowest free spot of a skyline, so uneven heights leave few gaps. */
function pack(pieces: { w: number; h: number }[], ratio: number): { x: number; y: number }[] {
  const area = pieces.reduce((sum, p) => sum + (p.w + GAP) * (p.h + GAP), 0);
  const limit = Math.max(...pieces.map((p) => p.w + GAP), Math.sqrt(area * ratio));
  let skyline = [{ x: 0, w: limit, y: 0 }];
  return pieces.map((p) => {
    const w = p.w + GAP;
    let best = { x: 0, y: Infinity };
    for (const { x } of skyline) {
      if (x + w > limit + 0.5) continue;
      const y = Math.max(...skyline.filter((s) => s.x < x + w && s.x + s.w > x).map((s) => s.y));
      if (y < best.y) best = { x, y };
    }
    const end = best.x + w;
    skyline = skyline
      .flatMap((s) => [
        { x: s.x, w: Math.min(s.w, best.x - s.x), y: s.y },
        { x: Math.max(s.x, end), w: s.x + s.w - Math.max(s.x, end), y: s.y },
      ])
      .filter((s) => s.w > 0.5)
      .concat({ x: best.x, w, y: best.y + p.h + GAP })
      .sort((a, b) => a.x - b.x);
    return best;
  });
}

/** What to open the first time: as much as fits at a glance, starting with folders that have guides. */
export function initialOpen(project: Project, budget = 36): string[] {
  const size = (n: FolderNode) => project.loose(n).length + n.groups.length + n.children.length;
  const open: string[] = [];
  let used = size(project.root);
  let queue = [...project.root.children];
  while (queue.length) {
    queue.sort((a, b) => Number(b.hasContext) - Number(a.hasContext) || size(a) - size(b));
    const next = queue.shift();
    if (!next || used + size(next) > budget) continue;
    used += size(next);
    open.push(next.path);
    queue = queue.concat(next.children);
  }
  return open;
}

export interface Edge {
  from: Tile;
  to: Tile;
  kind: Connection["kind"];
  broken: boolean;
}

/** Connections between what is on screen. If a file is not, its closest closed folder or group stands in. */
export function edges(project: Project, tiles: Tile[]): Edge[] {
  const byId = new Map(tiles.map((t) => [t.id, t]));
  const standIn = (path: string): Tile | undefined => {
    const own = byId.get(path);
    if (own) return own;
    const group = project.groupOf(path);
    const grouped = group && byId.get(groupId(group));
    if (grouped) return grouped;
    const above = project.ancestors(path).findLast((n) => byId.has(n.path));
    return byId.get(project.folders.get(path)?.path ?? "") ?? (above && byId.get(above.path));
  };
  const seen = new Set<string>();
  const list: Edge[] = [];
  for (const c of project.view.connections) {
    const broken = c.status === "missing";
    const from = standIn(c.from);
    const to = broken ? byId.get(missingId(c)) : c.status === "exists" ? standIn(c.to) : undefined;
    if (!from || !to || from === to) continue;
    const key = `${from.id}>${to.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ from, to, kind: c.kind, broken });
  }
  return list;
}
