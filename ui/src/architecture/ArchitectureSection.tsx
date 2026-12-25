// The architecture an agent wrote: the app only arranges it and says if it may be out of date.
import { Bot, Check, Copy, RefreshCw, TriangleAlert } from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react";
import { useCore } from "@/lib/core";
import { copy, useLoaded } from "@/lib/hooks";
import { iconNamed, toneStyle } from "@/lib/look";
import { nameOf, type Project } from "@/lib/project";
import { useRoom } from "@/lib/room";
import { when } from "@/lib/when";
import type { Architecture } from "@/types/Architecture";
import type { ArchitecturePart } from "@/types/ArchitecturePart";
import type { PartKind } from "@/types/PartKind";
import { arrange, grid, place, routes } from "./layout";

/** The top and bottom ones of a layer. */
const BORDERS = 2;
const ICONS: Record<PartKind, string> = { own: "box", data: "database", external: "cloud", user: "user" };

interface Props {
  project: Project;
  /** Another one each time the project or the tray may have changed. */
  version: unknown;
  hidden: boolean;
  onOpen: (path: string) => void;
  onNotice: (text: string) => void;
}

/** It stays mounted while hidden: coming back finds the same part selected. */
export function ArchitectureSection({ project, version, hidden, onOpen, onNotice }: Props) {
  const core = useCore();
  const { data, error } = useLoaded(core.architecture, "architecture", [version]);
  const frame = { style: hidden ? { visibility: "hidden" as const } : undefined, inert: hidden };
  const ask = async () => onNotice((await copy(data?.assignment ?? "")) ? "Copié el encargo. Pégalo a tu agente." : "No pude copiar el texto.");
  if (data?.drawing) return <div {...frame}><Drawn a={data.drawing} project={project} onOpen={onOpen} onAsk={ask} /></div>;
  const errors = data?.errors ?? [];
  return (
    <div {...frame}>
      <div className="wide alone"><div className="wide-list"><section className="sheet"><header className="lead">
        <div>
          <h1>Arquitectura y tecnología</h1>
          {error && <p className="text-error!" role="alert">{error}</p>}
          {data && !errors.length && <p>Este proyecto todavía no tiene diagrama. Lo escribe tu agente: copia el encargo y pégaselo. Lo que haga llega a Propuestas, y al aceptarlo se dibuja aquí.</p>}
          {errors.length > 0 && <p>No puedo dibujar el diagrama porque su archivo tiene errores. Corrígelo o pídele a tu agente uno nuevo.</p>}
        </div>
        {data && <button type="button" className={`btn ${errors.length ? "" : "primary"}`} onClick={ask}><Copy className="size-4" />Copiar el encargo</button>}
      </header>
        {errors.map((e, n) => <div key={n} className="notice"><TriangleAlert /><p>Línea {e.line}: {e.message} {e.fix}</p></div>)}
      </section></div></div>
    </div>
  );
}

function Drawn({ a, project, onOpen, onAsk }: { a: Architecture; project: Project; onOpen: (path: string) => void; onAsk: () => void }) {
  const narrow = useRoom().width < 1180;
  const [chosen, setChosen] = useState<string | null>(null);
  const part = a.parts.find((p) => p.id === chosen);
  const checked = a.date ? Date.parse(a.date) : Number.NaN;
  const nameOfPart = (id: string) => a.parts.find((p) => p.id === id)?.name ?? id;
  const source = (path: string) => project.find(path)
    ? <button type="button" className="source" title={`Ver ${path}`} onClick={() => onOpen(path)}>{nameOf(path)}</button>
    : <span className="source" title={path}>{nameOf(path)}</span>;
  return (
    <div className="arch">
      <Diagram a={a} chosen={part?.id ?? null} onChoose={setChosen} />
      <aside className="arch-side">
        <div>
          <h1 className="mb-2 text-[17px] font-semibold">Arquitectura y tecnología</h1>
          <p className="flex flex-wrap gap-1.5">
            {a.author && <span className="tag"><Bot />Hecho por {a.author}</span>}
            {!Number.isNaN(checked) && <span className={a.outdated.length ? "tag" : "tag ok"}><Check />Comprobado {on(checked)}</span>}
          </p>
        </div>
        {a.outdated.length > 0 && (
          <div className="flex gap-2.5" role="status">
            <RefreshCw className="mt-0.5 size-4 shrink-0 text-warning" />
            <div>
              <p>Puede estar desactualizado</p>
              <small className="block">{list(a.outdated.map((s) => <code key={s} title={s}>{nameOf(s)}</code>))} {a.outdated.length === 1 ? "cambió" : "cambiaron"} después de este diagrama. Pídele a tu agente que lo revise.</small>
              <button type="button" className="btn mt-2" onClick={onAsk}><Copy className="size-4" />Copiar el encargo</button>
            </div>
          </div>
        )}
        {part && (
          <section className="sheet px-4 py-3" aria-label={part.name}>
            <h2 className="heading">{part.name}</h2>
            {part.technology && <p className="text-soft">{part.technology}</p>}
            {part.source && <p>{source(part.source)}</p>}
            {a.flows.filter((f) => f.from === part.id).map((f, n) => <p key={`to${n}`} className="mt-1">→ {nameOfPart(f.to)}{f.text && <span className="text-soft">: {f.text}</span>}</p>)}
            {a.flows.filter((f) => f.to === part.id).map((f, n) => <p key={`from${n}`} className="mt-1">← {nameOfPart(f.from)}{f.text && <span className="text-soft">: {f.text}</span>}</p>)}
          </section>
        )}
        {a.technologies.length > 0 && (
          <table>
            <thead><tr><th>Tecnología</th><th>Versión</th>{!narrow && <th>De dónde sale</th>}</tr></thead>
            <tbody>{a.technologies.map((t) => <tr key={`${t.name} ${t.source}`}><td className="font-semibold">{t.name}</td><td>{t.version || <span className="text-soft">Sin declarar</span>}</td>{!narrow && <td>{source(t.source)}</td>}</tr>)}</tbody>
          </table>
        )}
        {!narrow && <section><h2 className="heading mb-2">Así lo lee un agente</h2><div className="agent-text selectable">{a.text}</div></section>}
      </aside>
    </div>
  );
}

function Diagram({ a, chosen, onChoose }: { a: Architecture; chosen: string | null; onChoose: (id: string | null) => void }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [labels, setLabels] = useState<number[]>([]);
  useEffect(() => {
    if (!host) return;
    const watch = new ResizeObserver(() => setWidth(host.clientWidth));
    watch.observe(host);
    return () => watch.disconnect();
  }, [host]);
  const { columns, label } = grid(width);
  // The slow part: only when there is room for more or fewer.
  const cells = useMemo(() => place(a.layers, a.parts, a.flows, columns), [a, columns]);
  const { bands, boxes, height } = useMemo(() => arrange(a.layers, a.parts, cells, width, labels), [a, cells, width, labels]);
  useEffect(() => {
    const texts = [...(host?.querySelectorAll<HTMLElement>(".arch-band > div") ?? [])];
    // Also when the font arrives or the column gets narrower.
    const watch = new ResizeObserver(() => setLabels(texts.map((t) => Math.ceil(t.getBoundingClientRect().height) + BORDERS)));
    for (const t of texts) watch.observe(t);
    return () => watch.disconnect();
  }, [host, a, width > 0]);
  const lines = useMemo(() => routes(a.flows, boxes), [a, boxes]);
  const strong = (id: string) => id === chosen;
  const ordered = [...lines].sort((x, y) => Number(strong(x.flow.from) || strong(x.flow.to)) - Number(strong(y.flow.from) || strong(y.flow.to)));
  return (
    <div ref={setHost} className="arch-map" style={{ height, "--label": `${label}px` } as CSSProperties} onClick={(e) => { if (!(e.target as Element).closest("button")) onChoose(null); }}>
      {width > 0 && (
        <>
          {bands.map((b) => <section key={b.layer.name} className="arch-band" style={{ left: b.x, top: b.y, width: b.w, height: b.h }}><div><h2>{b.layer.name}</h2>{b.layer.description && <p>{b.layer.description}</p>}</div></section>)}
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            {ordered.map((r, n) => {
              const on = strong(r.flow.from) || strong(r.flow.to);
              const color = on ? "var(--brand)" : "var(--line-2)";
              return <g key={n}><path d={r.d} fill="none" stroke={color} strokeWidth={on ? 2.25 : 1.75} /><path d="M-7 -3.5 0 0 -7 3.5z" fill={color} transform={`translate(${r.end}) rotate(${r.angle})`} /></g>;
            })}
          </svg>
          {a.parts.map((p) => {
            const b = boxes.get(p.id);
            return b && <PartTile key={p.id} part={p} box={b} on={p.id === chosen} onClick={() => onChoose(p.id === chosen ? null : p.id)} />;
          })}
        </>
      )}
    </div>
  );
}

function PartTile({ part, box, on, onClick }: { part: ArchitecturePart; box: { x: number; y: number; w: number; h: number }; on: boolean; onClick: () => void }) {
  const Icon = iconNamed(part.icon ?? ICONS[part.kind]);
  return (
    <button type="button" className="arch-part" data-kind={part.kind} aria-pressed={on} title={part.technology ? `${part.name}: ${part.technology}` : part.name} style={{ ...toneStyle(part.color), left: box.x, top: box.y, width: box.w, height: box.h }} onClick={onClick}>
      <span className="tile-badge">{part.badge ?? <Icon />}</span>
      <span><b>{part.name}</b>{part.technology && <small>{part.technology}</small>}</span>
    </button>
  );
}

/** «hoy 11:42», «el 18 de diciembre». */
const on = (at: number) => { const text = when(at); return /^\d/.test(text) ? `el ${text}` : text; };

const list = (items: ReactNode[]) => items.map((x, i) => [i === 0 ? "" : i === items.length - 1 ? " y " : ", ", x]);
