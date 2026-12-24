// Reading on the left, what comes next on the right.
import { ArrowLeft, CircleDashed } from "lucide-react";
import { Fragment } from "react";
import { when } from "@/lib/when";
import type { Spec } from "@/types/Spec";
import { DocumentIcon, Format, NextStep, NoSpecs, type Open, Progress, Reader, Shared, useDocument, type ViewProps } from "./parts";
import { changedAt, documentOf, extras, goTo, nameOfDocument, NOWHERE, ROLES, shelves, shortly, STAGES, STATES, suggested } from "./specs";

export function SideBySide(props: ViewProps & { last: Spec | null }) {
  const { view, at, project } = props;
  const open = useDocument(at.doc, project);
  // The constitution is of no spec: then there is no step to tell.
  const spec = props.spec ?? (at.doc === null ? (props.last ?? suggested(view)) : null);
  return (
    <div className={`spec-desk ${spec ? "" : "alone"}`}>
      {open ? <Document {...props} open={open} /> : <Index {...props} about={spec} />}
      {spec && <section className="sheet spec-next" aria-label={`Siguiente paso de ${spec.name}`}>{!open && <p className="spec-about">{spec.key} {spec.name}</p>}<NextStep {...props} spec={spec} /></section>}
    </div>
  );
}

function Index({ view, project, about, onAt }: ViewProps & { about: Spec | null }) {
  return (
    <section className="sheet spec-sheet" aria-label="Specs">
      <div className="spec-index">
        {view.kits.map((k) => (
          <Fragment key={k.folder}>
            {view.kits.length > 1 && <h2 className="title">{k.folder || project.view.name}</h2>}
            {!k.specs.length && <NoSpecs />}
            {shelves(k).map(([stage, list]) => (
              <Fragment key={stage}>
                <h3>{STAGES[stage]}</h3>
                {list.map((s) => {
                  const [text, warn] = shortly(s);
                  const changed = changedAt(s);
                  return (
                    <button type="button" key={s.folder} className="spec-entry" title={s.folder} aria-current={about === s || undefined} disabled={!s.documents.length} onClick={() => onAt(goTo(s))}>
                      <code>{s.key}</code><span><b>{s.name}</b><small>{s.step ? `Sigue: ${s.step_name.toLowerCase()}` : s.step_name}</small></span>
                      <span className="far"><small className={warn ? "text-warning!" : ""}>{text}</small><Progress spec={s} />{!documentOf(s, "tasks") && changed > 0 && <small>{when(changed)}</small>}</span>
                    </button>
                  );
                })}
              </Fragment>
            ))}
            {(k.constitution || k.loose.length > 0) && <h3>De todo el proyecto</h3>}
            <div className="spec-loose">
              {k.constitution && <Shared path={k.constitution.path} name="Constitución" state={k.constitution.state} current={false} onAt={onAt} />}
              {k.loose.map((p) => <Shared key={p} path={p} name={nameOfDocument(view, p)} current={false} onAt={onAt} />)}
            </div>
          </Fragment>
        ))}
      </div>
    </section>
  );
}

function Document({ open, ...props }: ViewProps & { open: Open }) {
  const { view, spec, onAt } = props;
  const tab = (path: string, name: string, main = false) => <button type="button" key={path} className={main ? "main" : ""} title={path} aria-current={open.path === path || undefined} onClick={() => onAt({ spec: spec?.folder ?? null, doc: path, line: null })}>{!main && <DocumentIcon path={path} />}{name}</button>;
  return (
    <section className="sheet spec-sheet" aria-label={nameOfDocument(view, open.path)}>
      <header><button type="button" className="spec-back" title="Ver todas las specs" onClick={() => onAt(NOWHERE)}><ArrowLeft aria-hidden /><span className="title">{spec?.name ?? nameOfDocument(view, open.path)}</span></button><Format open={open} /></header>
      {spec && (
        <div className="spec-tabs" role="group" aria-label="Documentos">
          {ROLES.map(([r, name]) => {
            const d = documentOf(spec, r);
            if (!d) return <span key={r}><CircleDashed />{name}: todavía no existe</span>;
            return tab(d.path, `${name}${r === "tasks" && spec.tasks ? ` ${spec.tasks.done}/${spec.tasks.total}` : ""}${d.state === "written" ? "" : `: ${STATES[d.state].toLowerCase()}`}`, true);
          })}
          {extras(spec).map((d) => tab(d.path, nameOfDocument(view, d.path)))}
        </div>
      )}
      <div key={open.path} className="spec-text"><Reader open={open} {...props} /></div>
    </section>
  );
}
