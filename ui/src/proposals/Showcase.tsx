// The library of mockups: the ones that agents deliver, by how far a person's review of each one is.
import { AppWindow, BookOpen, Check, EyeOff, Search, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { messageOf, useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { useShown } from "@/lib/room";
import { useUnsaved } from "@/lib/unsaved";
import { when } from "@/lib/when";
import { lit, wordsOf } from "@/lib/words";
import { Head, Row, Screen, Seg } from "@/phone/parts";
import type { Screen as At } from "@/phone/screens";
import type { Mockup } from "@/types/Mockup";
import type { MockupNote } from "@/types/MockupNote";
import type { MockupReview } from "@/types/MockupReview";
import type { MockupState } from "@/types/MockupState";
import { Frame, Opened, versionOf } from "./Frame";
import { Full, Side } from "./Review";
import { endingOf, foundBy, matches, projectsOf, SHELVES } from "./showcase";

/** Versions that open at once while the mouse goes over a card. */
const MOST = 6;

export interface Mockups {
  /** `null` while they are not known. */
  list: Mockup[] | null;
  waiting: number;
  address: string;
  /** Whether it was saved. If not, it already said why. */
  review: (m: Mockup, to: MockupReview) => Promise<boolean>;
  note: (m: Mockup, notes: MockupNote[]) => Promise<boolean>;
  reload: () => Promise<void>;
}

export function useMockups(version: unknown, on: boolean, onNotice: (text: string) => void): Mockups {
  const core = useCore();
  const read = useCallback(async () => (on ? { list: await core.mockups(), address: await core.mockupAddress() } : null), [core, on]);
  const { value, reload } = useLatest(read, version, onNotice);
  const save = useCallback(async (action: Promise<void>) => {
    try {
      await action;
      return true;
    } catch (e) {
      onNotice(messageOf(e));
      return false;
    } finally {
      await reload();
    }
  }, [reload, onNotice]);
  const review = useCallback((m: Mockup, to: MockupReview) => save(core.reviewMockup(m.id, to)), [core, save]);
  const note = useCallback((m: Mockup, notes: MockupNote[]) => save(core.noteMockup(m.id, m.versions.length, notes)), [core, save]);
  const list = (on && value?.list) || null;
  return { list, waiting: list?.filter((m) => m.state === "pending").length ?? 0, address: value?.address ?? "", review, note, reload };
}

/** What is being written about each one. It is only lost if the project closes, and the app asks first. */
function useDrafts(list: Mockup[] | null) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const some = list?.find((m) => drafts[m.id]?.trim());
  useUnsaved(some ? `Tu comentario al mockup «${some.title}»` : null, "mockups");
  return { of: (id: string) => drafts[id] ?? "", write: (id: string, text: string) => setDrafts((all) => ({ ...all, [id]: text })) };
}

/** It stays mounted once opened, so coming back finds it where it was. */
export function Showcase({ mockups, hidden: away, wanted, onNotice, onNotebook, onCover }: {
  mockups: Mockups;
  hidden: boolean;
  /** The file of the one to see. Another one each time it is asked for. */
  wanted?: { to: string } | null;
  onNotice: (text: string) => void;
  onNotebook: () => void;
  /** One mockup takes the whole window, or not anymore. */
  onCover: (covered: boolean) => void;
}) {
  const { list, address } = mockups;
  const onScreen = useShown();
  const hidden = away || !onScreen;
  const [query, setQuery] = useState("");
  const [shelf, setShelf] = useState<MockupState | "all">("all");
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<{ id: string; from: DOMRect | null } | null>(null);
  /** It stopped growing: what is behind doesn't need to go on. */
  const [settled, setSettled] = useState(false);
  const [said, setSaid] = useState<{ text: string; back?: () => void } | null>(null);
  const drafts = useDrafts(list);
  const wall = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const left = useRef(0);

  const all = list ?? [];
  const projects = projectsOf(all);
  const many = projects.length > 1;
  const project = many && projects.includes(picked) ? picked : "";
  const mine = all.filter((m) => !project || m.project === project);
  const visible = mine.filter((m) => (shelf === "all" || m.state === shelf) && matches(m, query));
  const shelves = SHELVES.map(([state, name]) => ({ state, name, all: all.filter((m) => m.state === state), visible: visible.filter((m) => m.state === state) }));
  const current = open && all.find((m) => m.id === open.id);
  const covered = !!current && !hidden;
  const seen = useRef<typeof wanted>(null);
  useEffect(() => {
    if (!wanted || !list || seen.current === wanted) return;
    seen.current = wanted;
    const it = list.find((m) => m.file === wanted.to);
    if (it) setOpen({ id: it.id, from: null });
  }, [wanted, list]);
  const resting = hidden || (covered && settled);

  useLayoutEffect(() => onCover(covered), [covered, onCover]);
  // Hidden for real, so the mockups in it stop. Some browsers forget where it was.
  useLayoutEffect(() => {
    if (!resting && wall.current) wall.current.scrollTop = left.current;
  }, [resting]);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 6000);
    return () => clearTimeout(timer);
  }, [said]);

  const up = () => {
    left.current = 0;
    if (wall.current) wall.current.scrollTop = 0;
  };
  const find = (text: string) => { setQuery(text); up(); };
  const clear = () => { find(""); field.current?.focus(); };
  const show = (id: string, from: DOMRect) => {
    setSettled(false);
    setSaid(null);
    // Now and not after: it grows to the room that it will have.
    onCover(true);
    setOpen({ id, from });
  };
  const back = useCallback(() => {
    const id = open?.id;
    setOpen(null);
    // Its card may be hidden until it is drawn again.
    requestAnimationFrame(() => wall.current?.querySelector<HTMLElement>(`[data-mockup="${CSS.escape(id ?? "")}"]`)?.focus({ preventScroll: true }));
  }, [open?.id]);
  const say = useCallback((text: string, undo?: () => void) => setSaid({ text, ...(undo && { back: () => { setSaid(null); undo(); } }) }), []);
  const review = async (m: Mockup, to: MockupReview, text: string) => {
    const done = await mockups.review(m, to);
    if (done) say(text, () => void mockups.review(m, { state: m.state, approved: m.approved, why: m.why }));
    return done;
  };

  return (
    <div className="mocks" hidden={hidden} data-open={covered || undefined}>
      {all.length > 0 && (
        <div className="mock-tools" inert={covered}>
          <div className="seg" role="group" aria-label="Qué mockups ver">
            {[["all", "Todos"] as const, ...SHELVES].map(([state, name]) => {
              const count = mine.filter((m) => m.state === state).length;
              // This mark is from an earlier version: nothing new gets it.
              if (state === "reviewed" && !count) return null;
              return <button type="button" key={state} aria-pressed={shelf === state} onClick={() => { setShelf(state); up(); }}>{name}{count > 0 && <small>{count}</small>}</button>;
            })}
          </div>
          <label className="field-box mock-find">
            <Search className="size-4 shrink-0" />
            <input ref={field} type="search" value={query} placeholder="Buscar por nombre o comentario" aria-label="Buscar un mockup" autoComplete="off" spellCheck={false} onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape" && query) clear(); }} />
            {query && <button type="button" className="icon-btn" aria-label="Borrar la búsqueda" onClick={clear}><X className="size-4" /></button>}
          </label>
          {many && (
            <div className="mock-projects" role="group" aria-label="Proyecto">
              {["", ...projects].map((name) => <button type="button" key={name} className="choice" aria-pressed={name === project} onClick={() => setPicked(name)}>{name || "Todos los proyectos"}</button>)}
            </div>
          )}
        </div>
      )}

      <div className="mock-ground" />
      <div className="mock-wall" ref={wall} hidden={resting} inert={covered} onScroll={(e) => { if (!resting) left.current = e.currentTarget.scrollTop; }}>
        {shelves.map((s) => s.all.length > 0 && (
          <section key={s.state} className={`mock-shelf ${s.state}`} hidden={!s.visible.length} aria-label={s.name}>
            <h2>{s.name}<small>{s.visible.length}</small></h2>
            {/* What isn't found is only hidden: it doesn't open again when it comes back. */}
            <ul>{s.all.map((m) => <Card key={m.id} mockup={m} address={address} query={query} many={many} hidden={!s.visible.includes(m)} onOpen={show} />)}</ul>
          </section>
        ))}
        {list && !all.length && (
          <section className="sheet mock-none">
            <h2>Todavía no hay mockups</h2>
            <p>Aquí llegan los que entreguen los agentes. Para pedirlos, pon en tu prompt una pieza marcada para este visor, como <code>mockups</code>.</p>
            <div><button type="button" className="btn" onClick={onNotebook}><BookOpen className="size-4" />Ir al Cuaderno</button></div>
          </section>
        )}
        {all.length > 0 && !visible.length && (
          <section className="mock-nothing" role="status">
            <p>{query.trim() ? `Ninguno coincide con «${query.trim()}».` : "Aquí no hay ninguno."}</p>
            {query.trim() && <button type="button" className="btn" onClick={clear}>Borrar la búsqueda</button>}
          </section>
        )}
      </div>

      {covered && (
        <Full key={current.id} mockup={current} address={address} about={[many && current.project, current.about].filter(Boolean).join(". ")} from={open.from} draft={drafts.of(current.id)} onDraft={(text) => drafts.write(current.id, text)}
          onReview={review} onNotes={mockups.note} onSay={say} onBack={back} onNotice={onNotice} onSettled={() => { setSettled(true); setOpen((o) => o && { ...o, from: null }); }} />
      )}
      {said && !hidden && <p className="mock-undo" role="status">{said.text}{said.back && <button type="button" onClick={said.back}>Deshacer</button>}</p>}
    </div>
  );
}

/** How far it is, in a few words. */
const far = (m: Mockup, many: boolean) => {
  const last = m.versions.length;
  const now = m.state === "waiting" ? `Esperando la versión ${last + 1}` : m.state === "discarded" ? (m.why ? `«${m.why}»` : `Versión ${last}, sin decir por qué no`)
    : m.state === "approved" ? `Aprobaste la versión ${m.approved}` : `Versión ${last}, ${when(m.created_at)}`;
  return many ? `${m.project}. ${now}` : now;
};

const Lit = ({ text, words }: { text: string; words: string[] }) => <>{lit(text, words).map(([part, on], n) => (on ? <mark key={n}>{part}</mark> : part))}</>;

function Card({ mockup: m, address, query, many, hidden, onOpen }: { mockup: Mockup; address: string; query: string; many: boolean; hidden: boolean; onOpen: (id: string, from: DOMRect) => void }) {
  const words = wordsOf(query);
  const why = foundBy(m, query);
  const face = useRef<HTMLDivElement>(null);
  const last = m.versions.length;
  /** The version under the mouse: going over the card walks through them. */
  const [over, setOver] = useState<number | null>(null);
  const at = over ?? last;
  const walk = (e: React.PointerEvent) => {
    if (last < 2 || e.pointerType === "touch" || !face.current) return;
    const r = face.current.getBoundingClientRect();
    setOver(Math.max(1, Math.min(last, Math.ceil(((e.clientX - r.left) / r.width) * last))));
  };
  // All of them at once while it is walked, so none has to open again.
  const shown = m.versions.filter((v) => v.number === last || (over !== null && v.page && (last <= MOST || Math.abs(v.number - at) <= 1)));
  return (
    <li className="mock-card" hidden={hidden} onPointerMove={walk} onPointerLeave={() => setOver(null)}>
      <div className={`mock-page mock-thumb${m.page || over ? "" : " blind"}`} ref={face}>
        {shown.map((v) => v.page && <div key={`${v.id}/${v.created_at}`} className="mock-layer" data-on={v.number === at || undefined}><Frame mockup={versionOf(m, v)} address={address} small /></div>)}
        {!m.versions[at - 1]?.page && (
          <>
            <EyeOff />
            <b>{m.problem === "missing" ? "Su archivo ya no está" : "No se puede ver aquí"}</b>
            <p>{m.problem === "missing" ? "Ábrelo y te digo qué hacer." : `Es un archivo ${endingOf(m.file)}. Ábrelo y te digo cómo verlo.`}</p>
          </>
        )}
      </div>
      <div className="mock-name">
        <b><Lit text={m.title} words={words} /></b>
        {(last > 1 || m.state === "waiting") && <span className="mock-dots" aria-hidden="true">{m.versions.slice(-12).map((v) => <i key={v.number} data-on={v.number === at || undefined} />)}{m.state === "waiting" && <i className="soon" />}</span>}
        <small>{far(m, many)}</small>
        {why && <p><Lit text={why} words={words} /></p>}
      </div>
      <button type="button" className="mock-open" data-mockup={m.id} aria-label={`Abrir ${m.title}`} title={far(m, many)} onClick={() => face.current && onOpen(m.id, face.current.getBoundingClientRect())} />
    </li>
  );
}

/** On a phone they go after the texts, in the same list. */
export function MockupRows({ mockups, onScreen }: { mockups: Mockups; onScreen: (next: At) => void }) {
  const all = mockups.list ?? [];
  const many = projectsOf(all).length > 1;
  return SHELVES.map(([state, name]) => {
    const some = all.filter((m) => m.state === state);
    return some.length > 0 && (
      <section key={state} className="mt-4">
        <h2 className="phone-label">Mockups: {name.toLowerCase()}</h2>
        {some.map((m) => <Row key={m.id} icon={m.page ? AppWindow : EyeOff} name={m.title} about={far(m, many)} onClick={() => onScreen({ at: "mockup", id: m.id })} />)}
      </section>
    );
  });
}

export function MockupScreen({ id, mockups, onNotice }: { id: string; mockups: Mockups; onNotice: (text: string) => void }) {
  const m = mockups.list?.find((x) => x.id === id);
  const [tab, setTab] = useState<"page" | "notes">("page");
  const drafts = useDrafts(mockups.list);
  const review = async (of: Mockup, to: MockupReview, text: string) => {
    const done = await mockups.review(of, to);
    if (done) onNotice(text);
    return done;
  };
  const last = m?.versions.length ?? 0;
  const notes = m?.versions[last - 1]?.notes.length ?? 0;
  return (
    <Screen label="Mockup">
      <Head title={m?.title ?? "Mockup"} sub={m && far(m, projectsOf(mockups.list ?? []).length > 1)} />
      {!m && mockups.list && <div className="phone-body"><p>Este mockup ya no está.</p></div>}
      {m && (
        <>
          <Seg label="Qué ver" at={tab} names={{ page: "Mockup", notes: notes ? `Comentarios ${notes}` : "Comentarios" }} onPick={setTab} />
          {/* It stays open behind, as it was left. */}
          <div className="mock-phone" hidden={tab !== "page"}><Opened key={`${m.id}/${m.created_at}`} mockup={m} address={mockups.address} onNotice={onNotice} /></div>
          {tab === "notes" && <Side mockup={m} draft={drafts.of(m.id)} onDraft={(text) => drafts.write(m.id, text)} at={last} onReview={review} onNotes={mockups.note} onSay={(text) => onNotice(text)} />}
          {tab === "page" && (m.state === "approved" ? <footer className="phone-foot"><button type="button" className="btn" onClick={() => void review(m, { state: "pending", approved: null, why: "" }, "Volvió a Por revisar.")}>Volver a revisar</button></footer>
            : m.state !== "discarded" && (
              <footer className="phone-foot">
                <button type="button" className="btn plain" onClick={() => void review(m, { state: "discarded", approved: null, why: "" }, "Pasó a Descartados.")}>Descartar</button>
                <button type="button" className="btn primary" onClick={() => void review(m, { state: "approved", approved: last, why: "" }, `Aprobaste la versión ${last}.`)}><Check className="size-4" />Aprobar la versión {last}</button>
              </footer>
            ))}
        </>
      )}
    </Screen>
  );
}
