// The specs, a document and what comes next, always in sight.
import { CircleDashed } from "lucide-react";
import { Fragment } from "react";
import { when } from "@/lib/when";
import type { Spec } from "@/types/Spec";
import { DocumentIcon, Format, NextStep, NoSpecs, Progress, Reader, Shared, useDocument, type ViewProps } from "./parts";
import { changedAt, documentOf, extras, goTo, nameOfDocument, ROLES, shelves, shortly, STAGES, STATES, suggested } from "./specs";

export function List(props: ViewProps) {
  const { view, at, project, onAt } = props;
  // There is always something to read: here nothing has to be opened first.
  const spec = props.spec ?? (at.doc === null ? suggested(view) : null);
  const doc = at.doc ?? spec?.documents[0]?.path ?? null;
  const open = useDocument(doc, project);
  return (
    <div className="spec-three">
      <aside className="panel" aria-label="Specs">
        <div className="spec-tree">
          {view.kits.map((k) => (
            <Fragment key={k.folder}>
              {view.kits.length > 1 && <h2 className="title">{k.folder || project.view.name}</h2>}
              {!k.specs.length && <p>Todavía no hay ninguna spec.</p>}
              {shelves(k).map(([stage, list]) => <Fragment key={stage}><h3>{STAGES[stage]}</h3>{list.map((s) => <Row key={s.folder} s={s} doc={doc} on={spec?.folder === s.folder} {...props} />)}</Fragment>)}
              {(k.constitution || k.loose.length > 0) && <h3>De todo el proyecto</h3>}
              {k.constitution && <Shared path={k.constitution.path} name="Constitución" state={k.constitution.state} current={doc === k.constitution.path} onAt={onAt} />}
              {k.loose.map((p) => <Shared key={p} path={p} name={nameOfDocument(view, p)} current={doc === p} onAt={onAt} />)}
            </Fragment>
          ))}
        </div>
      </aside>
      <section className="sheet spec-sheet" aria-label="Documento">
        {open ? (
          <>
            <header><div><h1 className="title">{spec?.name ?? nameOfDocument(view, open.path)}</h1><small className="selectable">{open.path}</small></div><Format open={open} /></header>
            <div key={open.path} className="spec-text"><Reader open={open} {...props} /></div>
          </>
        ) : spec ? <p className="p-5 text-soft">Esta spec todavía no tiene documentos.</p> : <NoSpecs />}
      </section>
      {spec && <aside className="panel spec-next" aria-label="Siguiente paso"><NextStep {...props} spec={spec} /></aside>}
    </div>
  );
}

function Row({ s, on, doc, view, onAt }: ViewProps & { s: Spec; on: boolean; doc: string | null }) {
  const [text, warn] = shortly(s);
  const changed = changedAt(s);
  const leaf = (path: string, name: string, note = "") => (
    <button type="button" key={path} className="spec-leaf" title={path} aria-current={doc === path || undefined} onClick={() => onAt({ spec: s.folder, doc: path, line: null })}><DocumentIcon path={path} /><span>{name}</span>{note && <small className="text-warning!">{note}</small>}</button>
  );
  return (
    <>
      <button type="button" className="spec-row" title={s.folder} aria-expanded={on} onClick={() => onAt(goTo(s))}>
        <code>{s.key}</code><span><b>{s.name}</b><small><span className={warn ? "text-warning" : ""}>{text}</span><span>{changed > 0 && when(changed)}</span></small><Progress spec={s} /></span>
      </button>
      {on && (
        <div className="spec-leaves">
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
