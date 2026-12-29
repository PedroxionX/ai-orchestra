// What a script wrote, ready to paste to an agent. The exact text is seen before it is copied, and nothing is kept unless the person asks.
import { Copy, FileDown } from "lucide-react";
import { useState } from "react";
import { messageOf, useCore } from "@/lib/core";
import { copy, useLoaded } from "@/lib/hooks";
import { Frame } from "@/notebook/dialogs";
import { howOf } from "./batch";
import { inPlainSight, outcomeOf } from "./run";
import type { Tab } from "./tabs";

const lines = (n: number, one: string, many: string) => (n === 1 ? `1 renglón ${one}` : `${n.toLocaleString("es-MX")} renglones ${many}`);

export function ForAgent({ tab, onNotice, onClose }: { tab: Tab; onNotice: (text: string) => void; onClose: () => void }) {
  const core = useCore();
  const { id } = tab.script!;
  const title = tab.batch ? `${tab.batch.title}, en ${tab.machine}` : tab.script!.title;
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What it has now: one that goes on running doesn't change what is being read. */
  const { data: value, error } = useLoaded(async () => {
    const written = await tab.written();
    return { written, ...(await (tab.batch ? core.networkForAgent({ machine: tab.machine!, command: tab.batch.commands[tab.machine!]!, how: howOf(tab.run!, tab.far), written }) : core.scriptForAgent(id, outcomeOf(tab.run!), written))) };
  }, id, [core, tab]);
  const take = async () => {
    if (!value) return;
    if (!(await copy(value.text))) return setFailed("No pude copiarlo. Selecciónalo y cópialo con Ctrl C.");
    onNotice("Copiado. Pégalo en tu agente.");
    onClose();
  };
  const save = async () => {
    if (!value) return;
    setBusy(true);
    setFailed(null);
    try {
      if (await core.saveWritten(title.replace(/[\\/:*?"<>|]/g, "-"), value.written)) {
        onNotice("Guardado, con lo que parece un secreto tapado.");
        onClose();
      }
    } catch (e) {
      setFailed(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <Frame wide title={`${title}, para un agente`} note="Este es el texto exacto que se copia. Léelo antes de pegarlo: puede quedar algún secreto sin tapar." onClose={onClose}>
      {error ? <p className="text-error" role="alert">{error}</p> : <pre className="exact scr-given" tabIndex={0} aria-label="El texto para el agente">{value ? inPlainSight(value.text) : ""}</pre>}
      <p className="mt-2 text-[13px] text-soft">
        {value && value.covered > 0 && <b className="text-ink">{lines(value.covered, "tapado: parece un secreto", "tapados: parecen un secreto")}. </b>}
        {value && value.left_out > 0 && `No lleva ${lines(value.left_out, "del principio", "del principio")}. `}
        Al cerrar la pestaña o la ventana, lo que escribió se olvida.
      </p>
      {failed && <p className="text-error mt-2" role="alert">{failed}</p>}
      <div className="flex flex-wrap justify-end gap-2 pt-4">
        <button type="button" className="btn plain mr-auto" disabled={!value || busy} onClick={() => void save()}><FileDown className="size-4" />Guardar todo en un archivo</button>
        <button type="button" className="btn" onClick={onClose}>Cerrar</button>
        <button type="button" className="btn primary" disabled={!value} onClick={() => void take()}><Copy className="size-4" />Copiar</button>
      </div>
    </Frame>
  );
}
