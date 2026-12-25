// What the views of the specs share. The rules are in the core: here it is only said in fewer words.
import type { Spot } from "../markdown/look.ts";
import type { Comment } from "../types/Comment.ts";
import type { Spec } from "../types/Spec.ts";
import type { SpecDocument } from "../types/SpecDocument.ts";
import type { SpecKit } from "../types/SpecKit.ts";
import type { SpecRole } from "../types/SpecRole.ts";
import type { SpecStage } from "../types/SpecStage.ts";
import type { SpecStep } from "../types/SpecStep.ts";
import type { SpecsView } from "../types/SpecsView.ts";

export const ROLES: readonly [SpecRole, string][] = [["spec", "Spec"], ["plan", "Plan"], ["tasks", "Tareas"]];
/** The same, in a sentence. */
const THE: Record<SpecRole, string> = { spec: "la spec", plan: "el plan", tasks: "las tareas" };
export const STAGES: Record<SpecStage, string> = { in_progress: "En curso", written: "Recién escritas", unclear: "Sin avance claro", finished: "Terminadas" };
export const STATES = { written: "", template: "Es la plantilla, sin llenar", empty: "Está vacío", unreadable: "No se puede leer" };

/** What is being looked at. A new one each time somebody goes somewhere, even if it is the same place. */
export interface At {
  /** The folder of a spec. */
  spec: string | null;
  doc: string | null;
  line: number | null;
  /** The folder of the kit where a new spec is being asked for. */
  fresh?: string;
  /** Whether the document is being corrected with its comments, instead of what comes next. If nobody said it, each view decides. */
  fix?: boolean;
}
export const NOWHERE: At = { spec: null, doc: null, line: null };

export const allSpecs = (view: SpecsView) => view.kits.flatMap((k) => k.specs);
const inside = (path: string, folder: string) => path.startsWith(`${folder}/`);

/** The closest one, if there is one inside another. */
export function specOf(view: SpecsView, path: string): Spec | null {
  return allSpecs(view).filter((s) => s.folder === path || inside(path, s.folder)).sort((a, b) => b.folder.length - a.folder.length)[0] ?? null;
}

export const kitOf = (view: SpecsView, spec: Spec): SpecKit | null => view.kits.find((k) => k.specs.includes(spec)) ?? null;

/** Whether it is something that is read in the specs. */
export const isKnown = (view: SpecsView, path: string) => view.kits.some((k) => k.constitution?.path === path || k.loose.includes(path) || k.specs.some((s) => s.documents.some((d) => d.path === path)));

export const documentOf = (s: Spec, role: SpecRole): SpecDocument | null => s.documents.find((d) => d.role === role) ?? null;
export const extras = (s: Spec) => s.documents.filter((d) => d.role === null);

/** Where to start reading a spec. */
export const goTo = (s: Spec): At => ({ spec: s.folder, doc: s.documents[0]?.path ?? null, line: null });

/** The one to talk about while nobody chooses: the active one, or the first one. */
export const suggested = (view: SpecsView) => allSpecs(view).find((s) => s.active) ?? allSpecs(view)[0] ?? null;

export function nameOfDocument(view: SpecsView, path: string): string {
  if (view.kits.some((k) => k.constitution?.path === path)) return "Constitución";
  const spec = specOf(view, path);
  const role = spec?.documents.find((d) => d.path === path)?.role;
  if (role) return ROLES.find(([r]) => r === role)?.[1] ?? path;
  return spec ? path.slice(spec.folder.length + 1) : path.slice(path.lastIndexOf("/") + 1);
}

/** «Corregir la spec», «Corregir research.md». */
export function nameToFix(view: SpecsView, path: string): string {
  const role = specOf(view, path)?.documents.find((d) => d.path === path)?.role;
  return role ? THE[role] : nameOfDocument(view, path);
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** How far it is, in a few words, and if it needs attention. */
export function shortly(s: Spec): [text: string, warn: boolean] {
  if (s.step === null) return [s.tasks || documentOf(s, "tasks")?.state !== "written" ? "Sin avance claro" : "Tareas sin casillas", true];
  if (s.step === "clarify") return [`${count(s.doubts.length, "duda", "dudas")} por aclarar`, true];
  if (s.step === "specify") return ["Sin spec todavía", true];
  if (s.step === "plan") return ["Sin plan todavía", false];
  if (s.step === "tasks") return ["Con plan, sin tareas", false];
  return [`${s.tasks?.done} de ${count(s.tasks?.total ?? 0, "tarea", "tareas")}`, false];
}

/** When something of it changed for the last time. */
export const changedAt = (s: Spec) => Math.max(0, ...s.documents.map((d) => d.modified));

/** The specs of a kit, in groups. They come in order. */
export function shelves(kit: SpecKit): [SpecStage, Spec[]][] {
  const list: [SpecStage, Spec[]][] = [];
  for (const s of kit.specs) {
    const last = list.at(-1);
    if (last?.[0] === s.stage) last[1].push(s);
    else list.push([s.stage, [s]]);
  }
  return list;
}

/** What to look at in a document: the task that is next and what is not clear. */
export function spotsOf(text: string, spec: Spec | null, path: string): Spot[] {
  if (!spec) return [];
  const starts = [0];
  const whole = text.replace(/\r\n?/g, "\n");
  for (let i = whole.indexOf("\n"); i >= 0; i = whole.indexOf("\n", i + 1)) starts.push(i + 1);
  const spots: Spot[] = [];
  const next = spec.tasks?.next;
  const at = next && documentOf(spec, "tasks")?.path === path ? starts[next.line - 1] : undefined;
  if (at !== undefined) spots.push({ from: at, to: at, css: "md-now", line: true });
  /** Two that say the same in one line are two. */
  let after = 0;
  for (const d of spec.doubts.filter((d) => d.path === path)) {
    const from = whole.indexOf(d.mark, Math.max(after, starts[d.line - 1] ?? whole.length));
    if (from < 0) continue;
    after = from + d.mark.length;
    spots.push({ from, to: after, css: "md-doubt" });
  }
  return spots;
}

export const linesOf = (text: string) => text.replace(/\r\n?/g, "\n").split("\n");

/** The ones of a document, if it is there. */
export const commentsOn = (all: readonly Comment[], path: string) => all.filter((c) => c.path === path && c.state !== "gone");

/** Whether it goes in the prompt. */
export const goes = (c: Comment) => c.state === "placed" || c.state === "kept";

/** The ones that are at a line, only if this very text still says it there: both arrive on their own. */
export const placedOn = (all: readonly Comment[], path: string, lines: readonly string[]) =>
  commentsOn(all, path).flatMap((c) => (c.line !== null && lines[c.line - 1]?.trimEnd() === c.quote.trimEnd() ? [{ ...c, line: c.line }] : []));

/** Where a line is now, for what is still being written: the closest one that says the same, or its place. */
export function lineNow(lines: readonly string[], line: number, quote: string): number {
  const same = lines.flatMap((l, n) => (l === quote ? [n + 1] : [])).sort((a, b) => Math.abs(a - line) - Math.abs(b - line));
  return same[0] ?? Math.min(line, lines.length);
}

/** A line without its signs, to recognize it at a glance. */
export const bare = (quote: string) => quote.trim().replace(/^(?:(?:#+|[-*+>]|\d+[.)])\s+)+(?:\[.\]\s+)?/, "").replace(/\*\*|`/g, "");

/** Which document is being corrected, if one is. `first` is what happens when nobody has said it. */
export function toFix(at: At, all: readonly Comment[], first: boolean): string | null {
  return at.doc !== null && (at.fix ?? first) && commentsOn(all, at.doc).length ? at.doc : null;
}

/** What a person wants to ask an agent for. */
export interface Choice {
  /** `null` is the one that comes next. */
  step: SpecStep | null;
  ask: string;
  pieces: readonly string[];
  /** How its commands start. `null` is what the project says. */
  agent: string | null;
}
export const NO_CHOICE: Choice = { step: null, ask: "", pieces: [], agent: null };

export const choiceKey = (kit: SpecKit, spec: Spec | null) => (spec ? spec.folder : `+${kit.folder}`);

/** A new spec starts by writing it. */
export const stepOf = (spec: Spec | null, choice: Choice): SpecStep | null => choice.step ?? (spec ? spec.step : "specify");

const isWritten = (spec: Spec) => documentOf(spec, "spec")?.state === "written";

/** A spec that is already written is not written again. */
export const stepsFor = (view: SpecsView, spec: Spec | null) => view.steps.filter((s) => (spec ? s.of_spec || (s.step === "specify" && !isWritten(spec)) : !s.of_spec));

/** What has to be said before there is a text. */
export function missing(kit: SpecKit, step: SpecStep | null, choice: Choice): "step" | "agent" | "ask" | null {
  if (step === null) return "step";
  if (step === "specify" && !choice.ask.trim()) return "ask";
  return (choice.agent ?? kit.form) === null ? "agent" : null;
}

/** «Claude Code y otros»: several agents write the commands alike. */
export function formName(view: SpecsView, start: string): string {
  const agents = view.forms.find((f) => f.start === start)?.agents ?? [];
  return agents.length > 1 ? `${agents[0]} y otros` : (agents[0] ?? start);
}
