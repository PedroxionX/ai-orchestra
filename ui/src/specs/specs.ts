// What the views of the specs share. The rules are in the core: here it is only said in fewer words.
import type { Spot } from "../markdown/look.ts";
import type { Spec } from "../types/Spec.ts";
import type { SpecDocument } from "../types/SpecDocument.ts";
import type { SpecKit } from "../types/SpecKit.ts";
import type { SpecRole } from "../types/SpecRole.ts";
import type { SpecStage } from "../types/SpecStage.ts";
import type { SpecsView } from "../types/SpecsView.ts";

export const ROLES: readonly [SpecRole, string][] = [["spec", "Spec"], ["plan", "Plan"], ["tasks", "Tareas"]];
export const STAGES: Record<SpecStage, string> = { in_progress: "En curso", written: "Recién escritas", unclear: "Sin avance claro", finished: "Terminadas" };
export const STATES = { written: "", template: "Es la plantilla, sin llenar", empty: "Está vacío", unreadable: "No se puede leer" };

/** What is being looked at. A new one each time somebody goes somewhere, even if it is the same place. */
export interface At {
  /** The folder of a spec. */
  spec: string | null;
  doc: string | null;
  line: number | null;
}
export const NOWHERE: At = { spec: null, doc: null, line: null };

export const allSpecs = (view: SpecsView) => view.kits.flatMap((k) => k.specs);
const inside = (path: string, folder: string) => path.startsWith(`${folder}/`);

/** The closest one, if there is one inside another. */
export function specOf(view: SpecsView, path: string): Spec | null {
  return allSpecs(view).filter((s) => s.folder === path || inside(path, s.folder)).sort((a, b) => b.folder.length - a.folder.length)[0] ?? null;
}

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
