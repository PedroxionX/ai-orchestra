// What Corridas, Código and the panel share.
import { Check, Minus, TriangleAlert, X } from "lucide-react";
import { type CSSProperties, Fragment, type ReactNode, useState } from "react";
import { Code } from "@/components/IssueList";
import { plural, toneStyle } from "@/lib/look";
import { nameOf, type Project } from "@/lib/project";
import type { PieceView } from "@/types/PieceView";
import type { PreparedStep } from "@/types/PreparedStep";
import type { RunMark } from "@/types/RunMark";
import type { SuiteView } from "@/types/SuiteView";
import type { TestsState } from "@/types/TestsState";
import type { TestState } from "@/types/TestState";
import type { TestsView } from "@/types/TestsView";
import type { Bench } from "./tdd";
import { type Came, isOld, listed, type Pick, stateName } from "./tests";

/** What both views receive. */
export interface ViewProps {
  project: Project;
  state: TestsState;
  pick: Pick;
  onPick: (pick: Pick | null) => void;
  /** The files and the cards that were opened. */
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** The button that runs them, if a person said with which script. */
  run: ReactNode;
}

/** What the panel needs besides that. */
export interface PanelProps extends Omit<ViewProps, "open" | "onToggle" | "run"> {
  /** There is a script to run them. */
  runs: boolean;
  /** The ones of the notebook that can be used. `null` while they are not known. */
  pieces: PieceView[] | null;
  chosen: readonly string[] | null;
  onChosen: (names: string[]) => void;
  onOpenFile: (path: string, line?: number) => void;
  onNotice: (text: string) => void;
  onNotebook: (made: PreparedStep) => void;
  /** Opens something in TDD. */
  onBench: (bench: Bench) => void;
}

const MARKS: Record<Came, [typeof Check | null, string]> = { f: [X, "Falló"], p: [Check, "Pasó"], s: [Minus, "Se saltó"], "-": [null, "No se sabe"] };
export const markName = (came: Came) => MARKS[came][1];

/** The shape tells them apart, not only the color: what fails is square and bigger. */
export function Mark({ came, old, count = 0 }: { came: Came; old: boolean; count?: number }) {
  const [Icon, name] = MARKS[came];
  return <span className={`test-mark ${came === "-" ? "none" : came} ${old ? "old" : ""}`} role="img" aria-label={count > 1 ? `Fallaron ${count}` : name}>{count > 1 ? count : Icon && <Icon />}</span>;
}

export const cameOf = (t: TestState): Came => (t.signal === "passes" ? "p" : t.signal === "skipped" ? "s" : "f");

export const StateTag = ({ test, suite }: { test: TestState; suite: SuiteView }) => <span className={`test-state ${test.signal} ${isOld(suite) ? "old" : ""}`}>{stateName(test.signal, isOld(suite))}</span>;

/** The name of a file, which breaks where its words do. */
export const FileName = ({ path }: { path: string }) => nameOf(path).split(/(?<=[_.-])|(?<=\p{Ll})(?=\p{Lu})/u).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);

/** The mark of a language, as in the tiles. */
export function Badge({ project, path, tone }: { project: Project; path: string | undefined; tone?: string }) {
  const language = project.view.languages[project.files.get(path ?? "")?.language ?? ""];
  return language ? <span className="test-lang" style={tone ? ({ "--tone": `var(${tone})` } as CSSProperties) : toneStyle(language.color)}>{language.badge}</span> : null;
}

/** The run of a folder in one mark: which language, and whether it went well. */
export function RunBadge({ project, suite, run }: { project: Project; suite: SuiteView; run: RunMark }) {
  if (run.result === "not_compiled") return <span className="test-lang stop" role="img" aria-label="No compiló"><TriangleAlert /></span>;
  const badge = <Badge project={project} path={suite.files[0] ?? suite.tests.find((t) => t.file)?.file ?? undefined} tone={run.result === "failed" ? "--error" : "--gray"} />;
  return badge ?? <Mark came={run.result === "failed" ? "f" : "p"} old={false} />;
}

export const Head = ({ title, note, children }: { title: string; note: string; children?: ReactNode }) => (
  <header className="test-top"><div className="min-w-0 flex-1"><h1 className="title">{title}</h1><small><Code text={note} /></small></div>{children}</header>
);

/** What has to be known before believing what is seen: some couldn't run, or the code changed. */
export function Warnings({ view, pick, onPick }: { view: TestsView; pick: Pick | null; onPick: ViewProps["onPick"] }) {
  const stuck = view.suites.filter((s) => s.last?.broken.length);
  const old = view.suites.filter((s) => s.last && s.changed.length), changed = old.flatMap((s) => s.changed);
  const where = (s: SuiteView) => (s.folder ? ` en \`${s.folder}\`` : "");
  return (
    <>
      {stuck.map((s) => (
        <div key={s.folder} className="test-tip stuck"><TriangleAlert aria-hidden /><span>
          <b><Code text={s.last?.result === "not_compiled" ? `No se pudieron correr las pruebas${where(s)}.` : `Algunas pruebas${where(s)} no se corrieron.`} /></b> <Code text={cannotLoad(s)} /></span>
          <button type="button" className="btn small" aria-pressed={pick?.kind === "stuck" && pick.folder === s.folder} onClick={() => onPick({ kind: "stuck", folder: s.folder })}>Ver qué pasó</button>
        </div>
      ))}
      {changed.length > 0 && (
        <div className="test-tip"><TriangleAlert aria-hidden /><span>
          <b><Code text={`El código${old.length === 1 && view.suites.length > 1 && old[0] ? where(old[0]) : ""} cambió después de la última corrida.`} /></b> <Code text={`${changed.length === 1 ? "Cambió" : "Cambiaron"} ${listed(changed)}. Lo que ves es de antes.`} /></span>
          <button type="button" className="btn small" aria-pressed={pick?.kind === "run"} onClick={() => onPick({ kind: "run" })}>Preparar otra corrida</button>
        </div>
      )}
    </>
  );
}
const cannotLoad = (s: SuiteView) => {
  const files = [...new Set(s.last?.broken.map((b) => b.file).filter(Boolean))];
  return files.length ? `No ${files.length === 1 ? "compila o no carga" : "compilan o no cargan"} ${listed(files)}.` : "El código no compila o no carga.";
};

/** A long list starts short. Drawing thousands of rows is slow, and nobody reads them. */
export function useFirst<T>(all: readonly T[], first: number): [readonly T[], ReactNode] {
  const [times, setTimes] = useState(1);
  const left = all.length - first * times;
  return [all.slice(0, first * times), left > 0 ? <button type="button" className="btn plain small test-more" onClick={() => setTimes(times + 4)}>Ver {plural(left, "más", "más")}</button> : null];
}
