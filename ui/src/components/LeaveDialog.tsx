// Before closing the window, or a project, if something would be lost or would stop.
import { useEffect } from "react";
import type { Busy } from "@/lib/core";
import { plural } from "@/lib/look";
import { type Unsaved, useUnsavedList } from "@/lib/unsaved";
import { Frame } from "@/notebook/dialogs";
import { nameOf } from "@/scripts/running";

export function LeaveDialog({ verb, project, running, names, onSee, onSeeRunning, onLeave, onClose }: {
  verb: string;
  /** Only what is of this one. Without it, of all. */
  project?: string;
  /** What was running when it was asked. */
  running: readonly Busy[];
  /** How each open project is called. */
  names: ReadonlyMap<string, string>;
  onSee: (one: Unsaved) => void;
  onSeeRunning: (one: Busy) => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const list = useUnsavedList().filter((u) => project === undefined || u.project === project);
  const left = list.length;
  const stops = running.length > 0;
  // What was being saved by itself may finish meanwhile.
  useEffect(() => {
    if (left === 0 && !stops) onLeave();
  }, [left, stops, onLeave]);
  const among = new Set([...list, ...running].map((u) => u.project));
  const several = project === undefined && names.size > 1;
  const where = !several ? "" : ` en ${among.size === 1 ? names.get([...among][0]!) : plural(among.size, "proyecto")}`;
  const title = left && stops ? `Hay algo sin guardar y algo corriendo${where}` : stops ? `Hay algo corriendo${where}` : several ? `Hay algo sin guardar${where}` : "Tienes algo sin guardar";
  const note = left && stops ? "Si sales ahora, lo primero se pierde y lo segundo se detiene." : stops ? "Si sales ahora, se detiene:" : `Si sales ahora, se pierde ${left === 1 ? "este cambio" : several ? "esto" : "lo que cambiaste aquí"}:`;
  const row = (key: string, one: { project: string }, what: string, about: string, see: () => void) => (
    <li key={key}>
      {several && <i />}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{what}{several && <small className="block">{names.get(one.project)}</small>}</span>
      {several && <button type="button" className="btn small" aria-label={`Ver ${about} en ${names.get(one.project)}`} onClick={see}>Ver</button>}
    </li>
  );
  return (
    <Frame title={title} note={note} onClose={onClose}>
      <div className="mb-4 max-h-[50vh] overflow-y-auto">
        {left > 0 && stops && <h3 className="text-[13px] font-semibold">Sin guardar</h3>}
        {left > 0 && <ul className="leave-list">{list.map((u, n) => row(`${n}`, u, u.what, "lo que falta guardar", () => onSee(u)))}</ul>}
        {left > 0 && stops && <h3 className="mt-3 text-[13px] font-semibold">Corriendo</h3>}
        {stops && <ul className="leave-list">{running.map((b, n) => row(`r${n}`, b, nameOf(b), "lo que corre", () => onSeeRunning(b)))}</ul>}
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn plain text-error!" onClick={onLeave}>{verb} {left && stops ? "de todos modos" : stops ? (running.length > 1 ? "y detenerlos" : "y detenerlo") : "sin guardar"}</button>
        <button type="button" className="btn primary" autoFocus onClick={onClose}>Seguir aquí</button>
      </div>
    </Frame>
  );
}
