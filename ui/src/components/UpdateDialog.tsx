import { useEffect, useState } from "react";
import { core, messageOf } from "@/lib/core";
import { Frame, useAttempt } from "@/notebook/dialogs";
import type { Update } from "@/types/Update";
import { Markdown } from "./Markdown";

const noOpen = () => {};

/** Looks on GitHub when it opens. It installs only what the person read about and accepted. */
export function UpdateDialog({ onReopen, onClose }: { onReopen: () => void; onClose: () => void }) {
  const [found, setFound] = useState<Update | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const { error, busy, attempt } = useAttempt();
  useEffect(() => {
    let current = true;
    setFailed(null);
    core.lookForUpdate().then((u) => current && setFound(u), (e) => current && setFailed(messageOf(e)));
    return () => void (current = false);
  }, [tries]);

  const close = (label: string, main = false) => <button type="button" className={`btn ${main ? "primary" : "plain"}`} onClick={onClose}>{label}</button>;
  if (!found) {
    return (
      <Frame title={failed ? "No se pudo buscar" : "Buscando una versión nueva"} note={<span className="selectable" role="status">{failed ?? "Preguntando a GitHub…"}</span>} onClose={onClose}>
        <div className="flex justify-end gap-2 pt-1">{close(failed ? "Cerrar" : "Cancelar")}{failed && <button type="button" className="btn primary" onClick={() => setTries((n) => n + 1)}>Buscar otra vez</button>}</div>
      </Frame>
    );
  }
  const { version, latest, newer, changes, page, blocked, installed } = found;
  if (!newer) return <Frame title="Tienes la última versión" note={`Es la ${version}.`} onClose={onClose}><div className="flex justify-end pt-1">{close("Cerrar", true)}</div></Frame>;
  if (installed) {
    return (
      <Frame title={`La ${latest} ya está instalada`} note="Tus prompts y piezas siguen igual. Para usarla, AI Orchestra se cierra y se abre otra vez." onClose={onClose}>
        <div className="flex justify-end gap-2 pt-1">{close("Más tarde")}<button type="button" className="btn primary" autoFocus onClick={onReopen}>Abrir de nuevo</button></div>
      </Frame>
    );
  }
  return (
    // Halfway through, there is nothing to cancel.
    <Frame title={`Salió la ${latest}`} note={`Tienes la ${version}. ${blocked ? "" : "Se descarga de GitHub y se instala en tu carpeta personal. Tus prompts y piezas no cambian."}`} onClose={busy ? noOpen : onClose}>
      <div className="mb-4 min-h-0 flex-1 overflow-y-auto rounded-[9px] border border-line px-4 py-3" role="region" aria-label="Qué cambia" tabIndex={0}>
        {changes ? <Markdown compact text={changes} targets={{}} onOpen={noOpen} /> : <p className="selectable [overflow-wrap:anywhere]">Qué cambia: {page}</p>}
      </div>
      {blocked && <p className="selectable mb-3 text-[13px] [overflow-wrap:anywhere]">{blocked}</p>}
      {error}
      <div className="flex justify-end gap-2 pt-1">
        {blocked ? close("Cerrar", true) : (
          <>
            {!busy && close("Ahora no")}
            <button type="button" className="btn primary" autoFocus disabled={busy} onClick={() => void attempt(async () => { await core.installUpdate(latest); setFound({ ...found, installed: true }); })}>{busy ? "Descargando e instalando…" : `Actualizar a la ${latest}`}</button>
          </>
        )}
      </div>
    </Frame>
  );
}
