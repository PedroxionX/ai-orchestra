// The work over a desk: each epic is an area that goes anywhere, and what isn't in the areas is always in the bar below.
import { ArrowUp, Bot, Folder, GripVertical, Layers, Maximize, Minus, Plus, X } from "lucide-react";
import { type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { toneStyle } from "@/lib/look";
import { Add, Finished, Progress, Ring } from "./cards";
import { cardOf, proposalsOf, showsFinished, Waiting } from "./Columns";
import { Filters, Sprint, StatesButton, Views } from "./Filters";
import type { Ready } from "./ready";
import { BigSheet } from "./Sheet";
import { asArranged } from "./useWork";
import { arranged, BACKLOG, byProgress, doneOf, epicOf, firstOf, isOver, NO_EPIC, stateName, statesOf } from "./work";

const PROPOSED = "*proposed";
const near = (zoom: number) => Math.min(1.3, Math.max(0.5, zoom));

export function Desk({ w }: { w: Ready }) {
  const { board, screen, filtering, desk } = w;
  const { filter } = screen;
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const nothing = !w.all.length && !w.proposals.length;
  const last = doneOf(board);
  const byEpic = w.by === "epic";

  /** Where each one is, written straight in the page: moving the desk draws nothing again. */
  const place = () => {
    if (!host.current || !world.current) return;
    const { x, y, zoom, own } = desk.current;
    world.current.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    const areas = [...world.current.querySelectorAll<HTMLElement>("[data-area]")];
    const top = bar.current ? bar.current.offsetTop + bar.current.offsetHeight + 18 : 140;
    const at = arranged(areas.map((a) => [a.dataset.area!, a.offsetHeight] as const), own, { width: host.current.clientWidth, top });
    for (const a of areas) Object.assign(a.style, { left: `${at[a.dataset.area!]!.x}px`, top: `${at[a.dataset.area!]!.y}px` });
  };
  const again = useRef(place);
  again.current = place;
  useLayoutEffect(place);
  useEffect(() => {
    const watch = new ResizeObserver(() => again.current());
    for (const el of [host.current, bar.current]) if (el) watch.observe(el);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const d = desk.current;
      if (e.ctrlKey || e.metaKey) d.zoom = near(d.zoom - e.deltaY * 0.002);
      else {
        d.x -= e.shiftKey ? e.deltaY : e.deltaX;
        d.y = Math.min(0, d.y - (e.shiftKey ? 0 : e.deltaY));
      }
      again.current();
    };
    const el = host.current!;
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { watch.disconnect(); el.removeEventListener("wheel", wheel); };
  }, [desk]);

  /** The background moves the desk, and a title its area. */
  const held = useRef<{ x: number; y: number; left: number; top: number; area: HTMLElement | null; going: boolean } | null>(null);
  const down = (e: PointerEvent) => {
    const target = e.target as HTMLElement;
    if (e.button || target.closest("[data-card], input, .wk-finished, .wk-card")) return;
    const area = target.closest<HTMLElement>("[data-area]");
    if (area && !target.closest("[data-handle]")) return;
    held.current = { x: e.clientX, y: e.clientY, left: area ? area.offsetLeft : desk.current.x, top: area ? area.offsetTop : desk.current.y, area, going: false };
  };
  const move = (e: PointerEvent) => {
    const h = held.current;
    if (!h) return;
    const [dx, dy] = [e.clientX - h.x, e.clientY - h.y];
    if (!h.going) {
      if (Math.hypot(dx, dy) < 5) return;
      h.going = true;
      host.current?.setPointerCapture(e.pointerId);
      document.body.classList.add("wk-moving");
      // The others don't move by themselves when one is put somewhere else.
      if (h.area) for (const a of world.current!.querySelectorAll<HTMLElement>("[data-area]")) desk.current.own[a.dataset.area!] ??= { x: a.offsetLeft, y: a.offsetTop };
    }
    const { zoom } = desk.current;
    if (h.area) desk.current.own[h.area.dataset.area!] = { x: h.left + dx / zoom, y: Math.max(130, h.top + dy / zoom) };
    else Object.assign(desk.current, { x: h.left + dx, y: Math.min(0, h.top + dy) });
    place();
  };
  const moved = useRef(false);
  const up = () => {
    moved.current = held.current?.going ?? false;
    held.current = null;
    document.body.classList.remove("wk-moving");
  };
  const reset = () => { desk.current = asArranged(); place(); };
  const zoom = (by: number) => { desk.current.zoom = near(desk.current.zoom + by); place(); };

  const area = (id: string, drop: string, name: string, head: ReactNode, body: ReactNode, tone?: string) => (
    <section key={id} className="wk-area" data-area={id} data-zone={drop} aria-label={name} style={toneStyle(tone)}><header data-handle>{head}<GripVertical className="wk-handle size-4" aria-hidden /></header>{body}</section>
  );
  const epicArea = (id: string, title: string, tone?: string) => {
    const mine = w.all.filter((c) => epicOf(c) === id && c.state !== null);
    if (id === NO_EPIC && !mine.length) return null;
    const finished = mine.filter((c) => c.state === last);
    const shown = screen.finished.has(id);
    const seen = [...byProgress(board, mine.filter((c) => c.state !== last)), ...(shown ? finished : filtering ? finished.filter(w.passes) : [])];
    return area(id, `epic:${id}`, title,
      <>{id === NO_EPIC ? <><Folder className="wk-tone size-4" aria-hidden /><b className="wk-grow">{title}</b></> : <><Layers className="wk-tone size-4" aria-hidden /><button type="button" className="wk-grow ellipsis" title={title} onClick={() => { if (!moved.current) w.acts.open({ at: "epic", id }); }}>{title}</button></>}<Progress view={w.view} epic={id} /></>,
      <><div className="wk-two">{seen.map((c) => cardOf(w, c, "state", filtering && !w.passes(c)))}</div><Finished board={board} count={finished.length} shown={shown} name={id} onShow={showsFinished(w, id)} /><Add label="Agregar" into={title} name={id === w.view.epics[0]?.id ? "first" : undefined} onAdd={([typed]) => void w.acts.add(typed!, firstOf(board), id)} /></>, tone);
  };
  const stateArea = (id: string) => {
    const mine = w.all.filter((c) => c.state === id);
    const shown = id !== last || screen.finished.has(id);
    const seen = shown ? mine : filtering ? mine.filter(w.passes) : [];
    return area(id, `state:${id}`, stateName(board, id), <><Ring board={board} of={id} /><b className="wk-grow ellipsis">{stateName(board, id)}</b><span className="count">{mine.length}</span></>,
      <><div className="wk-two">{seen.map((c) => cardOf(w, c, "epic", filtering && !w.passes(c)))}</div>{id === last ? <Finished board={board} count={mine.length} shown={shown} name={id} onShow={showsFinished(w, id)} /> : <Add label="Agregar" into={stateName(board, id)} name={id === firstOf(board) ? "first" : undefined} onAdd={([typed]) => void w.acts.add(typed!, id)} />}</>);
  };
  const waiting = w.all.filter((c) => c.state === null);

  return (
    <>
      <div ref={host} className="wk-desk" data-touch onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        // Reaching with the keyboard a card that is out of sight moves the desk, and not what holds it.
        onScroll={(e) => { const el = e.currentTarget; if (!el.scrollTop && !el.scrollLeft) return; desk.current.x -= el.scrollLeft; desk.current.y -= el.scrollTop; el.scrollTo(0, 0); place(); }}>
        <div ref={world} className="wk-world">
          {w.proposals.length > 0 && <section className="wk-area proposed" data-area={PROPOSED} aria-label="Propuestas de agentes"><header data-handle><Bot className="wk-tone size-4" aria-hidden /><b className="wk-grow">Te proponen</b><span className="count brand">{w.proposals.length}</span><GripVertical className="wk-handle size-4" aria-hidden /></header><div className="wk-two">{proposalsOf(w)}</div></section>}
          {byEpic ? <>{w.view.epics.map((e) => epicArea(e.id, e.title, e.tone))}{epicArea(NO_EPIC, "Sin épica")}</> : board.states.map((s) => stateArea(s.id))}
        </div>
      </div>
      <div ref={bar} className="wk-over">
        <div className="wk-bar glass"><Filters w={w} /><span className="wk-grow" /><button type="button" className="btn small wk-short-btn" title="Nueva épica" aria-label="Nueva épica" onClick={() => w.set({ dialog: { ask: "epic" } })}><Plus className="size-4" /><span>Épica</span></button><StatesButton w={w} /></div>
        <Sprint w={w} />
      </div>
      {nothing && byEpic && !w.view.epics.length && (
        <div className="panel wk-first"><h2 className="title">La mesa está vacía</h2><p>Escribe qué quieres hacer y presiona Enter. Con el título basta.</p><Add label="Mi primera tarjeta" name="first" onAdd={([typed]) => void w.acts.add(typed!, firstOf(board), NO_EPIC)} /><small>Las épicas llegan después, si las necesitas: cada una es un área de la mesa.</small></div>
      )}
      {screen.pile && (
        <section className="panel wk-backlog wk-drawer" aria-label="Backlog" data-zone={`state:${BACKLOG}`} data-ordered="grid">
          <header><Ring board={board} of={BACKLOG} /><b>Backlog</b><small>En el orden en que quieres hacerlo</small><span className="wk-grow" /><button type="button" className="icon-btn" aria-label="Cerrar el backlog" onClick={() => { w.focus.current = "bar-backlog"; w.set({ pile: false }); }}><X className="size-4" /></button></header>
          <div className="wk-pile" data-scrolls><Waiting w={w} cards={waiting.filter(w.passes)} icon={ArrowUp} />{!waiting.some(w.passes) && <p className="wk-none">Nada por aquí.</p>}</div>
          <Add label="Agregar una tarjeta" into="Backlog" name="add" onAdd={([typed]) => void w.acts.add(typed!, BACKLOG)} />
        </section>
      )}
      <nav className="glass bar spec-dock wk-dock" aria-label={`Vista y ${byEpic ? "estados" : "épicas"}`}>
        <Views w={w} short /><i />
        <span>
          <button type="button" className="nav" data-focus="bar-backlog" data-zone={`state:${BACKLOG}`} aria-expanded={screen.pile} aria-pressed={screen.pile} onClick={() => w.set((s) => ({ pile: !s.pile }))}><Ring board={board} of={BACKLOG} />Backlog<span className="count">{waiting.length}</span></button>
          {byEpic ? statesOf(board).slice(1).map((id) => {
            const count = w.all.filter((c) => c.state === id).length;
            const limit = board.options.limits ? board.states.find((s) => s.id === id)?.limit : null;
            return <button type="button" key={id} className="nav" data-zone={`state:${id}`} aria-pressed={filter.state === id} title={`Ver solo ${stateName(board, id)}`} onClick={() => w.set({ filter: { ...filter, state: filter.state === id ? null : id }, pile: false })}><Ring board={board} of={id} /><span className="ellipsis">{stateName(board, id)}</span><span className={`count ${isOver(board, id, count) ? "warning" : ""}`}>{count}{limit != null && `/${limit}`}</span></button>;
          }) : [...w.view.epics, null].map((e) => {
            const id = e?.id ?? NO_EPIC;
            return <button type="button" key={id} className="nav" data-zone={`epic:${id}`} aria-pressed={filter.epic === id} title={`Ver solo ${e?.title ?? "las que no tienen épica"}`} style={toneStyle(e?.tone)} onClick={() => w.set({ filter: { ...filter, epic: filter.epic === id ? null : id }, pile: false })}><i className="wk-dot" /><span className="ellipsis">{e?.title ?? "Sin épica"}</span></button>;
          })}
        </span>
      </nav>
      <div className="glass bar wk-zoom"><button type="button" className="icon-btn" aria-label="Alejar" title="Alejar" onClick={() => zoom(-0.1)}><Minus className="size-4" /></button><button type="button" className="icon-btn" aria-label="Acomodar todo" title="Acomodar todo" onClick={reset}><Maximize className="size-4" /></button><button type="button" className="icon-btn" aria-label="Acercar" title="Acercar" onClick={() => zoom(0.1)}><Plus className="size-4" /></button></div>
      {(w.card || w.epic) && <BigSheet w={w} />}
    </>
  );
}
