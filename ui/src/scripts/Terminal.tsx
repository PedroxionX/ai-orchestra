// The terminal at the bottom of Scripts: its bar, and what it writes.
import { ChevronDown, ChevronUp, SquareTerminal } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useCore } from "@/lib/core";
import { Shell } from "./shell";

const LEAST = 140;
/** What stays of the list above it. */
const ABOVE = 180;
const leave = () => document.querySelector<HTMLElement>(".stage:not([inert]) .scr-term > header > button")?.focus();

/** One for each project, for as long as it is open. */
export function useShell(): Shell {
  const core = useCore();
  const [shell] = useState(() => new Shell(core, leave));
  useEffect(() => () => shell.end(), [shell]);
  return shell;
}

export function Terminal({ shell, name }: { shell: Shell; name: string }) {
  useSyncExternalStore(shell.watch, shell.now);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const { open, height, state } = shell;
  useEffect(() => {
    if (!open || !host.current) return;
    shell.show(host.current).catch(() => setFailed(true));
    return () => shell.hide();
  }, [open, shell]);
  const most = () => Math.max(LEAST, (host.current?.closest(".scr-desk")?.clientHeight ?? 600) - ABOVE);
  const measure = (to: number) => shell.resize(Math.round(Math.min(most(), Math.max(LEAST, to))));
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const [el, from] = [e.currentTarget, e.clientY];
    const tall = Math.min(height, most());
    const gone = new AbortController();
    el.setPointerCapture(e.pointerId);
    el.addEventListener("pointermove", (m) => measure(tall + from - (m as globalThis.PointerEvent).clientY), gone);
    for (const end of ["pointerup", "pointercancel"]) el.addEventListener(end, () => gone.abort(), gone);
  };
  return (
    <section className={`panel scr-term ${open ? "open" : ""}`} style={open ? { ["--tall" as string]: `${height}px` } : undefined} aria-label="Terminal">
      {open && <div className="scr-pull" role="separator" aria-orientation="horizontal" aria-label="Alto de la terminal" aria-valuenow={height} aria-valuemin={LEAST} tabIndex={0} onPointerDown={drag}
        onKeyDown={(e) => {
          const by = e.key === "ArrowUp" ? 24 : e.key === "ArrowDown" ? -24 : 0;
          if (!by) return;
          e.preventDefault();
          measure(Math.min(height, most()) + by);
        }} />}
      <header>
        <button type="button" aria-expanded={open} title={open ? "Guardarla en su barra. Lo que corre sigue. Desde la terminal se llega aquí con Ctrl Shift ↑" : "Abrir la terminal"} onClick={() => shell.toggle()}>
          <SquareTerminal aria-hidden /><b>Terminal</b><small>{name}</small>
          {!open && state === "on" && <span className="tag ok">Abierta</span>}
          {open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
        </button>
      </header>
      {open && (failed ? <p className="text-error px-4 pb-4" role="alert">No pude cargar la terminal. Cierra y abre AI Orchestra.</p> : <div ref={host} className="scr-screen" />)}
    </section>
  );
}
