// Chooses another project next to the column, without leaving the one on screen.
import { ArrowRight, FolderOpen, Search } from "lucide-react";
import { useRef } from "react";
import { PopoverContent } from "@/components/ui/popover";
import { withTilde } from "@/lib/look";
import { useChooser } from "@/lib/recents";
import { StartNetwork, startsNetworks } from "@/network/StartNetwork";
import type { Startup } from "@/types/Startup";
import { ProjectStatus } from "@/views/StartScreen";

export interface OpenerProps {
  startup: Startup;
  /** The folders of the ones that are already open. */
  open: readonly string[];
  onOpen: (path: string) => void;
  /** With the system's dialog. Not in the browser. */
  onChoose?: () => void;
}

export function Opener({ onOpen, side = "right", ...rest }: OpenerProps & { side?: "right" | "bottom" }) {
  /** Something was chosen: the keyboard goes there, and not back to the button. */
  const gone = useRef(false);
  return (
    <PopoverContent side={side} align="start" sideOffset={side === "right" ? 20 : 0} alignOffset={side === "right" ? -8 : 0} collisionPadding={12} aria-label="Abrir otro proyecto" className="opener" data-beside
      onOpenAutoFocus={() => { gone.current = false; }} onCloseAutoFocus={(e) => { if (gone.current) e.preventDefault(); }}>
      <Choices {...rest} onOpen={(path) => { gone.current = true; onOpen(path); }} />
    </PopoverContent>
  );
}

function Choices({ startup, open, onOpen, onChoose }: OpenerProps) {
  const { text, setText, query, isPath, shown, chosen } = useChooser(startup.recent, open);
  return (
    <>
      <h2 className="title">Abrir otro proyecto</h2>
      <form className="field-box" onSubmit={(e) => { e.preventDefault(); if (chosen !== undefined) onOpen(chosen); }}>
        <Search className="size-4 shrink-0" aria-hidden />
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Busca un proyecto o escribe una ruta" placeholder="Busca o escribe una ruta" autoComplete="off" spellCheck={false} className="selectable" />
        {isPath ? <button type="submit" className="btn small primary">Abrir esta ruta</button>
          : onChoose && <button type="button" className="btn small primary" onClick={onChoose}><FolderOpen className="size-3.5" />Abrir carpeta</button>}
      </form>
      {query && !isPath && !shown.length && <p className="text-soft">Ningún proyecto reciente se llama así. {onChoose && "Abre su carpeta o "}{onChoose ? "escribe" : "Escribe"} su ruta completa.</p>}
      {shown.length > 0 && (
        <ul>
          {shown.map((r) => (
            <li key={r.path}>
              <button type="button" disabled={!r.exists && !open.includes(r.path)} onClick={() => onOpen(r.path)}>
                <span><b>{r.name}</b><small className="font-mono">{withTilde(r.path, startup.home)}</small></span>
                {open.includes(r.path) ? <span className="tag brand"><ArrowRight />Ya abierto</span> : <ProjectStatus project={r} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {startsNetworks && !query && <><h3 className="text-[13px] font-semibold text-soft">O empieza algo nuevo</h3><StartNetwork busy={false} onOpen={onOpen} /></>}
      {startup.within !== null && <p className="selectable text-[13px] text-soft">Aquí solo se abren proyectos que estén en <code>{withTilde(startup.within, startup.home)}</code>.</p>}
    </>
  );
}
