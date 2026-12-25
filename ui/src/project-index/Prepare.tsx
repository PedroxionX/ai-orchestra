// The same as `ai-orchestra init`: what was found, what would be written and what needs judgment.
import { Copy, FileDiff, FilePlus2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Code } from "@/components/IssueList";
import { messageOf, useCore } from "@/lib/core";
import { copy, useLoaded } from "@/lib/hooks";
import type { Project } from "@/lib/project";
import type { PlannedFile } from "@/types/PlannedFile";

export function Prepare({ project, onClose, onDone, onNotice }: { project: Project; onClose: () => void; onDone: () => void; onNotice: (text: string) => void }) {
  const core = useCore();
  const [tries, setTries] = useState(0);
  const { data: plan, error } = useLoaded(() => core.preparation(), "plan", [project, tries]);
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const file = plan?.files[Math.min(shown, plan.files.length - 1)];
  const accept = async (files: PlannedFile[]) => {
    setBusy(true);
    try {
      await core.acceptPreparation(files);
      onNotice(`Listo. Escribí ${files.map((f) => f.path).join(", ")}.`);
      onDone();
    } catch (e) {
      onNotice(messageOf(e));
      setTries((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`wide ${file ? "" : "alone"}`}>
      <div className="wide-list">
        <section className="sheet" aria-label="Preparar el proyecto">
          <header className="lead"><div><h1>Preparar el proyecto para los agentes</h1><p>Todavía no se escribe nada. Es lo mismo que <code>ai-orchestra init</code> en la terminal.</p></div></header>
          {error && <p className="px-5 pb-4 text-error" role="alert">{error}</p>}
          {plan && (
            <>
              <h3 className="sub">Lo que encontré</h3>
              <dl className="facts">
                {plan.findings.map((f) => [<dt key={f.label}>{f.label}</dt>, <dd key={`${f.label}-`} className={f.missing ? "need" : undefined}>{f.value}{f.source && <small>{f.source}</small>}</dd>])}
              </dl>
              {(plan.blocked ? [plan.blocked, ...plan.notes] : plan.notes).map((n) => <div key={n} className="notice"><TriangleAlert aria-hidden /><p><Code text={n} /></p></div>)}
              <h3 className="sub">Lo que voy a escribir</h3>
              {plan.files.map((f, i) => (
                <button type="button" key={f.path} className="planned" aria-current={f === file} onClick={() => setShown(i)}>
                  {f.current === null ? <FilePlus2 aria-hidden /> : <FileDiff aria-hidden />}
                  <span><code>{f.path}</code><small>{f.about}</small></span>
                  <span className={`tag shrink-0 ${f.current === null ? "ok" : "warning"}`}>{f.change}</span>
                </button>
              ))}
              {!plan.files.length && <p className="px-5 pb-3 text-soft">Nada: el proyecto ya está preparado.</p>}
              <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3.5">
                {plan.files.length > 0 && <button type="button" className="btn primary" disabled={busy || plan.blocked !== null} onClick={() => void accept(plan.files)}>{plan.action}</button>}
                <button type="button" className={`btn ${plan.files.length ? "plain" : ""}`} onClick={onClose}>{plan.files.length ? "Ahora no" : "Volver al índice"}</button>
              </div>
            </>
          )}
        </section>
        {plan?.assignment && (
          <section className="sheet mt-4 px-5 py-4">
            <h2 className="heading">Después, lo que pide criterio</h2>
            <p className="mt-[3px] mb-3 max-w-[64ch] text-soft">Objetivo, convenciones y para qué sirve cada zona no se pueden deducir con seguridad. Pega este encargo a tu agente: lee el proyecto y te enseña cada cambio antes de escribirlo. La aplicación no lo ejecuta.</p>
            <button type="button" className="btn" onClick={async () => onNotice((await copy(plan.assignment ?? "")) ? "Copié el encargo. Pégalo a tu agente." : "No pude copiar el texto.")}><Copy className="size-4" />Copiar el encargo</button>
          </section>
        )}
      </div>
      {file && (
        <div className="wide-side">
          <section className="sheet" aria-label="El archivo completo">
            <header><h2 className="heading">{file.path}</h2><small>{file.change}. {file.about}.</small></header>
            <div className="exact" tabIndex={0} aria-label="Texto del archivo"><Whole file={file} /></div>
          </section>
        </div>
      )}
    </div>
  );
}

/** Every line, with the new ones marked if the file already exists. */
function Whole({ file }: { file: PlannedFile }) {
  if (file.current === null) return file.text;
  const lines = file.text.replace(/\r?\n$/, "").split(/\r?\n/);
  return lines.map((l, n) => (file.added.includes(n) ? <ins key={n}>+ {l}</ins> : <p key={n} className="min-h-[1lh]">{l}</p>));
}
