// The projects that are open, when there is more than one. The same one is never here twice.
import { ArrowDown, CircleCheckBig, CircleDashed, CircleX, GitBranch, GitMerge, Inbox, Keyboard, Lock, Network, PanelLeftClose, PanelLeftOpen, PanelsTopLeft, Play, Plus, Settings2, SquareKanban, TriangleAlert, Unlink } from "lucide-react";
import { Tooltip } from "radix-ui";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type Entry, type Word, wordsOf } from "@/lib/entries";
import type { Busy } from "@/lib/core";
import { withTilde } from "@/lib/look";
import { initialsOf, placesOf } from "@/lib/names";
import { useUnsavedList } from "@/lib/unsaved";
import type { SectionId } from "@/types/SectionId";
import { nameOf, useSignals } from "@/scripts/running";
import { Opener, type OpenerProps } from "./Opener";

interface Props extends OpenerProps {
  projects: readonly Entry[];
  current: string;
  /** With names. Otherwise, only their initials. */
  wide: boolean;
  /** Its names go on top of the project, because there is no room for both. */
  over: boolean;
  /** A mockup takes the whole window. */
  hidden: boolean;
  /** The sections that are turned off: nobody could go and see what waits there. */
  off: readonly SectionId[];
  opening: boolean;
  onOpening: (open: boolean) => void;
  /** The one that is asked about before closing it, and what was running in it. */
  asking: { root: string; running: readonly Busy[] } | null;
  /** It is not closed after all. */
  onKeep: () => void;
  /** `inside`: the person goes on where they were writing, and not in the column. */
  onGo: (root: string, inside: boolean) => void;
  onClose: (root: string) => void;
  onDrop: (root: string) => void;
  /** Goes to what is not saved. */
  onSee: (root: string) => void;
  onSeeRunning: (one: Busy) => void;
  onWide: (wide: boolean) => void;
  onSettings: () => void;
}

export const RAIL = 64;
export const WIDE = 240;
const TIP_DELAY = 350;

export function Column(props: Props) {
  const { projects, current, wide, over, hidden, off, opening, onOpening, asking, onGo, onClose, onWide, onSettings, startup } = props;
  const places = placesOf(projects);
  const initials = initialsOf(projects);
  const unsaved = useUnsavedList();
  const signals = useSignals();
  const list = useRef<HTMLDivElement>(null);
  /** The one whose folder is being told. */
  const [tip, setTip] = useState<string | null>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** From the keyboard it waits too: arriving at a project already gives the window enough to arrange. */
  const tell = (root: string | null) => {
    clearTimeout(waiting.current);
    if (root !== null) waiting.current = setTimeout(() => setTip(root), TIP_DELAY);
  };
  useEffect(() => () => clearTimeout(waiting.current), []);
  // From the keyboard, or with many, the one on screen may be out of sight.
  useEffect(() => void list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }), [current, wide]);

  const at = projects.findIndex((p) => p.root === current);
  const keys = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const last = projects.length - 1;
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: last }[e.key];
    if (e.key === "Delete") onClose(current);
    else if (to === undefined) return;
    else onGo(projects[(to + projects.length) % projects.length]!.root, false);
    e.preventDefault();
  };
  const foldLabel = wide ? "Angostar la columna" : "Ver los nombres";

  return (
    <aside className="column" data-wide={wide} data-over={over} hidden={hidden} aria-label="Proyectos abiertos" data-no-files="En la columna no se sueltan archivos. Suéltalo dentro del proyecto."
      onKeyDown={(e) => { if (e.key === "Escape" && over && !e.defaultPrevented) onWide(false); }}>
      <div className="column-in">
        <Tooltip.Provider delayDuration={TIP_DELAY} skipDelayDuration={200} disableHoverableContent>
          <div ref={list} className="column-list" role="tablist" aria-orientation="vertical" aria-label="Proyectos abiertos" onKeyDown={keys}>
            {projects.map((one) => {
              const { root, name } = one;
              const on = root === current;
              const place = places.get(root);
              const lost = unsaved.some((u) => u.project === root);
              const full = place ? `${name}, de ${place}` : name;
              const words = wordsOf({ ...one, run: signals.get(root) ?? null }, off);
              /** What waits to be seen, of both kinds: with only the initials there is room for one number. */
              const waiting = words.reduce((n, w) => n + (w.kind === "proposals" || w.kind === "mockups" || w.kind === "work" ? (w.count ?? 0) : 0), 0);
              const spoken = [full, ...(one.pending?.network ? ["red"] : []), ...(lost ? ["sin guardar"] : []), ...words.map((w) => w.text.toLowerCase())].join(", ");
              return (
                <Popover key={root} open={asking?.root === root && !hidden} onOpenChange={(open) => !open && props.onKeep()}>
                  <PopoverAnchor asChild>
                    <div className="column-item" data-on={on} data-gone={one.trouble !== null} role="presentation" onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }} onAuxClick={(e) => { if (e.button === 1) onClose(root); }}>
                      <Tooltip.Root open={tip === root && asking === null && !opening} onOpenChange={(open) => setTip((now) => (open ? root : now === root ? null : now))}>
                        <Tooltip.Trigger asChild>
                          <button type="button" role="tab" data-root={root} aria-selected={on} aria-controls="project" aria-label={spoken} tabIndex={on ? 0 : -1} onClick={(e) => onGo(root, e.detail > 0)}
                            onFocus={(e) => { e.preventDefault(); tell(e.currentTarget.matches(":focus-visible") ? root : null); }} onBlur={() => tell(null)}>
                            {wide ? (
                              <><b>{name}</b><small>
                                {one.pending?.network && <span className="word"><Network aria-hidden />Red</span>}
                                {place && <span>De {place}</span>}
                                {lost && <span className="lost"><i />Sin guardar</span>}
                                {words.map((w) => <span key={w.kind} className="word" data-kind={w.kind}><Sign kind={w.kind} />{w.text}</span>)}
                                {!place && !words.length && !one.pending?.network && <span className="calm">Al día</span>}
                              </small></>
                            ) : (
                              <><b>{one.trouble !== null || !one.project ? <Sign kind={one.trouble !== null ? "gone" : "reading"} /> : initials.get(root)}</b>
                                {one.pending?.network && <span className="mark is-network"><Network aria-hidden /></span>}
                                {lost && <i className="lost" />}
                                {waiting > 0 && <span className="mark" data-kind="proposals">{waiting}</span>}
                                {words.map((w) => (w.kind === "issues" || w.kind === "errors" || w.kind.startsWith("sync") || RUNS.includes(w.kind)) && <span key={w.kind} className="mark" data-kind={w.kind}><Sign kind={w.kind} /></span>)}</>
                            )}
                          </button>
                        </Tooltip.Trigger>
                        <Tooltip.Portal>
                          <Tooltip.Content className="column-tip" side="right" align="start" sideOffset={over ? 40 : 6} collisionPadding={12}>
                            <b>{full}</b><code>{withTilde(root, startup.home)}</code>
                            {!wide && words.map((w) => <span key={w.kind} className="word" data-kind={w.kind}><Sign kind={w.kind} />{w.text}</span>)}
                            {one.trouble === null && <span><Lock />Solo lectura</span>}
                          </Tooltip.Content>
                        </Tooltip.Portal>
                      </Tooltip.Root>
                      {wide && <button type="button" className="column-close" tabIndex={-1} aria-label={`Cerrar ${full}`} onClick={() => onClose(root)} />}
                    </div>
                  </PopoverAnchor>
                  <Ask {...props} root={root} name={full} />
                </Popover>
              );
            })}
          </div>
        </Tooltip.Provider>
        <Popover open={opening && !hidden} onOpenChange={onOpening}>
          <PopoverTrigger className="column-btn" aria-label="Abrir otro proyecto"><Plus />{wide && "Abrir otro"}</PopoverTrigger>
          <Opener startup={startup} open={props.open} onOpen={props.onOpen} {...(props.onChoose && { onChoose: props.onChoose })} />
        </Popover>
        <footer>
          {wide && <button type="button" className="column-btn" onClick={onSettings}><Settings2 />Ajustes</button>}
          <button type="button" className="column-btn" title={foldLabel} aria-label={foldLabel} onClick={() => onWide(!wide)}>{wide ? <PanelLeftClose /> : <PanelLeftOpen />}</button>
        </footer>
      </div>
    </aside>
  );
}

const SIGNS = { gone: Unlink, reading: CircleDashed, proposals: Inbox, mockups: PanelsTopLeft, work: SquareKanban, issues: TriangleAlert, errors: TriangleAlert, sync: ArrowDown, syncWarning: GitBranch, syncError: GitMerge, waits: Keyboard, failed: CircleX, running: Play, ended: CircleCheckBig };
const RUNS: readonly Word["kind"][] = ["waits", "failed", "running", "ended"];

export function Sign({ kind }: { kind: Word["kind"] }) {
  const Icon = SIGNS[kind];
  return <Icon className={kind === "reading" ? "spin" : ""} aria-hidden />;
}

/** Next to its project, without going to it. */
function Ask({ root, name, asking, onKeep, onDrop, onSee, onSeeRunning }: Props & { root: string; name: string }) {
  const mine = useUnsavedList().filter((u) => u.project === root);
  const left = mine.length;
  // What was being saved by itself may finish meanwhile.
  useEffect(() => {
    if (asking?.root === root && left === 0 && !asking.running.length) onDrop(root);
  }, [asking, root, left, onDrop]);
  const running = asking?.root === root ? asking.running : [];
  const stops = running.length > 0;
  return (
    <PopoverContent side="right" align="start" sideOffset={10} collisionPadding={12} role="alertdialog" aria-label={stops ? "Algo corriendo" : "Algo sin guardar"} className="ask-beside" data-beside>
      <h2 className="title">{name} tiene algo {left > 0 && stops ? "sin guardar y algo corriendo" : stops ? "corriendo" : "sin guardar"}</h2>
      {left > 0 && <><p>Si lo cierras ahora, se pierde {left === 1 ? "este cambio" : "esto"}:</p>
        <ul>{mine.map((u, n) => <li key={n}><i />{u.what}</li>)}</ul></>}
      {stops && <><p>{left > 0 ? "Y se detiene:" : "Si lo cierras ahora, se detiene:"}</p>
        <ul>{running.map((b, n) => <li key={n}><i />{nameOf(b)}</li>)}</ul></>}
      <div>
        <button type="button" className="btn small primary" onClick={onKeep}>No cerrarlo</button>
        <button type="button" className="btn small" onClick={() => (left > 0 ? onSee(root) : onSeeRunning(running[0]!))}>Ir a verlo</button>
        <button type="button" className="btn small plain text-error!" onClick={() => onDrop(root)}>{left > 0 && stops ? "Cerrar de todos modos" : stops ? (running.length > 1 ? "Cerrar y detenerlos" : "Cerrar y detenerlo") : "Cerrar sin guardar"}</button>
      </div>
    </PopoverContent>
  );
}
