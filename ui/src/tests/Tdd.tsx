// TDD: all the changes with their history or, with one open, its three steps, while the others wait on the left.
import { ArrowLeft, BrushCleaning, Bug, Check, Copy, FlaskConical, Hammer, Pencil, Plus, RefreshCw, Route, Search, Sparkles, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { Code } from "@/components/IssueList";
import { messageOf, useCore } from "@/lib/core";
import { copy } from "@/lib/hooks";
import { plural } from "@/lib/look";
import { nameOf } from "@/lib/project";
import type { ChangeKind } from "@/types/ChangeKind";
import type { NewTddChange } from "@/types/NewTddChange";
import type { PreparedStep } from "@/types/PreparedStep";
import type { TddChange } from "@/types/TddChange";
import type { TddStep } from "@/types/TddStep";
import type { TddUpdate } from "@/types/TddUpdate";
import type { TestName } from "@/types/TestName";
import type { TestsView } from "@/types/TestsView";
import { Ask, type AskProps, Buttons, Evidence, useAsk } from "./Panel";
import { cameOf, Head, Mark, useFirst, Warnings } from "./parts";
import { type Grid, Heads, Sheet, Thread, useGrid } from "./Runs";
import { type Bench, type Job, longWhy, nameOfTest, nextOf, openJob, sameTest, search, shelves, stationOf, stationText, STEPS, taskOfJob } from "./tdd";
import { cellsOf, isOld, known, type Known, type Pick, pickOf, stageOf, story, words } from "./tests";

export interface TddProps extends AskProps {
  bench: Bench;
  /** What is being written. It stays if the person goes somewhere else. */
  draft: NewTddChange;
  onDraft: (draft: NewTddChange) => void;
  /** Reads everything again after something was changed here. */
  reload: () => Promise<void>;
  /** In Corridas. */
  onPick: (pick: Pick | null) => void;
}

const KINDS: Record<Job["kind"], typeof Bug> = { new: Sparkles, bug: Bug, broke: TriangleAlert };
const SIGNS: Record<TddStep, typeof Bug> = { write: FlaskConical, choose: FlaskConical, check: FlaskConical, run: RefreshCw, compile: Hammer, pass: Hammer, fix: Hammer, tidy: BrushCleaning, done: Check };
const STATIONS = [["La prueba falla", FlaskConical], ["Que pase", Hammer], ["Ordenar", BrushCleaning]] as const;
const WIDEST = 1760;

export function Tdd(props: TddProps & { width: number }) {
  const { state: { view, changes, changes_error }, bench } = props;
  const all = useMemo(() => shelves(changes, view), [changes, view]);
  const job = openJob(bench, changes, view);
  if (bench.at === "new" || job) {
    return (
      <div className="test-desk test-focus">
        <Queue all={all} at={job?.key ?? null} onBench={props.onBench} />
        {job ? <One key={job.key} {...props} job={job} /> : <New {...props} />}
      </div>
    );
  }
  return (
    <div className="test-desk">
      {changes_error !== null ? <section className="sheet test-blank"><TriangleAlert aria-hidden /><h1 className="title">Esta lista no se puede leer</h1><p className="selectable">{changes_error}</p></section>
        : all.length ? <All {...props} all={all} />
          : (
            <section className="test-blank"><Route aria-hidden /><h1 className="title">Todavía no hay cambios con pruebas primero</h1>
              <p>Escribe qué debe pasar, o qué falla hay que arreglar. De ahí sale la primera prueba, y aquí se ve si falla, si pasa y cuándo toca ordenar.</p>
              <button type="button" className="btn primary" onClick={() => props.onBench({ at: "new" })}><Plus className="size-4" />Nuevo cambio</button>
            </section>
          )}
    </div>
  );
}

const Slot = ({ step }: { step: TddStep }) => { const Icon = SIGNS[step]; return <span className={`test-slot ${step}`}><Icon aria-hidden />{STEPS[step]}</span>; };

/* ===== All of them ===== */

function All({ all, width, ...props }: TddProps & { width: number; all: [string, Job[]][] }) {
  const { project, state: { view }, onBench, onPick } = props;
  const wide = Math.min(width, WIDEST);
  const grid = useGrid(view, wide, { name: wide > 1200 ? 380 : 260, state: 178 });
  const n = all.flatMap(([, l]) => l).filter((j) => j.change && j.step !== "done" && j.step !== "write").length;
  return (
    <Sheet label="Cambios" grid={grid}>
      <Head title={n ? `${plural(n, "cambio")} en curso` : "Nada en curso"} note="Primero falla, después pasa y al final se ordena.">
        <button type="button" className="btn shrink-0" onClick={() => onBench({ at: "new" })}><Plus className="size-4" />Nuevo cambio</button>
      </Head>
      {stageOf(view) === "ready" && <Heads project={project} grid={grid} onPick={onPick} />}
      <Warnings view={view} pick={null} onPick={onPick} />
      {all.map(([name, jobs]) => <Shelf key={name} name={name} jobs={jobs}>{(j) => <Row key={j.key} job={j} grid={grid} onOpen={() => onBench(j.bench)} />}</Shelf>)}
    </Sheet>
  );
}

function Shelf({ name, jobs, children }: { name: string; jobs: Job[]; children: (job: Job) => ReactNode }) {
  const [shown, more] = useFirst(jobs, 40);
  return <><h2 className="test-shelf">{name}</h2>{shown.map(children)}{more}</>;
}

function Row({ job, grid, onOpen }: { job: Job; grid: Grid; onOpen: () => void }) {
  const { known: k } = job, Icon = KINDS[job.kind];
  return (
    <button type="button" className="test-line item" title={job.change?.text ?? k?.test.name} onClick={onOpen}>
      <span className="test-who row"><Icon aria-hidden /><span><b>{job.title}</b><small>{job.short}</small></span></span>
      {k ? <Thread grid={grid} cells={cellsOf(grid.columns, k.suite, [k.test])} old={isOld(k.suite)} /> : <span className={job.change?.test ? "test-unknown" : ""} />}
      <span><Slot step={nextOf(job)} /></span>
    </button>
  );
}

/** The same list, next to the one that is open. */
function Queue({ all, at, onBench }: { all: [string, Job[]][]; at: string | null; onBench: (bench: Bench) => void }) {
  return (
    <aside className="panel test-queue" aria-label="Todos los cambios">
      <header><button type="button" className="btn plain small" onClick={() => onBench({ at: "all" })}><ArrowLeft className="size-4" />Ver todos</button><button type="button" className="btn small" onClick={() => onBench({ at: "new" })}><Plus className="size-4" />Nuevo</button></header>
      <div data-clip>
        {all.map(([name, jobs]) => (
          <Shelf key={name} name={name} jobs={jobs}>{(j) => {
            const Icon = KINDS[j.kind], n = stationOf(j), red = j.step === "pass" || j.step === "fix";
            return (
              <button type="button" key={j.key} className="test-turn" aria-current={j.key === at} title={j.change?.text ?? j.known?.test.name} onClick={() => onBench(j.bench)}>
                <Icon aria-hidden /><span><b>{j.title}</b><small>{j.change ? STEPS[nextOf(j)] : j.short}</small></span>
                <span className="test-pips" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className={i < n ? "on" : i > n ? "" : red ? "red" : "here"} />)}</span>
              </button>
            );
          }}</Shelf>
        ))}
        {all.length === 0 && <p>Aquí queda lo que está a medias.</p>}
      </div>
    </aside>
  );
}

/* ===== One, step by step ===== */

function Stations({ now, text, children }: { now: number; text: (station: number) => string; children: ReactNode }) {
  return (
    <div className="test-stations">
      {STATIONS.map(([name, Icon], i) => {
        const Sign = i < now ? Check : Icon;
        return (
          <section key={name} className={`test-station ${i === now ? "now" : i < now ? "past" : "next"}`} aria-label={name} aria-current={i === now ? "step" : undefined}>
            <header><Sign aria-hidden /><h2>{name}</h2></header>
            {i === now ? children : <p>{text(i)}</p>}
          </section>
        );
      })}
    </div>
  );
}

function One({ job, ...props }: TddProps & { job: Job }) {
  const { change: c, known: k } = job, { onBench, onPick } = props;
  const update = useUpdate(props, c);
  const [editing, setEditing] = useState(false), [picking, setPicking] = useState(false);
  const task = taskOfJob(job), ask = useAsk(props, task, `${job.step} ${job.change?.why}`);
  const missing = job.step === "choose" || (c !== null && job.step === "write");
  const history = k && <button type="button" className="test-link" onClick={() => onPick(pickOf(k))}>Ver su historia en Corridas</button>;
  const name = k?.test.name ?? c?.test?.name;
  const done = job.step === "done";
  return (
    <div className="test-bench">
      {editing && c ? <Edit change={c} update={update} onBench={onBench} onClose={() => setEditing(false)} /> : (
        <header>
          <div className="min-w-0 flex-1"><h1 className="title selectable">{job.title}</h1><small className="selectable">{name ? <code>{name}</code> : c?.kind === "bug" ? "Una falla por arreglar" : "Todavía sin prueba"}</small></div>
          {c && <button type="button" className="btn plain small" onClick={() => setEditing(true)}><Pencil className="size-3.5" />Corregir</button>}
        </header>
      )}
      <Stations now={stationOf(job)} text={(i) => stationText(job, i)}>
        <div className="test-body" data-clip>
          <div className="test-why">{c ? <p><Code text={longWhy(c, k)} /></p> : k && story(k).map((s) => <p key={s}><Code text={s} /></p>)}</div>
          {c && c.broke.length > 0 && <Broke names={c.broke} onBench={onBench} />}
          {job.step === "choose" && c && <Picker view={props.state.view} first={c.candidates} onChoose={(test) => void update({ test })} />}
          {k && <Evidence {...props} known={k} />}
          {(history || (c && job.step !== "choose")) && (
            <div className="test-links">
              {history}
              {c && job.step !== "choose" && <button type="button" className="test-link" aria-expanded={picking} onClick={() => setPicking(!picking)}>{missing ? "Ya está escrita: escoger cuál es" : "Escoger otra prueba"}</button>}
            </div>
          )}
          {picking && c && job.step !== "choose" && <Picker view={props.state.view} first={[]} onChoose={async (test) => { if (await update({ test })) setPicking(false); }} />}
          {job.step === "tidy" && <button type="button" className="btn small justify-self-start" onClick={() => void update({ done: true }, "Terminado.")}><Check className="size-4" />Así se queda</button>}
          <Ask {...props} of={ask} />
        </div>
        <footer><Buttons {...props} of={ask} /></footer>
      </Stations>
      {done && <div className="test-links after">{history}{c && <button type="button" className="test-link" onClick={() => void update({ done: false })}>Seguir trabajando en él</button>}</div>}
    </div>
  );
}

/** Changes it, reads everything again and says whether it could. */
function useUpdate({ reload, onNotice }: TddProps, c: TddChange | null) {
  const core = useCore();
  return async (update: TddUpdate, said?: string) => {
    if (!c) return false;
    try {
      await core.updateTddChange(c.number, update);
      await reload();
      if (said) onNotice(said);
      return true;
    } catch (e) {
      onNotice(messageOf(e));
      return false;
    }
  };
}
type Update = ReturnType<typeof useUpdate>;

function Broke({ names, onBench }: { names: TestName[]; onBench: (bench: Bench) => void }) {
  return (
    <div className="test-tip inside"><TriangleAlert aria-hidden /><span>
      {names.length === 1 ? "En el camino se rompió otra: " : `En el camino se rompieron otras ${names.length}: `}
      {names.slice(0, 3).map((n, i) => <span key={`${n.file}\n${n.name}`}>{i > 0 && ", "}<button type="button" className="test-link" onClick={() => onBench({ at: "test", ...n })}>{words(n.name)}</button></span>)}{names.length > 3 && ` y ${names.length - 3} más`}.
    </span></div>
  );
}

function Edit({ change: c, update, onBench, onClose }: { change: TddChange; update: Update; onBench: (bench: Bench) => void; onClose: () => void }) {
  const [text, setText] = useState(c.text);
  const keep = async () => { if (text.trim() === c.text || (await update({ text }))) onClose(); };
  const drop = async () => { if (await update("remove", "Quitado de la lista. Su prueba y su código siguen igual.")) onBench({ at: "all" }); };
  return (
    <header className="editing">
      <textarea className="field selectable" rows={3} autoFocus aria-label="Qué debe pasar" onFocus={(e) => e.target.setSelectionRange(text.length, text.length)} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } }} />
      <div><button type="button" className="btn primary small" disabled={!text.trim()} onClick={() => void keep()}>Guardar</button><button type="button" className="btn plain small" onClick={onClose}>Cancelar</button><button type="button" className="btn plain small text-error" onClick={() => void drop()}>Quitar el cambio</button></div>
    </header>
  );
}

/** To say which one is its test. The ones that may be go first; the rest are found by their name. */
function Picker({ view, first, onChoose }: { view: TestsView; first: readonly TestName[]; onChoose: (test: TestName) => void }) {
  const MOST = 8;
  const [asked, setAsked] = useState("");
  const maybe = useMemo(() => first.flatMap((n) => known(view).find((k) => sameTest(nameOfTest(k), n)) ?? []), [view, first]);
  const list = useMemo(() => (asked.trim() || !maybe.length ? search(view, asked) : maybe), [view, asked, maybe]);
  if (!known(view).length) return <p className="text-soft">Todavía no hay corridas guardadas de donde escogerla.</p>;
  return (
    <div className="test-picker">
      <label className="field-box"><Search className="size-4 shrink-0" /><input className="min-w-0 flex-1 bg-transparent text-ink outline-none" aria-label="Buscar una prueba" placeholder="Buscar entre todas las pruebas" value={asked} onChange={(e) => setAsked(e.target.value)} /></label>
      <div role="group" aria-label="Pruebas">
        {list.slice(0, MOST).map((k: Known) => <button type="button" key={`${k.suite.folder}\n${k.test.file}\n${k.test.name}`} className="test-hit" title={k.test.name} onClick={() => onChoose(nameOfTest(k))}><Mark came={cameOf(k.test)} old={isOld(k.suite)} /><span>{words(k.test.name)}{k.test.file && <small>{nameOf(k.test.file)}</small>}</span></button>)}
      </div>
      {list.length > MOST ? <small>Y {plural(list.length - MOST, "más", "más")}. Escribe parte de su nombre.</small> : list.length === 0 && <small>Ninguna se llama así.</small>}
    </div>
  );
}

/* ===== A new one ===== */

const ABOUT: Record<ChangeKind, [name: string, label: string, hint: string]> = {
  new: ["Algo nuevo", "Qué debe pasar", "Qué debe pasar, en tus palabras. Por ejemplo: cancelar tarde cobra una noche"],
  bug: ["Una falla", "Qué pasa y qué debería pasar", "Qué pasa y qué debería pasar. Por ejemplo: al cancelar dos veces se cobra doble, y debería cobrar una"],
};

function New(props: TddProps) {
  const { draft, onDraft, onBench, onNotice, reload } = props;
  const core = useCore(), id = useId();
  const [settled, setSettled] = useState(draft), [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(draft), 150);
    return () => clearTimeout(timer);
  }, [draft]);
  const ask = useAsk(props, { new_change: settled });
  // What was there stays while the next one comes: otherwise, it blinks with each letter.
  const last = useRef<PreparedStep | null>(null);
  if (ask.made.data) last.current = ask.made.data;
  const add = async () => {
    setBusy(true);
    try {
      // First of all, while the click still counts: some browsers don't let a page copy later.
      const seen = settled === draft ? (ask.made.data?.preview.text ?? null) : null;
      let copied = seen !== null && (await copy(seen));
      const number = await core.addTddChange(draft);
      if (!copied || !new RegExp(`--change ${number}(?!\\d)`).test(seen ?? "")) {
        const { preview } = await core.prepareTests({ task: { change: { number } }, pieces: ask.names });
        copied = preview.text !== null && (await copy(preview.text));
      }
      await reload();
      onDraft({ kind: draft.kind, text: "" });
      onBench({ at: "change", number });
      onNotice(copied ? "Agregado y copiado. Pégalo en tu agente." : "Agregado. No pude copiar el texto: cópialo de aquí.");
    } catch (e) {
      onNotice(messageOf(e));
      setBusy(false);
    }
  };
  const [, label, hint] = ABOUT[draft.kind];
  return (
    <div className="test-bench">
      <header><div className="min-w-0 flex-1"><h1 className="title">Nuevo cambio</h1><small>Empieza por su prueba.</small></div></header>
      <Stations now={0} text={(i) => stationText(NOTHING, i)}>
        <div className="test-body" data-clip>
          <div className="seg justify-self-start" role="group" aria-label="Qué es">
            {(["new", "bug"] as const).map((k) => { const Icon = KINDS[k]; return <button type="button" key={k} aria-pressed={draft.kind === k} onClick={() => onDraft({ ...draft, kind: k })}><Icon aria-hidden />{ABOUT[k][0]}</button>; })}
          </div>
          <textarea id={id} className="field selectable" rows={3} autoFocus aria-label={label} placeholder={hint} value={draft.text} onChange={(e) => onDraft({ ...draft, text: e.target.value })} />
          <Ask {...props} of={{ ...ask, made: { data: last.current, error: ask.made.error } }} />
        </div>
        <footer><button type="button" className="btn primary" disabled={!draft.text.trim() || busy} onClick={() => void add()}><Copy className="size-4" />Agregar y copiar</button></footer>
      </Stations>
    </div>
  );
}
const NOTHING: Job = { key: "", bench: { at: "new" }, kind: "new", title: "", step: "write", short: "", change: { number: 0, kind: "new", text: "", step: "write", why: "no_test", test: null, candidates: [], failed_at: null, passed_at: null, broke: [] }, known: null };
