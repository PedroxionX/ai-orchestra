import { Check, CircleArrowUp, FolderOpen, Lock, Search, TriangleAlert, Unlink } from "lucide-react";
import { plural, withTilde } from "@/lib/look";
import { useChooser } from "@/lib/recents";
import { when } from "@/lib/when";
import { StartNetwork, startsNetworks } from "@/network/StartNetwork";
import brandDark from "../../../docs/imagenes/marca-oscuro.svg";
import brandLight from "../../../docs/imagenes/marca-claro.svg";
import type { RecentProject } from "@/types/RecentProject";
import type { Startup } from "@/types/Startup";

export function ProjectStatus({ project }: { project: RecentProject }) {
  if (!project.exists) return <span className="tag error"><Unlink />No se encuentra</span>;
  if (project.issues) return <span className="tag warning"><TriangleAlert />{plural(project.issues, "problema")}</span>;
  return <span className="tag ok"><Check />Sin problemas</span>;
}

export function StartScreen({ startup, busy, onOpen, onChoose, onUpdate }: { startup: Startup; busy: boolean; onOpen: (path: string) => void; onChoose: () => void; onUpdate?: () => void }) {
  const { text, setText, query, isPath, shown, first, chosen } = useChooser(startup.recent);
  const { within } = startup;
  const submit = () => { if (!busy && chosen !== undefined) onOpen(chosen); };
  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto w-[min(760px,100%-48px)] pt-[12vh] pb-12">
        {/* The colors of the brand stay the same in every palette. */}
        <img src={brandLight} alt="AI Orchestra" className="brand-light mb-9 h-[42px] max-w-full" />
        <img src={brandDark} alt="AI Orchestra" className="brand-dark mb-9 h-[42px] max-w-full" />
        <h1 className="mb-4 text-[26px] font-[650] tracking-[-0.02em]">¿Qué quieres leer hoy?</h1>
        <form className="glass flex h-[58px] items-center gap-3 pr-2.5 pl-[18px]" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Search className="size-4 shrink-0" aria-hidden />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} disabled={busy} aria-label="Busca un proyecto o escribe una ruta" placeholder="Busca un proyecto o escribe una ruta"
            className="selectable h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-soft" />
          {isPath ? <button type="submit" className="btn primary h-10!" disabled={busy}>Abrir esta ruta</button>
            : within === null ? <button type="button" className="btn primary h-10!" disabled={busy} onClick={onChoose}><FolderOpen className="size-4" />{busy ? "Abriendo…" : "Abrir carpeta"}</button>
            : busy && <span className="pr-2 text-soft">Abriendo…</span>}
        </form>
        {startsNetworks && !query && <><h2 className="heading mt-9 mb-2">Empezar algo nuevo</h2><StartNetwork busy={busy} onOpen={onOpen} /></>}
        {startup.recent.length > 0 && !isPath && <h2 className="heading mt-9 mb-1">Recientes</h2>}
        {query && !isPath && !shown.length && <p className="mt-6 text-soft">Ningún proyecto reciente se llama así. {within === null && "Abre su carpeta o "}{within === null ? "escribe" : "Escribe"} su ruta completa.</p>}
        <ul>
          {shown.map((r) => (
            <li key={r.path} className="border-b border-line-2">
              <button type="button" disabled={busy || !r.exists} onClick={() => onOpen(r.path)} className="group flex w-full items-center gap-4 py-[15px] text-left disabled:opacity-70">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <b className="ellipsis text-[16px] group-enabled:group-hover:underline group-hover:underline-offset-4">{r.name}</b>
                    {r === first && <kbd>Enter</kbd>}
                  </span>
                  <small className="ellipsis block font-mono">{withTilde(r.path, startup.home)}</small>
                </span>
                <span className="shrink-0 text-right">
                  <span className="mb-[3px] flex justify-end"><ProjectStatus project={r} /></span>
                  <small className="tabular-nums">{r.exists ? `${plural(r.files, "archivo")}, ${when(r.opened_at)}` : "Quizá el disco no está conectado"}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-5 flex items-center gap-2 text-[13px] text-soft"><Lock className="size-4" aria-hidden />Los proyectos se abren en solo lectura. Nada cambia sin tu aprobación.</p>
        {within !== null && <p className="selectable mt-1.5 text-[13px] text-soft">Aquí solo se abren proyectos que estén en <code>{withTilde(within, startup.home)}</code>.</p>}
        <p className="selectable mt-1.5 flex flex-wrap items-center gap-3 text-[13px] text-soft tabular-nums">Versión {startup.version}{onUpdate && <button type="button" className="btn small" onClick={onUpdate}><CircleArrowUp className="size-3.5" />Actualizar AI Orchestra</button>}</p>
      </div>
    </main>
  );
}
