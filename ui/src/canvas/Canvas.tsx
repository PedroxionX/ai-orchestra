import { ChevronUp, Folder, House } from "lucide-react";
import { memo, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileTile, FolderTile, GroupTile, MissingTile, OutsideTile } from "@/components/Tile";
import { plural } from "@/lib/look";
import type { Project } from "@/lib/project";
import { type Edge, layout, type LayoutOptions, MEMBERS, shift, slack, type Tile } from "./layout";
import { Palette, paintTile, paintWire, type Rect, route, touches, type Viewport } from "./paint";

/** Below this zoom, tiles are drawn instead of mounted: text would not be readable anyway. */
const FAR = 0.45;
/** Tiles mounted per frame. More would make the first frame after a jump stutter. */
const PER_FRAME = 24;
const ZOOM = { min: 0.03, max: 2 };
/** Space taken by the floating bars, so that "see all" does not hide anything behind them. */
const INSETS = { top: 84, left: 88, right: 24 };

export interface CanvasHandle {
  zoomBy(factor: number): void;
  fit(): void;
  reveal(id: string): void;
}

interface Props {
  ref: Ref<CanvasHandle>;
  project: Project;
  options: LayoutOptions;
  edgesOf: (tiles: Tile[]) => { edges: Edge[]; strong: (e: Edge) => boolean };
  selected: string | null;
  /** Reading order of the instruction files, by tile. */
  order: ReadonlyMap<string, number>;
  isDimmed: (tile: Tile) => boolean;
  hand: boolean;
  /** Width covered by the side panel. */
  panel: number;
  /** Height covered by the bars at the bottom, which may take several rows. */
  bottom: () => number;
  theme: string;
  onSelect: (tile: Tile | null) => void;
  onActivate: (tile: Tile) => void;
  onClose: (id: string) => void;
  onMove: (id: string, offset: [number, number]) => void;
}

export function Canvas(props: Props) {
  const { project, options, edgesOf, selected, order, isDimmed, hand, theme } = props;
  const host = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ id: string; by: [number, number] } | null>(null);
  const [mounted, setMounted] = useState<ReadonlySet<string>>(new Set());

  const still = useMemo(() => {
    const tiles = layout(project, options);
    return { tiles, ...edgesOf(tiles) };
  }, [project, options, edgesOf]);

  // Kept apart because it runs on every frame of a drag.
  const scene = useMemo(() => {
    const { strong } = still;
    const tiles = drag ? shift(still.tiles, drag.id, ...drag.by) : still.tiles;
    const byId = new Map(tiles.map((t) => [t.id, t]));
    const now = (t: Tile) => byId.get(t.id) ?? t;
    const edges = drag ? still.edges.map((e) => ({ ...e, from: now(e.from), to: now(e.to) })) : still.edges;
    const w = Math.max(1, ...tiles.map((t) => t.x + t.w));
    const h = Math.max(1, ...tiles.map((t) => t.y + t.h));
    return { tiles, byId, wires: route(edges), strong, bounds: { x: 0, y: 0, w, h } };
  }, [still, drag]);

  const palette = useMemo(() => (theme ? new Palette(document.documentElement) : null), [theme]);

  // Everything that changes on every frame stays out of React.
  const live = useRef({ view: { x: 0, y: 0, zoom: 1 } as Viewport, frame: 0, glide: 0, goal: null as Viewport | null, size: { w: 1, h: 1 }, area: null as (Rect & { far: boolean }) | null, mounted, placed: false, touched: false });
  const latest = useRef({ ...props, scene, palette });
  latest.current = { ...props, scene, palette };

  const paint = useRef(() => {});
  paint.current = () => {
    const s = live.current;
    const { view, size } = s;
    const canvas = surface.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g || !palette || !back.current || !front.current) return;
    const ratio = devicePixelRatio;
    const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const seen: Rect = { x: -view.x / view.zoom, y: -view.y / view.zoom, w: size.w / view.zoom, h: size.h / view.zoom };
    const far = view.zoom < FAR;

    // Mount with some margin, and only choose again when the view leaves it.
    const a = s.area;
    const left = !a || a.far !== far || seen.x < a.x || seen.y < a.y || seen.x + seen.w > a.x + a.w || seen.y + seen.h > a.y + a.h || a.w > seen.w * 3;
    if (left) s.area = { x: seen.x - seen.w * 0.25, y: seen.y - seen.h * 0.25, w: seen.w * 1.5, h: seen.h * 1.5, far };
    const area = s.area as Rect;
    const wanted = far ? [] : scene.tiles.filter((t) => touches(t, area));
    const missing = wanted.filter((t) => !s.mounted.has(t.id));
    if (missing.length || left) {
      // The ones in sight go first.
      missing.sort((p, q) => Number(touches(q, seen)) - Number(touches(p, seen)));
      const next = new Set(wanted.filter((t) => s.mounted.has(t.id)).concat(missing.slice(0, PER_FRAME)).map((t) => t.id));
      if (next.size !== s.mounted.size || missing.length) {
        s.mounted = next;
        setMounted(next);
      }
      if (missing.length > PER_FRAME) request();
    }

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    if (view.zoom > 0.5) {
      const step = 22 * view.zoom;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.fillStyle = palette.get("--dot");
      for (let x = ((view.x % step) + step) % step; x < size.w; x += step) for (let y = ((view.y % step) + step) % step; y < size.h; y += step) g.fillRect(x, y, 1.5, 1.5);
      // The folder boxes sit below this layer: leave them clean.
      for (const t of scene.tiles) if (t.content.type === "open" && touches(t, seen)) g.clearRect(t.x * view.zoom + view.x, t.y * view.zoom + view.y, t.w * view.zoom, t.h * view.zoom);
    }
    g.setTransform(view.zoom * ratio, 0, 0, view.zoom * ratio, view.x * ratio, view.y * ratio);
    for (const t of scene.tiles) if (!s.mounted.has(t.id) && touches(t, seen)) paintTile(g, project, t, palette, view.zoom, t.id === selected, isDimmed(t));
    for (const wire of scene.wires) {
      const { from, to } = wire.edge;
      const x = Math.min(from.x, to.x) - 60;
      const y = Math.min(from.y, to.y) - 60;
      const reach = { x, y, w: Math.max(from.x + from.w, to.x + to.w) + 60 - x, h: Math.max(from.y + from.h, to.y + to.h) + 60 - y };
      if (touches(reach, seen)) paintWire(g, wire, palette, scene.strong(wire.edge), view.zoom);
    }
    g.setLineDash([]);

    const transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
    back.current.style.transform = transform;
    front.current.style.transform = transform;
    front.current.classList.toggle("small", view.zoom < 0.6);
  };

  const request = () => {
    const s = live.current;
    s.frame ||= requestAnimationFrame(() => {
      s.frame = 0;
      paint.current();
    });
  };

  const halt = () => {
    live.current.touched = true;
    cancelAnimationFrame(live.current.glide);
    live.current.goal = null;
  };

  const glideTo = (target: Viewport) => {
    const s = live.current;
    cancelAnimationFrame(s.glide);
    const there = Math.abs(target.x - s.view.x) < 0.5 && Math.abs(target.y - s.view.y) < 0.5 && Math.abs(target.zoom / s.view.zoom - 1) < 1e-3;
    if (there || matchMedia("(prefers-reduced-motion: reduce)").matches || !s.placed) {
      s.view = target;
      s.goal = null;
      s.placed = true;
      request();
      return;
    }
    const from = s.view;
    const start = performance.now();
    s.goal = target;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 260));
      const e = 1 - (1 - t) ** 3;
      const zoom = from.zoom * (target.zoom / from.zoom) ** e;
      // Position follows zoom so that the movement looks straight.
      const k = Math.abs(target.zoom - from.zoom) < 1e-4 ? e : (zoom - from.zoom) / (target.zoom - from.zoom);
      s.view = { zoom, x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k };
      paint.current();
      if (t < 1) s.glide = requestAnimationFrame(step);
      else s.goal = null;
    };
    s.glide = requestAnimationFrame(step);
  };

  const room = () => {
    const { size } = live.current;
    const right = INSETS.right + latest.current.panel;
    return { x: INSETS.left, y: INSETS.top, w: Math.max(200, size.w - INSETS.left - right), h: Math.max(200, size.h - INSETS.top - latest.current.bottom()) };
  };

  const frame = (r: Rect, max: number) => {
    const space = room();
    const zoom = Math.max(ZOOM.min, Math.min(max, space.w / r.w, space.h / r.h));
    glideTo({ zoom, x: space.x + (space.w - r.w * zoom) / 2 - r.x * zoom, y: space.y + (space.h - r.h * zoom) / 2 - r.y * zoom });
  };

  const zoomAt = (px: number, py: number, factor: number, smooth = false) => {
    live.current.touched = true;
    // Clicking again before the previous step ends adds to it.
    const view = (smooth && live.current.goal) || live.current.view;
    const zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, view.zoom * factor));
    const target = { zoom, x: px - ((px - view.x) * zoom) / view.zoom, y: py - ((py - view.y) * zoom) / view.zoom };
    if (smooth) return glideTo(target);
    halt();
    live.current.view = target;
    request();
  };

  const reveal = (id: string) => {
    live.current.touched = true;
    const tile = latest.current.scene.byId.get(id);
    if (!tile) return;
    const { view } = live.current;
    const space = room();
    const box = { x: tile.x * view.zoom + view.x, y: tile.y * view.zoom + view.y, w: tile.w * view.zoom, h: tile.h * view.zoom };
    const inside = box.x >= space.x && box.y >= space.y && box.x + box.w <= space.x + space.w && box.y + box.h <= space.y + space.h;
    if (inside && view.zoom >= 0.6) return;
    const zoom = Math.min(view.zoom < 0.6 ? 1 : view.zoom, space.w / tile.w, space.h / tile.h);
    glideTo({ zoom, x: space.x + (space.w - tile.w * zoom) / 2 - tile.x * zoom, y: space.y + (space.h - tile.h * zoom) / 2 - tile.y * zoom });
  };

  useImperativeHandle(props.ref, () => ({
    zoomBy: (factor) => {
      const space = room();
      zoomAt(space.x + space.w / 2, space.y + space.h / 2, factor, true);
    },
    fit: () => frame(latest.current.scene.bounds, 1),
    // Wait for the layout that includes it.
    reveal: (id) => requestAnimationFrame(() => reveal(id)),
  }));

  useLayoutEffect(() => {
    live.current.mounted = new Set([...live.current.mounted].filter((id) => scene.byId.has(id)));
    live.current.area = null;
    // Until the user moves the view, it keeps showing everything.
    if (live.current.placed && !live.current.touched) frame(scene.bounds, 1);
    paint.current();
  }, [scene, palette, selected, isDimmed]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const s = live.current;
    const measure = new ResizeObserver(() => {
      s.size = { w: el.clientWidth, h: el.clientHeight };
      // Until the user moves the view, it keeps showing everything: here at once, because the room has already changed.
      if (!s.touched) s.placed = false;
      if (s.placed) request();
      else frame(latest.current.scene.bounds, 1);
    });
    measure.observe(el);

    const at = (e: MouseEvent) => {
      const box = el.getBoundingClientRect();
      return { px: e.clientX - box.x, py: e.clientY - box.y };
    };
    const tileAt = (px: number, py: number) => {
      const { view } = s;
      const [x, y] = [(px - view.x) / view.zoom, (py - view.y) / view.zoom];
      return latest.current.scene.tiles.findLast((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : 1;
      if (e.ctrlKey || e.metaKey) {
        const { px, py } = at(e);
        return zoomAt(px, py, Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.006));
      }
      halt();
      const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
      s.view = { ...s.view, x: s.view.x - dx * unit, y: s.view.y - dy * unit };
      request();
    };

    let press: { x: number; y: number; view: Viewport; tile: Tile | undefined; moving: boolean; offset: [number, number]; slack: [number, number] } | null = null;
    let pending: { id: string; by: [number, number] } | null = null;
    let dragFrame = 0;
    const down = (e: PointerEvent) => {
      if (e.button > 1 || (e.target as Element).closest("button")) return;
      halt();
      const { px, py } = at(e);
      const tile = tileAt(px, py);
      const { hand: panOnly, options: o } = latest.current;
      const draggable = tile && !panOnly && e.button === 0 && tile.id === latest.current.selected ? tile : undefined;
      press = { x: e.clientX, y: e.clientY, view: s.view, tile: draggable, moving: false, offset: o.moved[tile?.id ?? ""] ?? [0, 0], slack: tile ? slack(tile, latest.current.scene.byId.get(tile.parent ?? "")) : [0, 0] };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!press) return;
      const [dx, dy] = [e.clientX - press.x, e.clientY - press.y];
      if (!press.moving && Math.hypot(dx, dy) < 5) return;
      press.moving = true;
      el.classList.add("panning");
      if (press.tile) {
        const zoom = s.view.zoom;
        pending = { id: press.tile.id, by: [Math.round(Math.max(-press.slack[0], dx / zoom)), Math.round(Math.max(-press.slack[1], dy / zoom))] };
        dragFrame ||= requestAnimationFrame(() => {
          dragFrame = 0;
          if (press) setDrag(pending);
        });
        return;
      }
      s.view = { ...press.view, x: press.view.x + dx, y: press.view.y + dy };
      request();
    };
    const up = (e: PointerEvent) => {
      const was = press;
      press = null;
      el.classList.remove("panning");
      if (!was) return;
      if (was.moving) {
        if (pending) latest.current.onMove(pending.id, [was.offset[0] + pending.by[0], was.offset[1] + pending.by[1]]);
        pending = null;
        setDrag(null);
        return;
      }
      if (e.type === "pointercancel") return;
      const { px, py } = at(e);
      latest.current.onSelect(tileAt(px, py) ?? null);
    };
    const twice = (e: MouseEvent) => {
      if ((e.target as Element).closest("button")) return;
      const { px, py } = at(e);
      const tile = tileAt(px, py);
      if (tile) latest.current.onActivate(tile);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("dblclick", twice);
    return () => {
      measure.disconnect();
      cancelAnimationFrame(s.frame);
      cancelAnimationFrame(s.glide);
      cancelAnimationFrame(dragFrame);
      s.frame = 0;
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("dblclick", twice);
    };
  }, []);

  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== host.current || e.ctrlKey || e.metaKey || e.altKey) return;
    const current = selected === null ? undefined : scene.byId.get(selected);
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (direction) {
      const next = neighbor(scene.tiles, current, direction[0] ?? 0, direction[1] ?? 0);
      if (next) {
        props.onSelect(next);
        reveal(next.id);
      }
    } else if (e.key === "Enter" && current) props.onActivate(current);
    else if (e.key === "Escape") props.onSelect(null);
    else if (e.key === "+" || e.key === "=") zoomAt(host.current.clientWidth / 2, host.current.clientHeight / 2, 1.25, true);
    else if (e.key === "-") zoomAt(host.current.clientWidth / 2, host.current.clientHeight / 2, 0.8, true);
    else if (e.key === "0") frame(scene.bounds, 1);
    else return;
    e.preventDefault();
  };

  const shown = scene.tiles.filter((t) => mounted.has(t.id));
  return (
    <div ref={host} className={`canvas-host ${hand ? "hand" : ""}`} tabIndex={0} role="application" onKeyDown={keys}
      aria-label="Lienzo del proyecto. Flechas para pasar de un cuadro a otro, Enter para abrir, más y menos para acercar, cero para ver todo.">
      <div ref={back} className="world">
        {shown.map((t) => (t.content.type === "open" || t.content.type === "outside-box") && <Box key={t.id} tile={t} selected={t.id === selected} />)}
      </div>
      <canvas ref={surface} className="absolute inset-0 h-full w-full" aria-hidden />
      <div ref={front} className="world">
        {shown.map((t) =>
          t.content.type === "open" || t.content.type === "outside-box" ? (
            t.content.type === "open" && <CloseButton key={t.id} tile={t} name={t.content.node.name} onClose={props.onClose} />
          ) : (
            <Placed key={t.id} project={project} tile={t} selected={t.id === selected} dimmed={isDimmed(t)} order={order.get(t.id)} uml={options.uml} />
          ),
        )}
      </div>
    </div>
  );
}

const at = (t: Tile) => ({ left: t.x, top: t.y, width: t.w, height: t.h });

const Box = memo(
  function Box({ tile: t, selected }: { tile: Tile; selected: boolean }) {
    const c = t.content;
    return (
      <div className={`folder-box ${selected ? "selected" : ""} ${c.type === "outside-box" ? "outside" : ""}`} style={at(t)}>
        <header>
          {c.type === "open" ? <Folder className="size-4 shrink-0" /> : <House className="size-4 shrink-0" />}
          <span className="ellipsis">{c.type === "open" ? c.node.name : "Fuera del proyecto"}</span>
          {c.type === "open" && <small className="font-normal">{plural(c.node.total, "archivo")}</small>}
        </header>
      </div>
    );
  },
  (a, b) => a.selected === b.selected && same(a.tile, b.tile),
);

const CloseButton = memo(
  function CloseButton({ tile: t, name, onClose }: { tile: Tile; name: string; onClose: (id: string) => void }) {
    return (
      <button type="button" className="icon-btn" style={{ left: t.x + t.w - 32, top: t.y + 4, width: 28, height: 28 }} tabIndex={-1} title="Cerrar carpeta" aria-label={`Cerrar ${name}`} onClick={() => onClose(t.id)}>
        <ChevronUp className="size-4" />
      </button>
    );
  },
  (a, b) => a.onClose === b.onClose && same(a.tile, b.tile),
);

const Placed = memo(
  function Placed({ project, tile: t, selected, dimmed, order, uml }: { project: Project; tile: Tile; selected: boolean; dimmed: boolean; order: number | undefined; uml: boolean }) {
    const c = t.content;
    const marks = { selected, dimmed, order };
    return (
      <div style={at(t)} data-tile={t.id}>
        {c.type === "file" ? <FileTile project={project} file={c.file} members={uml ? MEMBERS : 0} {...marks} />
          : c.type === "closed" ? <FolderTile project={project} node={c.node} {...marks} />
          : c.type === "group" ? <GroupTile project={project} group={c.group} {...marks} />
          : c.type === "missing" ? <MissingTile path={c.connection.to} {...marks} />
          : c.type === "outside" ? <OutsideTile path={c.path} note="Fuera del proyecto" {...marks} />
          : null}
      </div>
    );
  },
  (a, b) => a.project === b.project && a.selected === b.selected && a.dimmed === b.dimmed && a.order === b.order && a.uml === b.uml && same(a.tile, b.tile),
);

/** The layout builds new objects every time; what matters is whether anything looks different. */
const same = (a: Tile, b: Tile) => a.id === b.id && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.content.type === b.content.type;

/** The closest tile in a direction, preferring the ones straight ahead. */
function neighbor(tiles: Tile[], from: Tile | undefined, dx: number, dy: number): Tile | undefined {
  const stops = tiles.filter((t) => t.content.type !== "outside-box");
  if (!from) return stops[0];
  const center = (t: Tile) => (t.content.type === "open" ? [t.x + 100, t.y + 17] : [t.x + t.w / 2, t.y + t.h / 2]) as [number, number];
  const [x, y] = center(from);
  let best: Tile | undefined;
  let least = Infinity;
  for (const t of stops) {
    if (t.id === from.id) continue;
    const [tx, ty] = center(t);
    const ahead = (tx - x) * dx + (ty - y) * dy;
    const aside = Math.abs((tx - x) * dy) + Math.abs((ty - y) * dx);
    if (ahead <= 1 || aside > ahead * 3) continue;
    const cost = ahead + aside * 2;
    if (cost < least) [best, least] = [t, cost];
  }
  return best;
}
