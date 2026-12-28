// The work of a project: what is missing, what is going on and what is done, in three views of the same cards.
import { FileWarning, Monitor, X } from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import { useRoom } from "@/lib/room";
import type { PreparedStep } from "@/types/PreparedStep";
import type { WorkCard } from "@/types/WorkCard";
import type { WorkLink } from "@/types/WorkLink";
import { Columns } from "./Columns";
import { Desk } from "./Desk";
import { EpicDialog, LinkDialog, PromptDialog, SprintDialog, StatesDialog } from "./dialogs";
import { type Drop, useDrag } from "./drag";
import type { Ready } from "./ready";
import { inOrder, isFolded, ROOMY, Rows } from "./Rows";
import type { Toast, Work } from "./useWork";
import { type Arrow, firstOf, isFiltering, nearest, NO_FILTER, pushed, sieve, spotIn, stateOf, statesOf, toEpic, toState } from "./work";

/** Coming in through the bar leaves the focus there. */
const BAR = "nav[aria-label='Secciones']";
const ARROWS: Record<string, Arrow> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

interface Props {
  work: Work;
  version: unknown;
  onGo: (link: WorkLink) => void;
  onNotebook: (made: PreparedStep) => void;
  onNotice: (text: string) => void;
}

export function WorkSection({ work, version, onGo, onNotebook, onNotice }: Props) {
  const core = useCore();
  const { width, shown } = useRoom();
  const { view, screen, set, acts, flush, focus } = work;
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);

  const { open, dialog, filter } = screen;
  const all = useMemo(() => view?.cards.filter((c) => c.proposal === null) ?? [], [view]);
  const card = open?.at === "card" ? (all.find((c) => c.id === open.id) ?? null) : null;
  const linking = dialog?.ask === "link" || (card?.text.links.length ?? 0) > 0;
  const { data: targets, error } = useLoaded(async () => (linking ? core.workTargets() : null), "targets", [core, linking, version]);
  useEffect(() => { if (error) onNotice(error); }, [error, onNotice]);

  const w: Ready | null = view && {
    ...work, view, board: view.board, epicOf: new Map(view.epics.map((e) => [e.id, e])), all, proposals: view.cards.filter((c) => c.proposal !== null),
    passes: sieve(filter, view.epics), filtering: isFiltering(filter), by: screen.by[screen.look], card, epic: open?.at === "epic" ? (view.epics.find((e) => e.id === open.id) ?? null) : null, width, targets, onGo,
  };
  const latest = useRef(w);
  latest.current = w;

  // In the list there is always one to read.
  const lone = w !== null && screen.look === "rows" && width >= ROOMY && open === null ? firstToRead(w) : null;
  useLayoutEffect(() => { if (lone) set({ open: { at: "card", id: lone } }); }, [lone, set]);

  // What was being written is saved when leaving.
  useEffect(() => {
    const now = () => void flush();
    addEventListener("blur", now);
    return () => { removeEventListener("blur", now); now(); };
  }, [flush]);

  useLayoutEffect(() => {
    const to = focus.current;
    if (to === null || !host.current) return;
    const el = host.current.querySelector<HTMLElement>(`[data-card="${CSS.escape(to)}"] .wk-card-title, [data-focus="${CSS.escape(to)}"]`);
    if (!el) return;
    focus.current = null;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  const drop = useCallback(({ card: id, zone, among }: Drop) => {
    const now = latest.current;
    const it = now?.all.find((c) => c.id === id);
    if (!now || !it) return;
    const [kind, ...rest] = zone.split(":");
    const to = rest.join(":");
    if (kind === "epic") {
      // The backlog isn't in the areas: dropping it in one is also beginning with it.
      const starts = it.state === null && now.screen.look !== "rows";
      const epic = toEpic(to);
      if (!starts && epic === (it.text.epic ?? "")) return;
      return void now.acts.move(id, { to: starts ? toState(firstOf(now.board)) : null, epic, spot: "usual" });
    }
    if (!among && to === stateOf(it)) return;
    void now.acts.move(id, { to: to === stateOf(it) ? null : toState(to), epic: null, spot: among ? spotIn(among.ids, among.before) : "usual" });
  }, []);
  const dragged = useDrag(host, layer, drop, w !== null);

  /** The keyboard does the same as the mouse. */
  const keys = (e: KeyboardEvent) => {
    const now = latest.current;
    const target = e.target instanceof HTMLElement ? e.target : document.body;
    if (!now || e.defaultPrevented || e.isComposing || now.screen.dialog || !(target === document.body || host.current?.contains(target) || target.closest(BAR))) return;
    const { screen: s } = now;
    const refocus = (id: string) => { now.focus.current = id; };
    if (e.key === "Escape") {
      if (s.big && s.look !== "desk") now.set({ big: false });
      else if (s.open && !(s.look === "rows" && now.width >= ROOMY)) {
        if (s.open.at === "card") refocus(s.open.id);
        now.acts.open(null);
      } else if (s.pile) { refocus("bar-backlog"); now.set({ pile: false }); }
      else if (now.filtering) { refocus("search"); now.set({ filter: NO_FILTER }); }
      else return;
      return e.preventDefault();
    }
    if (e.ctrlKey || e.metaKey || e.altKey || target.closest("input, textarea, select, [contenteditable]")) return;
    const reach = (name: string) => host.current?.querySelector<HTMLElement>(`[data-focus="${name}"]`);
    if (e.key === "/" || e.key.toLowerCase() === "n") {
      const el = e.key === "/" ? reach("search") : (reach("add") ?? reach("first"));
      if (!el) return;
      e.preventDefault();
      return el.focus();
    }
    const el = target.closest<HTMLElement>("[data-card]");
    const it = el && target.matches(".wk-card-title") ? now.all.find((c) => c.id === el.dataset.card) : undefined;
    if (!el || !it) return;
    if (s.look === "rows" && /^\d$/.test(e.key)) {
      const to = statesOf(now.board)[Number(e.key)];
      if (to === undefined || to === stateOf(it)) return;
      e.preventDefault();
      refocus(it.id);
      if (now.by === "state" && isFolded(now, to)) now.set((x) => { const folded = new Set(x.folded); if (!folded.delete(to)) folded.add(to); return { folded }; });
      return void now.acts.move(it.id, { to: toState(to), epic: null, spot: "usual" });
    }
    const arrow = ARROWS[e.key];
    if (!arrow) return;
    e.preventDefault();
    if (e.shiftKey) {
      const beside = now.all.filter((c) => stateOf(c) === stateOf(it) && (now.by === "state" || c.text.epic === it.text.epic) && now.passes(c));
      const move = pushed(now.view, it, arrow, beside, s.look === "columns" && now.by === "epic");
      if (!move) return;
      refocus(it.id);
      return void now.acts.move(it.id, move);
    }
    const id = nearest(el.getBoundingClientRect(), [...host.current!.querySelectorAll<HTMLElement>("[data-card]")].filter((x) => x !== el).map((x) => [x.dataset.card!, x.getBoundingClientRect()] as const), arrow);
    if (id === null) return;
    refocus(id);
    if (s.look === "rows" && now.width >= ROOMY) now.acts.open({ at: "card", id });
    else host.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"] .wk-card-title`)?.focus();
  };
  const press = useRef(keys);
  press.current = keys;
  useEffect(() => {
    if (!shown) return;
    const on = (e: KeyboardEvent) => press.current(e);
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [shown]);

  if (!w) return <div className="spec-section"><p className="test-wait" role="status">Buscando las tarjetas…</p></div>;
  const click = (e: MouseEvent) => {
    // The click that ends a drag opens nothing. One from the keyboard has no `detail`.
    const ended = dragged.current && e.detail > 0;
    dragged.current = false;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-card]");
    if (el && !ended) acts.open({ at: "card", id: el.dataset.card! });
  };
  const asked: WorkCard | null = dialog && "id" in dialog ? (all.find((c) => c.id === dialog.id) ?? null) : null;
  const close = () => set({ dialog: null });
  return (
    <div ref={host} className="spec-section wk" data-look={screen.look} onClick={click}>
      {screen.look === "columns" ? <Columns w={w} /> : screen.look === "desk" ? <Desk w={w} /> : <Rows w={w} />}
      <Trouble w={w} onNotice={onNotice} />
      <div ref={layer} className="wk-layer" aria-hidden />
      {work.toast && <Said key={work.toast.text} toast={work.toast} onUndo={() => void acts.undo()} onClose={() => work.setToast(null)} />}
      {dialog?.ask === "states" && <StatesDialog w={w} onClose={close} />}
      {dialog?.ask === "sprint" && <SprintDialog w={w} onClose={close} />}
      {dialog?.ask === "epic" && <EpicDialog w={w} onClose={close} />}
      {dialog?.ask === "prompt" && asked && <PromptDialog w={w} card={asked} onNotebook={onNotebook} onNotice={onNotice} onClose={close} />}
      {dialog?.ask === "link" && asked && <LinkDialog w={w} card={asked} kind={dialog.kind} onClose={close} />}
    </div>
  );
}

/** What waits to be reviewed, or the first one in sight. */
function firstToRead(w: Ready): string | null {
  const seen = w.all.filter(w.passes);
  return (inOrder(w).flatMap((id) => seen.filter((c) => stateOf(c) === id))[0] ?? null)?.id ?? null;
}

/** What was just done, and how to go back. */
function Said({ toast, onUndo, onClose }: { toast: Toast; onUndo: () => void; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(onClose, toast.undo ? 7000 : 4500);
    return () => clearTimeout(timer);
  }, [held, toast]);
  return (
    <div className="wk-said-now" role="status" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div className="glass"><span className="selectable">{toast.text}</span>{toast.undo && <button type="button" className="wk-link" onClick={onUndo}>Deshacer</button>}<button type="button" className="icon-btn" aria-label="Cerrar aviso" onClick={onClose}><X className="size-4" /></button></div>
    </div>
  );
}

/** A file that isn't understood is said, not hidden. */
function Trouble({ w, onNotice }: { w: Ready; onNotice: (text: string) => void }) {
  const { problems, travels } = w.view;
  if (!problems.length && travels) return null;
  return (
    <div className="wk-trouble">
      {problems.length > 0 && <button type="button" className="tag warning" onClick={() => onNotice(problems.map((p) => `${p.path}: ${p.why}`).join("\n"))}><FileWarning aria-hidden />{problems.length === 1 ? "Un archivo no se entiende" : `${problems.length} archivos no se entienden`}</button>}
      {!travels && <button type="button" className="tag" title="El proyecto no tiene .ai-orchestra/. Trabajo se muda ahí cuando la tenga." onClick={() => w.set({ dialog: { ask: "states" } })}><Monitor aria-hidden />Solo en esta computadora</button>}
    </div>
  );
}
