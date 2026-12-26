// What the two views say of the tests. Everything comes from the runs that were saved: here it is only put into words.
import type { CareZone } from "../types/CareZone.ts";
import type { RunMark } from "../types/RunMark.ts";
import type { Signal } from "../types/Signal.ts";
import type { SuiteView } from "../types/SuiteView.ts";
import type { TestsRequest } from "../types/TestsRequest.ts";
import type { TestState } from "../types/TestState.ts";
import type { TestsView } from "../types/TestsView.ts";

/** What the panel is about. `null` is whatever needs it the most. */
export type Pick =
  | { kind: "test"; folder: string; file: string | null; name: string }
  /** A file that no test names. */
  | { kind: "bare"; path: string }
  | { kind: "report"; folder: string; file: string | null }
  /** What couldn't be loaded in the last run of a folder. */
  | { kind: "stuck"; folder: string }
  | { kind: "run" }
  | { kind: "start" };

/** A test and the folder it is run from. */
export interface Known {
  suite: SuiteView;
  test: TestState;
}

/** How a test came out in a run, as the core writes it. */
export type Came = "p" | "f" | "s" | "-";

const several = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("es-MX")} ${n === 1 ? one : many}`;
const base = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/* ===== When ===== */

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const timeOf = (at: number) => { const d = new Date(at); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** «hoy», «ayer», «18 dic». */
export function dayOf(at: number, now = new Date()): string {
  const [day, today] = [dayStart(new Date(at)), dayStart(now)];
  if (day === today) return "Hoy";
  if (day === dayStart(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return "Ayer";
  return new Date(at).toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(".", "");
}

/** «hoy a las 9:48», «el 18 de diciembre a las 16:20». */
export function moment(at: number, now = new Date()): string {
  const date = new Date(at), near = dayOf(at, now).toLowerCase();
  const day = near === "hoy" || near === "ayer" ? near : `el ${date.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric" })}`;
  return `${day} ${date.getHours() === 1 ? "a la" : "a las"} ${timeOf(at)}`;
}
export const reportOf = (at: number, now = new Date()) => `Reporte de ${moment(at, now)}`.replace("de el ", "del ");

/* ===== The name of a test ===== */

const own = (name: string) => name.split(" > ").at(-1)?.split("::").at(-1) ?? name;

/** In words. Nothing is made up: it comes from what somebody called it. */
export function words(name: string): string {
  const last = own(name);
  if (/\s/.test(last.trim())) return last.charAt(0).toUpperCase() + last.slice(1);
  const [, called = last, values = ""] = /^([^[(]*)(.*)$/s.exec(last) ?? [];
  const text = called.replace(/^test_?(?=.)/i, "").replaceAll("_", " ").replace(/(\p{Ll})(\p{Lu}|\p{N})/gu, "$1 $2").replace(/(\p{N})(\p{L})/gu, "$1 $2").trim();
  if (!text) return last;
  const suffix = values === "()" ? "" : ` ${values}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1).toLowerCase()}${suffix}`.trimEnd();
}

/** The group it is in, if saying it helps to tell it apart. */
export function groupOf(name: string): string | null {
  const nested = name.split(" > ").slice(0, -1);
  const path = name.includes(" > ") ? nested : name.split("::").slice(0, -1).filter((p) => !/^tests?$/.test(p));
  return path.length ? path.join(", ") : null;
}

/* ===== What is known ===== */

export const known = (view: TestsView): Known[] => view.suites.flatMap((suite) => suite.tests.map((test) => ({ suite, test })));
export const fails = (t: TestState) => t.signal === "broke" || t.signal === "fails";
/** What is known is from before: the code changed, or the last run could not say anything. */
export const isOld = (s: SuiteView) => s.changed.length > 0 || s.last?.result === "not_compiled";

/** The ones that used to pass go first. */
export const failing = (view: TestsView) => known(view).filter(({ test }) => fails(test)).sort((a, b) => Number(b.test.signal === "broke") - Number(a.test.signal === "broke"));

export const isPicked = (pick: Pick | null, { suite, test }: Known) => pick?.kind === "test" && pick.folder === suite.folder && pick.file === test.file && pick.name === test.name;
export const pickOf = ({ suite, test }: Known): Pick => ({ kind: "test", folder: suite.folder, file: test.file, name: test.name });
export const keyOf = ({ suite, test }: Known) => `${suite.folder}\n${test.file}\n${test.name}`;

const NAMES: Record<Signal, [string, string]> = { broke: ["Se rompió", "Estaba rota"], fails: ["Falla", "Fallaba"], passes: ["Pasa", "Pasaba"], skipped: ["Se salta", "Se saltaba"] };
export const stateName = (signal: Signal, old: boolean) => NAMES[signal][Number(old)] ?? "";

export const lastRun = (view: TestsView) => view.suites.filter((s) => s.last).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))[0] ?? null;
/** The files with tests, in all the folders and in none. */
export const testFiles = (view: TestsView) => [...view.suites.flatMap((s) => s.files), ...view.loose];

/** What there is to talk about. */
export type Stage = "none" | "unread" | "ready";
export const stageOf = (view: TestsView): Stage => (lastRun(view) ? "ready" : testFiles(view).length ? "unread" : "none");

/** The same in both views: how many fail, and from when that is. */
export function headline(view: TestsView, now = new Date()): [string, string] {
  const stage = stageOf(view);
  if (stage === "none") return ["No encontré pruebas en este proyecto", "Busqué archivos con nombres de prueba, como `test_…` o `…Test.cs`."];
  if (stage === "unread") {
    const n = testFiles(view).length;
    return [`${several(n, "archivo")} con pruebas, sin ningún reporte`, `${n === 1 ? "Está escrito" : "Están escritos"}, pero no se sabe cómo salen.`];
  }
  const all = known(view), bad = all.filter(({ test }) => fails(test)), last = lastRun(view);
  const total = all.length + view.suites.reduce((n, s) => n + (s.last?.unnamed ?? 0), 0);
  const run = last?.last ? `Última corrida: ${moment(last.last.at, now)}${last.last.file ? "" : ", sin guardar"}` : "";
  const lost = view.unreadable ? `. ${view.unreadable === 1 ? "Una corrida guardada no se puede leer" : `${view.unreadable} corridas guardadas no se pueden leer`}` : "";
  if (!total) return ["No se pudo correr ninguna prueba", run + lost];
  const old = bad.length ? bad.every(({ suite }) => isOld(suite)) : view.suites.some((s) => s.last && isOld(s));
  const skipped = all.filter(({ test }) => test.signal === "skipped").length;
  const verb = bad.length === 1 ? ["falla", "fallaba"] : ["fallan", "fallaban"];
  if (bad.length) return [`${bad.length.toLocaleString("es-MX")} de ${total.toLocaleString("es-MX")} ${verb[Number(old)]}`, run + lost];
  if (skipped === total) return [total === 1 ? "La única prueba se salta" : `Las ${total.toLocaleString("es-MX")} se saltan`, run + lost];
  const passed = total - skipped;
  const title = passed === 1 && total === 1 ? `La única prueba ${old ? "pasaba" : "pasa"}` : skipped ? `${passed.toLocaleString("es-MX")} ${passed === 1 ? (old ? "pasaba" : "pasa") : old ? "pasaban" : "pasan"} y ${skipped.toLocaleString("es-MX")} se ${skipped === 1 ? "salta" : "saltan"}` : `Las ${total.toLocaleString("es-MX")} ${old ? "pasaban" : "pasan"}`;
  return [title, run + lost];
}

/** Names of files between backticks: «`a`, `b` y 3 más». */
export function listed(paths: readonly string[], max = 3): string {
  const names = paths.slice(0, max).map((p) => `\`${base(p)}\``);
  if (paths.length > max) names.push(`${paths.length - max} más`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}` : (names[0] ?? "");
}

/** Since when it is like this and what changed right before: what helps to find why. */
export function story({ suite, test: t }: Known, now = new Date()): string[] {
  const ran = [...t.came].filter((c) => c !== "-").length;
  const said: string[] = [];
  if (t.signal === "broke" && t.passed_at !== null) {
    const changed = t.changed.length ? `Entre las dos cambió ${listed(t.changed, 4)}.` : "Entre las dos no cambió ningún archivo de su carpeta.";
    said.push(`Pasaba ${moment(t.passed_at, now)} y falló ${moment(t.since, now)}. ${changed}`);
  } else if (fails(t)) {
    said.push(ran === 1 && suite.runs.length === 1 ? "Falla en la única corrida guardada. Todavía no se sabe si antes pasaba."
      : t.from_start ? `Falla en todas las corridas guardadas, desde ${moment(t.since, now)}.`
        : `Falla desde que se escribió, ${moment(t.since, now)}. Es normal si todavía se está construyendo.`);
  } else if (t.signal === "skipped") said.push("La herramienta la salta porque así está escrita. No cuenta como que pasa.");
  else {
    const at = suite.runs[t.came.lastIndexOf("f")]?.at;
    said.push(at !== undefined && t.came.includes("f") ? `Falló por última vez ${moment(at, now)} y ${isOld(suite) ? "después pasó" : "desde entonces pasa"}.` : `No ha fallado en ${ran === 1 ? "la única corrida guardada que la tuvo" : `las ${ran} corridas guardadas`}.`);
  }
  if (t.wavers) said.push("Con este mismo código ha pasado y ha fallado: puede depender de otra cosa, como el orden o la hora.");
  if (t.left_out) said.push("No salió en la última corrida. Lo que ves es de la última que la tuvo.");
  else if (suite.last?.result === "not_compiled") said.push("La última corrida no compiló. Lo que ves es de antes.");
  return said;
}

/** What is picked, if it is still there. */
export function settle(view: TestsView, pick: Pick | null, isFile: (path: string) => boolean): Pick {
  if (pick?.kind === "test" && known(view).some((k) => isPicked(pick, k))) return pick;
  if (pick?.kind === "bare" && isFile(pick.path)) return pick;
  if (pick?.kind === "report" && view.suites.some((s) => s.folder === pick.folder && s.runs.some((r) => r.file === pick.file))) return pick;
  if (pick?.kind === "stuck" && view.suites.some((s) => s.folder === pick.folder && s.last?.broken.length)) return pick;
  const stage = stageOf(view);
  if (stage === "none") return { kind: "start" };
  if (stage === "unread" || pick?.kind === "run") return { kind: "run" };
  const stuck = view.suites.find((s) => s.last?.broken.length);
  if (stuck) return { kind: "stuck", folder: stuck.folder };
  const first = failing(view)[0];
  if (first) return pickOf(first);
  const last = lastRun(view);
  return last?.last ? { kind: "report", folder: last.folder, file: last.last.file } : { kind: "run" };
}

/** `null` when there is nothing to ask for. */
export function taskOf(view: TestsView, pick: Pick): TestsRequest["task"] | null {
  switch (pick.kind) {
    case "test": {
      const it = known(view).find((k) => isPicked(pick, k));
      return it && fails(it.test) ? { fix: { folder: pick.folder, file: pick.file, name: pick.name } } : null;
    }
    case "bare": return { cover: { path: pick.path } };
    case "stuck": return { compile: { folder: pick.folder } };
    case "run": return "run";
    case "start": return "start";
    case "report": return null;
  }
}

/* ===== Corridas ===== */

/** A run, whichever folder it is of. `at` is its place among the ones of that folder. */
export interface Column {
  suite: SuiteView;
  at: number;
  run: RunMark;
}

export const columnsOf = (view: TestsView): Column[] => view.suites.flatMap((suite) => suite.runs.map((run, at) => ({ suite, at, run }))).sort((a, b) => a.run.at - b.run.at);

export interface Cell {
  came: Came;
  /** How many failed, when a row is of several tests. */
  failed: number;
}
const NOTHING: Cell = { came: "-", failed: 0 };

export function cellsOf(columns: readonly Column[], suite: SuiteView, tests: readonly TestState[]): Cell[] {
  return columns.map((c) => {
    if (c.suite !== suite) return NOTHING;
    const all = tests.map((t) => t.came[c.at]), failed = all.filter((x) => x === "f").length;
    return { failed, came: failed ? "f" : all.includes("p") ? "p" : all.includes("s") ? "s" : "-" };
  });
}

/** A stretch of the thread, from one column to another. It goes on until the edge while nothing else is known. */
export interface Stretch {
  from: number;
  to: number;
  came: Came;
  /** The last one that is known. */
  end: boolean;
}

/** `hidden` is how many of the first columns don't fit. The thread comes from them. Positions are in columns. */
export function threadOf(cells: readonly Cell[], hidden: number): Stretch[] {
  const seen = cells.slice(hidden).flatMap((c, i) => (c.came === "-" ? [] : [{ came: c.came, x: i + 0.5 }]));
  const edge = cells.length - hidden, before = cells.slice(0, hidden).findLast((c) => c.came !== "-");
  const all = before ? [{ came: before.came, x: 0 }, ...seen] : seen;
  return all.map((s, i) => ({ from: s.x, to: all[i + 1]?.x ?? edge, came: s.came, end: i === all.length - 1 }));
}

const NARROWEST = 52, WIDEST = 104;
/** How many of the last runs fit in `room` pixels, and how wide each one is. With few, they spread out. */
export function fit(room: number, runs: number): { shown: number; width: number } {
  const shown = Math.min(runs, Math.max(2, Math.floor(room / NARROWEST)));
  return { shown, width: Math.max(NARROWEST, Math.min(WIDEST, Math.floor(room / Math.max(1, shown)))) };
}

/** A file with its tests, or the ones that nobody knows where they are. */
export interface FileRow {
  path: string | null;
  suite: SuiteView | null;
  tests: TestState[];
}

/** By path. The ones that no run has had go too: they are written, and it isn't known how they come out. */
export function fileRows(view: TestsView): FileRow[] {
  const rows = view.suites.flatMap((suite) => {
    const by = new Map<string | null, TestState[]>(suite.files.map((f) => [f, []]));
    for (const t of suite.tests) {
      const own = by.get(t.file);
      if (own) own.push(t);
      else by.set(t.file, [t]);
    }
    return [...by].map(([path, tests]): FileRow => ({ path, suite, tests }));
  });
  return rows.concat(view.loose.map((path) => ({ path, suite: null, tests: [] }))).sort((a, b) => Number(a.path === null) - Number(b.path === null) || (a.path ?? "").localeCompare(b.path ?? ""));
}

/** «2 de 4 fallan», «Pasan». */
export function fileState({ suite, tests }: FileRow): { tone: Signal | "unknown"; text: string } {
  if (!suite || !tests.length) return { tone: "unknown", text: "No se sabe" };
  const old = isOld(suite), bad = tests.filter(fails).length;
  if (bad) return { tone: "fails", text: tests.length === 1 ? (old ? "Fallaba" : "Falla") : `${bad} de ${tests.length} ${bad === 1 ? (old ? "fallaba" : "falla") : old ? "fallaban" : "fallan"}` };
  if (tests.every((t) => t.signal === "skipped")) return { tone: "skipped", text: tests.length === 1 ? stateName("skipped", old) : old ? "Se saltaban" : "Se saltan" };
  return { tone: "passes", text: tests.length === 1 ? stateName("passes", old) : old ? "Pasaban" : "Pasan" };
}

/* ===== Código ===== */

export interface Card {
  /** The file that is looked after or, if it isn't known which one, the one with the tests. */
  path: string;
  tests: Known[];
  /** It has tests, and no run has said how they come out. */
  unread: boolean;
}

export interface Zone {
  folder: string;
  cards: Card[];
  /** Files that no test names. */
  bare: string[];
  /** Files with tests that aren't known to be of any file. */
  apart: Card[];
  /** How many different tests there are in it. */
  tests: number;
  /** Where the most of them are run from. */
  suite: SuiteView | null;
}

export function zonesOf(view: TestsView, care: readonly CareZone[]): Zone[] {
  const by = new Map<string, Known[]>();
  for (const k of known(view)) if (k.test.file !== null) by.set(k.test.file, [...(by.get(k.test.file) ?? []), k]);
  const card = (path: string, files: readonly string[]): Card => {
    const tests = files.flatMap((f) => by.get(f) ?? []);
    return { path, tests: tests.sort((a, b) => Number(fails(b.test)) - Number(fails(a.test))), unread: !tests.length };
  };
  const runs = view.suites.filter((s) => s.last).sort((a, b) => b.folder.length - a.folder.length);
  return care.map((z) => {
    const inside = (s: SuiteView) => s.folder === "" || z.folder === s.folder || z.folder.startsWith(`${s.folder}/`);
    const has = new Map<SuiteView, number>();
    const files = new Set([...z.files.flatMap((f) => f.tests), ...z.apart]);
    for (const f of files) for (const { suite } of by.get(f) ?? []) has.set(suite, (has.get(suite) ?? 0) + 1);
    return {
      folder: z.folder,
      cards: z.files.filter((f) => f.tests.length).map((f) => card(f.path, f.tests)),
      bare: z.files.filter((f) => !f.tests.length).map((f) => f.path),
      apart: z.apart.map((p) => card(p, [p])),
      tests: [...files].reduce((n, f) => n + (by.get(f)?.length ?? 0), 0),
      suite: [...has].sort((a, b) => b[1] - a[1])[0]?.[0] ?? runs.find(inside) ?? null,
    };
  });
}

/** Tests that no run says where they are. */
export const homeless = (view: TestsView) => known(view).filter(({ test }) => test.file === null);

/* ===== The code around a test ===== */

export interface Snippet {
  /** Where the failure is or, if it passes, where the test starts. */
  line: number;
  bad: boolean;
  lines: [number, string][];
}

/** What fits around: from the start of the test, if it is near, to one line after. */
export function snippetOf(text: string, test: TestState): Snippet | null {
  const lines = text.split(/\r?\n/), bare = own(test.name).split(/[[(]/)[0]?.trim() ?? "";
  // As a whole word: one may be called like the start of another.
  const at = bare ? lines.findIndex((l) => { const i = l.indexOf(bare); return i >= 0 && !/[\p{L}\p{N}_]/u.test(l[i + bare.length] ?? "") && !/[\p{L}\p{N}_]/u.test(l[i - 1] ?? ""); }) + 1 : 0;
  const bad = test.line !== null && test.line <= lines.length && fails(test);
  const line = bad ? (test.line as number) : at;
  if (!line) return null;
  const from = bad ? (at && at <= line && line - at <= 8 ? at : Math.max(1, line - 3)) : line;
  let to = Math.min(lines.length, bad ? line + 1 : line + 6);
  // What comes after a blank line, as far out as the test, is already something else.
  const depth = (n: number) => (lines[n - 1] ?? "").search(/\S/);
  for (let n = line + 2; !bad && n <= to; n++) if (depth(n - 1) < 0 && depth(n) >= 0 && depth(n) <= depth(line)) to = n - 1;
  const cut = lines.slice(from - 1, to), blank = Math.min(...cut.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
  while (cut.length > 1 && !cut.at(-1)?.trim()) cut.pop();
  return { line, bad, lines: cut.map((l, i) => [from + i, l.slice(Number.isFinite(blank) ? blank : 0)]) };
}
