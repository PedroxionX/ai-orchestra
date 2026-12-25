// Marking a prompt as used: which row it writes in the project's logbook, before writing it.
import { Check, NotebookPen } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Code } from "@/components/IssueList";
import { useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import type { LogbookView } from "@/types/LogbookView";
import type { LogChange } from "@/types/LogChange";
import type { LogPlan } from "@/types/LogPlan";
import type { PromptRef } from "@/types/PromptRef";
import { added, cell, plain, same } from "./logbook";

interface Props {
  log: LogbookView;
  prompt: PromptRef;
  /** `2026-12-22`, on the user's clock. */
  date: string;
  busy: boolean;
  onMark: (change: LogChange, seen: LogPlan) => void;
  /** Without a table to write in, only the exact text is kept. */
  onKeep: () => void;
  onCancel: () => void;
}

export function MarkStrip({ log, prompt, date, busy, onMark, onKeep, onCancel }: Props) {
  const core = useCore();
  const [link, setLink] = useState(false);
  const [done, setDone] = useState("");
  const id = useId();
  const last = log.table?.rows[0];
  const free = last && !last.prompts.some((p) => same(p, prompt)) ? last : undefined;
  const { origin, name } = prompt;
  // The same change stays the same when the file is read again: the button must not blink.
  const into = link ? free?.raw : undefined;
  const change = useMemo<LogChange>(() => into === undefined ? { kind: "add", prompt: { origin, name }, date, done } : { kind: "link", prompt: { origin, name }, row: into }, [into, origin, name, date, done]);
  const { data, error } = useLoaded(async () => ({ change, plan: await core.planLog(change) }), "plan", [change, log]);
  if (!log.table) {
    return (
      <section className="mark-strip" aria-label="Marcar como usado">
        <h3><NotebookPen />No puedo anotar en la bitácora</h3>
        <p className="mt-1"><Code text={log.problem ?? ""} /> No la toco. Puedo guardar solo el texto exacto, en esta computadora.</p>
        <Actions label="Guardar el texto exacto" disabled={busy} onAccept={onKeep} onCancel={onCancel} />
      </section>
    );
  }
  // What is on screen must be what would be written.
  const plan = data?.change === change ? data.plan : null;
  const seen = data?.plan;
  const [start, fresh, end] = seen?.before ? added(seen.before, seen.row) : ["", "", ""];
  return (
    <section className="mark-strip" aria-label="Marcar como usado">
      <form onSubmit={(e) => { e.preventDefault(); if (plan && !busy) onMark(change, plan); }}>
        <h3><NotebookPen />Anotar en la bitácora</h3>
        {free && (
          <div className="where">
            <label htmlFor={`${id}w`}>Dónde</label>
            <select id={`${id}w`} className="field" value={link ? "last" : "new"} onChange={(e) => setLink(e.target.value === "last")}>
              <option value="new">Fila nueva{log.table.next !== null && `, la ${log.table.next}`}</option>
              <option value="last">En la {cell(free, "number") || "última"}: {plain(cell(free, "done") || cell(free, "asked")).slice(0, 60)}</option>
            </select>
          </div>
        )}
        {!(link && free) && (
          <>
            <label htmlFor={`${id}d`}>Qué se hizo <small className="font-normal">Puede quedar pendiente</small></label>
            <input id={`${id}d`} className="field selectable" autoFocus placeholder="Qué construiste, qué falta, qué no sirvió" value={done} onChange={(e) => setDone(e.target.value)} />
          </>
        )}
        <p className="label">{seen?.whole ? `Se crea ${log.path}, en la raíz del proyecto` : seen?.before ? `Cambia esta fila de ${log.path}` : `Se agrega esta fila en ${log.path}`}</p>
        <div className="row-text">{error ? <span className="text-error" role="alert">{error}</span> : seen?.before ? <>{start.length > 60 ? `…${start.slice(-60)}` : start}<ins>{fresh}</ins>{end}</> : (seen?.whole ?? seen?.row)}</div>
        <Actions label={seen?.whole ? "Crear la bitácora" : link && free ? "Enlazar a esa fila" : "Agregar a la bitácora"} disabled={!plan || busy} onCancel={onCancel} />
      </form>
    </section>
  );
}

const Actions = ({ label, disabled, onAccept, onCancel }: { label: string; disabled: boolean; onAccept?: () => void; onCancel: () => void }) => (
  <div className="acts">
    <button type={onAccept ? "button" : "submit"} className="btn primary" disabled={disabled} onClick={onAccept}>{label}</button>
    <button type="button" className="btn plain" onClick={onCancel}>Cancelar</button>
  </div>
);

export const Marked = ({ text, onSee }: { text: string; onSee: (() => void) | null }) => (
  <section className="mark-strip done" role="status">
    <h3><Check /><span className="flex-1">{text}</span>{onSee && <button type="button" className="doc-link" onClick={onSee}>Ver en la bitácora</button>}</h3>
  </section>
);
