// The projects of the column: some are still to be read, and a folder may be gone.
import type { OpenedProject } from "@/types/OpenedProject";
import type { Pending } from "@/types/Pending";
import type { ProjectChange } from "@/types/ProjectChange";
import type { SectionId } from "@/types/SectionId";

export interface Entry {
  root: string;
  name: string;
  /** `null` until it is read. */
  project: OpenedProject | null;
  pending: Pending | null;
  /** Why it can't be read, to show it as is. */
  trouble: string | null;
  /** What Git needs of the person, told by its screen. */
  sync?: Word | null;
  /** What its scripts are doing, told by their terminals. */
  run?: Word | null;
}

/** What is said when its folder is not there. Any other trouble says its own. */
export const GONE = "Quizá el disco no está conectado, o la carpeta cambió de lugar o de nombre.";
/** The program says it with its path, which is already on screen. */
export const troubleOf = (message: string) => (message.startsWith("No encuentro la carpeta") ? GONE : message);

export const unread = (root: string): Entry => ({ root, name: root.split(/[\\/]/).filter(Boolean).at(-1) ?? root, project: null, pending: null, trouble: null });
export const entryOf = (project: OpenedProject): Entry => ({ root: project.view.root, name: project.view.name, project, pending: project.pending, trouble: null });

/** With one that was just read, in the place of `from`. The same one is never there twice. */
export function placed(all: readonly Entry[], project: OpenedProject, from = project.view.root): readonly Entry[] {
  const before = all.find((e) => e.root === project.view.root);
  const mine = { ...entryOf(project), ...(before?.sync && { sync: before.sync }) };
  // An answer that arrives late must not undo a later one.
  const now = before?.project && before.project.version > project.version ? before : mine;
  if (before) return all.filter((e) => e === before || e.root !== from).map((e) => (e === before ? now : e));
  return all.some((e) => e.root === from) ? all.map((e) => (e.root === from ? now : e)) : [...all, now];
}

const same = (a: Pending | null, b: Pending) => a?.proposals === b.proposals && a.mockups === b.mockups && a.work === b.work && a.issues === b.issues && a.errors === b.errors && a.network === b.network;

/** With what is told of one of them. The same list if it was already known. */
export function told(all: readonly Entry[], { root, pending, gone }: Pick<ProjectChange, "root" | "pending" | "gone">): readonly Entry[] {
  const e = all.find((x) => x.root === root);
  const trouble = gone ? (e?.trouble ?? GONE) : e?.project ? null : (e?.trouble ?? null);
  if (!e || (same(e.pending, pending) && e.trouble === trouble)) return all;
  return all.map((x) => (x === e ? { ...e, pending, trouble } : x));
}

/** What a row says besides the name, the same for whoever sees it and for whoever hears it. */
export type Word = { kind: "gone" | "reading" | "proposals" | "mockups" | "work" | "issues" | "errors" | "sync" | "syncWarning" | "syncError" | "waits" | "failed" | "running" | "ended"; count?: number; text: string };

const some = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function wordsOf({ project, pending, trouble, sync, run }: Pick<Entry, "project" | "pending" | "trouble" | "sync" | "run">, off: readonly SectionId[] = []): Word[] {
  const runs = run ? [run] : [];
  if (trouble !== null) return [{ kind: "gone", text: trouble === GONE ? "No se encuentra" : "No se pudo abrir" }, ...runs];
  if (!project || !pending) return [{ kind: "reading", text: "Leyendo" }];
  const { proposals, issues, errors } = pending;
  // Turned off, nobody could go and see them.
  const mockups = off.includes("mockups") ? 0 : pending.mockups;
  const work = off.includes("work") ? 0 : pending.work;
  return [
    ...runs,
    ...(proposals ? [{ kind: "proposals", count: proposals, text: some(proposals, "propuesta") } as const] : []),
    ...(mockups ? [{ kind: "mockups", count: mockups, text: some(mockups, "mockup") } as const] : []),
    ...(work ? [{ kind: "work", count: work, text: some(work, "tarjeta") } as const] : []),
    ...(issues ? [{ kind: errors ? "errors" : "issues", count: issues, text: some(issues, "problema") } as const] : []),
    ...(sync ? [sync] : []),
  ];
}
