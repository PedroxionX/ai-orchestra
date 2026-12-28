// Everything in sight: the backlog on the left, the board in the middle and what is open on the right.
import { ArrowLeft, ArrowRight, Folder, Layers, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { toneStyle } from "@/lib/look";
import type { WorkCard } from "@/types/WorkCard";
import { Add, Card, Finished, Progress, Proposal, Ring } from "./cards";
import { Filters, Sprint, StatesButton, Views } from "./Filters";
import type { Ready } from "./ready";
import { BigSheet, Corner, EpicList, Sheet } from "./Sheet";
import { BACKLOG, BLOCKED, byProgress, doneOf, epicOf, firstOf, isOver, nameOf, NO_EPIC, points, roleOf, stateName, stateOf, toState } from "./work";

export const cardOf = (w: Ready, c: WorkCard, says: "state" | "epic", far = false) => (
  <Card key={c.id} card={c} board={w.board} epic={w.epicOf.get(c.text.epic ?? "")} says={says} open={w.card?.id === c.id} fresh={w.screen.fresh === c.id} far={far} />
);
export const proposalsOf = (w: Ready) => w.proposals.map((c) => <Proposal key={c.id} card={c} epic={w.epicOf.get(c.text.epic ?? "")} onAccept={() => void w.acts.accept(c.id)} onRemove={() => void w.acts.remove(c.id)} />);
export const showsFinished = (w: Ready, id: string) => () => w.set((s) => { const next = new Set(s.finished); if (!next.delete(id)) next.add(id); return { finished: next }; });

/** With its button to begin with it. */
export function Waiting({ w, cards, icon: Icon }: { w: Ready; cards: readonly WorkCard[]; icon: typeof ArrowRight }) {
  const first = stateName(w.board, firstOf(w.board));
  return cards.map((c) => (
    <div key={c.id} className="wk-next">{cardOf(w, c, "epic")}
      <button type="button" title={`Pasar a ${first}`} aria-label={`Pasar ${nameOf(c)} a ${first}`} onClick={() => void w.acts.move(c.id, { to: toState(firstOf(w.board)), epic: null, spot: "usual" })}><Icon className="size-4" /></button>
    </div>
  ));
}

export function Columns({ w }: { w: Ready }) {
  const { board, screen, filtering } = w;
  const { open } = screen;
  const backlog = w.all.filter((c) => c.state === null && w.passes(c));
  const shows = screen.aside ?? (w.width >= 1180 && !open);
  const nothing = !w.all.length && !w.proposals.length;
  const big = screen.big && (w.card || w.epic);
  return (
    <>
      <div className="wk-page columns">
        <div className="wk-bar"><Filters w={w} /><span className="wk-grow" />
          <button type="button" className="btn small wk-short-btn" title="Épicas" aria-label="Épicas" aria-pressed={open !== null && open.at !== "card"} onClick={() => w.acts.open(open?.at === "epics" ? null : { at: "epics" })}><Layers className="size-4" /><span>Épicas</span></button>
          <StatesButton w={w} />
        </div>
        <Sprint w={w} />
        <div className="wk-body">
          {shows ? (
            <section className="panel wk-backlog" aria-label="Backlog" data-zone={`state:${BACKLOG}`} data-ordered>
              <header><Ring board={board} of={BACKLOG} /><b>Backlog</b><span className="count">{backlog.length}</span><span className="wk-grow" /><button type="button" className="icon-btn" data-focus="aside" aria-label="Guardar el backlog" title="Guardar el backlog" onClick={() => { w.focus.current = "aside"; w.set({ aside: false }); }}><PanelLeftClose className="size-4" /></button></header>
              <div className="wk-pile" data-scrolls>
                {proposalsOf(w)}<Waiting w={w} cards={backlog} icon={ArrowRight} />
                {!backlog.length && !filtering && !w.proposals.length && <p className="wk-none">Lo que todavía no empieza, en el orden en que quieres hacerlo.</p>}
              </div>
              <Add label="Agregar una tarjeta" into="Backlog" name="add" onAdd={([typed]) => void w.acts.add(typed!, BACKLOG)} />
            </section>
          ) : (
            <button type="button" className="panel wk-strip" data-focus="aside" data-zone={`state:${BACKLOG}`} aria-label={`Abrir el backlog: ${backlog.length}`} onClick={() => { w.focus.current = "aside"; w.set({ aside: true }); }}>
              <PanelLeftOpen className="size-4" /><span>Backlog</span><span className="count">{backlog.length}</span>{w.proposals.length > 0 && <span className="count brand" title="Propuestas de agentes">{w.proposals.length}</span>}
            </button>
          )}
          <div className="wk-board" data-scrolls-across>
            {w.by === "epic" ? <ByEpic w={w} /> : board.states.filter((s) => !filtering || screen.filter.state === null || screen.filter.state === BLOCKED || screen.filter.state === BACKLOG || screen.filter.state === s.id).map((s) => {
              const all = w.all.filter((c) => c.state === s.id);
              const cards = all.filter(w.passes);
              const over = isOver(board, s.id, all.length);
              return (
                <section key={s.id} className="wk-column" aria-label={s.name} data-zone={`state:${s.id}`} data-ordered>
                  <header><Ring board={board} of={s.id} /><b className="ellipsis" title={s.name}>{s.name}</b><span className={`count ${over ? "warning" : ""}`} title={over ? "Pasa de su límite" : undefined}>{cards.length}{board.options.limits && s.limit !== null && `/${s.limit}`}</span>{board.options.points && <small>{points(cards)} pts</small>}</header>
                  <div className="wk-pile" data-scrolls>
                    {cards.map((c) => cardOf(w, c, "epic"))}
                    {nothing && s.id === firstOf(board) && <p className="wk-none">Escribe abajo qué quieres hacer y presiona Enter. Con el título basta.</p>}
                  </div>
                  {roleOf(board, s.id) !== "done" && <Add label="Agregar" into={s.name} name={s.id === firstOf(board) ? "first" : undefined} onAdd={([typed]) => void w.acts.add(typed!, s.id)} />}
                </section>
              );
            })}
            <button type="button" className="wk-more" title={w.by === "epic" ? "Nueva épica" : "Agregar un estado"} aria-label={w.by === "epic" ? "Nueva épica" : "Agregar un estado"} onClick={() => w.set({ dialog: { ask: w.by === "epic" ? "epic" : "states" } })}><Plus className="size-4" /></button>
          </div>
          {open && !big && (
            <aside className="panel wk-side" aria-label={w.card ? nameOf(w.card) : "Épicas"}>
              <Corner onSize={open.at === "epics" ? undefined : () => w.set({ big: true })} onClose={() => w.acts.open(null)} />
              {open.at === "epics" ? <div className="wk-scroll"><EpicList w={w} /></div> : <>
                {open.at === "epic" && <button type="button" className="wk-link wk-back" onClick={() => w.acts.open({ at: "epics" })}><ArrowLeft className="size-4" />Épicas</button>}
                <Sheet w={w} place="side" />
              </>}
            </aside>
          )}
        </div>
      </div>
      <nav className="glass bar spec-dock" aria-label="Vista"><Views w={w} /></nav>
      {big && <BigSheet w={w} onShrink={() => w.set({ big: false })} />}
    </>
  );
}

/** The same columns, one for each epic: there the state is read in each card, and dropping it changes its epic. */
function ByEpic({ w }: { w: Ready }) {
  const { board, screen } = w;
  const last = doneOf(board);
  return [...w.view.epics, null].filter((e) => screen.filter.epic === null || screen.filter.epic === (e?.id ?? NO_EPIC)).map((e) => {
    const id = e?.id ?? NO_EPIC;
    const mine = w.all.filter((c) => epicOf(c) === id && c.state !== null && w.passes(c));
    const finished = mine.filter((c) => c.state === last);
    const shown = screen.finished.has(id) || screen.filter.state === last;
    return (
      <section key={id} className="wk-column" aria-label={e?.title ?? "Sin épica"} data-zone={`epic:${id}`} style={toneStyle(e?.tone)}>
        <header>{e ? <Layers className="wk-tone size-4" aria-hidden /> : <Folder className="wk-tone size-4" aria-hidden />}{e ? <button type="button" className="ellipsis" title={e.title} onClick={() => w.acts.open({ at: "epic", id })}>{e.title}</button> : <b>Sin épica</b>}<span className="count">{mine.length}</span></header>
        <Progress view={w.view} epic={id} />
        <div className="wk-pile" data-scrolls>
          {byProgress(board, mine.filter((c) => stateOf(c) !== last)).map((c) => cardOf(w, c, "state"))}
          {shown && finished.map((c) => cardOf(w, c, "state"))}
          <Finished board={board} count={finished.length} shown={shown} name={id} onShow={showsFinished(w, id)} />
        </div>
        <Add label="Agregar" into={e?.title ?? "Sin épica"} onAdd={([typed]) => void w.acts.add(typed!, firstOf(board), id)} />
      </section>
    );
  });
}
