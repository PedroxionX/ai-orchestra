// Before closing the window or opening another project, if something would be lost.
import { useEffect } from "react";
import { useUnsavedList } from "@/lib/unsaved";
import { Frame } from "@/notebook/dialogs";

export function LeaveDialog({ verb, onLeave, onClose }: { verb: string; onLeave: () => void; onClose: () => void }) {
  const list = useUnsavedList();
  const left = list.length;
  // What was being saved by itself may finish meanwhile.
  useEffect(() => {
    if (left === 0) onLeave();
  }, [left, onLeave]);
  return (
    <Frame title="Tienes algo sin guardar" note={`Si sales ahora, se pierde ${left === 1 ? "este cambio" : "lo que cambiaste aquí"}:`} onClose={onClose}>
      <ul className="mb-4 space-y-1">{list.map((i, n) => <li key={n} className="[overflow-wrap:anywhere]">{i.what}</li>)}</ul>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn plain text-error!" onClick={onLeave}>{verb} sin guardar</button>
        <button type="button" className="btn primary" autoFocus onClick={onClose}>Seguir aquí</button>
      </div>
    </Frame>
  );
}
