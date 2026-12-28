// A card and its signs, the same in the three views.
import { Bookmark, Bot, Bug, Check, ChevronDown, ChevronsDown, ChevronsUp, ChevronUp, Equal, ListChecks, type LucideIcon, OctagonAlert, Plus, SquareCheck } from "lucide-react";
import { type ClipboardEvent, type CSSProperties, type FormEvent, memo, useState } from "react";
import { plural, toneStyle } from "@/lib/look";
import type { WorkBoard } from "@/types/WorkBoard";
import type { WorkCard } from "@/types/WorkCard";
import type { WorkEpic } from "@/types/WorkEpic";
import type { WorkKind } from "@/types/WorkKind";
import type { WorkPriority } from "@/types/WorkPriority";
import type { WorkView } from "@/types/WorkView";
import { ago, doneOf, farOf, KINDS, nameOf, pasted, PRIORITIES, progressOf, roleOf, stateName, stateOf } from "./work";

export const KIND_ICONS: Record<WorkKind, LucideIcon> = { story: Bookmark, task: SquareCheck, bug: Bug };
const PRIORITY_ICONS: Record<WorkPriority, LucideIcon> = { high: ChevronsUp, medium: Equal, low: ChevronsDown };

/** A circle that is filled as it goes: it works with any states. */
export function Ring({ board, of }: { board: WorkBoard; of: string }) {
  const far = farOf(board, of);
  if (far === null) return <svg className="wk-ring" viewBox="0 0 16 16" aria-hidden><circle cx="8" cy="8" r="6" strokeDasharray="2.2 2.5" /></svg>;
  if (far === 1) return <svg className="wk-ring" data-role="done" viewBox="0 0 16 16" aria-hidden><circle cx="8" cy="8" r="7" /><path d="m5 8.2 2.1 2.1L11 6.2" /></svg>;
  const a = far * 2 * Math.PI - Math.PI / 2;
  return (
    <svg className="wk-ring" data-role={roleOf(board, of) ?? undefined} viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="6" />
      {far > 0 && <path className="full" d={`M8 8V4.2A3.8 3.8 0 ${far > 0.5 ? 1 : 0} 1 ${(8 + 3.8 * Math.cos(a)).toFixed(2)} ${(8 + 3.8 * Math.sin(a)).toFixed(2)}Z`} />}
    </svg>
  );
}

export function Kind({ card, short }: { card: WorkCard; short?: boolean }) {
  const Icon = KIND_ICONS[card.text.kind];
  return <span className="wk-kind" data-kind={card.text.kind} title={KINDS[card.text.kind].name}><Icon aria-hidden />{short ? card.number : nameOf(card)}</span>;
}

export const EpicTag = ({ epic }: { epic: WorkEpic | undefined }) => epic && <span className="wk-epic" style={toneStyle(epic.tone)}><i /><span className="ellipsis">{epic.title}</span></span>;

export function Priority({ of }: { of: WorkPriority | null }) {
  if (!of) return null;
  const Icon = PRIORITY_ICONS[of];
  return <span className="wk-priority" data-of={of} role="img" aria-label={`Prioridad ${PRIORITIES[of].toLowerCase()}`} title={`Prioridad ${PRIORITIES[of].toLowerCase()}`}><Icon aria-hidden /></span>;
}

export const Points = ({ board, card }: { board: WorkBoard; card: WorkCard }) => board.options.points && card.text.points !== null ? <span className="wk-points" title={plural(card.text.points, "punto")}>{card.text.points}</span> : null;

/** The agent that left it to be reviewed, and since when. */
const LeftBy = ({ card }: { card: WorkCard }) => <span className="wk-left"><Bot aria-hidden />{card.by}{card.since !== null && `, ${ago(card.since)}`}</span>;

interface CardProps {
  card: WorkCard;
  board: WorkBoard;
  epic: WorkEpic | undefined;
  /** Its place doesn't say it, so it does. */
  says: "state" | "epic";
  open: boolean;
  fresh: boolean;
  /** It isn't what is being looked for. */
  far?: boolean;
}

/** It is dragged from anywhere, and clicking it opens it: the section takes care of both. */
export const Card = memo(function Card({ card, board, epic, says, open, fresh, far }: CardProps) {
  const t = card.text;
  const state = stateOf(card);
  return (
    <article className="wk-card" data-card={card.id} data-kind={t.kind} data-open={open || undefined} data-fresh={fresh || undefined} data-far={far || undefined}>
      <div className="wk-card-top"><Kind card={card} /><span className="wk-grow" /><Priority of={t.priority} /><Points board={board} card={card} /></div>
      <button type="button" className="wk-card-title" aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown" aria-expanded={open}>{t.title}</button>
      {t.blocked !== null && <span className="wk-stop"><OctagonAlert aria-hidden /><span>{t.blocked || "Bloqueada, sin razón escrita"}</span></span>}
      {state === board.reach && card.by !== null && <LeftBy card={card} />}
      {(says === "state" || epic || t.criteria.length > 0) && (
        <div className="wk-card-foot">
          {says === "state" ? <span className="wk-state"><Ring board={board} of={state} />{stateName(board, state)}</span> : <EpicTag epic={epic} />}
          <span className="wk-grow" />
          {t.criteria.length > 0 && <span className="wk-mini" title="Criterios cumplidos"><ListChecks aria-hidden />{t.criteria.filter((c) => c.done).length}/{t.criteria.length}</span>}
        </div>
      )}
    </article>
  );
});

/** What an agent wrote and nobody has accepted. */
export function Proposal({ card, epic, onAccept, onRemove }: { card: WorkCard; epic: WorkEpic | undefined; onAccept: () => void; onRemove: () => void }) {
  return (
    <article className="wk-card proposal selectable" data-kind={card.text.kind} aria-label={`Propuesta: ${card.text.title}`}>
      <div className="wk-card-top"><Kind card={card} /><span className="wk-grow" /><span className="wk-left"><Bot aria-hidden />{card.proposal?.by}</span></div>
      <b className="wk-card-title">{card.text.title}</b>
      {card.text.about && <p className="wk-said">{card.text.about}</p>}
      {card.proposal?.why && <p><b>Por qué:</b> {card.proposal.why}</p>}
      {card.text.criteria.length > 0 && <ul className="wk-said">{card.text.criteria.map((c, i) => <li key={i}>{c.text}</li>)}</ul>}
      {epic && <div className="wk-card-foot"><EpicTag epic={epic} /></div>}
      <div className="wk-acts"><button type="button" className="btn primary small" onClick={onAccept}><Check className="size-4" />Aceptar</button><button type="button" className="btn small" onClick={onRemove}>No</button></div>
    </article>
  );
}

/** Typing and Enter is all it takes. With `several`, each line that is pasted is one more. */
export function Add({ label, into, onAdd, name, several }: { label: string; into?: string; name?: string; several?: boolean; onAdd: (typed: string[]) => void }) {
  const [typed, setTyped] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!typed.trim()) return;
    onAdd([typed.trim()]);
    setTyped("");
  };
  const paste = (e: ClipboardEvent) => {
    const all = several ? pasted(e.clipboardData.getData("text")) : [];
    if (all.length < 2) return;
    e.preventDefault();
    onAdd(all);
  };
  return (
    <form className="wk-add" onSubmit={add}>
      <Plus aria-hidden />
      <input value={typed} onChange={(e) => setTyped(e.target.value)} onPaste={paste} placeholder={label} aria-label={into ? `${label} en ${into}` : label} data-focus={name} autoComplete="off" />
    </form>
  );
}

export function Progress({ view, epic }: { view: WorkView; epic: string }) {
  if (!view.board.options.progress) return null;
  const { done, total } = progressOf(view, epic);
  if (!total) return null;
  return <span className="wk-progress"><i style={{ "--p": `${Math.round((done / total) * 100)}%` } as CSSProperties} /><small>{done} de {total}</small></span>;
}

/** What is finished stays put away until it is asked for. */
export function Finished({ board, count, shown, onShow, name }: { board: WorkBoard; count: number; shown: boolean; name: string; onShow: () => void }) {
  if (!count) return null;
  const Icon = shown ? ChevronUp : ChevronDown;
  return <button type="button" className="wk-finished" data-focus={`f-${name}`} aria-expanded={shown} onClick={onShow}><Ring board={board} of={doneOf(board)} />{plural(count, "hecha")}<Icon aria-hidden /></button>;
}
