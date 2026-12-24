import { useEffect, useState, type ReactNode } from "react";
import { core, messageOf } from "@/lib/core";
import { useTheme } from "@/lib/hooks";
import type { Entry } from "@/lib/web";

/** Another device sees nothing else until a person accepts it on the computer. */
export function Entrance({ children }: { children: ReactNode }) {
  const [inside, setInside] = useState(core.startsInside);
  return inside ? children : <Waiting onEnter={() => setInside(true)} />;
}

function Waiting({ onEnter }: { onEnter: () => void }) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useTheme({ mode: "system", palette: "lagoon" });
  useEffect(() => {
    const stop = new AbortController();
    core.enter(setEntry, stop.signal).then((yes) => yes && onEnter(), (e) => stop.signal.aborted || setProblem(messageOf(e)));
    return () => stop.abort();
    // Asking once is enough.
  }, []);

  const state = problem ? "problem" : entry?.state;
  if (!state) return null;
  return (
    <main className="mx-auto grid min-h-dvh w-[min(420px,100%-48px)] content-center justify-items-start gap-3" role="status">
      <h1 className="text-[22px] font-[650] tracking-[-0.02em] text-balance">{TITLES[state]}</h1>
      {state === "waiting" && (
        <>
          <p>Acéptalo en la computadora, en la terminal donde abriste AI Orchestra. Revisa que diga este número:</p>
          <p className="font-mono text-[52px] leading-tight font-[650] tabular-nums">{entry?.number}</p>
          <p className="text-soft">Se pide una sola vez. Desde la computadora le puedes quitar el permiso cuando quieras.</p>
        </>
      )}
      {state === "busy" && <p>En la computadora hay otra pregunta sin responder. En cuanto se responda, sigue este dispositivo.</p>}
      {state === "no" && <p>No se aceptó en la computadora, o ya se le quitó.</p>}
      {state === "problem" && <p className="selectable">{problem}</p>}
      {state === "no" && <button type="button" className="btn primary min-h-11!" onClick={core.enterAgain}>Pedir permiso otra vez</button>}
    </main>
  );
}

const TITLES = { waiting: "Este dispositivo todavía no tiene permiso", busy: "Falta un momento", no: "Este dispositivo no tiene permiso", in: "", problem: "No se pudo abrir" };
