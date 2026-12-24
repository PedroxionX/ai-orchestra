// Reading on the left, what comes next on the right.
import { ArrowLeft, CircleDashed, Plus } from "lucide-react";
import { Fragment, useState } from "react";
import { when } from "@/lib/when";
import { Parts } from "@/notebook/Result";
import type { Spec } from "@/types/Spec";
import type { SpecKit } from "@/types/SpecKit";
import { DocumentIcon, Facts, Format, NoSpecs, type Open, Part, Progress, Reader, Shared, useDocument, type ViewProps } from "./parts";
import { PieceChips, StepButtons, StepHead, StepText, usePreparing } from "./prepare";
import { changedAt, documentOf, extras, goTo, kitOf, nameOfDocument, NOWHERE, ROLES, shelves, shortly, STAGES, STATES, suggested } from "./specs";

export function SideBySide(props: ViewProps & { last: Spec | null }) {
  const { view, at, project } = props;
  const open = useDocument(at.doc, project);
  // It stays when going from one spec to another.
  const [exact, setExact] = useState(false);
  // The constitution is of no spec: then there is no step to tell.
  const fresh = view.kits.find((k) => k.folder === at.fresh);
  const spec = props.spec ?? (at.doc === null && !fresh ? (props.last ?? suggested(view)) : null);
  const kit = (spec && kitOf(view, spec)) ?? fresh ?? (at.doc === null ? view.kits[0] : undefined);
  return (
    <div className={`spec-desk ${kit ? "" : "alone"}`}>
      {open ? <Document {...props} open={open} /> : <Index {...props} about={spec} />}
      {kit && <Make key={spec?.folder ?? `+${kit.folder}`} {...props} spec={spec} kit={kit} named={!open} exact={exact} onExact={setExact} />}
    </div>
  );
}

/** The prompt that is being made. `named` says which spec it is of, when it is not in sight. */
function Make({ kit, spec, project, named, exact, onExact, onAt, onOpenFile, ...rest }: ViewProps & { kit: SpecKit; named: boolean; exact: boolean; onExact: (on: boolean) => void }) {
  const of = usePreparing({ ...rest, kit, spec });
  return (
    <section className="sheet spec-next" aria-label={spec ? `Siguiente paso de ${spec.name}` : "Nueva spec"}>
      {named && spec && <p className="spec-about">{spec.key} {spec.name}</p>}
      <StepHead of={of} onAt={onAt} />
      <div className="spec-parts">
        <StepText of={of}>{exact ? undefined : (made) => <Parts preview={made.preview} />}</StepText>
        <Part title="Agregar piezas"><PieceChips of={of} /></Part>
        {spec && <Facts spec={spec} project={project} onAt={onAt} onOpenFile={onOpenFile} />}
      </div>
      <footer className="spec-foot">
        <StepButtons of={of} />
        <div className="seg" role="group" aria-label="Cómo ver el texto"><button type="button" aria-pressed={!exact} onClick={() => onExact(false)}>Secciones</button><button type="button" aria-pressed={exact} onClick={() => onExact(true)}>Texto exacto</button></div>
      </footer>
    </section>
  );
}

function Index({ view, project, at, about, onAt }: ViewProps & { about: Spec | null }) {
  return (
    <section className="sheet spec-sheet" aria-label="Specs">
      <div className="spec-index">
        {view.kits.map((k) => (
          <Fragment key={k.folder}>
            <header><h2 className="title">{view.kits.length > 1 ? k.folder || project.view.name : "Specs"}</h2><button type="button" className="btn small" aria-pressed={at.fresh === k.folder} onClick={() => onAt({ ...NOWHERE, fresh: k.folder })}><Plus className="size-4" />Nueva spec</button></header>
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
