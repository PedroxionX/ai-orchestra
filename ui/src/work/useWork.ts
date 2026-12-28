// The cards of a project, what is being looked at and what can be done. Leaving the section and coming back finds everything as it was.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { messageOf, useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { useUnsaved } from "@/lib/unsaved";
import type { EpicText } from "@/types/EpicText";
import type { NewSprint } from "@/types/NewSprint";
import type { WorkBoard } from "@/types/WorkBoard";
import type { WorkLinkKind } from "@/types/WorkLinkKind";
import type { WorkMove } from "@/types/WorkMove";
import type { WorkText } from "@/types/WorkText";
import type { WorkView } from "@/types/WorkView";
import { BACKLOG, type By, doneOf, type Filter, isFiltering, type Look, moved, movedWords, nameOf, NO_EPIC, NO_FILTER, parsed, type Point, sieve, stateName, waiting } from "./work";
import { Writing } from "./writing";

/** What is open. `epics` is the list of all of them. */
export type Open = { at: "card" | "epic"; id: string } | { at: "epics" };
export type Dialog = { ask: "prompt"; id: string } | { ask: "link"; id: string; kind: WorkLinkKind } | { ask: "states" } | { ask: "sprint" } | { ask: "epic" };

export interface Screen {
  look: Look;
  /** Each view remembers its own. */
  by: Record<Look, By>;
  filter: Filter;
  open: Open | null;
  /** What is open takes the middle of the screen. */
  big: boolean;
  /** The backlog in the columns. `null`: it depends on the room there is. */
  aside: boolean | null;
  /** The backlog in the desk. */
  pile: boolean;
  /** The parts of the list that were opened or closed. What is finished starts closed. */
  folded: ReadonlySet<string>;
  /** The epics that show what is finished. */
  finished: ReadonlySet<string>;
  /** Where the list adds a card. */
  target: string;
  /** The last one that was made or moved. */
  fresh: string | null;
  dialog: Dialog | null;
}
const START: Screen = {
  look: "columns", by: { columns: "state", desk: "epic", rows: "state" }, filter: NO_FILTER, open: null, big: false, aside: null, pile: false,
  folded: new Set(), finished: new Set(), target: BACKLOG, fresh: null, dialog: null,
};

/** Where the desk was left. It moves too often to draw everything again. */
export interface DeskAt { x: number; y: number; zoom: number; own: Record<string, Point> }
export const asArranged = (): DeskAt => ({ x: 0, y: 0, zoom: 1, own: {} });

export interface Toast { text: string; undo: boolean }

export type Work = ReturnType<typeof useWork>;

const goalOf = ({ title, tone, goal }: EpicText): EpicText => ({ title, tone, goal });
const titled = (field: PropertyKey, value: unknown) => field !== "title" || String(value).trim() !== "";

export function useWork(version: unknown, on: boolean, onNotice: (text: string) => void) {
  const core = useCore();
  const [, again] = useReducer((n: number) => n + 1, 0);
  /** What is saved, with what was just moved. */
  const now = useRef<WorkView | null>(null);
  /** One change after another, in the order they were asked for. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const asked = useRef(0);
  const read = useCallback(async () => {
    if (!on) return (now.current = null);
    for (;;) {
      const at = asked.current;
      await queue.current;
      const view = await core.work();
      // Something else was moved meanwhile: this answer would put it back for a moment.
      if (at === asked.current) return (now.current = view);
    }
  }, [core, on]);
  const { value, setValue, reload } = useLatest<WorkView | null>(read, version, onNotice);
  const enqueue = useCallback(<R,>(action: () => Promise<R>): Promise<R> => {
    asked.current++;
    const next = queue.current.then(action);
    queue.current = next.catch(() => {});
    return next;
  }, []);

  const [writing] = useState(() => {
    const how = { read: reload, changed: again, failed: (e: unknown) => onNotice(messageOf(e)), ready: titled };
    return {
      cards: new Writing<WorkText>({ ...how, now: (id) => now.current?.cards.find((c) => c.id === id)?.text, save: (id, before, after) => enqueue(() => core.editCard(id, before, after)) }),
      epics: new Writing<EpicText>({ ...how, now: (id) => { const e = now.current?.epics.find((x) => x.id === id); return e && goalOf(e); }, save: (id, before, after) => enqueue(() => core.editEpic(id, before, after)) }),
    };
  });
  const { cards, epics } = writing;
  const view: WorkView | null = value && {
    ...value,
    cards: value.cards.map((c) => { const text = cards.shown(c.id, c.text); return text === c.text ? c : { ...c, text }; }),
    epics: value.epics.map((e) => ({ ...e, ...epics.shown(e.id, goalOf(e)) })),
  };
  const flush = useCallback(async () => { await Promise.all([cards.flush(), epics.flush()]); }, [cards, epics]);
  const [half] = cards.pendingIds();
  const [epic] = epics.pendingIds();
  const owner = half !== undefined ? view?.cards.find((c) => c.id === half) : undefined;
  useUnsaved(owner ? `Lo que escribes en ${nameOf(owner)}, en Trabajo` : half !== undefined || epic !== undefined ? "Lo que escribes en Trabajo" : null, "work");

  const [screen, setScreen] = useState(START);
  const set = useCallback((change: Partial<Screen> | ((s: Screen) => Partial<Screen>)) => setScreen((s) => ({ ...s, ...(typeof change === "function" ? change(s) : change) })), []);
  const [atFirst] = useState(asArranged);
  const desk = useRef(atFirst);
  /** What takes the focus the next time it is drawn. */
  const focus = useRef<string | null>(null);

  const [toast, setToast] = useState<Toast | null>(null);
  const say = useCallback((text: string, undo = true) => setToast({ text, undo }), []);

  /** `first` is how it will look, so nobody waits for the disk. */
  const change = useCallback(async <R,>(action: () => Promise<R>, { first, words }: { first?: (v: WorkView) => WorkView; words?: string | null } = {}): Promise<R | null> => {
    if (first && now.current) setValue((now.current = first(now.current)));
    // Undoing takes back the last thing, and that is this one: what was said before can't offer it any more.
    if (!first || !words) setToast(null);
    try {
      const doing = enqueue(action);
      if (words && first) say(words);
      const done = await doing;
      if (words && !first) say(words);
      return done;
    } catch (e) {
      setToast(null);
      onNotice(messageOf(e));
      return null;
    } finally {
      await reload();
    }
  }, [enqueue, onNotice, reload, say, setValue]);

  const latest = useRef({ view, screen });
  latest.current = { view, screen };
  const cardOf = (id: string) => latest.current.view?.cards.find((c) => c.id === id);

  const acts = useMemo(() => {
    const open = (next: Open | null) => {
      const { open: before } = latest.current.screen;
      if (before && "id" in before && (!next || !("id" in next) || next.id !== before.id)) void (before.at === "card" ? cards : epics).close(before.id);
      set({ open: next, pile: false, ...(next === null && { big: false }) });
    };
    return {
      open,
      async move(id: string, move: WorkMove) {
        const { view } = latest.current;
        const card = cardOf(id);
        if (!view || !card) return;
        set({ fresh: id });
        await change(() => core.moveCard(id, move), { first: (v) => moved(v, id, move), words: movedWords(view, card, move) });
      },
      /** `epic` is the one of the place where it was written. Without it, the one of the filter. */
      async add(typed: string, state: string, epic?: string) {
        const { filter } = latest.current.screen;
        const its = epic ?? filter.epic ?? NO_EPIC;
        const id = await change(() => core.addCard({ ...parsed(typed), state: state === BACKLOG ? null : state, epic: its === NO_EPIC ? null : its }));
        if (id === null) return;
        set((s) => ({ fresh: id, folded: new Set([...s.folded].filter((f) => f !== state && f !== its)) }));
        const card = now.current?.cards.find((c) => c.id === id);
        if (card && now.current && isFiltering(filter) && !sieve(filter, now.current.epics)(card)) say(`Se agregó ${nameOf(card)}, pero tu filtro no la muestra.`, false);
      },
      accept(id: string) {
        const card = cardOf(id);
        if (card) return change(() => core.acceptCard(id), { words: `${nameOf(card)} ya está en el backlog.` }).then(() => set({ fresh: id }));
      },
      async remove(id: string) {
        const card = cardOf(id);
        if (!card) return;
        const { open: now } = latest.current.screen;
        if (now && "id" in now && now.id === id) open(null);
        cards.drop(id);
        await change(() => core.removeCard(id), { first: (v) => ({ ...v, cards: v.cards.filter((c) => c.id !== id) }), words: card.proposal ? `Se descartó «${card.text.title}».` : `Se quitó ${nameOf(card)}. Lo que enlazaba no cambió.` });
      },
      async renumber(id: string) {
        await cards.flush(id);
        const next = await change(() => core.renumberCard(id));
        if (next === null) return;
        cards.drop(id);
        set({ open: { at: "card", id: next }, fresh: next });
        const card = now.current?.cards.find((c) => c.id === next);
        if (card) say(`Ahora es ${nameOf(card)}.`);
      },
      async addEpic(title: string) {
        const id = await change(() => core.addEpic(title));
        if (id !== null) open({ at: "epic", id });
      },
      async removeEpic(id: string) {
        const epic = latest.current.view?.epics.find((e) => e.id === id);
        if (!epic) return;
        open(null);
        epics.drop(id);
        set((s) => (s.filter.epic === id ? { filter: { ...s.filter, epic: null } } : {}));
        await change(() => core.removeEpic(id), { words: `Se quitó la épica «${epic.title}». Sus tarjetas siguen, sin épica.` });
      },
      /** `next` gets the board as it is when its turn comes. */
      board: (next: (b: WorkBoard) => WorkBoard, words?: string) => change(async () => {
        const from = now.current ?? await core.work();
        await core.saveWorkBoard(next(from.board), from.board_hash);
        now.current = await core.work();
      }, words ? { words } : {}),
      startSprint: (sprint: NewSprint) => change(() => core.startSprint(sprint)),
      endSprint: (backlog: boolean, name: string) => change(() => core.endSprint(backlog), { words: `Terminó ${name}.` }),
      async undo() {
        setToast(null);
        await flush();
        await change(() => core.undoWork());
        const { open: at } = latest.current.screen;
        if (at && "id" in at && !(at.at === "card" ? now.current?.cards : now.current?.epics)?.some((x) => x.id === at.id)) open(null);
      },
      /** With what was just written. */
      async prompt(id: string) {
        await cards.flush(id);
        return core.prepareCard(id);
      },
    };
  }, [core, cards, epics, change, flush, say, set]);

  // What is open may have been deleted outside the app.
  const lost = view !== null && screen.open !== null && "id" in screen.open && !(screen.open.at === "card" ? view.cards : view.epics).some((x) => "id" in screen.open! && x.id === screen.open.id);
  useEffect(() => { if (lost) set({ open: null, big: false }); }, [lost, set]);

  return { view, waiting: value ? waiting(value) : 0, screen, set, acts, cards, epics, flush, desk, focus, toast, setToast };
}

/** The name of what is finished, to say it in a button. */
export const doneName = (b: WorkBoard) => stateName(b, doneOf(b));
