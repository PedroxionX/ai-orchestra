// A row for each spec and a column for each stage. What comes next is the gap to fill.
import { ArrowLeft, ChevronRight, CircleCheckBig, CircleHelp, CornerDownRight, FileText, Landmark, ListChecks, MessageSquareText, Plus, Route } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { plural, toneStyle } from "@/lib/look";
import { useRoom } from "@/lib/room";
import { when } from "@/lib/when";
import type { MarkdownEditor } from "@/markdown/editor";
import { headingsOf } from "@/markdown/headings";
import { isMarkdown } from "@/components/Markdown";
import type { Spec } from "@/types/Spec";
import type { SpecKit } from "@/types/SpecKit";
import type { SpecRole } from "@/types/SpecRole";
import { Count, Homeless, Margin } from "./comments";
import { Doubts, FillConstitution, Format, Guides, NoSpecs, Part, Progress, Reader, Shared, Stories, Tasks, useDocument, type ViewProps } from "./parts";
import { FixHead, PieceToggles, StepButtons, StepHead, StepText, usePreparing } from "./prepare";
import { type At, changedAt, commentsOn, documentOf, extras, goes, goTo, kitOf, nameOfDocument, NOWHERE, ROLES, shelves, STAGES, STATES, toFix } from "./specs";

const ABOUT = { spec: "Qué se quiere", plan: "Cómo se va a hacer", tasks: "En qué orden" };
const ICONS = { spec: FileText, plan: Route, tasks: ListChecks };
/** The steps that fill in each document. */
const FILLS: Record<SpecRole, readonly (string | null)[]> = { spec: ["specify"], plan: ["clarify", "plan"], tasks: ["tasks"] };

export function Board(props: ViewProps) {
  const { view, spec, at, onAt } = props;
  /** The spec whose next step is open. */
  const [open, setOpen] = useState<string | null>(null);
  // The document is what was asked for: the next step makes room for it.
  const read = (next: At) => { setOpen(null); onAt(next); };
  const show = (folder: string | null) => {
    setOpen(folder);
    if (at.fresh !== undefined) onAt(NOWHERE);
    else if (at.fix) onAt({ ...at, line: null, fix: false });
  };
  const fix = toFix(at, props.comments.all, false);
  const lane = (s: Spec) => <Lane key={s.folder} {...props} onAt={read} spec={s} open={open === s.folder && at.fresh === undefined && fix === null} onOpen={(on) => show(on ? s.folder : null)} />;
  const start = (k: SpecKit) => onAt({ ...NOWHERE, fresh: k.folder });
  const buttons = (k: SpecKit) => (
    <>
      <button type="button" className="btn small" aria-pressed={at.fresh === k.folder} onClick={() => (at.fresh === k.folder ? onAt(NOWHERE) : start(k))}><Plus className="size-4" />Nueva spec</button>
      {k.constitution && <button type="button" className="btn plain small" onClick={() => onAt({ ...NOWHERE, doc: k.constitution?.path ?? null })}><Landmark className="size-4" />Constitución</button>}
    </>
  );
  if (at.doc !== null) {
    const kit = spec && kitOf(view, spec);
    return (
      <Reading {...props} doc={at.doc} onFix={() => { setOpen(null); onAt({ ...at, line: null, fix: fix === null }); }} fixing={fix !== null}>
        {spec && lane(spec)}
        {fix !== null && kit && <Tray key={fix} {...props} kit={kit} fix={fix} />}
      </Reading>
    );
  }
  const [first] = view.kits;
  const several = view.kits.length > 1;
  return (
    <div className="spec-board">
      <div className="spec-cols">
        <span className="flex flex-wrap gap-1">{!several && first && buttons(first)}</span>
        {ROLES.map(([r, name]) => <div key={r}><b>{name}</b><small>{ABOUT[r]}</small></div>)}
        <div><b>Código</b><small>Lo que hace el agente</small></div>
      </div>
      {view.kits.map((k) => (
        <Fragment key={k.folder}>
          {several && <header className="spec-kit"><h2 className="title">{k.folder || props.project.view.name}</h2>{buttons(k)}</header>}
          {k.constitution?.state === "template" && at.fresh !== k.folder && <FillConstitution kit={k} choices={props.choices} onAt={onAt} />}
          {at.fresh === k.folder && <Tray {...props} kit={k} spec={null} />}
          {!k.specs.length && at.fresh !== k.folder && <NoSpecs onNew={() => start(k)} />}
          {shelves(k).map(([stage, list]) => <Fragment key={stage}><h3 className="spec-shelf">{STAGES[stage]}</h3>{list.map(lane)}</Fragment>)}
          {k.loose.length > 0 && <><h3 className="spec-shelf">Documentos sueltos</h3><div className="spec-loose">{k.loose.map((p) => <Shared key={p} path={p} name={nameOfDocument(view, p)} current={false} onAt={onAt} />)}</div></>}
        </Fragment>
      ))}
      <Homeless comments={props.comments} />
    </div>
  );
}

function Lane({ open, onOpen, ...props }: ViewProps & { spec: Spec; open: boolean; onOpen: (on: boolean) => void }) {
  const { spec: s, at, view, onAt } = props;
  const kit = kitOf(view, s);
  const more = extras(s).length;
  const changed = changedAt(s);
  const gap = (css: string, Icon: typeof FileText, name: string, about: string) => (
    <button type="button" className={`spec-gap ${css}`} aria-expanded={open} onClick={() => onOpen(!open)}><Icon aria-hidden /><span><b>{name}</b><small>{about}</small></span><ChevronRight aria-hidden /></button>
  );
  const cell = (role: SpecRole, name: string): ReactNode => {
    const doc = documentOf(s, role);
    if (FILLS[role].includes(s.step)) return gap("", CornerDownRight, s.step_name, s.step === "clarify" ? "Antes de hacer el plan" : doc ? STATES[doc.state] : "Todavía no existe");
    if (!doc) return null;
    const Icon = ICONS[role];
    const doubts = s.doubts.filter((d) => d.path === doc.path).length;
    const [about, warn] = doc.state !== "written" ? [STATES[doc.state], true] : doubts ? [`${plural(doubts, "duda")} por aclarar`, true]
      : role !== "tasks" ? [`Cambió ${when(doc.modified)}`, false] : s.tasks ? [`${s.tasks.done} de ${s.tasks.total}`, false] : ["Sin casillas", true];
    return (
      <button type="button" className="tile shape-hoja" style={toneStyle("azul")} aria-current={at.doc === doc.path || undefined} onClick={() => onAt({ spec: s.folder, doc: doc.path, line: null })}>
        <span className="tile-head"><span className="tile-badge"><Icon /></span><span className="tile-name"><b>{name}<Count of={props.comments} path={doc.path} /></b><small className={warn ? "text-warning!" : ""}>{about}</small>{role === "tasks" && <Progress spec={s} />}</span></span>
      </button>
    );
  };
  const next = s.tasks?.next;
  const code = s.step === "implement" ? gap("", CornerDownRight, s.step_name, `Va en ${next?.id ?? "la primera sin marcar"}, fase ${(next?.phase ?? 0) + 1} de ${s.tasks?.phases.length}`)
    : s.step === "converge" ? gap("done", CircleCheckBig, "Tareas terminadas", "Falta comprobar el código")
    : s.step === null ? gap("unknown", CircleHelp, s.step_name, "Ver por qué") : null;
  const cells = [...ROLES.map(([r, name]) => cell(r, name)), code];
  return (
    <>
      <article className={`spec-lane ${open ? "open" : ""}`} aria-label={s.name}>
        <div className="spec-who">
          <button type="button" title={s.folder} onClick={() => (s.documents.length ? onAt(goTo(s)) : onOpen(!open))}><small>{s.key}</small><b>{s.name}</b></button>
          <small>{s.active && <span className="tag brand" title="Spec Kit trabaja en ella si no se dice otra">Activa</span>}{more > 0 && `Y ${plural(more, "documento")} más. `}{changed > 0 && `Cambió ${when(changed)}`}</small>
          <Stories of={props.stories} spec={s} />
        </div>
        {cells.map((c, n) => <div key={n} className={`spec-cell ${c ? "" : "far"}`}>{c ?? <div className="spec-later">Después</div>}</div>)}
      </article>
      {open && kit && <Tray {...props} kit={kit} />}
    </>
  );
}

/** Why it is that step, with which pieces and the text that comes out. */
function Tray({ kit, spec, project, onAt, onOpenFile, fix = null, ...rest }: Omit<ViewProps, "at"> & { kit: SpecKit; fix?: string | null }) {
  const of = usePreparing({ ...rest, kit, spec, fix });
  const tray = useRef<HTMLElement>(null);
  useEffect(() => {
    const it = tray.current;
    // A tall one shows its beginning.
    it?.scrollIntoView({ block: it.offsetHeight > innerHeight - 260 ? "start" : "nearest" });
  }, []);
  return (
    <section ref={tray} className="sheet spec-tray" aria-label={fix !== null ? "Corregir con tus comentarios" : spec ? `Siguiente paso de ${spec.name}` : "Nueva spec"}>
      <div>{fix !== null ? <><FixHead of={of} /><StepButtons of={of} /></> : <StepHead of={of} onAt={onAt} />}{spec && fix === null && <><Doubts spec={spec} onAt={onAt} /><Tasks spec={spec} onAt={onAt} /></>}</div>
      <div><Part title="Piezas"><PieceToggles of={of} /></Part>{spec && fix === null && <Guides spec={spec} project={project} onOpenFile={onOpenFile} />}</div>
      <div><StepText of={of} />{fix === null && <StepButtons of={of} />}</div>
    </section>
  );
}

/** A document, with its row above. What was said about it goes at its side, if there is room. */
function Reading({ children, doc, fixing, onFix, ...props }: ViewProps & { doc: string; fixing: boolean; onFix: () => void; children: ReactNode }) {
  const { view, spec, project, onAt, comments } = props;
  const [editor, setEditor] = useState<MarkdownEditor | null>(null);
  const wide = useRoom().width >= 1240;
  const ready = commentsOn(comments.all, doc).filter(goes).length;
  const open = useDocument(doc, project);
  const text = open?.file.data?.text;
  const titles = useMemo(() => {
    const all = text !== undefined && isMarkdown(doc) ? headingsOf(text) : [];
    return all.filter((h) => h.level === (all.some((x) => x.level === 2) ? 2 : 1));
  }, [text, doc]);
  const more = spec ? extras(spec) : [];
  if (!open) return null;
  const aside = wide && spec !== null;
  return (
    <div className="spec-reading">
      <div className="spec-top">{children}</div>
      <div className={`spec-page ${aside ? "noted" : ""}`}>
        <nav aria-label="Documentos">
          <button type="button" className="spec-link" onClick={() => onAt(NOWHERE)}><ArrowLeft aria-hidden />Todas las specs</button>
          {more.length > 0 && <><h3>Más documentos</h3>{more.map((d) => <button type="button" key={d.path} aria-current={d.path === doc || undefined} onClick={() => onAt({ spec: spec?.folder ?? null, doc: d.path, line: null })}>{nameOfDocument(view, d.path)}<Count of={comments} path={d.path} /></button>)}</>}
          {titles.length > 1 && <><h3>En este documento</h3>{titles.map((h) => <button type="button" key={h.line} onClick={() => onAt({ spec: spec?.folder ?? null, doc, line: h.line })}>{h.text}</button>)}</>}
        </nav>
        <section className="sheet spec-sheet" aria-label={nameOfDocument(view, doc)}>
          <header><code className="selectable">{doc}</code>{!aside && ready > 0 && <button type="button" className="btn primary small" aria-expanded={fixing} title={fixing ? undefined : `Hacer el prompt con ${plural(ready, "comentario")}`} onClick={onFix}><MessageSquareText className="size-4" />{fixing ? "Cerrar el prompt" : `Hacer el prompt (${ready})`}</button>}<Format open={open} /></header>
          <div key={doc} className="spec-text" data-clip><Reader open={open} {...props} where={aside ? "aside" : "below"} onEditor={setEditor} /></div>
        </section>
        {aside && text !== undefined && (
          <Margin path={doc} text={text} editor={editor} comments={comments}>
            {ready > 0 && <button type="button" className="btn primary" aria-expanded={fixing} onClick={onFix}><MessageSquareText className="size-4" />{fixing ? "Cerrar el prompt" : `Hacer el prompt con ${plural(ready, "comentario")}`}</button>}
          </Margin>
        )}
      </div>
    </div>
  );
}
