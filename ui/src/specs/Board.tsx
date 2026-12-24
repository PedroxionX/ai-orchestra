// A row for each spec and a column for each stage. What comes next is the gap to fill.
import { ArrowLeft, ChevronRight, CircleCheckBig, CircleHelp, CornerDownRight, FileText, Landmark, ListChecks, Route } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { plural, toneStyle } from "@/lib/look";
import { when } from "@/lib/when";
import { headingsOf } from "@/markdown/headings";
import { isMarkdown } from "@/components/Markdown";
import type { Spec } from "@/types/Spec";
import type { SpecRole } from "@/types/SpecRole";
import { Doubts, Format, Guides, NoSpecs, Progress, Reader, Shared, Tasks, Tip, EMPTY_CONSTITUTION, useDocument, type ViewProps, Why } from "./parts";
import { type At, changedAt, documentOf, extras, goTo, nameOfDocument, NOWHERE, ROLES, shelves, STAGES, STATES } from "./specs";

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
  const lane = (s: Spec) => <Lane key={s.folder} {...props} onAt={read} spec={s} open={open === s.folder} onOpen={(on) => setOpen(on ? s.folder : null)} />;
  if (at.doc !== null) return <Reading {...props} doc={at.doc}>{spec && lane(spec)}</Reading>;
  const [first] = view.kits;
  const several = view.kits.length > 1;
  return (
    <div className="spec-board">
      <div className="spec-cols" aria-hidden={!view.kits.some((k) => k.specs.length) || undefined}>
        <span>{!several && first?.constitution && <button type="button" className="btn small" onClick={() => onAt({ ...NOWHERE, doc: first.constitution?.path ?? null })}><Landmark className="size-4" />Constitución</button>}</span>
        {ROLES.map(([r, name]) => <div key={r}><b>{name}</b><small>{ABOUT[r]}</small></div>)}
        <div><b>Código</b><small>Lo que hace el agente</small></div>
      </div>
      {view.kits.map((k) => (
        <Fragment key={k.folder}>
          {several && <header className="spec-kit"><h2 className="title">{k.folder || props.project.view.name}</h2>{k.constitution && <button type="button" className="btn small" onClick={() => onAt({ ...NOWHERE, doc: k.constitution?.path ?? null })}><Landmark className="size-4" />Constitución</button>}</header>}
          {k.constitution?.state === "template" && <Tip>{EMPTY_CONSTITUTION}</Tip>}
          {!k.specs.length && <NoSpecs />}
          {shelves(k).map(([stage, list]) => <Fragment key={stage}><h3 className="spec-shelf">{STAGES[stage]}</h3>{list.map(lane)}</Fragment>)}
          {k.loose.length > 0 && <><h3 className="spec-shelf">Documentos sueltos</h3><div className="spec-loose">{k.loose.map((p) => <Shared key={p} path={p} name={nameOfDocument(view, p)} current={false} onAt={onAt} />)}</div></>}
        </Fragment>
      ))}
    </div>
  );
}

function Lane({ spec: s, at, open, project, onAt, onOpen, onOpenFile }: ViewProps & { spec: Spec; open: boolean; onOpen: (on: boolean) => void }) {
  const tray = useRef<HTMLElement>(null);
  useEffect(() => { if (open) tray.current?.scrollIntoView({ block: "nearest" }); }, [open]);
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
        <span className="tile-head"><span className="tile-badge"><Icon /></span><span className="tile-name"><b>{name}</b><small className={warn ? "text-warning!" : ""}>{about}</small>{role === "tasks" && <Progress spec={s} />}</span></span>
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
        </div>
        {cells.map((c, n) => <div key={n} className={`spec-cell ${c ? "" : "far"}`}>{c ?? <div className="spec-later">Después</div>}</div>)}
      </article>
      {open && (
        <section ref={tray} className="sheet spec-tray" aria-label={`Siguiente paso de ${s.name}`}>
          <div><Why spec={s} onAt={onAt} /></div>
          {(s.doubts.length > 0 || s.tasks) && <div><Doubts spec={s} onAt={onAt} /><Tasks spec={s} onAt={onAt} /></div>}
          <div><Guides spec={s} project={project} onOpenFile={onOpenFile} /></div>
        </section>
      )}
    </>
  );
}

/** A document, with its row above. */
function Reading({ children, doc, ...props }: ViewProps & { doc: string; children: ReactNode }) {
  const { view, spec, project, onAt } = props;
  const open = useDocument(doc, project);
  const text = open?.file.data?.text;
  const titles = useMemo(() => {
    const all = text !== undefined && isMarkdown(doc) ? headingsOf(text) : [];
    return all.filter((h) => h.level === (all.some((x) => x.level === 2) ? 2 : 1));
  }, [text, doc]);
  const more = spec ? extras(spec) : [];
  if (!open) return null;
  return (
    <div className="spec-reading">
      <div className="spec-top">{children}</div>
      <div className="spec-page">
        <nav aria-label="Documentos">
          <button type="button" className="spec-link" onClick={() => onAt(NOWHERE)}><ArrowLeft aria-hidden />Todas las specs</button>
          {more.length > 0 && <><h3>Más documentos</h3>{more.map((d) => <button type="button" key={d.path} aria-current={d.path === doc || undefined} onClick={() => onAt({ spec: spec?.folder ?? null, doc: d.path, line: null })}>{nameOfDocument(view, d.path)}</button>)}</>}
          {titles.length > 1 && <><h3>En este documento</h3>{titles.map((h) => <button type="button" key={h.line} onClick={() => onAt({ spec: spec?.folder ?? null, doc, line: h.line })}>{h.text}</button>)}</>}
        </nav>
        <section className="sheet spec-sheet" aria-label={nameOfDocument(view, doc)}>
          <header><code className="selectable">{doc}</code><Format open={open} /></header>
          <div key={doc} className="spec-text"><Reader open={open} {...props} /></div>
        </section>
      </div>
    </div>
  );
}
