// Corridas: a row for each test and a column for each run. The thread says when it failed and when it passed.
import { ChevronDown, ChevronRight } from "lucide-react";
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { Code } from "@/components/IssueList";
import { plural } from "@/lib/look";
import { nameOf, parentOf, type Project } from "@/lib/project";
import type { TestsView } from "@/types/TestsView";
import { Badge, FileName, Head, Mark, markName, RunBadge, StateTag, useFirst, type ViewProps, Warnings } from "./parts";
import { type Cell, cellsOf, type Column, columnsOf, dayOf, failing, type FileRow, fileRows, fileState, fit, groupOf, headline, isOld, isPicked, keyOf, type Known, moment, type Pick, pickOf, stageOf, threadOf, timeOf, words } from "./tests";

const TONES = { p: "--ok", f: "--error", s: "--line-2", "-": "--line-2" };
/** What the name and how it is now need, on both sides of the runs. */
const sides = (width: number) => (width > 1300 ? { name: 380, state: 164 } : width > 700 ? { name: 288, state: 140 } : { name: 180, state: 112 });
/** Both margins, the two gaps and the scrollbar. */
const EDGES = 36 + 24 + 12;

export interface Grid {
  /** All of them, also the first ones, which may not fit. */
  columns: Column[];
  hidden: number;
  width: number;
  /** For the state, at the end of each row. */
  state: number;
}

export function useGrid(view: TestsView, width: number, { name, state }: { name: number; state: number }): Grid {
  const columns = useMemo(() => columnsOf(view), [view]);
  const { shown, width: each } = fit(width - EDGES - state - name, columns.length);
  return { columns, hidden: columns.length - shown, width: each, state };
}

/** The sheet with a column for each run. `on` is the one that is picked. */
export function Sheet({ label, grid, on = -1, children }: { label: string; grid: Grid; on?: number; children: ReactNode }) {
  const shown = grid.columns.length - grid.hidden;
  return (
    <section className="sheet test-sheet" aria-label={label}>
      <div className="test-grid" data-clip style={{ "--on": on, "--room": `${shown * grid.width || 200}px`, "--col": `${grid.width}px`, "--state": `${grid.state}px` } as CSSProperties}>{children}</div>
    </section>
  );
}

/** When each run was. Each one opens its report. */
export function Heads({ project, grid, on = -1, onPick }: { project: Project; grid: Grid; on?: number; onPick: (pick: Pick | null) => void }) {
  const visible = grid.columns.slice(grid.hidden);
  return (
    <div className="test-line heads">
      <small>{grid.hidden ? `${plural(grid.hidden, "corrida")} antes de ${visible.length === 1 ? "esta" : "estas"}` : "Cada columna es una corrida"}</small>
      <div className="test-heads">
        {visible.map(({ suite, run }, i) => {
          const day = dayOf(run.at), before = visible[i - 1];
          return (
            <button type="button" key={`${suite.folder}\n${run.file}`} aria-pressed={i === on} title={`Ver el reporte: ${suite.folder || project.view.name}, ${moment(run.at)}${run.file ? "" : ". Sin guardar"}`} onClick={() => onPick(i === on ? null : { kind: "report", folder: suite.folder, file: run.file })}>
              <em>{!before || dayOf(before.run.at) !== day ? day : ""}</em><b>{timeOf(run.at)}</b><RunBadge project={project} suite={suite} run={run} />
            </button>
          );
        })}
      </div>
      <small>Ahora</small>
    </div>
  );
}

/** `width` is what the whole sheet has. */
export function Runs(props: ViewProps & { width: number }) {
  const { project, state: { view }, pick, onPick, open, width } = props;
  const [only, setOnly] = useState(false);
  const rows = useMemo(() => fileRows(view), [view]);
  const bad = useMemo(() => failing(view), [view]);
  const [title, note] = headline(view);
  const [shownBad, moreBad] = useFirst(bad, 40);
  const [shownRows, moreRows] = useFirst(rows, 150);
  const grid = useGrid(view, width, sides(width));
  const on = grid.columns.slice(grid.hidden).findIndex(({ suite, run }) => pick.kind === "report" && pick.folder === suite.folder && pick.file === run.file);
  const row = (k: Known, inside = false) => <TestRow key={keyOf(k)} known={k} grid={grid} inside={inside} picked={isPicked(pick, k)} onPick={() => onPick(pickOf(k))} />;
  const old = bad.length > 0 && bad.every(({ suite }) => isOld(suite));
  return (
    <Sheet label="Corridas" grid={grid} on={on}>
      <Head title={title} note={note}>
        {bad.length > 0 && (
          <div className="seg shrink-0" role="group" aria-label="Cuáles ver">
            <button type="button" aria-pressed={!only} onClick={() => setOnly(false)}>Todas</button>
            <button type="button" aria-pressed={only} onClick={() => setOnly(true)}>Solo las que fallan</button>
          </div>
        )}
        {props.run}
      </Head>
      {stageOf(view) === "ready" && <Heads project={project} grid={grid} on={on} onPick={onPick} />}
      <Warnings view={view} pick={pick} onPick={onPick} />
      {bad.length > 0 && <><h2 className="test-shelf">{old ? "Fallaban" : "Fallan"}</h2>{shownBad.map((k) => row(k))}{moreBad}</>}
      {!(only && bad.length) && rows.length > 0 && <><h2 className="test-shelf">Todas, por archivo</h2>{shownRows.map((r) => {
        const id = `${r.suite?.folder}\n${r.path}`;
        return <FileLine key={id} {...props} row={r} grid={grid} opened={open.has(id)} onOpen={() => (r.tests.length ? props.onToggle(id) : onPick({ kind: "run" }))} drawn={row} />;
      })}{moreRows}</>}
    </Sheet>
  );
}

function TestRow({ known: { suite, test }, grid, inside, picked, onPick }: { known: Known; grid: Grid; inside: boolean; picked: boolean; onPick: () => void }) {
  const group = groupOf(test.name);
  const where = [!inside && test.file ? nameOf(test.file) : "", group].filter(Boolean).join(" · ");
  return (
    <button type="button" className="test-line item" aria-pressed={picked} title={test.name} onClick={onPick}>
      <span className="test-who"><b>{words(test.name)}</b>{where && <small><code>{where}</code></small>}</span>
      <Thread grid={grid} cells={cellsOf(grid.columns, suite, [test])} old={isOld(suite)} />
      <span><StateTag test={test} suite={suite} /></span>
    </button>
  );
}

function FileLine({ project, row, grid, opened, onOpen, drawn }: ViewProps & { row: FileRow; grid: Grid; opened: boolean; onOpen: () => void; drawn: (k: Known, inside: boolean) => ReactNode }) {
  const { path, suite, tests } = row;
  const [shown, more] = useFirst(tests, 60);
  const { tone, text } = fileState(row);
  const Icon = opened ? ChevronDown : ChevronRight;
  // Where it is, without what every file of its language repeats.
  const folder = (path === null ? (suite?.folder ?? "") : parentOf(path)).split("/").slice(0, 2).join("/");
  const note = `${tests.length ? plural(tests.length, "prueba") : "Sin ninguna corrida"}${folder ? `, en \`${folder}\`` : ""}`;
  return (
    <>
      <button type="button" className="test-line file" title={path ?? undefined} aria-expanded={tests.length ? opened : undefined} onClick={onOpen}>
        <span className="test-who row">{tests.length > 0 ? <Icon aria-hidden /> : <i />}<Badge project={project} path={path ?? undefined} />
          <span><b>{path === null ? "Sin decir en qué archivo" : <FileName path={path} />}</b><small><Code text={note} /></small></span></span>
        {tests.length && suite ? <Thread grid={grid} cells={cellsOf(grid.columns, suite, tests)} old={isOld(suite)} /> : <span className="test-unknown" />}
        <span><span className={`test-state ${tone} ${suite && isOld(suite) ? "old" : ""}`}>{text}</span></span>
      </button>
      {opened && suite && tests.length > 0 && <div className="test-inner">{shown.map((test) => drawn({ suite, test }, true))}{more}</div>}
    </>
  );
}

export function Thread({ grid: { columns, hidden, width }, cells, old }: { grid: Grid; cells: Cell[]; old: boolean }) {
  const x = (n: number) => n * width;
  return (
    <span className={`test-track ${old ? "old" : ""}`} style={{ width: x(columns.length - hidden) }}>
      <svg aria-hidden>{threadOf(cells, hidden).map((s, i) => <line key={i} className={s.end ? "end" : ""} x1={x(s.from)} x2={x(s.to)} y1="50%" y2="50%" style={{ stroke: `var(${TONES[s.came]})` }} />)}</svg>
      {cells.slice(hidden).map((c, i) => c.came !== "-" && <span key={i} className="at" style={{ left: x(i + 0.5) }} title={`${c.failed > 1 ? `Fallaron ${c.failed}` : markName(c.came)} ${moment(columns[hidden + i]?.run.at ?? 0)}`}><Mark came={c.came} old={old} count={c.failed} /></span>)}
    </span>
  );
}
