// Always at the bottom edge, each thing in its place. Touching it opens a drawer over the project.
import { ArrowDown, ArrowUp, Check, CircleDashed, GitBranch, GitMerge, KeyRound, Power, RefreshCw, Settings2, TriangleAlert, WifiOff, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import type { Word } from "@/lib/entries";
import { messageOf, useCore } from "@/lib/core";
import type { Project } from "@/lib/project";
import { useRoom } from "@/lib/room";
import { when } from "@/lib/when";
import type { SyncStatus } from "@/types/SyncStatus";
import { ChangesPanel, FirstPanel, OffPanel, SettingsPanel } from "./panels";
import { saying, type Sign, wordOf } from "./sync";
import { useSync } from "./useSync";

const SIGNS: Record<Sign, typeof Check> = { branch: GitBranch, power: Power, busy: CircleDashed, conflict: GitMerge, offline: WifiOff, key: KeyRound, trouble: TriangleAlert, down: ArrowDown, up: ArrowUp, check: Check };
type Panel = "changes" | "settings" | "first" | "off";
const TITLES: Record<Panel, string> = { changes: "La carpeta y el repositorio en línea", settings: "Cómo se mantiene al día", first: "Mantener .ai-orchestra/ al día con Git", off: "Git está apagado" };

export function SyncBar({ project, hidden, children, onNotice, onWord, onStatus }: { project: Project; hidden: boolean; /** What the project puts first. Then Git takes only what it needs. */ children?: ReactNode; onNotice: (text: string) => void; onWord: (root: string, word: Word | null) => void; onStatus: (status: SyncStatus | null) => void }) {
  const { root } = useCore();
  const { width, shown } = useRoom();
  const narrow = width < 1180;
  const sync = useSync(project);
  const { view, problem, busy, due, connect } = sync;
  const [panel, setPanel] = useState<Panel | null>(null);
  const drawer = useRef<HTMLElement>(null);
  const state = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (panel) drawer.current?.focus({ preventScroll: true }); }, [panel]);
  const word = wordOf(view, problem);
  useEffect(() => onWord(root, word), [root, word?.kind, word?.text, onWord]);
  useEffect(() => () => onWord(root, null), [root, onWord]);

  const settings = view?.settings;
  const on = settings?.on ?? false;
  const status = on ? view?.status : null;
  useEffect(() => onStatus(status ?? null), [status, onStatus]);
  const say = saying(view, problem, busy);
  const Icon = SIGNS[say.sign];
  const close = () => { setPanel(null); state.current?.focus({ preventScroll: true }); };
  const main: Panel = on ? "changes" : view?.known ? "off" : "first";
  const turn = async () => {
    if (!view || !settings) return;
    try {
      if (on) {
        await sync.turnOff();
        setPanel(null);
        onNotice("Git apagado. Tu carpeta se queda como está y nada se conecta.");
      } else if (view.known) {
        await sync.turnOn(settings.pull, settings.push);
        setPanel((p) => (p === "off" ? "changes" : p));
      } else setPanel(panel === "first" ? null : "first");
    } catch (e) {
      onNotice(messageOf(e));
    }
  };
  if (hidden) return null;

  const { incoming, outgoing } = status ?? { incoming: [], outgoing: [] };
  const blocked = !!busy || !!status?.conflicts.length || !!status?.paused;
  const unknown = problem?.kind === "offline" || problem?.kind === "no_access";
  const button = (
    <button ref={state} type="button" className={`sync-state ${say.tone}`} aria-expanded={panel !== null} aria-label={children ? `Git: ${say.text}` : undefined} disabled={!view} onClick={() => (panel ? close() : setPanel(main))}>
      <Icon className={say.sign === "busy" ? "spin" : ""} aria-hidden /><span role="status">{say.text}</span>
    </button>
  );
  const config = view?.known && <button type="button" className="icon-btn" aria-label="Configurar Git" title="Configurar Git" aria-expanded={panel === "settings"} onClick={() => (panel === "settings" ? close() : setPanel("settings"))}><Settings2 className="size-4" /></button>;
  return (
    <>
      {panel && view && (
        <section ref={drawer} className="sync-drawer" tabIndex={-1} role="dialog" aria-label={TITLES[panel]} data-beside data-no-files="Aquí no se sueltan archivos."
          onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); close(); } }}>
          <header><h2 className="title flex-1">{TITLES[panel]}</h2><button type="button" className="icon-btn" aria-label="Cerrar" onClick={close}><X className="size-4" /></button></header>
          {panel === "settings" ? <SettingsPanel sync={sync} view={view} name={project.view.name} onNotice={onNotice} />
            : panel === "off" ? <OffPanel onOn={() => void turn()} />
            : panel === "first" ? <FirstPanel sync={sync} view={view} onClose={close} onDone={() => setPanel("changes")} />
            : <ChangesPanel sync={sync} view={view} onNotice={onNotice} />}
        </section>
      )}
      {children ? <footer className="sync-bar" aria-label="La red y Git" data-no-files="Aquí no se sueltan archivos.">{children}{button}{config}</footer> : <footer className="sync-bar" aria-label="Git" data-no-files="Aquí no se sueltan archivos.">
        {button}
        {status && settings ? (
          <>
            {settings.pull === "never" ? <Side icon={ArrowDown}>No trae</Side> : (
              <Side icon={ArrowDown} count={unknown || (status.paused && !incoming.length) ? null : incoming.length} action={incoming.length > 0 && <button type="button" className="sync-do" disabled={blocked || unknown} onClick={() => void connect("pull")}>Traer</button>}>
                {unknown ? "No se sabe si hay algo nuevo" : status.paused && !incoming.length ? "En pausa" : "por traer"}
              </Side>
            )}
            <Side icon={ArrowUp} count={status.paused && !outgoing.length ? null : outgoing.length} action={outgoing.length > 0 && settings.push !== "never" && <button type="button" className="sync-do" disabled={blocked || !!problem} onClick={() => void connect("push")}>{due === null ? "Subir" : "Subir ya"}</button>}>
              {status.paused && !outgoing.length ? "En pausa" : settings.push === "never" ? "solo aquí" : "sin subir"}{due !== null && !busy && !narrow && shown && <Countdown to={due} />}
            </Side>
          </>
        ) : view && !narrow && !on && <span className="sync-side">La carpeta se queda en esta computadora.</span>}
        <span className="flex-1" />
        {status && !narrow && (
          <>
            {status.branch && <span className="sync-side" title="La carpeta es la misma en todas las ramas"><GitBranch aria-hidden /><span className="ellipsis max-w-[220px]">{status.branch}</span></span>}
            {status.checked !== null && settings?.pull !== "never" && <span className="sync-side">Revisado {when(status.checked)}</span>}
          </>
        )}
        {on && settings?.pull !== "never" && <button type="button" className="icon-btn" aria-label="Revisar ahora" title="Revisar ahora" disabled={!!busy} onClick={() => void connect("check")}><RefreshCw className="size-4" /></button>}
        {config}
        <Switch className="ml-1.5" aria-label="Mantener al día con Git" title={on ? "Apagar Git" : "Prender Git"} checked={on} disabled={!view || busy === "on"} onCheckedChange={() => void turn()} />
      </footer>}
    </>
  );
}

function Side({ icon: Icon, count, action, children }: { icon: typeof Check; count?: number | null; action?: ReactNode; children: ReactNode }) {
  return <span className="sync-side" data-some={!!count}><Icon aria-hidden />{count !== undefined && count !== null && <b>{count}</b>}<span>{children}</span>{action}</span>;
}

/** Only this is drawn each second. */
function Countdown({ to }: { to: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>. Se sube en {Math.max(0, Math.ceil((to - now) / 1000))} s</>;
}
