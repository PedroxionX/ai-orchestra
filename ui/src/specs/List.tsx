// The specs, a document and what comes next, always in sight.
import { CircleDashed, MessageSquareText, Plus } from "lucide-react";
import { Fragment } from "react";
import { plural } from "@/lib/look";
import { when } from "@/lib/when";
import type { Spec } from "@/types/Spec";
import type { SpecKit } from "@/types/SpecKit";
import { Count, Homeless } from "./comments";
import { DocumentIcon, Facts, Format, Progress, Reader, Shared, Stories, useDocument, type ViewProps } from "./parts";
import { Ask, FixHead, PiecePicked, StepButtons, StepHead, StepText, usePreparing } from "./prepare";
import { changedAt, choiceKey, commentsOn, documentOf, extras, goTo, kitOf, nameOfDocument, nameToFix, NO_CHOICE, NOWHERE, ROLES, shelves, shortly, STAGES, STATES, stepOf, suggested, toFix } from "./specs";

export function List(props: ViewProps) {
  const { view, at, project, onAt } = props;
  const fresh = view.kits.find((k) => k.folder === at.fresh);
  // There is always something to read: here nothing has to be opened first.
  const spec = props.spec ?? (at.doc === null && !fresh ? suggested(view) : null);
  // Without any spec, what is left to do is the first one.
  const kit = (spec && kitOf(view, spec)) ?? fresh ?? (at.doc === null ? view.kits[0] : undefined);
  const choice = (kit && props.choices.all[choiceKey(kit, null)]) ?? NO_CHOICE;
  const asking = kit !== undefined && !spec && at.doc === null && stepOf(null, choice) === "specify";
  const start = (k: SpecKit) => onAt({ ...NOWHERE, fresh: k.folder });
  const doc = at.doc ?? spec?.documents[0]?.path ?? null;
  const open = useDocument(doc, project);
  return (
    <div className="spec-three">
      <aside className="panel" aria-label="Specs">
        <div className="spec-tree">
          {view.kits.map((k) => (
            <Fragment key={k.folder}>
              <header><h2 className="title">{view.kits.length > 1 ? k.folder || project.view.name : "Specs"}</h2><button type="button" className="btn small" aria-pressed={at.fresh === k.folder} onClick={() => start(k)}><Plus className="size-4" />Nueva spec</button></header>
              {!k.specs.length && <p>Todavía no hay ninguna spec.</p>}
              {shelves(k).map(([stage, list]) => <Fragment key={stage}><h3>{STAGES[stage]}</h3>{list.map((s) => <Row key={s.folder} s={s} doc={doc} on={spec?.folder === s.folder} {...props} />)}</Fragment>)}
              {(k.constitution || k.loose.length > 0) && <h3>De todo el proyecto</h3>}
              {k.constitution && <Shared path={k.constitution.path} name="Constitución" state={k.constitution.state} current={doc === k.constitution.path} onAt={onAt} />}
              {k.loose.map((p) => <Shared key={p} path={p} name={nameOfDocument(view, p)} current={doc === p} onAt={onAt} />)}
            </Fragment>
          ))}
          <Homeless comments={props.comments} />
        </div>
      </aside>
      <section className="sheet spec-sheet" aria-label="Documento">
        {open ? (
          <>
            <header><div><h1 className="title">{spec?.name ?? nameOfDocument(view, open.path)}</h1><small className="selectable">{open.path}</small></div><Format open={open} /></header>
            <div key={open.path} className="spec-text" data-clip><Reader open={open} {...props} where="below" /></div>
          </>
        ) : spec ? <p className="p-5 text-soft">Esta spec todavía no tiene documentos.</p> : (
          <div className="spec-none spec-fresh"><h1 className="title">{kit?.specs.length ? "Nueva spec" : "Spec Kit está listo y todavía no hay specs"}</h1><p>Cuenta qué quieres y para quién. A la derecha se arma el texto; al pegarlo en tu agente, él crea la carpeta, escribe la spec y aparece aquí sola.</p>{asking && kit && <Ask rows={12} of={{ choice, change: (next) => props.choices.change(choiceKey(kit, null), next) }} />}</div>
        )}
      </section>
      {kit && <Next key={spec?.folder ?? `+${kit.folder}`} {...props} spec={spec} kit={kit} asked={asking} doc={doc} />}
    </div>
  );
}

/** `doc` is the one being read. What was said about it can be the prompt instead of the next step. */
function Next({ kit, spec, asked, doc, project, at, onAt, onOpenFile, ...rest }: ViewProps & { kit: SpecKit; asked: boolean; doc: string | null }) {
  const fix = toFix(at, rest.comments.all, false);
  const of = usePreparing({ ...rest, kit, spec, fix });
  const said = spec && doc !== null ? commentsOn(rest.comments.all, doc).length : 0;
  const change = (on: boolean) => onAt({ spec: spec?.folder ?? null, doc, line: null, fix: on });
  return (
    <aside className="panel spec-next" aria-label={fix !== null ? "Corregir con tus comentarios" : spec ? "Siguiente paso" : "Nueva spec"}>
      {said > 0 && fix === null && doc !== null && <div className="spec-notice"><MessageSquareText aria-hidden /><b>{plural(said, "comentario")} en {nameToFix(rest.view, doc)}</b><button type="button" className="btn primary small" onClick={() => change(true)}>Hacer el prompt</button></div>}
      {fix !== null ? <FixHead of={of} onBack={() => change(false)} /> : <StepHead of={of} asked={asked} onAt={onAt} />}
      <div className="spec-parts"><StepText of={of} />{spec && fix === null && <Facts spec={spec} project={project} onAt={onAt} onOpenFile={onOpenFile} />}</div>
      <div className="spec-foot"><PiecePicked of={of} /></div>
      <footer className="spec-foot"><StepButtons of={of} /></footer>
    </aside>
  );
}

function Row({ s, on, doc, view, comments, stories, onAt }: ViewProps & { s: Spec; on: boolean; doc: string | null }) {
  const [text, warn] = shortly(s);
  const changed = changedAt(s);
  const leaf = (path: string, name: string, note = "") => (
    <button type="button" key={path} className="spec-leaf" title={path} aria-current={doc === path || undefined} onClick={() => onAt({ spec: s.folder, doc: path, line: null })}><DocumentIcon path={path} /><span>{name}</span>{note && <small className="text-warning!">{note}</small>}<Count of={comments} path={path} /></button>
  );
  return (
    <>
      <button type="button" className="spec-row" title={s.folder} aria-expanded={on} onClick={() => onAt(goTo(s))}>
        <code>{s.key}</code><span><b>{s.name}</b><small><span className={warn ? "text-warning" : ""}>{text}</span><span>{changed > 0 && when(changed)}</span></small><Progress spec={s} /></span>
      </button>
      {on && (
        <div className="spec-leaves">
          <Stories of={stories} spec={s} />
          {ROLES.map(([r, name]) => {
            const d = documentOf(s, r);
            return d ? leaf(d.path, name, STATES[d.state]) : <div key={r} className="spec-leaf none"><CircleDashed /><span>{name}: todavía no existe</span></div>;
          })}
          {extras(s).map((d) => leaf(d.path, nameOfDocument(view, d.path)))}
        </div>
      )}
    </>
  );
}
