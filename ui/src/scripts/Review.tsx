// What is asked before a script runs: to read it the first time and when it changed, and to confirm it always.
import { Play, ShieldAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { messageOf } from "@/lib/core";
import { Frame } from "@/notebook/dialogs";
import type { Script } from "@/types/Script";
import type { ScriptMark } from "@/types/ScriptMark";
import type { ScriptReview } from "@/types/ScriptReview";
import { Head, OrderOf, SourceOf } from "./parts";
import { MARKS, titleOf, turned } from "./scripts";

/** Why it has to be read before running it. */
export const whyRead = (r: ScriptReview) => (r.state === "never" ? "Es la primera vez en esta computadora. Léelo antes de correrlo: AI Orchestra no sabe qué hace."
  : [
    "Cambió desde que lo leíste.",
    r.fresh.length > 0 && (r.fresh.length === 1 ? `El renglón ${r.fresh[0]} es nuevo: está marcado.` : `Hay ${r.fresh.length} renglones nuevos, desde el ${r.fresh[0]}: están marcados.`),
    r.removed > 0 && (r.removed === 1 ? "Se quitó un renglón." : `Se quitaron ${r.removed} renglones.`),
    r.elsewhere && "Aquí se ve igual, pero cambió otra parte de su archivo: ábrelo para verla.",
    r.no_longer_careful && "Alguien le quitó «Es delicado».",
  ].filter(Boolean).join(" "));

export function ReadIt({ script, review, refused, onOpenFile, onMarks, onRun, onClose }: {
  script: Script;
  review: ScriptReview;
  /** They said that they read it, and meanwhile it changed. */
  refused?: boolean;
  onOpenFile: (path: string, line?: number) => void;
  /** They are saved before it runs. */
  onMarks: (marks: ScriptMark[]) => Promise<void>;
  onRun: (marks: ScriptMark[]) => void;
  onClose: () => void;
}) {
  const [marks, setMarks] = useState(script.note.marks);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  // To read it with the keyboard. No button: Enter must not run what nobody read.
  useEffect(() => body.current?.focus(), []);
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      if ([...marks].sort().join() !== [...script.note.marks].sort().join()) await onMarks(marks);
      return onRun(marks);
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <>
      <Head script={script} />
      <div ref={body} className="scr-body" tabIndex={-1}>
        <p className="scr-why" role={refused ? "alert" : undefined}>{refused && "No corrí nada. "}{whyRead(review)}</p>
        <OrderOf {...review} />
        <SourceOf file={script.file} source={review.source} fresh={review.fresh} onOpenFile={onOpenFile} />
        <fieldset className="scr-marks">
          <legend className="sr-only">Cómo es</legend>
          {(["careful", "stays_open"] as const).map((m) => (
            <label key={m} className="scr-check"><input type="checkbox" checked={marks.includes(m)} onChange={() => setMarks(turned(marks, m))} /><span><b>{MARKS[m].name}</b><small>{MARKS[m].about}</small></span></label>
          ))}
        </fieldset>
        {error && <p className="text-error" role="alert">{error}</p>}
      </div>
      <footer>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void accept()}><Play className="size-4" />Ya lo leí, correr</button>
        <button type="button" className="btn plain" onClick={onClose}>Cancelar</button>
      </footer>
    </>
  );
}

export function Confirm({ review, onRun, onClose }: { review: ScriptReview; onRun: () => void; onClose: () => void }) {
  return (
    <footer className="scr-confirm" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <p>¿Correr <code>{review.command}</code> {review.folder ? <>en <code>{review.folder}/</code></> : "en la carpeta del proyecto"}?</p>
      <button type="button" className="btn primary" autoFocus onClick={onRun}><Play className="size-4" />Correr</button>
      <button type="button" className="btn plain" onClick={onClose}>Cancelar</button>
    </footer>
  );
}

export function CarefulDialog({ script, review, onRun, onClose }: { script: Script; review: ScriptReview; onRun: () => void; onClose: () => void }) {
  return (
    <Frame title={`${titleOf(script)} es delicado`} note={MARKS.careful.about} onClose={onClose}>
      <div className="scr-careful">
        {script.note.about ? <p className="scr-words selectable">{script.note.about}</p> : <p className="text-soft">No has escrito qué hace.</p>}
        <OrderOf {...review} />
      </div>
      <div className="flex justify-end gap-2 pt-4">
        <button type="button" className="btn plain text-error!" onClick={onRun}><ShieldAlert className="size-4" />Sí, correrlo</button>
        <button type="button" className="btn primary" autoFocus onClick={onClose}>No correr</button>
      </div>
    </Frame>
  );
}
