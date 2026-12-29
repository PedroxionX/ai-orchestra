// The terminals at the bottom of Scripts: a bar with a tab for each one, and what the chosen one writes.
import { Bot, ChevronDown, ChevronUp, CircleCheckBig, CircleDashed, CircleX, FlaskConical, Keyboard, Plus, Square, SquareArrowOutUpRight, SquareTerminal, TriangleAlert, X } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { messageOf, useCore } from "@/lib/core";
import { useShown } from "@/lib/room";
import { ForAgent } from "./ForAgent";
import { useOutside } from "./outside";
import { clock, keptOf, mayForce, type Run, sayOf } from "./run";
import { keep } from "./running";
import { type Tab, Terminals } from "./tabs";

const LEAST = 140;
/** What stays of the list above it. */
const ABOVE = 180;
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

export function Terminal({ all, name, onNotice, onTests }: { all: Terminals; name: string; onNotice: (text: string) => void; /** Goes to Pruebas, if the project has it. */ onTests?: (() => void) | undefined }) {
  useChanges(all);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const { open, height, current, listed: tabs } = all;
  const { run, script } = current;
  const kept = run && keptOf(run);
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
  const most = () => Math.max(LEAST, (host.current?.closest(".scr-desk")?.clientHeight ?? 600) - ABOVE);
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
            <span key={t.mark} className="scr-tab" data-on={(open && t === current) || undefined}>
              <button type="button" role="tab" aria-selected={open && t === current} tabIndex={t === current ? 0 : -1}
                title={t.script ? undefined : "Desde la terminal se llega aquí con Ctrl Shift ↑"} onClick={() => (tabs.length === 1 ? all.toggle() : all.pick(t))}>
                {t.script ? <>{t.run && <Going run={t.run} short timed={!open || t !== current} />}<span>{t.script.title}</span>{t.script.byAgent && <Bot role="img" aria-label="Lo pidió un agente" />}</>
                  : <><SquareTerminal aria-hidden /><span>{t.run ? all.nameOf(t) : "Terminal"}</span>{!t.run && <small>{name}</small>}{t.now.order && <i className="scr-live" role="img" aria-label="Tiene algo corriendo" />}{!open && n === 0 && t.alive && <span className="tag ok">Abierta</span>}</>}
              </button>
              {open && t.run && <button type="button" className="scr-x" aria-label={`Cerrar ${all.nameOf(t)}`} title="Cerrar. Se olvida lo que escribió" onClick={() => void close(t)}><X aria-hidden /></button>}
            </span>
          ))}
        </div>
        {open && <button type="button" className="icon-btn" aria-label="Abrir otra terminal" title="Abrir otra terminal" onClick={() => all.another()}><Plus /></button>}
        <span className="flex-1" />
        {open && script && run && <>
          <Going run={run} />
          {run.state !== "starting" && (run.state === "ended" && sayOf(run, 0).tone === "bad"
            ? <button type="button" className="btn small" onClick={() => setGiving(current)}><Bot className="size-3.5" />Copiar para un agente</button>
            : <button type="button" className="icon-btn" aria-label="Copiar para un agente" title="Copiar para un agente, o guardar lo que escribió" onClick={() => setGiving(current)}><Bot /></button>)}
          {!current.alive ? null
            : mayForce(run, Date.now()) ? <button type="button" className="btn small text-error!" title="Termina el script y todo lo que abrió, sin esperar" onClick={() => current.force()}>Forzar</button>
              : <button type="button" className="btn small" disabled={run.state === "starting" || run.stopAt !== null} title="Lo mismo que Ctrl C" onClick={() => current.stop()}><Square className="size-3.5" />Detener</button>}
        </>}
        {open && outside !== null && <button type="button" className="btn small plain scr-outside" title={`Abre esta carpeta en ${outside}, en su propia ventana. Cuál usar se escoge en Ajustes.`} onClick={() => void current.openOutside().catch((e) => onNotice(messageOf(e)))}><SquareArrowOutUpRight className="size-3.5" /><span>Abrir en {outside}</span></button>}
        <button type="button" className="icon-btn" aria-expanded={open} aria-label={open ? "Guardar la terminal en su barra" : "Abrir la terminal"} title={open ? "Guardarla en su barra. Lo que corre sigue" : "Abrir la terminal"} onClick={() => all.toggle()}>
          {open ? <ChevronDown /> : <ChevronUp />}
        </button>
      </header>
      {open && asks && <div className="scr-closing" role="alertdialog" aria-label="Cerrar la pestaña">
        <TriangleAlert aria-hidden /><span><b>¿Cerrar esta pestaña?</b> Se detiene <code>{asks.stops}</code>.</span>
        <button type="button" className="btn small" autoFocus onClick={() => { setClosing(null); void current.focus(); }}>Dejarla abierta</button>
        <button type="button" className="btn small text-error!" onClick={() => { setClosing(null); all.remove(current); }}>Cerrar y detener</button>
      </div>}
      {open && current.bare && <p className="scr-bare">Tu shell no contestó, así que corre sin lo que configuraste en él. Puede no encontrar programas como Node.</p>}
      {open && script?.byAgent && <p className="scr-kept"><Bot aria-hidden /><span>Lo pidió un agente. {current.alive ? "Recibe lo que este script escribe" : "Recibió lo que este script escribió"}, con lo que parece un secreto tapado.</span></p>}
      {open && kept && <p className="scr-kept" role="status"><FlaskConical aria-hidden /><span>{kept.text}</span>{kept.there && onTests && <button type="button" className="scr-link" onClick={onTests}>Ver cómo salieron</button>}</p>}
      {open && (failed ? <p className="text-error px-4 pb-4" role="alert">No pude cargar la terminal. Cierra y abre AI Orchestra.</p> : <div ref={host} className="scr-screen" role="tabpanel" aria-label={script?.title ?? "Terminal"} />)}
      {giving && <ForAgent tab={giving} onNotice={onNotice} onClose={() => setGiving(null)} />}
    </section>
  );
}
