// What is said about Git and `.ai-orchestra/`. Without anything of the screen, to be able to test it.
import type { Word } from "../lib/entries.ts";
import type { SpecsHere } from "../types/SpecsHere.ts";
import type { SyncChange } from "../types/SyncChange.ts";
import type { SyncMode } from "../types/SyncMode.ts";
import type { SyncProblem } from "../types/SyncProblem.ts";
import type { SyncStatus } from "../types/SyncStatus.ts";
import type { SyncView } from "../types/SyncView.ts";

export type Busy = "check" | "pull" | "push" | "on" | null;
export type Tone = "off" | "ok" | "brand" | "warning" | "error";
export type Sign = "branch" | "power" | "busy" | "conflict" | "offline" | "key" | "trouble" | "down" | "up" | "check";
export interface Saying {
  tone: Tone;
  sign: Sign;
  text: string;
}

const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const BUSY = { check: "Revisando", pull: "Trayendo", push: "Subiendo", on: "Prendiendo" };

/** The most important thing, in a few words. */
export function saying(view: SyncView | null, problem: SyncProblem | null, busy: Busy): Saying {
  if (busy) return { tone: "brand", sign: "busy", text: BUSY[busy] };
  if (!view) return problem ? { tone: "warning", sign: "trouble", text: "Git no contestó" } : { tone: "off", sign: "branch", text: "Leyendo" };
  if (!view.settings.on) return { tone: "off", sign: "power", text: "Git apagado" };
  const s = view.status;
  if (s?.conflicts.length) return { tone: "error", sign: "conflict", text: `${some(s.conflicts.length, "choque")} por decidir` };
  if (problem?.kind === "offline") return { tone: "warning", sign: "offline", text: "Sin conexión" };
  if (problem?.kind === "no_push") return { tone: "error", sign: "key", text: "Sin permiso para subir" };
  if (problem?.kind === "no_access") return { tone: "error", sign: "key", text: "Sin permiso para leer" };
  if (s?.paused) return { tone: "warning", sign: "branch", text: `${s.paused} tiene su propia copia` };
  if (problem || !s) return { tone: "warning", sign: "trouble", text: "Algo falló" };
  if (s.incoming.length) return { tone: "brand", sign: "down", text: "Hay algo nuevo" };
  if (s.outgoing.length) return { tone: "brand", sign: "up", text: view.settings.push === "never" ? "No sube" : "Falta subir" };
  if (s.arrived.length) return { tone: "brand", sign: "down", text: s.arrived.length === 1 ? "Llegó 1 cambio" : `Llegaron ${s.arrived.length} cambios` };
  // The ones that can never go up are only told inside: there is nothing to decide about them.
  const asked = new Set(s.held.filter((h) => h.fingerprint).map((h) => h.path)).size;
  if (asked) return { tone: "warning", sign: "key", text: `${some(asked, "archivo")} sin subir` };
  if (s.specs) return { tone: "warning", sign: "up", text: "Specs sin respaldo" };
  if (view.settings.pull === "never" && view.settings.push === "never") return { tone: "off", sign: "branch", text: "No trae ni sube" };
  return { tone: "ok", sign: "check", text: "Al día" };
}

/** For the column of projects: only what needs the person. */
export function wordOf(view: SyncView | null, problem: SyncProblem | null): Word | null {
  if (!view?.settings.on) return null;
  const { tone, text } = saying(view, problem, null);
  if (tone === "error") return { kind: "syncError", text };
  if (tone === "warning") return { kind: "syncWarning", text };
  const n = view.status?.incoming.length ?? 0;
  return n ? { kind: "sync", text: `${n} por traer` } : null;
}

/** What it is, by where it is kept. */
export function thing(path: string): { kind: "prompt" | "piece" | "index" | "file"; name: string } {
  const name = path.split("/").at(-1) ?? path;
  const plain = name.replace(/\.md$/, "");
  if (path.startsWith("cuaderno/prompts/")) return { kind: "prompt", name: plain };
  if (path.startsWith("cuaderno/piezas/")) return { kind: "piece", name: plain };
  return path === "INDICE.md" ? { kind: "index", name: "Índice" } : { kind: "file", name };
}

/** «6 prompts, 4 piezas, el índice y 3 archivos más» */
export function counted(files: readonly string[]): string {
  const of = (kind: string) => files.filter((f) => thing(f).kind === kind).length;
  const [prompts, pieces, index, rest] = [of("prompt"), of("piece"), of("index"), of("file")];
  const parts = [prompts && some(prompts, "prompt"), pieces && some(pieces, "pieza"), index && "el índice"].filter(Boolean) as string[];
  if (rest) parts.push(`${some(rest, "archivo")}${parts.length ? " más" : ""}`);
  return parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}`;
}

/** Whether what is only here goes up by itself, now. */
export function uploads(view: SyncView | null, problem: SyncProblem | null): boolean {
  const s = view?.status;
  return !!s && view.settings.on && view.settings.push === "auto" && s.outgoing.length > 0 && !s.conflicts.length && !s.paused && !problem;
}

export interface SpecsMissing {
  /** The first ones, and how many more. */
  folders: string;
  /** What is left to do, to go after the folders. */
  todo: string;
}

/** The specs go with the code: here it is only said what is missing. One for each thing to do. */
export function specsMissing(s: SpecsHere, branch: string | null): SpecsMissing[] {
  const push = branch ? `subir la rama ${branch}` : "subir tu rama";
  return [
    { folders: s.uncommitted, todo: `Falta hacer commit y ${push}.` },
    { folders: s.unpushed, todo: `Solo falta ${push}.` },
    { folders: s.ignored, todo: "Git ignora esa parte, así que nunca se sube." },
  ].filter((x) => x.folders.length > 0).map(({ folders, todo }) => ({ folders: folders.slice(0, 3).join(", ") + (folders.length > 3 ? ` y ${folders.length - 3} más` : ""), todo }));
}

/** Another one each time that something else is waiting to go up. */
export const keyOf = (list: readonly SyncChange[]) => list.map((c) => `${c.path} ${c.after}`).join("\n");

/** After connecting. Looking for what is new doesn't say whether it can be uploaded now. */
export function settled(before: SyncProblem | null, did: "check" | "pull" | "push", now: SyncProblem | null): SyncProblem | null {
  return now ?? (did !== "push" && before?.kind === "no_push" ? before : null);
}

export const online = (address: string) => (/^github\.com\b/.test(address) ? "GitHub" : "línea");

export const MODES: Record<"pull" | "push", Record<SyncMode, [string, string]>> = {
  pull: {
    auto: ["Automático", "Al abrir el proyecto y cada 5 minutos, mientras AI Orchestra está abierta."],
    button: ["Con un botón", "Revisa si hay algo y te avisa. Lo traes tú."],
    never: ["Nunca", "Ni revisa ni trae."],
  },
  push: {
    auto: ["Automático", "Un minuto después de lo último que guardaste."],
    button: ["Con un botón", "Te dice qué falta. Lo subes tú."],
    never: ["Nunca", "Lo tuyo se queda en esta computadora."],
  },
};

/** What is on the other side when they clash, for whoever decides it with Git. */
export const orders = (s: Pick<SyncStatus, "conflicts" | "remote">) => `cd .ai-orchestra\ngit merge ${s.remote}/ai-orchestra\n# Corrige: ${s.conflicts.join(", ")}\ngit add ${s.conflicts.map((c) => (/^[\w./-]+$/.test(c) ? c : `'${c.replaceAll("'", "'\\''")}'`)).join(" ")}\ngit commit --no-edit`;
