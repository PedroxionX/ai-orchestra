// What the three views share about the cards, without drawing anything.
import type { WorkBoard } from "../types/WorkBoard";
import type { WorkCard } from "../types/WorkCard";
import type { WorkEpic } from "../types/WorkEpic";
import type { WorkItem } from "../types/WorkItem";
import type { WorkKind } from "../types/WorkKind";
import type { WorkLinkKind } from "../types/WorkLinkKind";
import type { WorkMove } from "../types/WorkMove";
import type { WorkPriority } from "../types/WorkPriority";
import type { WorkSpot } from "../types/WorkSpot";
import type { WorkText } from "../types/WorkText";
import type { WorkView } from "../types/WorkView";
import { when } from "../lib/when.ts";
import { plain } from "../lib/words.ts";

export type Look = "columns" | "desk" | "rows";
export type By = "state" | "epic";

/** They can't be the key of a state or the file of an epic. */
export const BACKLOG = "*backlog";
export const BLOCKED = "*blocked";
export const NO_EPIC = "*none";

export const KINDS: Record<WorkKind, { short: string; name: string }> = {
  story: { short: "HU", name: "Historia de usuario" },
  task: { short: "Tarea", name: "Tarea suelta" },
  bug: { short: "Falla", name: "Falla" },
};
export const PRIORITIES: Record<WorkPriority, string> = { high: "Alta", medium: "Media", low: "Baja" };
export const LINKS: Record<WorkLinkKind, string> = { prompt: "Prompt", spec: "Spec", mockup: "Mockup", tdd: "TDD", commit: "Commit" };

export const nameOf = (c: Pick<WorkCard, "number"> & { text: Pick<WorkText, "kind"> }) => `${KINDS[c.text.kind].short} ${c.number}`;

const PREFIXES: Record<string, WorkKind> = { hu: "story", tarea: "task", falla: "bug" };
/** «falla: no abre» is a bug called «no abre». */
export function parsed(typed: string): { kind: WorkKind; title: string } {
  const [, prefix, rest] = typed.trim().match(/^(hu|tarea|falla)\s*:\s*(\S.*)$/i) ?? [];
  return prefix && rest ? { kind: PREFIXES[prefix.toLowerCase()]!, title: rest } : { kind: "story", title: typed.trim() };
}

/* ===== States ===== */
export const stateOf = (c: WorkCard) => c.state ?? BACKLOG;
export const epicOf = (c: WorkCard) => c.text.epic ?? NO_EPIC;
export const doneOf = (b: WorkBoard) => b.states.at(-1)!.id;
export const firstOf = (b: WorkBoard) => b.states[0]!.id;
/** The backlog and then the columns. */
export const statesOf = (b: WorkBoard) => [BACKLOG, ...b.states.map((s) => s.id)];
export const stateName = (b: WorkBoard, id: string) => (id === BACKLOG ? "Backlog" : (b.states.find((s) => s.id === id)?.name ?? ""));
export const roleOf = (b: WorkBoard, id: string) => (id === doneOf(b) ? "done" : id === b.reach ? "reach" : null);
/** How far it is, from 0 to 1. `null` in the backlog. */
export function farOf(b: WorkBoard, id: string): number | null {
  const at = b.states.findIndex((s) => s.id === id);
  return at < 0 ? null : at / (b.states.length - 1);
}
export const isOver = (b: WorkBoard, id: string, count: number) => {
  const limit = b.options.limits ? b.states.find((s) => s.id === id)?.limit : null;
  return limit != null && count > limit;
};

/* ===== What is in sight ===== */
/** Without the ones that nobody has accepted: they are not work yet. */
export const accepted = (v: WorkView) => v.cards.filter((c) => c.proposal === null);
export const proposed = (v: WorkView) => v.cards.filter((c) => c.proposal !== null);
/** How many wait for the person. */
export const waiting = (v: WorkView) => v.cards.filter((c) => c.proposal !== null || c.state === v.board.reach).length;

export interface Filter {
  query: string;
  /** `NO_EPIC` for the ones without any. */
  epic: string | null;
  tag: string | null;
  /** `BLOCKED` for the ones that can't go on, wherever they are. */
  state: string | null;
}
export const NO_FILTER: Filter = { query: "", epic: null, tag: null, state: null };
export const isFiltering = (f: Filter) => f.query.trim() !== "" || f.epic !== null || f.tag !== null || f.state !== null;

/** What is searched in a card: all its words must be somewhere in it. */
export function sieve(f: Filter, epics: readonly WorkEpic[]): (c: WorkCard) => boolean {
  const words = plain(f.query).split(/\s+/).filter(Boolean);
  const names = new Map(epics.map((e) => [e.id, e.title]));
  return (c) => {
    const t = c.text;
    if (f.epic !== null && epicOf(c) !== f.epic) return false;
    if (f.tag !== null && !t.tags.includes(f.tag)) return false;
    if (f.state !== null && (f.state === BLOCKED ? t.blocked === null : stateOf(c) !== f.state)) return false;
    if (!words.length) return true;
    const all = plain([t.title, nameOf(c), ...t.tags, names.get(t.epic ?? "") ?? "", ...t.links.map((l) => l.to)].join(" "));
    return words.every((w) => all.includes(w));
  };
}

export const tagsOf = (cards: readonly WorkCard[]) => [...new Set(cards.flatMap((c) => c.text.tags))].sort((a, b) => a.localeCompare(b, "es"));
/** The ones that are closer to the end go first. The rest keep their order. */
export function byProgress(b: WorkBoard, cards: readonly WorkCard[]): WorkCard[] {
  const at = (c: WorkCard) => farOf(b, stateOf(c)) ?? -1;
  return [...cards].sort((x, y) => at(y) - at(x));
}
export const points = (cards: readonly WorkCard[]) => cards.reduce((sum, c) => sum + (c.text.points ?? 0), 0);

export function progressOf(v: WorkView, epic: string): { done: number; total: number } {
  const mine = accepted(v).filter((c) => epicOf(c) === epic);
  return { done: mine.filter((c) => c.state === doneOf(v.board)).length, total: mine.length };
}

/** The stories that are linked to a spec. It is not finished by them. */
export function storiesOf(v: WorkView, folder: string): { done: number; total: number } {
  const mine = accepted(v).filter((c) => c.text.kind === "story" && c.text.links.some((l) => l.kind === "spec" && l.to === folder));
  return { done: mine.filter((c) => c.state === doneOf(v.board)).length, total: mine.length };
}

/** What is on the board in this sprint. What was finished before it started doesn't count. */
export function ofSprint(v: WorkView): { done: WorkCard[]; all: WorkCard[] } {
  const last = doneOf(v.board);
  const all = accepted(v).filter((c) => c.state !== null && (c.state !== last || (c.since ?? 0) >= (v.sprint?.started ?? 0)));
  return { done: all.filter((c) => c.state === last), all };
}

/* ===== Moving ===== */
export const toState = (id: string): WorkMove["to"] => (id === BACKLOG ? "backlog" : { state: id });
export const toEpic = (id: string) => (id === NO_EPIC ? "" : id);

/** How it will look, to show it before the file is written. The same rules as in the core. */
export function moved(v: WorkView, id: string, move: WorkMove, now = Date.now()): WorkView {
  const card = v.cards.find((c) => c.id === id);
  if (!card) return v;
  const state = move.to === null ? card.state : move.to === "backlog" ? null : move.to.state;
  const changed = state !== card.state;
  const next: WorkCard = { ...card, state, ...(changed && { since: now, by: null }), text: move.epic === null ? card.text : { ...card.text, epic: move.epic || null } };
  if (move.spot === "usual" && !changed) return { ...v, cards: v.cards.map((c) => (c === card ? next : c)) };
  const others = v.cards.filter((c) => c !== card);
  const { spot } = move;
  const at = typeof spot === "object" ? ("before" in spot ? others.findIndex((c) => c.id === spot.before) : others.findIndex((c) => c.id === spot.after) + 1)
    : spot === "first" || (state !== null && roleOf(v.board, state) !== null) ? others.findIndex((c) => c.proposal === null && c.state === state) : -1;
  others.splice(at < 0 ? others.length : at, 0, next);
  return { ...v, cards: others };
}

/** Among the ones in sight: before that one, or after the last. */
export function spotIn(ids: readonly string[], before: string | null): WorkSpot {
  if (before !== null) return { before };
  const last = ids.at(-1);
  return last === undefined ? "usual" : { after: last };
}

export type Arrow = "left" | "right" | "up" | "down";
/** `beside` are the ones in sight in its same place, in their order. `null` if there is nowhere to go. */
export function pushed(v: WorkView, card: WorkCard, arrow: Arrow, beside: readonly WorkCard[], acrossEpics: boolean): WorkMove | null {
  if (arrow === "left" || arrow === "right") {
    const by = arrow === "left" ? -1 : 1;
    if (acrossEpics && card.state !== null) {
      const all = [...v.epics.map((e) => e.id), NO_EPIC];
      const next = all[all.indexOf(epicOf(card)) + by];
      return next === undefined ? null : { to: null, epic: toEpic(next), spot: "usual" };
    }
    const all = statesOf(v.board);
    const next = all[all.indexOf(stateOf(card)) + by];
    return next === undefined ? null : { to: toState(next), epic: null, spot: "usual" };
  }
  const next = beside[beside.findIndex((c) => c.id === card.id) + (arrow === "up" ? -1 : 1)];
  if (!next) return null;
  return { to: null, epic: null, spot: arrow === "up" ? { before: next.id } : { after: next.id } };
}

/** The one that is closest that way. Straight ahead counts more than to the side. */
export function nearest(from: DOMRect, all: readonly (readonly [string, DOMRect])[], arrow: Arrow): string | null {
  const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[arrow] as [number, number];
  let best: [string, number] | null = null;
  for (const [id, r] of all) {
    const [a, b] = [r.left - from.left, r.top - from.top];
    const ahead = a * dx + b * dy;
    const far = ahead + Math.abs(dx ? b : a) * 3;
    if (ahead > 8 && (!best || far < best[1])) best = [id, far];
  }
  return best && best[0];
}

/* ===== Words ===== */
/** «hace 20 min», «hace 3 h», «ayer 18:05». */
export function ago(at: number, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - at) / 60_000);
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  if (minutes < 6 * 60) return `hace ${Math.floor(minutes / 60)} h`;
  return when(at, now);
}

const lines = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const unmarked = (t: WorkText) => t.criteria.filter((c) => !c.done).length;
export function criteriaWords(t: WorkText): string {
  const left = unmarked(t);
  return left ? lines(left, "criterio sin marcar", "criterios sin marcar") : t.criteria.length ? "Todos los criterios marcados" : "Sin criterios escritos";
}
/** What is said after moving it. It never stops anything. */
export function movedWords(v: WorkView, card: WorkCard, move: WorkMove): string | null {
  const to = move.to === null ? null : move.to === "backlog" ? BACKLOG : move.to.state;
  const said: string[] = [];
  if (to !== null && to !== stateOf(card)) {
    const left = to === doneOf(v.board) ? unmarked(card.text) : 0;
    said.push(`pasó a «${stateName(v.board, to)}»${left ? `, con ${lines(left, "criterio sin marcar", "criterios sin marcar")}` : ""}`);
  }
  if (move.epic !== null && (move.epic || null) !== card.text.epic) {
    const epic = v.epics.find((e) => e.id === move.epic);
    said.push(epic ? `ahora es de «${epic.title}»` : "ya no tiene épica");
  }
  return said.length ? `${nameOf(card)} ${said.join(" y ")}.` : null;
}

/** The names of what somebody else changed at the same time. */
const FIELDS: Record<string, string> = {
  kind: "el tipo", title: "el título", epic: "la épica", priority: "la prioridad", points: "los puntos", tags: "las etiquetas", blocked: "el bloqueo", note: "en qué quedó",
  about: "de qué trata", criteria: "los criterios", tasks: "las tareas", links: "los enlaces", tone: "el color", goal: "para qué es",
};
export function fieldWords(fields: readonly string[]): string {
  const all = fields.map((f) => FIELDS[f] ?? f);
  return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} y ${all.at(-1)}`;
}

/* ===== Lists with boxes ===== */
/** Each line that was pasted, without the marks of a list. */
export const pasted = (text: string) => text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])?\s*(?:\[[ xX]\]\s*)?/, "").trim()).filter(Boolean);

export function put(items: readonly WorkItem[], at: number, texts: readonly string[]): WorkItem[] {
  return items.toSpliced(at, 0, ...texts.map((text) => ({ text, done: false })));
}
/** Enter: what is after the cursor goes to a new line. */
export function split(items: readonly WorkItem[], at: number, caret: number): WorkItem[] {
  const it = items[at]!;
  return items.toSpliced(at, 1, { ...it, text: it.text.slice(0, caret).trimEnd() }, { text: it.text.slice(caret).trimStart(), done: false });
}
export function reordered<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/* ===== The desk ===== */
export interface Point { x: number; y: number }
/** Each area that nobody moved goes in the shortest column. */
export function arranged(heights: readonly (readonly [string, number])[], own: Readonly<Record<string, Point>>, { width, top, side = 372, gap = 20 }: { width: number; top: number; side?: number; gap?: number }): Record<string, Point> {
  const n = Math.max(1, Math.floor((width - 12) / (side + gap)));
  const left = Math.max(16, (width - n * side - (n - 1) * gap) / 2);
  const ends = Array<number>(n).fill(top);
  const out: Record<string, Point> = {};
  for (const [id, height] of heights) {
    if (own[id]) {
      out[id] = own[id];
      continue;
    }
    const i = ends.indexOf(Math.min(...ends));
    out[id] = { x: left + i * (side + gap), y: ends[i]! };
    ends[i]! += height + gap;
  }
  return out;
}
