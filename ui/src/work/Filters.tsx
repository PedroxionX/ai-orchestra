// What is searched, what brings the cards together and which view it is.
import { Flag, Rows3, Search, Shapes, SlidersHorizontal, SquareKanban, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import type { Ready } from "./ready";
import { BLOCKED, type By, type Filter, isFiltering, type Look, NO_EPIC, NO_FILTER, ofSprint, points, stateName, statesOf, tagsOf } from "./work";

export const LOOKS: readonly [Look, string, typeof Shapes][] = [["columns", "Columnas", SquareKanban], ["desk", "Mesa", Shapes], ["rows", "Lista", Rows3]];
const BYS: readonly [By, string][] = [["state", "Estado"], ["epic", "Épica"]];

export function Filters({ w, epic = true }: { w: Ready; epic?: boolean }) {
  const { filter: f, look } = w.screen;
  const change = (next: Partial<Filter>) => w.set({ filter: { ...f, ...next } });
  const pick = (name: string, value: string | null, none: string, all: readonly (readonly [string, string])[], onPick: (v: string | null) => void) => (
    <select className="wk-pick" data-on={value !== null || undefined} aria-label={name} value={value ?? ""} onChange={(e) => onPick(e.target.value || null)}>
      <option value="">{none}</option>{all.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  );
  return (
    <>
      <span className="wk-by" role="group" aria-label="Agrupar por"><small>Agrupar por</small>
        <span className="seg">{BYS.map(([id, name]) => <button type="button" key={id} aria-pressed={w.by === id} onClick={() => w.set((s) => ({ by: { ...s.by, [look]: id } }))}>{name}</button>)}</span>
      </span>
      <label className="wk-search"><Search className="size-4" aria-hidden /><input data-focus="search" value={f.query} placeholder="Buscar" aria-label="Buscar una tarjeta" autoComplete="off" onChange={(e) => change({ query: e.target.value })} /></label>
      {epic && pick("Filtrar por épica", f.epic, "Todas las épicas", [...w.view.epics.map((e) => [e.id, e.title] as const), [NO_EPIC, "Sin épica"]], (v) => change({ epic: v }))}
      {pick("Filtrar por etiqueta", f.tag, "Etiquetas", tagsOf(w.all).map((x) => [x, x]), (v) => change({ tag: v }))}
      {pick("Filtrar por estado", f.state, "Todos los estados", [...statesOf(w.board).map((id) => [id, stateName(w.board, id)] as const), [BLOCKED, "Bloqueadas"]], (v) => change({ state: v }))}
      {isFiltering(f) && <><span className="wk-count" role="status">{w.all.filter(w.passes).length} de {w.all.length}</span><button type="button" className="btn plain small wk-short-btn" aria-label="Quitar filtros" title="Quitar filtros" onClick={() => { w.focus.current = "search"; w.set({ filter: NO_FILTER }); }}><X className="size-4" /><span>Quitar filtros</span></button></>}
    </>
  );
}

export const StatesButton = ({ w, className = "btn small wk-short-btn", bare }: { w: Ready; className?: string; bare?: boolean }) => (
  <button type="button" className={className} title="Estados y opciones" aria-label="Estados" onClick={() => w.set({ dialog: { ask: "states" } })}><SlidersHorizontal className="size-4" />{!bare && <span>Estados</span>}</button>
);

export function Views({ w, short }: { w: Ready; short?: boolean }) {
  return LOOKS.map(([id, name, Icon]) => {
    const on = w.screen.look === id;
    return <button type="button" key={id} className="nav" aria-label={name} title={name} aria-current={on ? "page" : undefined} data-focus={`look-${id}`} onClick={() => w.set({ look: id, pile: false })}><Icon className="size-4" />{(!short || on) && name}</button>;
  });
}

const day = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString("es-MX", { day: "numeric", month: "long" });

/** The sprint, when they are turned on. */
export function Sprint({ w }: { w: Ready }) {
  const [form, setForm] = useState({ name: "", goal: "", ends: "" });
  const { sprint, board } = w.view;
  if (!board.options.sprints) return null;
  if (!sprint) {
    const start = (e: FormEvent) => {
      e.preventDefault();
      if (!form.name.trim()) return;
      void w.acts.startSprint({ name: form.name.trim(), goal: form.goal.trim(), ends: form.ends || null });
      setForm({ name: "", goal: "", ends: "" });
    };
    return (
      <form className="wk-sprint" onSubmit={start}><Flag className="size-4" aria-hidden />
        <input className="field" value={form.name} placeholder="Nombre del sprint" aria-label="Nombre del sprint" onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="field wk-grow" value={form.goal} placeholder="Qué quieres lograr" aria-label="Objetivo del sprint" onChange={(e) => setForm({ ...form, goal: e.target.value })} />
        <input className="field" type="date" value={form.ends} aria-label="Hasta cuándo" title="Hasta cuándo" onChange={(e) => setForm({ ...form, ends: e.target.value })} />
        <button type="submit" className="btn primary small" disabled={!form.name.trim()}>Empezar</button>
      </form>
    );
  }
  const { done, all } = ofSprint(w.view);
  return (
    <div className="wk-sprint"><Flag className="size-4" aria-hidden />
      <p className="wk-grow"><b>{sprint.name}</b> {sprint.goal}</p>
      {sprint.ends && <span>Hasta el {day(sprint.ends)}</span>}
      <b>{board.options.points ? `${points(done)} de ${points(all)} puntos` : `${done.length} de ${all.length}`}</b>
      <button type="button" className="btn small" onClick={() => w.set({ dialog: { ask: "sprint" } })}>Terminar</button>
    </div>
  );
}

