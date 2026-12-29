// The terminals at the bottom of Scripts: a bar with a tab for each one, and what the chosen one writes.
import { Bot, ChevronDown, ChevronUp, CircleCheckBig, CircleDashed, CircleX, FlaskConical, Keyboard, Lock, Plus, RotateCcw, Square, SquareArrowOutUpRight, SquareTerminal, TriangleAlert, X } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { messageOf, useCore } from "@/lib/core";
import { iconNamed } from "@/lib/look";
import { useShown } from "@/lib/room";
import { THERE, type There } from "./batch";
import { ForAgent } from "./ForAgent";
import { useOutside } from "./outside";
import { clock, keptOf, mayForce, type Run, sayOf } from "./run";
import { keep } from "./running";
import { type Tab, Terminals } from "./tabs";

const LEAST = 140;
/** What stays of the list above it. */
const ABOVE = 180;
/** In a network, what stays of the drawing or of the table. */
const ABOVE_NETWORK = 420;
/** How often it is seen where each shell is. */
const LOOK = 1000;
const leave = () => document.querySelector<HTMLElement>(".stage:not([inert]) .scr-term [role=tab][aria-selected=true]")?.focus();

/** The ones of a project, for as long as it is open. */
export function useTerminals(): Terminals {
  const core = useCore();
  const [all] = useState(() => new Terminals(core, leave));
  useEffect(() => {
    const leave = keep(all);
    return () => {
      leave();
      all.end();
    };
  }, [all]);
  return all;
}

export const useChanges = (all: Terminals) => useSyncExternalStore(all.watch, all.now);

const ICONS = { busy: CircleDashed, open: null, waits: Keyboard, good: CircleCheckBig, bad: CircleX, stopped: Square };

/** Always with a shape and a word, not only a color. */
export function Going({ run, short = false, timed = true }: { run: Run; short?: boolean; timed?: boolean }) {
  const now = Date.now();
  const { tone, text, more } = sayOf(run, now);
  const Icon = ICONS[tone];
  return (
    <span className={`scr-going ${tone}`} title={short ? text : undefined}>
      {Icon ? <Icon aria-hidden /> : <i aria-hidden />}
      {short ? <span className="sr-only">{text}</span> : <b>{text}</b>}
      {timed && <time>{clock(run, now)}</time>}
      {!short && more && <small>{more}</small>}
    </span>
  );
}

/** The machines of a network, where a terminal may be opened. */
export interface Machines {
  /** `no`: why it can't be now. `ask`: the person has to allow it first. */
  list: () => { id: string; icon: string; about: string; no: string }[];
  /** Another terminal there. */
  open: (id: string) => void;
  /** The same thing, only in the machine of that tab. */
  again: (tab: Tab) => void;
  /** Over the drawing, or under the table. When it is closed it isn't there: it has its button below. */
  over?: boolean;
}

/** How it is in a machine, or how it ended. */
export function ThereSign({ state, text }: { state: There; text?: string }) {
  const [tone, icon, said] = THERE[state];
  const Icon = iconNamed(icon);
  return <span className={`scr-there ${tone}`}><Icon className={state === "live" ? "spin" : ""} aria-hidden /><span>{text ?? said}</span></span>;
}

export function Terminal({ all, name, machines, onNotice, onTests }: { all: Terminals; name: string; machines?: Machines; onNotice: (text: string) => void; /** Goes to Pruebas, if the project has it. */ onTests?: (() => void) | undefined }) {
  useChanges(all);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const { open, height, current, listed: tabs } = all;
  const { run, script } = current;
  const kept = run && keptOf(run);
  const { batch } = current;
  const together = batch ? all.inBatch(batch) : [];
  const { chosen: outside } = useOutside();
  useEffect(() => {
    if (!open || !host.current) return;
    current.show(host.current).catch(() => setFailed(true));
    return () => current.hide();
  }, [open, current]);
  const [giving, setGiving] = useState<Tab | null>(null);
  const shown = useShown();
  useEffect(() => { if (open && shown) all.look(); }, [all, open, shown, current, run?.state]);
  useEffect(() => {
    if (!open || !shown) return;
    void all.ask();
    const timer = setInterval(() => void all.ask(), LOOK);
    return () => clearInterval(timer);
  }, [all, open, shown]);
  /** The one that is being closed with something running in it, and what. */
  const [closing, setClosing] = useState<{ tab: Tab; stops: string } | null>(null);
  const asks = closing && closing.tab === current && current.alive ? closing : null;
  const close = async (tab: Tab) => {
    const stops = await all.stops(tab);
    if (stops === null) return all.remove(tab);
    all.pick(tab);
    setClosing({ tab, stops });
  };
  const tablist = useRef<HTMLDivElement>(null);
  useEffect(() => tablist.current?.querySelector("[tabindex='0']")?.scrollIntoView({ block: "nearest", inline: "nearest" }), [current, open, run?.state, run?.asks]);
  const most = () => Math.max(LEAST, (host.current?.closest(".scr-desk, .nt")?.clientHeight ?? 600) - (host.current?.closest(".scr-desk") ? ABOVE : ABOVE_NETWORK));
  const measure = (to: number) => all.resize(Math.round(Math.min(most(), Math.max(LEAST, to))));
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
  if (!open && machines?.over) return null;
  const on = (t: Tab) => all.isOn(t);
  const many = together.length > 1;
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
        <div ref={tablist} role="tablist" aria-label="Terminales" className="scr-tabs"
          onKeyDown={(e) => {
            const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!by) return;
            e.preventDefault();
            const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
            all.at((all.indexOf(document.activeElement as HTMLElement) + by) % all.length)?.focus();
          }}>
          {tabs.map((t, n) => (
            <span key={t.mark} className="scr-tab" data-on={(open && on(t)) || undefined}>
              <button type="button" role="tab" aria-selected={open && on(t)} tabIndex={on(t) ? 0 : -1}
                title={t.script ? undefined : "Desde la terminal se llega aquí con Ctrl Shift ↑"} onClick={() => (tabs.length === 1 ? all.toggle() : all.pick(t))}>
                {t.batch ? <><ThereSign state={all.stateOfAll(t.batch).state} text="" /><span className="scr-cut">{t.batch.title}</span><small>{t.batch.asked.machines.length > 1 ? `${t.batch.asked.machines.length} equipos` : t.machine}</small></>
                  : t.script ? <>{t.run && <Going run={t.run} short timed={!open || t !== current} />}<span>{t.script.title}</span>{t.script.byAgent && <Bot role="img" aria-label="Lo pidió un agente" />}</>
                  : <>{machines && t.alive ? <i className="scr-live" aria-hidden /> : <SquareTerminal aria-hidden />}<span>{t.run ? all.nameOf(t) : "Terminal"}</span>{!t.run && !machines && <small>{name}</small>}{t.now.order && !machines && <i className="scr-live" role="img" aria-label="Tiene algo corriendo" />}{!open && n === 0 && t.alive && <span className="tag ok">Abierta</span>}</>}
              </button>
              {open && t.run && <button type="button" className="scr-x" aria-label={`Cerrar ${t.batch?.title ?? all.nameOf(t)}`} title="Cerrar. Se olvida lo que escribió" onClick={() => void close(t)}><X aria-hidden /></button>}
            </span>
          ))}
        </div>
        {open && (machines ? <OpenIn machines={machines} /> : <button type="button" className="icon-btn" aria-label="Abrir otra terminal" title="Abrir otra terminal" onClick={() => all.another()}><Plus /></button>)}
        <span className="flex-1" />
        {open && batch && together.some((t) => t.alive) && (together.some((t) => t.run && mayForce(t.run, Date.now()))
          ? <button type="button" className="btn small text-error!" title="Lo termina sin esperar" onClick={() => together.forEach((t) => t.force())}>Forzar</button>
          : <button type="button" className="btn small" title="Lo mismo que Ctrl C" onClick={() => all.stopAll(batch)}><Square className="size-3.5" />Detener{many && " todos"}</button>)}
        {open && script && run && !batch && <>
          <Going run={run} />
          {run.state !== "starting" && (run.state === "ended" && sayOf(run, 0).tone === "bad"
            ? <button type="button" className="btn small" onClick={() => setGiving(current)}><Bot className="size-3.5" />Copiar para un agente</button>
            : <button type="button" className="icon-btn" aria-label="Copiar para un agente" title="Copiar para un agente, o guardar lo que escribió" onClick={() => setGiving(current)}><Bot /></button>)}
          {!current.alive ? null
            : mayForce(run, Date.now()) ? <button type="button" className="btn small text-error!" title="Termina el script y todo lo que abrió, sin esperar" onClick={() => current.force()}>Forzar</button>
              : <button type="button" className="btn small" disabled={run.state === "starting" || run.stopAt !== null} title="Lo mismo que Ctrl C" onClick={() => current.stop()}><Square className="size-3.5" />Detener</button>}
        </>}
        {open && outside !== null && current.machine === null && <button type="button" className="btn small plain scr-outside" title={`Abre esta carpeta en ${outside}, en su propia ventana. Cuál usar se escoge en Ajustes.`} onClick={() => void current.openOutside().catch((e) => onNotice(messageOf(e)))}><SquareArrowOutUpRight className="size-3.5" /><span>Abrir en {outside}</span></button>}
        <button type="button" className="icon-btn" aria-expanded={open} aria-label={open ? "Guardar la terminal en su barra" : "Abrir la terminal"} title={open ? "Guardarla en su barra. Lo que corre sigue" : "Abrir la terminal"} onClick={() => all.toggle()}>
          {open ? <ChevronDown /> : <ChevronUp />}
        </button>
      </header>
      {open && asks && <div className="scr-closing" role="alertdialog" aria-label="Cerrar la pestaña">
        <TriangleAlert aria-hidden /><span><b>¿Cerrar esta pestaña?</b> Se detiene <code>{asks.stops}</code>{many && ` en ${together.filter((t) => t.alive).length === 1 ? together.find((t) => t.alive)!.machine : `${together.filter((t) => t.alive).length} equipos`}`}.</span>
        <button type="button" className="btn small" autoFocus onClick={() => { setClosing(null); void current.focus(); }}>Dejarla abierta</button>
        <button type="button" className="btn small text-error!" onClick={() => { setClosing(null); all.remove(current); }}>Cerrar y detener</button>
      </div>}
      {open && current.bare && <p className="scr-bare">Tu shell no contestó, así que corre sin lo que configuraste en él. Puede no encontrar programas como Node.</p>}
      {open && !batch && script?.byAgent && <p className="scr-kept"><Bot aria-hidden /><span>Lo pidió un agente. {current.alive ? "Recibe lo que este script escribe" : "Recibió lo que este script escribió"}, con lo que parece un secreto tapado.</span></p>}
      {open && kept && <p className="scr-kept" role="status"><FlaskConical aria-hidden /><span>{kept.text}</span>{kept.there && onTests && <button type="button" className="scr-link" onClick={onTests}>Ver cómo salieron</button>}</p>}
      {open && (failed ? <p className="text-error px-4 pb-4" role="alert">No pude cargar la terminal. Cierra y abre AI Orchestra.</p> : (
        <div className="scr-pane">
          {many && <ul className="scr-on" aria-label="En qué equipos">{together.map((t) => (
            <li key={t.mark}><button type="button" aria-pressed={t === current} onClick={() => all.pick(t)}><span><b className="ellipsis">{t.machine}</b><ThereSign state={t.there ?? "live"} /></span>{t.run && <small>{clock(t.run, Date.now())}</small>}</button></li>
          ))}</ul>}
          <div>
            {batch && <code className="scr-sent selectable">$ {batch.commands[current.machine!]}</code>}
            <div ref={host} className="scr-screen" role="tabpanel" aria-label={batch ? `Lo que escribió en ${current.machine}` : script?.title ?? "Terminal"} />
            {batch && run?.state === "ended" && machines && <After tab={current} run={run} machines={machines} onAgent={() => setGiving(current)} />}
          </div>
        </div>
      ))}
      {giving && <ForAgent tab={giving} onNotice={onNotice} onClose={() => setGiving(null)} />}
    </section>
  );
}

/** Any machine of the network, also one that has another open. */
function OpenIn({ machines }: { machines: Machines }) {
  /** The terminal takes the keyboard. */
  const away = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="icon-btn" aria-label="Abrir otra terminal" title="Abrir otra terminal"><Plus /></DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-[280px]" onCloseAutoFocus={(e) => { if (away.current) e.preventDefault(); away.current = false; }}>
        <DropdownMenuLabel>Abrir una terminal en</DropdownMenuLabel>
        {machines.list().map(({ id, icon, about, no }) => {
          const Icon = iconNamed(icon);
          return <DropdownMenuItem key={id} disabled={no !== "" && no !== "ask"} onSelect={() => { away.current = true; machines.open(id); }}><Icon /><span className="min-w-0 flex-1"><b className="ellipsis block">{id}</b><small className="ellipsis block">{no === "ask" ? "Hay que permitirlo" : no || about}</small></span>{no === "ask" && <Lock />}</DropdownMenuItem>;
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** How it went in that machine, and what can be done then. */
function After({ tab, run, machines, onAgent }: { tab: Tab; run: Run; machines: Machines; onAgent: () => void }) {
  const state = tab.there!;
  const bad = state === "bad" || state === "gone";
  const why = tab.far?.why ?? "";
  const said = state === "ok" ? `Tardó ${clock(run, run.endedAt!)}.`
    : state === "bad" ? `Terminó con el código ${run.code}. ${why}`
    : state === "gone" ? `${why}${tab.far?.end === "cut" ? "" : " No llegó a correr."}` : "No se sabe hasta dónde llegó.";
  return (
    <div className={`scr-after ${bad ? "bad" : ""}`} role="status">
      <span><ThereSign state={state} /><small>{said.trim()} Lo que escribió se olvida al cerrar la pestaña.</small></span>
      {state === "bad" && <button type="button" className="btn small" onClick={() => machines.open(tab.machine!)}><SquareTerminal className="size-3.5" />Terminal en {tab.machine}</button>}
      <button type="button" className={bad ? "btn small" : "icon-btn"} aria-label="Copiar para mi agente" title="Copiar para mi agente, o guardar lo que escribió" onClick={onAgent}><Bot className="size-3.5" />{bad && "Copiar para mi agente"}</button>
      <button type="button" className="btn small" onClick={() => machines.again(tab)}><RotateCcw className="size-3.5" />Otra vez aquí</button>
    </div>
  );
}
