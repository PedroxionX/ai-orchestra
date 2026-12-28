// One line for each card, in order, and at its side always the chosen one, complete.
import { ArrowLeft, Bot, ChevronDown, ChevronRight, Layers, OctagonAlert, Plus } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { toneStyle } from "@/lib/look";
import type { WorkCard } from "@/types/WorkCard";
import { EpicTag, Finished, Kind, Points, Priority, Progress, Ring } from "./cards";
import { proposalsOf, showsFinished } from "./Columns";
import { Filters, Sprint, StatesButton, Views } from "./Filters";
import type { Ready } from "./ready";
import { BigSheet, Corner, EpicList, Sheet } from "./Sheet";
import { ago, BACKLOG, BLOCKED, byProgress, doneOf, epicOf, isOver, nameOf, NO_EPIC, points, stateName, stateOf, statesOf, toState } from "./work";

/** With less room there is only one thing at a time: the list or the card. */
export const ROOMY = 1080;
/** What is finished starts closed. */
export const isFolded = (w: Ready, id: string) => w.screen.folded.has(id) !== (id === doneOf(w.board));
/** From what is closest to the end to what hasn't started. What is finished goes last. */
export const inOrder = (w: Ready) => { const last = doneOf(w.board); return [...statesOf(w.board).filter((id) => id !== BACKLOG && id !== last).reverse(), BACKLOG, last]; };

export function Rows({ w }: { w: Ready }) {
  const { board, screen, filtering } = w;
  const { filter } = screen;
  const roomy = w.width >= ROOMY;
  const last = doneOf(board);
  const alone = !roomy && screen.open !== null;
  const nothing = !w.all.length && !w.proposals.length;
  const left = (id: string) => w.all.filter((c) => epicOf(c) === id && c.state !== last).length;
  const toEpic = (id: string | null) => {
    const next = filter.epic === id ? null : id;
    w.set({ filter: { ...filter, epic: next } });
    w.acts.open(next && next !== NO_EPIC ? { at: "epic", id: next } : null);
  };
  const row = (c: WorkCard) => <Row key={c.id} w={w} card={c} />;
  const part = (id: string, name: string, drop: string, cards: readonly WorkCard[], more: { head: ReactNode; end?: ReactNode; tone?: string; ordered?: boolean }) => {
    const folded = isFolded(w, id) && !filtering;
    const Icon = folded ? ChevronRight : ChevronDown;
    return (
      <section key={id} className="wk-part" data-zone={drop} data-ordered={more.ordered ? "" : undefined} aria-label={name} style={toneStyle(more.tone)}>
        <h2><button type="button" aria-expanded={!folded} onClick={() => w.set((s) => { const next = new Set(s.folded); if (!next.delete(id)) next.add(id); return { folded: next }; })}><Icon className="size-4" aria-hidden />{more.head}</button>{more.end}</h2>
        {!folded && cards.map(row)}
      </section>
    );
  };
  const byState = () => inOrder(w).filter((id) => filter.state === null || filter.state === BLOCKED || filter.state === id).map((id) => {
    const all = w.all.filter((c) => stateOf(c) === id);
    const cards = all.filter(w.passes);
    const limit = board.options.limits ? board.states.find((s) => s.id === id)?.limit : null;
    return part(id, stateName(board, id), `state:${id}`, cards, {
      ordered: true, head: <>{stateName(board, id)}<small data-over-limit={isOver(board, id, all.length) || undefined}>{cards.length}{limit != null && ` de ${limit}`}{board.options.points && `, ${points(cards)} puntos`}</small></>,
      end: statesOf(board).indexOf(id) < 10 && <kbd title="Con una tarjeta elegida, esta tecla la trae aquí">{statesOf(board).indexOf(id)}</kbd>,
    });
  });
  const byEpic = () => [...w.view.epics, null].filter((e) => filter.epic === null || filter.epic === (e?.id ?? NO_EPIC)).map((e) => {
    const id = e?.id ?? NO_EPIC;
    const mine = w.all.filter((c) => epicOf(c) === id && w.passes(c));
    const finished = mine.filter((c) => c.state === last);
    const shown = screen.finished.has(id) || filtering;
    const folded = isFolded(w, id) && !filtering;
    const cards = [...byProgress(board, mine.filter((c) => c.state !== last)), ...(shown ? finished : [])];
    return (
      <div key={id}>
        {part(id, e?.title ?? "Sin épica", `epic:${id}`, cards, { tone: e?.tone, head: <><i className="wk-dot" />{e?.title ?? "Sin épica"}<small>{mine.length}</small></>, end: <Progress view={w.view} epic={id} /> })}
        {!folded && !filtering && <Finished board={board} count={finished.length} shown={shown} name={id} onShow={showsFinished(w, id)} />}
      </div>
    );
  });
  return (
    <>
      <div className="wk-page rows" data-alone={!roomy || undefined}>
        {roomy && (
          <aside className="wk-epics" aria-label="Épicas">
            <button type="button" className="all" aria-current={filter.epic === null || undefined} onClick={() => { if (filter.epic !== null) toEpic(null); }}>Todo<span className="count">{w.all.filter((c) => c.state !== last).length}</span></button>
            <h3>Épicas</h3>
            {w.view.epics.map((e) => <button type="button" key={e.id} data-zone={`epic:${e.id}`} aria-current={filter.epic === e.id || undefined} style={toneStyle(e.tone)} onClick={() => toEpic(e.id)}><i className="wk-dot" /><span className="wk-grow">{e.title}<Progress view={w.view} epic={e.id} /></span><small>{left(e.id)}</small></button>)}
            {left(NO_EPIC) > 0 && <button type="button" data-zone={`epic:${NO_EPIC}`} aria-current={filter.epic === NO_EPIC || undefined} onClick={() => toEpic(NO_EPIC)}><i className="wk-dot" /><span className="wk-grow">Sin épica</span><small>{left(NO_EPIC)}</small></button>}
            <button type="button" className="more" onClick={() => w.set({ dialog: { ask: "epic" } })}><Plus className="size-4" />Nueva épica</button>
            <span className="wk-grow" />
            <StatesButton w={w} className="more" />
          </aside>
        )}
        {!alone && (
          <section className="sheet wk-rows" aria-label="Tarjetas">
            <Sprint w={w} />
            <Write w={w} />
            <div className="wk-bar"><Filters w={w} epic={!roomy} />{!roomy && <><button type="button" className="icon-btn" aria-label="Épicas" title="Épicas" onClick={() => w.acts.open({ at: "epics" })}><Layers className="size-4" /></button><StatesButton w={w} className="icon-btn" bare /></>}</div>
            <div className="wk-scroll" data-scrolls>
              {w.proposals.length > 0 && !filtering && <section className="wk-part"><h2><span><Bot className="size-4" aria-hidden />Te proponen<small>{w.proposals.length}</small></span></h2><div className="wk-proposed">{proposalsOf(w)}</div></section>}
              {nothing ? <div className="wk-none first"><b>Todavía no hay tarjetas</b><p>Escribe la primera arriba. Con el título basta; lo demás se agrega después, si hace falta.</p></div> : w.by === "epic" ? byEpic() : byState()}
            </div>
          </section>
        )}
        {(roomy || alone) && (
          <article className="panel wk-reading" aria-label={w.card ? nameOf(w.card) : w.epic ? "Épica" : "Lo que elegiste"}>
            {(w.card || w.epic) && !screen.big && <Corner onSize={() => w.set({ big: true })} />}
            {alone && <button type="button" className="wk-link wk-back" onClick={() => w.acts.open(null)}><ArrowLeft className="size-4" />Lista</button>}
            {screen.open?.at === "epics" ? <div className="wk-scroll"><EpicList w={w} /></div> : !w.card && !w.epic ? <p className="wk-none">Aquí se lee la tarjeta que elijas.</p> : !screen.big && <Sheet w={w} place="reading" />}
          </article>
        )}
      </div>
      <nav className="glass bar spec-dock" aria-label="Vista"><Views w={w} /></nav>
      {screen.big && (w.card || w.epic) && <BigSheet w={w} onShrink={() => w.set({ big: false })} />}
    </>
  );
}

/** Where it goes is chosen once, and then it is only typing. */
function Write({ w }: { w: Ready }) {
  const [typed, setTyped] = useState("");
  const places = statesOf(w.board).filter((id) => id !== doneOf(w.board));
  const target = places.includes(w.screen.target) ? w.screen.target : BACKLOG;
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!typed.trim()) return;
    void w.acts.add(typed, target);
    setTyped("");
  };
  return (
    <form className="wk-write" onSubmit={add}><Plus className="size-4" aria-hidden />
      <input data-focus="add" value={typed} placeholder="Escribe qué quieres hacer y Enter" aria-label="Agregar una tarjeta" autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      <select className="wk-pick" aria-label="Dónde se agrega" value={target} onChange={(e) => w.set({ target: e.target.value })}>{places.map((id) => <option key={id} value={id}>{stateName(w.board, id)}</option>)}</select>
    </form>
  );
}

function Row({ w, card: c }: { w: Ready; card: WorkCard }) {
  const { board } = w;
  const states = statesOf(board);
  const next = states[states.indexOf(stateOf(c)) + 1];
  const t = c.text;
  const open = w.card?.id === c.id;
  return (
    <div className="wk-row" data-card={c.id} data-open={open || undefined} data-fresh={w.screen.fresh === c.id || undefined}>
      <button type="button" data-still className="wk-step" disabled={!next} title={next && `Pasar a ${stateName(board, next)}`} aria-label={next ? `Pasar ${nameOf(c)} a ${stateName(board, next)}` : "Terminada"} onClick={(e) => { e.stopPropagation(); if (next) void w.acts.move(c.id, { to: toState(next), epic: null, spot: "usual" }); }}><Ring board={board} of={stateOf(c)} /></button>
      <Kind card={c} short />
      <button type="button" className="wk-card-title ellipsis" aria-expanded={open} aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown" title={t.title}>{t.title}</button>
      {t.blocked !== null && <span className="wk-stop" title={`Bloqueada${t.blocked && `: ${t.blocked}`}`}><OctagonAlert aria-label="Bloqueada" /></span>}
      {c.state === board.reach && c.by && <span className="wk-left" title={`La dejó ${c.by}${c.since === null ? "" : `, ${ago(c.since)}`}`}><Bot aria-label={`La dejó ${c.by}`} /></span>}
      {w.screen.filter.epic === null && w.by === "state" && <EpicTag epic={w.epicOf.get(t.epic ?? "")} />}
      <Priority of={t.priority} /><Points board={board} card={c} />
    </div>
  );
}
