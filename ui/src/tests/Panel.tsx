// On the right, the same in both views: what happened, since when, and the text ready to copy.
import { BookOpen, Check, Copy, Plus, X } from "lucide-react";
import { Fragment, type ReactNode, useMemo, useState } from "react";
import { Code } from "@/components/IssueList";
import { Markdown } from "@/components/Markdown";
import { useCore } from "@/lib/core";
import { copy, type Loaded, useLoaded } from "@/lib/hooks";
import { nameOf, parentOf } from "@/lib/project";
import { purposeOrder } from "@/notebook/purpose";
import { ExactText, Mistakes } from "@/notebook/Result";
import type { FileContent } from "@/types/FileContent";
import type { SuiteView } from "@/types/SuiteView";
import type { TestsRequest } from "@/types/TestsRequest";
import { type PanelProps, StateTag } from "./parts";
import { fails, groupOf, isOld, isPicked, known, type Known, type Pick, reportOf, snippetOf, stageOf, story, taskOf, words } from "./tests";
import { changeOf, nameOfTest, titleOf } from "./tdd";

/** What else can be done with a test, in the view of TDD. */
function InTdd({ known: k, state: { changes }, onBench }: PanelProps & { known: Known }) {
  const change = changeOf(changes, k);
  if (change) return <p className="test-why">Es la prueba de un cambio: <button type="button" className="test-link" onClick={() => onBench({ at: "change", number: change.number })}>{titleOf(change.text)}</button>.</p>;
  return k.test.signal === "broke" ? <button type="button" className="test-link justify-self-start" onClick={() => onBench({ at: "test", ...nameOfTest(k) })}>Trabajarla paso por paso en TDD</button> : null;
}

/** The piece that these texts carry unless somebody takes it out, as in the terminal. */
const USUAL = "tdd";
/** The ones that are always in sight. The rest open. */
const AT_HAND = [USUAL, "sdd", "limites"];
const NO_TARGETS = {};
const nothing = () => {};

/** `onClose` goes back to whatever needs it the most. */
export function Panel(props: PanelProps & { onClose: (() => void) | null }) {
  const { state: { view }, pick } = props;
  const task = taskOf(view, pick);
  const ask = useAsk(props, task);
  const [title, note, tag, body] = useAbout(props);
  return (
    <aside className="panel test-panel" aria-label="Detalle">
      <header>
        <div className="min-w-0 flex-1"><h2 className="title">{title}</h2>{note && <small className="selectable"><Code text={note} /></small>}</div>
        {tag}
        {props.onClose && <button type="button" className="icon-btn" aria-label="Cerrar" title="Cerrar" onClick={props.onClose}><X className="size-4" /></button>}
      </header>
      {/* Another thing starts from the top. */}
      <div key={JSON.stringify(pick)} className="test-body" data-clip>
        {body}
        {task && <Ask {...props} of={ask} />}
      </div>
      {task && <footer><Buttons {...props} of={ask} /></footer>}
    </aside>
  );
}

type About = [title: string, note: string, tag: ReactNode, body: ReactNode];

function useAbout(props: PanelProps): About {
  const { state: { view }, pick } = props;
  const it = useMemo(() => (pick.kind === "test" ? known(view).find((k) => isPicked(pick, k)) : undefined), [view, pick]);
  const suite = pick.kind === "report" || pick.kind === "stuck" ? view.suites.find((s) => s.folder === pick.folder) : undefined;
  if (it) return [words(it.test.name), `\`${it.test.name}\``, <StateTag key="tag" {...it} />, <Fragment key="test"><AboutTest {...props} known={it} /><InTdd {...props} known={it} /></Fragment>];
  if (pick.kind === "bare") return [nameOf(pick.path), parentOf(pick.path) && `\`${parentOf(pick.path)}\``, null, <p key="bare" className="test-why">Ninguna prueba lo nombra. Puede que otra lo use sin decirlo. <Go path={pick.path} onOpenFile={props.onOpenFile}>Ver el archivo</Go></p>];
  if (pick.kind === "report" && suite) {
    const run = suite.runs.find((r) => r.file === pick.file);
    return [run ? reportOf(run.at) : "Reporte", pick.file ? `\`${pick.file}\`` : "Sin guardar", null, <Report key="report" pick={pick} suite={suite} version={props.state} />];
  }
  if (pick.kind === "stuck" && suite) return [suite.last?.result === "not_compiled" ? "No se pudieron correr" : "Algunas no se corrieron", suite.folder && `\`${suite.folder}\``, null, <Stuck key="stuck" {...props} suite={suite} />];
  if (pick.kind === "start") return ["Empezar con las pruebas", "Tu agente propone y tú decides", null, null];
  const first = stageOf(view) !== "ready";
  return [first ? "Falta la primera corrida" : "Correr las pruebas otra vez", first ? (props.runs ? "Córrelas con tu script, o dale el texto a tu agente" : "AI Orchestra no corre las pruebas: lee cómo salieron") : "Para saber cómo están con el código de ahora", null, <HowToRun key="run" suites={view.suites} />];
}

const Go = ({ path, line, onOpenFile, children }: { path: string; line?: number; onOpenFile: PanelProps["onOpenFile"]; children: ReactNode }) => <button type="button" className="test-link" title={path} onClick={() => onOpenFile(path, line)}>{children}</button>;

function AboutTest(props: PanelProps & { known: Known }) {
  const group = groupOf(props.known.test.name);
  return <><div className="test-why">{story(props.known).map((s) => <p key={s}><Code text={s} /></p>)}{group && <p>Está en {group}.</p>}</div><Evidence {...props} /></>;
}

/** What the tool said and the code of the test. */
export function Evidence({ known: it, project, onOpenFile, state }: AskProps & { known: Known }) {
  const core = useCore();
  const { test, suite } = it, { file } = test;
  const has = file !== null && project.files.has(file);
  const { data } = useLoaded(async () => (has ? core.read(file) : null), file ?? "", [state]) as Loaded<FileContent>;
  const around = useMemo(() => (data?.text ? snippetOf(data.text, test) : null), [data, test]);
  return (
    <>
      {fails(test) && test.message && <pre className="test-said selectable">{test.message}</pre>}
      {around && file !== null && (
        <div className="test-source">
          <header><code title={file}>{nameOf(file)}</code><Go path={file} line={around.line} onOpenFile={onOpenFile}>Línea {around.line}</Go></header>
          <ol className="selectable">{around.lines.map(([n, l]) => <li key={n} className={around.bad && n === around.line ? "bad" : ""}><i>{n}</i><span>{l}</span></li>)}</ol>
          {around.bad && isOld(suite) && <small>El código cambió después: esa línea puede ser otra.</small>}
        </div>
      )}
      {!around && has && <p><Go path={file} onOpenFile={onOpenFile}>Ver {nameOf(file)}</Go></p>}
    </>
  );
}

function Stuck({ suite, project, onOpenFile }: PanelProps & { suite: SuiteView }) {
  const broken = suite.last?.broken ?? [];
  return (
    <>
      <p className="test-why">{suite.last?.result === "not_compiled" ? "El código no compila o no carga, así que no se corrió ninguna. No es que fallen: no se sabe." : "Su archivo no carga. No es que fallen: no se sabe."}</p>
      {broken.slice(0, 6).map((b, i) => (
        <div key={i} className="test-stuck">
          {b.file && (project.files.has(b.file) ? <Go path={b.file} {...(b.line !== null && { line: b.line })} onOpenFile={onOpenFile}>{nameOf(b.file)}{b.line !== null && `, línea ${b.line}`}</Go> : <small><code>{b.file}</code></small>)}
          <pre className="test-said selectable">{b.message}</pre>
        </div>
      ))}
      {broken.length > 6 && <p className="text-soft">Y {broken.length - 6} más, en el reporte.</p>}
    </>
  );
}

function HowToRun({ suites }: { suites: SuiteView[] }) {
  const ways = suites.filter((s) => s.save.length);
  if (!ways.length) return null;
  return (
    <>
      <p className="test-why">Copia el texto para tu agente, o córrelas tú en la terminal:</p>
      {ways.map((s) => <div key={s.folder} className="test-way"><small><Code text={s.folder ? `En \`${s.folder}\`` : "En la carpeta del proyecto"} /></small><pre className="test-said calm selectable">{s.save.join("\n")}</pre></div>)}
    </>
  );
}

/** The document of a run, easy to read. */
function Report({ pick, suite, version }: { pick: Extract<Pick, { kind: "report" }>; suite: SuiteView; version: unknown }) {
  const core = useCore();
  const [exact, setExact] = useState(false);
  const { data, error } = useLoaded(() => core.runReport(pick.folder, pick.file), `${pick.folder}\n${pick.file}`, [version]);
  const command = suite.save.at(-1);
  return (
    <>
      {pick.file === null && command && <div className="test-way"><p className="test-why">La herramienta dejó este reporte y nadie lo ha guardado: la siguiente corrida lo borra. Para guardarlo{suite.folder && <>, desde <code>{suite.folder}</code></>}:</p><pre className="test-said calm selectable">{command}</pre></div>}
      <div className="seg justify-self-start" role="group" aria-label="Cómo verlo">
        <button type="button" aria-pressed={!exact} onClick={() => setExact(false)}>Con formato</button>
        <button type="button" aria-pressed={exact} onClick={() => setExact(true)}>Texto exacto</button>
      </div>
      {error && <p className="text-error" role="alert">{error}</p>}
      {data !== null && (exact ? <pre className="exact test-exact">{data}</pre> : <Markdown text={data} targets={NO_TARGETS} onOpen={nothing} compact />)}
    </>
  );
}

/* ===== The text ===== */

export type AskProps = Omit<PanelProps, "pick" | "onPick">;

/** `step` is how far it is: the text of the one before is not left there to be copied. */
export function useAsk({ state, pieces, chosen }: AskProps, task: TestsRequest["task"] | null, step = "") {
  const core = useCore();
  // To run them, or to start, there is nothing to say about how to work.
  const takes = task !== null && typeof task !== "string";
  const has = (name: string) => pieces?.some((p) => p.name === name) ?? false;
  const names = (chosen ?? [USUAL]).filter(has);
  const wait = task === null || (takes && pieces === null);
  const made = useLoaded(async () => (wait ? null : core.prepareTests({ task, pieces: takes ? names : [] })), `${step}\n${JSON.stringify(task)}`, [state, pieces, names.join("\n"), wait]);
  return { made, names, takes };
}
export type Asked = ReturnType<typeof useAsk>;

export function Ask({ of: { made: { data, error }, names, takes }, pieces, onChosen }: AskProps & { of: Asked }) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => [...(pieces ?? [])].sort((a, b) => place(a.name) - place(b.name) || purposeOrder(a.purpose) - purposeOrder(b.purpose) || a.name.localeCompare(b.name)), [pieces]);
  const shown = all ? list : list.filter((p) => AT_HAND.includes(p.name) || names.includes(p.name));
  const toggle = (name: string) => onChosen(names.includes(name) ? names.filter((n) => n !== name) : [...names, name]);
  return (
    <section className="test-give">
      <h3 className="heading">El texto para tu agente</h3>
      {takes && list.length > 0 && (
        <div className="test-picks" role="group" aria-label="Piezas que lleva el texto">
          {shown.map((p) => {
            const on = names.includes(p.name), Icon = on ? Check : Plus;
            return <button type="button" key={p.name} data-purpose={p.purpose ?? ""} aria-pressed={on} title={p.description} onClick={() => toggle(p.name)}><Icon aria-hidden />{p.name}</button>;
          })}
          {(all || shown.length < list.length) && <button type="button" className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Menos" : "Más piezas"}</button>}
        </div>
      )}
      {error && <p className="text-error" role="alert">{error}</p>}
      {data && <><Mistakes preview={data.preview} />{data.preview.blocks.flatMap((b) => b.errors).map((e, i) => <p key={i} className="text-error"><Code text={`${e.message} ${e.fix}`} /></p>)}<div className="test-exact"><ExactText preview={data.preview} /></div></>}
    </section>
  );
}
const place = (name: string) => { const i = AT_HAND.indexOf(name); return i < 0 ? AT_HAND.length : i; };

export function Buttons({ of: { made: { data } }, onNotebook, onNotice }: AskProps & { of: Asked }) {
  const text = data?.preview.text ?? null;
  const take = async () => {
    if (text !== null) onNotice((await copy(text)) ? "Copiado. Pégalo en tu agente." : "No pude copiar el texto.");
  };
  return (
    <>
      <button type="button" className="btn primary" disabled={text === null} onClick={() => void take()}><Copy className="size-4" /><span>Copiar<span className="test-long"> para tu agente</span></span></button>
      <button type="button" className="btn plain" disabled={!data || data.preview.errors.length > 0} onClick={() => data && onNotebook(data)}><BookOpen className="size-4" />Abrir en el Cuaderno</button>
    </>
  );
}
