// A card or an epic, open: everything is corrected in its place, and it is saved by itself.
import { Check, ClipboardCheck, Copy, Eye, FlaskConical, Footprints, GitCommitHorizontal, GripVertical, Layers, type LucideIcon, Maximize2, MessageSquareText, Minimize2, OctagonAlert, PanelsTopLeft, Plus, Trash2, TriangleAlert, Unlink, X, Bot, Hash } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, type ReactNode, type TextareaHTMLAttributes, useId, useLayoutEffect, useRef, useState } from "react";
import { plural, toneStyle } from "@/lib/look";
import { MarkdownBox } from "@/markdown/MarkdownText";
import type { WorkCard } from "@/types/WorkCard";
import type { WorkEpic } from "@/types/WorkEpic";
import type { WorkItem } from "@/types/WorkItem";
import type { WorkKind } from "@/types/WorkKind";
import type { WorkLinkKind } from "@/types/WorkLinkKind";
import type { WorkPriority } from "@/types/WorkPriority";
import type { WorkText } from "@/types/WorkText";
import { Add, Kind, Priority, Progress, Ring } from "./cards";
import type { Ready } from "./ready";
import { doneName } from "./useWork";
import { ago, BACKLOG, criteriaWords, doneOf, epicOf, fieldWords, KINDS, LINKS, nameOf, pasted, PRIORITIES, put, reordered, split, stateName, stateOf, statesOf, tagsOf, toState } from "./work";

export const LINK_ICONS: Record<WorkLinkKind, LucideIcon> = { prompt: MessageSquareText, spec: ClipboardCheck, mockup: PanelsTopLeft, tdd: FlaskConical, commit: GitCommitHorizontal };
const STORY = "**Como** quien usa esto, **quiero** qué necesita, **para** qué le sirve.";

/** As tall as what it says. */
function Grown({ value, onText, ...rest }: { value: string; onText: (text: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, width]);
  return <textarea ref={box} rows={1} value={value} onChange={(e) => onText(e.target.value)} {...rest} />;
}

interface Of { w: Ready; card: WorkCard }
const writes = ({ w, card }: Of) => (change: Partial<WorkText>) => w.cards.write(card.id, change);

function Head(of: Of) {
  const { card } = of;
  const write = writes(of);
  return (
    <>
      <div className="wk-top"><Kind card={card} />
        <select className="wk-pick plain" aria-label="Tipo" value={card.text.kind} onChange={(e) => write({ kind: e.target.value as WorkKind })}>{(Object.keys(KINDS) as WorkKind[]).map((k) => <option key={k} value={k}>{KINDS[k].name}</option>)}</select>
      </div>
      <Grown className="wk-title" aria-label="Título" value={card.text.title} onText={(text) => write({ title: text.replace(/\s*\n\s*/g, " ") })} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
    </>
  );
}

function MoveTo({ w, card }: Of) {
  return (
    <div className="wk-move" role="group" aria-label="Estado">
      {statesOf(w.board).map((id) => <button type="button" key={id} aria-pressed={stateOf(card) === id} onClick={() => { if (stateOf(card) !== id) void w.acts.move(card.id, { to: toState(id), epic: null, spot: "usual" }); }}><Ring board={w.board} of={id} />{stateName(w.board, id)}</button>)}
    </div>
  );
}

const Notice = ({ icon: Icon, bad, title, children, acts }: { icon: LucideIcon; bad?: boolean; title: string; children?: ReactNode; acts?: ReactNode }) => (
  <div className="wk-notice" data-bad={bad || undefined}><Icon aria-hidden /><div><b>{title}</b>{children}</div>{acts}</div>
);

/** Somebody else changed the same thing while it was being written. */
function Clash({ fields, onSolve }: { fields: readonly string[] | null; onSolve: (mine: boolean) => void }) {
  if (!fields) return null;
  return (
    <Notice icon={TriangleAlert} bad title="Cambió por fuera mientras escribías" acts={<span className="wk-notice-acts"><button type="button" className="btn small" onClick={() => onSolve(false)}>Usar lo de fuera</button><button type="button" className="btn primary small" onClick={() => onSolve(true)}>Dejar lo mío</button></span>}>
      <small>Es {fieldWords(fields)}. Lo tuyo sigue aquí y no se ha guardado.</small>
    </Notice>
  );
}

function Notices(of: Of) {
  const { w, card } = of;
  const write = writes(of);
  const reason = useRef<HTMLInputElement>(null);
  const { blocked, note } = card.text;
  const before = useRef(blocked);
  useLayoutEffect(() => {
    if (before.current === null && blocked === "") reason.current?.focus();
    before.current = blocked;
  }, [blocked]);
  return (
    <>
      <Clash fields={w.cards.clash(card.id)} onSolve={(mine) => void w.cards.solve(card.id, mine)} />
      {card.repeated && <Notice icon={Hash} title={`Hay otra tarjeta con el número ${card.number}`} acts={<button type="button" className="btn small" onClick={() => void w.acts.renumber(card.id)}>Darle otro</button>}><small>Se crearon en dos computadoras. No se perdió ninguna.</small></Notice>}
      {card.state === w.board.reach && (
        <Notice icon={card.by ? Bot : Eye} title={card.by ? `${card.by} la dejó aquí ${card.since === null ? "" : ago(card.since)}`.trim() : "Lista para que la revises"}
          acts={<button type="button" className="btn primary small" onClick={() => void w.acts.move(card.id, { to: { state: doneOf(w.board) }, epic: null, spot: "usual" })}><Check className="size-4" />Pasar a {doneName(w.board)}</button>}>
          <small>{criteriaWords(card.text)}</small>
        </Notice>
      )}
      {blocked !== null && (
        <Notice icon={OctagonAlert} bad title="Bloqueada" acts={<button type="button" className="btn small" onClick={() => write({ blocked: null })}>Quitar</button>}>
          <input ref={reason} className="wk-bare" value={blocked} placeholder="Por qué" aria-label="Por qué está bloqueada" onChange={(e) => write({ blocked: e.target.value })} />
        </Notice>
      )}
      {note !== null && <Notice icon={Footprints} title="En qué quedó" acts={<button type="button" className="btn small" onClick={() => write({ note: null })}>Quitar</button>}><small className="selectable">{note}</small></Notice>}
    </>
  );
}

function Data(of: Of) {
  const { w, card } = of;
  const write = writes(of);
  const t = card.text;
  return (
    <div className="wk-data">
      <label>Épica
        <select className="field" value={t.epic ?? ""} onChange={(e) => void w.acts.move(card.id, { to: null, epic: e.target.value, spot: "usual" })}>
          <option value="">Ninguna</option>{w.view.epics.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
      </label>
      <label>Prioridad
        <select className="field" value={t.priority ?? ""} onChange={(e) => write({ priority: (e.target.value || null) as WorkPriority | null })}>
          <option value="">Sin marcar</option>{(Object.keys(PRIORITIES) as WorkPriority[]).map((p) => <option key={p} value={p}>{PRIORITIES[p]}</option>)}
        </select>
      </label>
      {w.board.options.points && <label>Puntos<input className="field" type="number" min={0} max={999} value={t.points ?? ""} onChange={(e) => write({ points: e.target.value === "" ? null : Math.min(999, Math.max(0, Math.round(Number(e.target.value)))) })} /></label>}
      <Tags all={tagsOf(w.all)} mine={t.tags} onChange={(tags) => write({ tags })} />
    </div>
  );
}

function Tags({ all, mine, onChange }: { all: readonly string[]; mine: readonly string[]; onChange: (tags: string[]) => void }) {
  const [typed, setTyped] = useState("");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const add = () => {
    const next = typed.split(",").map((x) => x.trim()).filter((x) => x && !mine.includes(x));
    if (next.length) onChange([...mine, ...new Set(next)]);
    setTyped("");
  };
  return (
    <div className="wk-tags"><span id={`${id}-n`}>Etiquetas</span>
      <div role="group" aria-labelledby={`${id}-n`}>
        {mine.map((x) => <span key={x} className="tag">{x}<button type="button" aria-label={`Quitar ${x}`} onClick={() => { onChange(mine.filter((y) => y !== x)); input.current?.focus(); }}><X /></button></span>)}
        <form onSubmit={(e) => { e.preventDefault(); add(); }}><input ref={input} className="wk-bare" list={id} value={typed} placeholder="Agregar" aria-label="Agregar una etiqueta" autoComplete="off" onChange={(e) => setTyped(e.target.value)} onBlur={add} /></form>
        <datalist id={id}>{all.filter((x) => !mine.includes(x)).map((x) => <option key={x} value={x} />)}</datalist>
      </div>
    </div>
  );
}

function About(of: Of) {
  const { card } = of;
  const write = writes(of);
  return (
    <section><h3>De qué trata</h3>
      <MarkdownBox small key={card.id} value={card.text.about} label={`De qué trata ${nameOf(card)}`} placeholder="Escribe de qué trata" onChange={(about) => write({ about })} />
      {card.text.kind === "story" && !card.text.about.trim() && <button type="button" className="wk-link" onClick={() => write({ about: STORY })}>Empezar con «Como… quiero… para…»</button>}
    </section>
  );
}

/** Lines with their box. Enter adds another, an empty one goes away, and each one has a handle. */
function Items({ title, items, add, empty, onChange }: { title: string; items: readonly WorkItem[]; add: string; empty: string; onChange: (items: WorkItem[]) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const section = useRef<HTMLElement>(null);
  const next = useRef<{ at: number; caret: "start" | "end" } | "add" | null>(null);
  const [held, setHeld] = useState<{ from: number; to: number } | null>(null);
  useLayoutEffect(() => {
    const to = next.current;
    next.current = null;
    if (to === "add") return section.current?.querySelector<HTMLElement>(".wk-add input")?.focus();
    const box = to && list.current?.querySelectorAll("textarea")[to.at];
    if (!box) return;
    box.focus();
    const at = to.caret === "end" ? box.value.length : 0;
    box.setSelectionRange(at, at);
  });
  const change = (all: WorkItem[], then: typeof next.current = null) => { next.current = then; onChange(all); };
  const shown = held ? reordered(items, held.from, held.to) : items;
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>, i: number) => {
    if (e.nativeEvent.isComposing) return;
    const box = e.currentTarget;
    if (e.key === "Enter") {
      e.preventDefault();
      change(split(items, i, box.selectionStart), { at: i + 1, caret: "start" });
    } else if (e.key === "Backspace" && box.value === "") {
      e.preventDefault();
      change(items.toSpliced(i, 1), items.length === 1 ? "add" : { at: Math.max(0, i - 1), caret: "end" });
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const to = i + (e.key === "ArrowUp" ? -1 : 1);
      if (items[to]) change(reordered(items, i, to), { at: to, caret: "end" });
    }
  };
  /** The one that is over the middle of the others. */
  const over = (e: PointerEvent) => [...(list.current?.children ?? [])].filter((li, i) => { const r = li.getBoundingClientRect(); return i !== held?.to && e.clientY > r.top + r.height / 2; }).length;
  const done = items.filter((c) => c.done).length;
  return (
    <section ref={section}><h3>{title}{items.length > 0 && <small> {done} de {items.length}</small>}</h3>
      <ul ref={list} className="wk-items">
        {shown.map((it, i) => (
          <li key={i} data-held={held?.to === i || undefined}>
            <button type="button" role="checkbox" aria-checked={it.done} aria-label={it.text || `${title}, ${i + 1}`} onClick={() => onChange(items.map((x, n) => (n === i ? { ...x, done: !x.done } : x)))}>{it.done && <Check aria-hidden />}</button>
            <Grown value={it.text} aria-label={`${title}, ${i + 1}`} onText={(text) => onChange(items.map((x, n) => (n === i ? { ...x, text: text.replace(/\n/g, " ") } : x)))} onKeyDown={(e) => keys(e, i)}
              onPaste={(e) => { const all = pasted(e.clipboardData.getData("text")); if (all.length < 2) return; e.preventDefault(); const at = it.text.trim() ? i + 1 : i; change(put(it.text.trim() ? items : items.toSpliced(i, 1), at, all), { at: at + all.length - 1, caret: "end" }); }} />
            <span className="wk-grip" title="Arrastra para ordenar, o Alt y flechas" onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setHeld({ from: i, to: i }); }}
              onPointerMove={(e) => { if (held) { const to = over(e); if (to !== held.to) setHeld({ ...held, to }); } }} onPointerUp={() => { if (held) { if (held.from !== held.to) onChange(reordered(items, held.from, held.to)); setHeld(null); } }} onPointerCancel={() => setHeld(null)}><GripVertical aria-hidden /></span>
            <button type="button" className="icon-btn wk-x" aria-label={`Quitar: ${it.text || i + 1}`} onClick={() => change(items.toSpliced(i, 1), "add")}><X /></button>
          </li>
        ))}
      </ul>
      <Add label={items.length ? add : empty} several onAdd={(texts) => change(put(items, items.length, texts), "add")} />
    </section>
  );
}

const Criteria = (of: Of) => <Items title="Criterios de aceptación" items={of.card.text.criteria} add="Agregar un criterio" empty="¿Cómo se sabe que está lista?" onChange={(criteria) => writes(of)({ criteria })} />;
/** A loose task isn't split again, but what it already had is seen. */
const Tasks = (of: Of) => of.card.text.kind === "task" && !of.card.text.tasks.length ? null : <Items title="Tareas" items={of.card.text.tasks} add="Agregar una tarea" empty="Dividir en tareas" onChange={(tasks) => writes(of)({ tasks })} />;

function Links(of: Of) {
  const { w, card } = of;
  const { links } = card.text;
  return (
    <section><h3>Enlaces</h3>
      <ul className="wk-links">
        {links.map((l, i) => {
          const Icon = LINK_ICONS[l.kind];
          const target = w.targets?.find((t) => t.kind === l.kind && t.to === l.to);
          // The history that Git keeps here may not have an old commit: not finding it says nothing.
          const gone = w.targets !== null && !target && l.kind !== "commit";
          return (
            <li key={`${l.kind} ${l.to}`}>
              <button type="button" disabled={gone} title={l.to} onClick={() => w.onGo(l)}>
                {gone ? <Unlink aria-hidden /> : <Icon aria-hidden />}
                <span><small>{LINKS[l.kind]}{target?.tasks && `: ${target.tasks[0]} de ${target.tasks[1]} tareas`}{gone && <b> Ya no está</b>}</small>{l.kind === "commit" ? <><code>{l.to.slice(0, 7)}</code> {target?.title}</> : (target?.title ?? l.to)}</span>
              </button>
              <button type="button" className="icon-btn wk-x" aria-label={`Quitar el enlace a ${target?.title ?? l.to}`} onClick={() => writes(of)({ links: links.toSpliced(i, 1) })}><X /></button>
            </li>
          );
        })}
      </ul>
      <div className="wk-link-to">{(Object.keys(LINKS) as WorkLinkKind[]).map((k) => <button type="button" key={k} aria-label={`Enlazar ${LINKS[k]}`} onClick={() => w.set({ dialog: { ask: "link", id: card.id, kind: k } })}><Plus aria-hidden />{LINKS[k]}</button>)}</div>
    </section>
  );
}

function Foot(of: Of) {
  const { w, card } = of;
  return (
    <footer className="wk-foot">
      <button type="button" className="btn primary" data-focus="prompt" onClick={() => w.set({ dialog: { ask: "prompt", id: card.id } })}><Copy className="size-4" />Copiar como prompt</button>
      <span className="wk-grow" />
      {card.text.blocked === null && <button type="button" className="btn plain" onClick={() => writes(of)({ blocked: "" })}><OctagonAlert className="size-4" />Bloquear</button>}
      <button type="button" className="icon-btn" aria-label="Quitar la tarjeta" title="Quitar" onClick={() => void w.acts.remove(card.id)}><Trash2 className="size-4" /></button>
    </footer>
  );
}

function EpicBody({ w, epic }: { w: Ready; epic: WorkEpic }) {
  const mine = w.all.filter((c) => c.text.epic === epic.id);
  const last = doneOf(w.board);
  const order = [...w.board.states.map((s) => s.id).filter((id) => id !== last).reverse(), BACKLOG, last];
  const write = (change: Partial<Pick<WorkEpic, "title" | "goal">>) => w.epics.write(epic.id, change);
  return (
    <>
      <div className="wk-top" style={toneStyle(epic.tone)}><span className="wk-kind" data-kind="epic"><Layers aria-hidden />Épica {epic.number}</span></div>
      <Grown className="wk-title" aria-label="Nombre de la épica" value={epic.title} onText={(text) => write({ title: text.replace(/\s*\n\s*/g, " ") })} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      <Progress view={w.view} epic={epic.id} />
      <Clash fields={w.epics.clash(epic.id)} onSolve={(mine) => void w.epics.solve(epic.id, mine)} />
      <section><h3>Para qué</h3><MarkdownBox small key={epic.id} value={epic.goal} label={`Para qué es la épica ${epic.number}`} placeholder="Escribe para qué es" onChange={(goal) => write({ goal })} /></section>
      {order.map((id) => {
        const some = mine.filter((c) => stateOf(c) === id);
        return some.length > 0 && (
          <section key={id}><h3 className="wk-with-ring"><Ring board={w.board} of={id} />{stateName(w.board, id)}<small>{some.length}</small></h3>
            <ul className="wk-short">{some.map((c) => <li key={c.id}><button type="button" onClick={() => w.acts.open({ at: "card", id: c.id })}><Kind card={c} /><span>{c.text.title}</span>{c.text.blocked !== null && <span className="wk-stop" title="Bloqueada"><OctagonAlert aria-label="Bloqueada" /></span>}<Priority of={c.text.priority} /></button></li>)}</ul>
          </section>
        );
      })}
      <section><Add label="Agregar una HU a esta épica" onAdd={([typed]) => void w.acts.add(typed!, BACKLOG, epic.id)} /></section>
    </>
  );
}

export function EpicList({ w }: { w: Ready }) {
  return (
    <>
      <h2 className="title">Épicas</h2>
      <ul className="wk-short">
        {w.view.epics.map((e) => <li key={e.id}><button type="button" onClick={() => w.acts.open({ at: "epic", id: e.id })}><span className="wk-kind" data-kind="epic" style={toneStyle(e.tone)}><Layers aria-hidden />{e.number}</span><span>{e.title}<Progress view={w.view} epic={e.id} /></span><small>{w.all.filter((c) => epicOf(c) === e.id).length}</small></button></li>)}
        {!w.view.epics.length && <li><p>Todavía no hay. Una épica junta varias HU del mismo tema.</p></li>}
      </ul>
      <button type="button" className="btn small" onClick={() => w.set({ dialog: { ask: "epic" } })}><Plus className="size-4" />Nueva épica</button>
    </>
  );
}

/** At the side of the columns, always beside the list, or in the middle of the screen. */
export function Sheet({ w, place }: { w: Ready; place: "side" | "reading" | "big" }) {
  const { card, epic } = w;
  if (card) {
    const of = { w, card };
    return (
      <>
        {place === "big" ? (
          <div className="wk-scroll wk-pages" key={card.id}>
            <div><Head {...of} /><Notices {...of} /><About {...of} /><Criteria {...of} /><Tasks {...of} /></div>
            <div><MoveTo {...of} /><Data {...of} /><Links {...of} /></div>
          </div>
        ) : (
          <div className="wk-scroll" key={card.id}>
            <Head {...of} /><Notices {...of} /><MoveTo {...of} />
            {place === "side" && <Data {...of} />}
            <About {...of} /><Criteria {...of} /><Tasks {...of} /><Links {...of} />
            {place === "reading" && <Data {...of} />}
          </div>
        )}
        <Foot {...of} />
      </>
    );
  }
  if (!epic) return null;
  return (
    <>
      <div className="wk-scroll" key={epic.id}><EpicBody w={w} epic={epic} /></div>
      <footer className="wk-foot"><small>{plural(w.all.filter((c) => c.text.epic === epic.id).length, "tarjeta")}</small><span className="wk-grow" /><button type="button" className="btn plain" title="Sus tarjetas se conservan, sin épica" onClick={() => void w.acts.removeEpic(epic.id)}><Trash2 className="size-4" />Quitar la épica</button></footer>
    </>
  );
}

/** What is open, over everything else. */
export function BigSheet({ w, onShrink }: { w: Ready; onShrink?: () => void }) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true }); }, []);
  const away = onShrink ?? (() => w.acts.open(null));
  return (
    <>
      <div className="wk-veil" onClick={away} />
      <article ref={box} className="panel wk-big" tabIndex={-1} aria-label={w.card ? nameOf(w.card) : "Épica"}>
        <Corner big onSize={onShrink} onClose={() => w.acts.open(null)} />
        <Sheet w={w} place="big" />
      </article>
    </>
  );
}

export function Corner({ big, onSize, onClose }: { big?: boolean; onSize?: () => void; onClose?: () => void }) {
  const name = big ? "Regresar al lado" : "Ver en grande";
  return (
    <span className="wk-corner">
      {onSize && <button type="button" className="icon-btn" data-focus="size" aria-label={name} title={name} onClick={onSize}>{big ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</button>}
      {onClose && <button type="button" className="icon-btn" aria-label="Cerrar" title="Cerrar" onClick={onClose}><X className="size-4" /></button>}
    </span>
  );
}
