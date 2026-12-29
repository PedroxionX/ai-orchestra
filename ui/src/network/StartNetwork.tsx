// Starting a network: only its name. It connects to nothing, and what it has is what the person writes down.
import { ArrowRight, Lock, Network } from "lucide-react";
import { useId, useState } from "react";
import { core } from "@/lib/core";
import { folderOf } from "./facts";

/** Only where the folder can be created: not in the browser. */
export const startsNetworks = core.cannotRun !== "browser";

export function StartNetwork({ busy, onOpen }: { busy: boolean; onOpen: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("Mi red");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const folder = folderOf(name);
  const begin = async () => {
    setCreating(true);
    setError("");
    try { onOpen(await core.createNetwork(name)); } catch (e) { setError(String(e)); }
    setCreating(false);
  };
  return (
    <div className="net-start">
      <button type="button" className="kind-card" aria-expanded={open} onClick={() => setOpen(!open)}><Network aria-hidden /><span><b>Red</b><small>Tus equipos, qué hace cada uno y cómo se conectan.</small></span></button>
      {open && (
        <form className="sheet named" onSubmit={(e) => { e.preventDefault(); if (folder && !busy && !creating) void begin(); }}>
          <label htmlFor={id}>¿Cómo se llama?</label>
          <div className="flex gap-2"><input id={id} className="field" autoFocus value={name} maxLength={50} autoComplete="off" onChange={(e) => { setName(e.target.value); setError(""); }} onFocus={(e) => e.target.select()} /><button type="submit" className="btn primary shrink-0" disabled={!folder || busy || creating}>Empezar<ArrowRight className="size-4" /></button></div>
          {error && <p className="text-error!" role="alert">{error}</p>}
          <p>Se guarda en <code>~/redes/{folder || "…"}/</code>. No se conecta a nada: empieza solo con lo que tú anotes.</p>
          <p><Lock aria-hidden /><span>Va a llevar las direcciones de tus equipos. No la subas a un repositorio público.</span></p>
        </form>
      )}
    </div>
  );
}
