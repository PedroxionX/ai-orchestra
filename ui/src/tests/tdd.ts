// What the view of TDD says of each change. How far it is comes from the core: here it is only put into words.
import type { ChangeKind } from "../types/ChangeKind.ts";
import type { TddChange } from "../types/TddChange.ts";
import type { TddStep } from "../types/TddStep.ts";
import type { TestName } from "../types/TestName.ts";
import type { TestsRequest } from "../types/TestsRequest.ts";
import type { TestsView } from "../types/TestsView.ts";
import { fails, isOld, known, type Known, listed, moment, words } from "./tests.ts";

/** What is on screen: all of them, a new one, one of them, or a test that broke and isn't of any. */
export type Bench = { at: "all" } | { at: "new" } | { at: "change"; number: number } | ({ at: "test" } & TestName);

/** Something to do, whether it is of a change or of a test that broke. */
export interface Job {
  key: string;
  bench: Bench;
  kind: ChangeKind | "broke";
  title: string;
  step: TddStep;
  /** Why it is in that step, in a few words. */
  short: string;
  change: TddChange | null;
  /** `null` if it has none, or if no run that is kept had it. */
  known: Known | null;
}

export const STEPS: Record<TddStep, string> = {
  write: "Escribir la prueba", choose: "Escoger su prueba", run: "Correr las pruebas", compile: "Hacer que compile", check: "Revisar la prueba",
  pass: "Hacer que pase", tidy: "Ordenar el código", done: "Terminado", fix: "Arreglar",
};

export const sameTest = (a: TestName | null, b: TestName | null) => a !== null && b !== null && a.folder === b.folder && a.file === b.file && a.name === b.name;
export const nameOfTest = ({ suite, test }: Known): TestName => ({ folder: suite.folder, file: test.file, name: test.name });
const find = (view: TestsView, name: TestName | null) => (name ? (known(view).find((k) => sameTest(nameOfTest(k), name)) ?? null) : null);
/** The change that a test is of, if there is one. */
export const changeOf = (changes: readonly TddChange[], k: Known) => changes.find((c) => sameTest(c.test, nameOfTest(k))) ?? null;

/** Only its first line: the rest is in what the agent gets. */
export const titleOf = (text: string) => text.split("\n")[0]?.trim() || text.trim();

/** Which of the three it is in. With 3, all of them are behind. */
export function stationOf(job: Job): 0 | 1 | 2 | 3 {
  switch (job.step) {
    case "write": case "choose": case "check": return 0;
    case "pass": case "fix": return 1;
    case "tidy": return 2;
    case "done": return 3;
    // Without a run where it failed, it can't be said that it did.
    case "run": case "compile": return !job.known || job.change?.failed_at === null ? 0 : job.change?.passed_at == null ? 1 : 2;
  }
}

const runs = (n: number) => `${n} ${n === 1 ? "corrida" : "corridas"} en rojo`;

export function shortWhy(c: TddChange, k: Known | null, now = new Date()): string {
  switch (c.why) {
    case "no_test": return c.kind === "bug" ? "Primero, una prueba que la repita" : "Todavía no tiene prueba";
    case "several_new": return "Hay varias pruebas nuevas";
    case "first_run": return "No se sabe cuál es su prueba";
    case "none_new": return "Ninguna prueba es nueva";
    case "gone": return "Su prueba ya no está";
    case "no_report": return "Tiene prueba y no hay reporte";
    case "changed": return "El código cambió después";
    case "not_compiled": return "La última corrida no compiló";
    case "never_failed": return "Nunca ha fallado";
    case "skipped": return "La herramienta la salta";
    case "fails": return runs(/[f-]*$/.exec(k?.test.came ?? "")?.[0].replaceAll("-", "").length || 1);
    case "fails_again": return k ? `Volvió a fallar ${moment(k.test.since, now)}` : "Volvió a fallar";
    case "passed": return c.passed_at === null ? "Ya pasa" : `Pasó ${moment(c.passed_at, now)}`;
    case "already_passed": return "Ya pasaba";
    case "done": return c.failed_at === null ? "Así se queda" : "Falló, pasó y se ordenó";
  }
}

export function longWhy(c: TddChange, k: Known | null, now = new Date()): string {
  const n = c.candidates.length;
  switch (c.why) {
    case "no_test": return c.kind === "bug" ? "Primero, una prueba que repita la falla." : "Todavía no tiene prueba.";
    case "several_new": return n === 1 ? "Desde que se guardó una corrida para este cambio hay una prueba nueva. ¿Es la suya?" : `La corrida que se guardó para este cambio trajo ${n} pruebas nuevas. ¿Cuál es la suya?`;
    case "first_run": return "Fue la primera corrida guardada, así que no se sabe cuál de sus pruebas es nueva. ¿Cuál es la suya?";
    case "none_new": return "Se guardó una corrida para este cambio, pero ninguna prueba es nueva. Escoge cuál es la suya, o pide que la escriba.";
    case "gone": return "Su prueba ya no está: la borraron o cambió de nombre. ¿Cuál es ahora?";
    case "no_report": return "Ya tiene prueba, pero ninguna corrida guardada dice cómo salió.";
    case "changed": {
      const changed = k?.suite.changed ?? [];
      return changed.length ? `${changed.length === 1 ? "Cambió" : "Cambiaron"} ${listed(changed)} después de la última corrida. No se sabe si sigue igual.` : "El código cambió después de la última corrida. No se sabe si sigue igual.";
    }
    case "not_compiled": return "En la última corrida el código no compiló o no cargó. No cuenta como que la prueba falló.";
    case "never_failed": return "Pasó desde la primera vez. Una prueba que nunca ha fallado puede no estar comprobando nada.";
    case "skipped": return "La herramienta la salta, así que no comprueba nada.";
    case "fails": {
      const at = c.failed_at === null ? "" : ` ${moment(c.failed_at, now)}`;
      return c.kind === "bug" ? `La prueba ya repite la falla: falló${at}.` : `La prueba falló${at}. Si es por lo que debe, falta el código.`;
    }
    case "fails_again": return k ? `Ya había pasado, y volvió a fallar ${moment(k.test.since, now)}.` : "Ya había pasado, y volvió a fallar.";
    case "passed": return `${c.passed_at === null ? "Ya pasa" : `Pasó ${moment(c.passed_at, now)}`}. Es el momento de ordenar, con la prueba cuidando que nada cambie.`;
    case "already_passed": return "Ya pasaba en la primera corrida guardada. No se sabe si antes falló.";
    case "done": return "Dijiste que así se queda. Si su prueba vuelve a fallar, sale en «Se rompió».";
  }
}

export function jobOf(c: TddChange, view: TestsView, now = new Date()): Job {
  const k = find(view, c.test);
  return { key: `c${c.number}`, bench: { at: "change", number: c.number }, kind: c.kind, title: titleOf(c.text), step: c.step, short: shortWhy(c, k, now), change: c, known: k };
}
/** One that broke and isn't of any change: it goes straight to be fixed. */
export const jobOfTest = (k: Known): Job => ({ key: `t${k.suite.folder}\n${k.test.file}\n${k.test.name}`, bench: { at: "test", ...nameOfTest(k) }, kind: "broke", title: words(k.test.name), step: fails(k.test) ? "fix" : "done", short: fails(k.test) ? "Antes pasaba" : "Ya pasa", change: null, known: k });

/** The one that is open. `null` if it isn't there anymore, or if there is none. */
export function openJob(bench: Bench, changes: readonly TddChange[], view: TestsView, now = new Date()): Job | null {
  if (bench.at !== "change" && bench.at !== "test") return null;
  const k = bench.at === "test" ? find(view, bench) : null;
  const c = bench.at === "change" ? changes.find((x) => x.number === bench.number) : k && changeOf(changes, k);
  return c ? jobOf(c, view, now) : k && jobOfTest(k);
}

/** What needs somebody the most goes first. */
export function shelves(changes: readonly TddChange[], view: TestsView, now = new Date()): [string, Job[]][] {
  const jobs = changes.map((c) => jobOf(c, view, now));
  const loose = known(view).filter((k) => k.test.signal === "broke" && !changeOf(changes, k)).map(jobOfTest);
  const broke = [...jobs.filter((j) => j.step === "fix"), ...loose];
  const old = broke.length > 0 && broke.every((j) => j.known && isOld(j.known.suite));
  const all: [string, Job[]][] = [
    [old ? "Estaba roto" : "Se rompió", broke],
    ["En curso", jobs.filter((j) => !["fix", "write", "done"].includes(j.step))],
    ["Por empezar", jobs.filter((j) => j.step === "write")],
    // The last ones first: the others are history.
    ["Terminados", jobs.filter((j) => j.step === "done").reverse()],
  ];
  return all.filter(([, l]) => l.length > 0);
}

/** What the slot of a job says. If the code changed, nobody knows if it is still broken. */
export const nextOf = (j: Job): TddStep => (j.step === "fix" && j.known && isOld(j.known.suite) ? "run" : j.step);

/** What is said of a station that is behind, and of one that is still ahead. */
export function stationText(job: Job, station: number, now = new Date()): string {
  const { change: c, known: k } = job, behind = station < stationOf(job);
  if (!c) {
    const at = k?.test.passed_at ?? null;
    if (behind && job.step === "done") return ["Ya existía.", `Pasa otra vez, desde ${moment(k?.test.since ?? 0, now)}.`, "Ya no hay nada por arreglar."][station] ?? "";
    return station === 0 ? (at === null ? "Ya existe, y falla." : `Ya existe. Pasaba ${moment(at, now)} y ahora falla.`) : "Solo si el arreglo dejó algo repetido.";
  }
  if (station === 0) return c.failed_at === null ? "La prueba ya está escrita." : `Falló ${moment(c.failed_at, now)}.`;
  if (station === 1) return !behind ? "Cuando la prueba falle por lo que debe." : c.passed_at === null ? "Pasa." : `Pasó ${moment(c.passed_at, now)}.`;
  return behind ? "Listo. Así se queda." : "Cuando pase. Se ordena el código con la prueba cuidando que nada cambie.";
}

/** `null` if there is nothing to ask for. */
export function taskOfJob(job: Job): TestsRequest["task"] | null {
  if (job.step === "done") return null;
  if (job.change) return { change: { number: job.change.number } };
  return job.known ? { fix: { ...nameOfTest(job.known) } } : null;
}

/** The ones with these letters, whatever their accents. Without any, the ones that fail go first. */
export function search(view: TestsView, text: string): Known[] {
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const asked = plain(text).split(/\s+/).filter(Boolean);
  const all = known(view).map((k) => ({ k, in: plain(`${k.test.name} ${words(k.test.name)} ${k.test.file ?? ""}`) }));
  return all.filter((x) => asked.every((a) => x.in.includes(a))).map((x) => x.k);
}
