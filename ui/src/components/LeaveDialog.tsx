// Before closing the window, or a project, if something would be lost.
import { useEffect } from "react";
import { plural } from "@/lib/look";
import { type Unsaved, useUnsavedList } from "@/lib/unsaved";
import { Frame } from "@/notebook/dialogs";

export function LeaveDialog({ verb, project, names, onSee, onLeave, onClose }: {
  verb: string;
  /** Only what is of this one. Without it, of all. */
  project?: string;
  /** How each open project is called. */
  names: ReadonlyMap<string, string>;
  onSee: (one: Unsaved) => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const list = useUnsavedList().filter((u) => project === undefined || u.project === project);
  const left = list.length;
  // What was being saved by itself may finish meanwhile.
  useEffect(() => {
    if (left === 0) onLeave();
  }, [left, onLeave]);
  const among = new Set(list.map((u) => u.project));
  const several = project === undefined && names.size > 1;
  const title = several ? `Hay algo sin guardar en ${among.size === 1 ? names.get([...among][0]!) : plural(among.size, "proyecto")}` : "Tienes algo sin guardar";
  return (
    <Frame title={title} note={`Si sales ahora, se pierde ${left === 1 ? "este cambio" : several ? "esto" : "lo que cambiaste aquí"}:`} onClose={onClose}>
      <ul className="leave-list mb-4 max-h-[50vh] overflow-y-auto">
        {list.map((u, n) => (
          <li key={n}>
            {several && <i />}
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{u.what}{several && <small className="block">{names.get(u.project)}</small>}</span>
            {several && <button type="button" className="btn small" aria-label={`Ver lo que falta guardar en ${names.get(u.project)}`} onClick={() => onSee(u)}>Ver</button>}
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn plain text-error!" onClick={onLeave}>{verb} sin guardar</button>
        <button type="button" className="btn primary" autoFocus onClick={onClose}>Seguir aquí</button>
      </div>
    </Frame>
  );
}
