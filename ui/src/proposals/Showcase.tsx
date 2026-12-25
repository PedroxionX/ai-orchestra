// The mockups that agents deliver, each one as it was made. The app only puts the frame: what is inside is
// somebody else's code, so it opens apart from everything. What keeps it apart is in `core/src/notebook/showcase.rs`.
import { AppWindow, ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, Copy, EyeOff, RotateCcw, Search, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { copy } from "@/lib/hooks";
import { messageOf, useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { plural } from "@/lib/look";
import { useShown } from "@/lib/room";
import { when } from "@/lib/when";
import { lit, wordsOf } from "@/lib/words";
import { Head, Row, Screen } from "@/phone/parts";
import { goBack, type Screen as At } from "@/phone/screens";
import type { Mockup } from "@/types/Mockup";
import type { MockupState } from "@/types/MockupState";
import type { TrayState } from "@/types/TrayState";
import { Proposals } from "./Proposals";
import { endingOf, foundBy, heard, lacks, matches, projectsOf, type Said } from "./showcase";

/** A page draws itself for a screen this wide, and its thumbnail is that, smaller. */
const WIDE = 1440;
/** After this, whoever waits deserves to know that something may be wrong. */
const LATE = 9000;

export interface Mockups {
  /** `null` while they are not known. */
  list: Mockup[] | null;
  waiting: number;
  address: string;
  move: (m: Mockup, to: MockupState) => Promise<void>;
  reload: () => Promise<void>;
}

export function useMockups(version: unknown, onNotice: (text: string) => void): Mockups {
  const core = useCore();
  const read = useCallback(async () => ({ list: await core.mockups(), address: await core.mockupAddress() }), [core]);
  const { value, setValue, reload } = useLatest(read, version, onNotice);
  const move = useCallback(async (m: Mockup, to: MockupState) => {
    setValue((v) => v && { ...v, list: v.list.flatMap((x) => (x.id !== m.id ? [x] : to === "removed" ? [] : [{ ...x, state: to }])) });
    try {
      await core.setMockupState(m.id, to);
    } catch (e) {
      onNotice(messageOf(e));
    }
    await reload();
  }, [core, setValue, reload, onNotice]);
  const list = value?.list ?? null;
  return { list, waiting: list?.filter((m) => m.state === "pending").length ?? 0, address: value?.address ?? "", move, reload };
}

/** Both kinds of proposals. The texts stay mounted, so what was being corrected is not lost. */
export function ProposalsSection({ tray, mockups, home, hidden, reload, onNotice, onNotebook, onCover }: {
  tray: TrayState | null;
  mockups: Mockups;
  home: string;
  hidden: boolean;
  reload: () => Promise<void>;
  onNotice: (text: string) => void;
  onNotebook: () => void;
  /** One mockup takes the whole window, or not anymore. */
  onCover: (covered: boolean) => void;
}) {
  const texts = tray?.proposals.length ?? 0;
  const [kind, setKind] = useState<"texts" | "mockups">(() => (!texts && mockups.waiting ? "mockups" : "texts"));
  const names = [["texts", "Textos", texts], ["mockups", "Mockups", mockups.waiting]] as const;
  return (
    <>
      <Proposals tray={tray} home={home} hidden={hidden || kind !== "texts"} reload={reload} onNotice={onNotice} />
      <Showcase mockups={mockups} hidden={hidden} shown={kind === "mockups"} onNotice={onNotice} onNotebook={onNotebook} onCover={onCover}>
        <div className="seg" role="group" aria-label="Propuestas">
          {names.map(([id, name, n]) => <button type="button" key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>{name}{n > 0 && <span className="count brand">{n}</span>}</button>)}
        </div>
      </Showcase>
    </>
  );
}

function Showcase({ mockups, hidden: away, shown, children, onNotice, onNotebook, onCover }: {
  mockups: Mockups;
  hidden: boolean;
  shown: boolean;
  children: ReactNode;
  onNotice: (text: string) => void;
  onNotebook: () => void;
  onCover: (covered: boolean) => void;
}) {
  const { list, address, move } = mockups;
  const onScreen = useShown();
  const hidden = away || !onScreen;
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  /** The arrows go through what was in sight when it was opened, although one changes shelf meanwhile. */
  const [open, setOpen] = useState<{ id: string; order: string[]; from: DOMRect | null } | null>(null);
  /** It stopped growing: what is behind doesn't need to go on. */
  const [settled, setSettled] = useState(false);
  const [undo, setUndo] = useState<{ text: string; back: () => void } | null>(null);
  const wall = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const left = useRef(0);

  const all = list ?? [];
  const projects = projectsOf(all);
  const many = projects.length > 1;
  const project = many && projects.includes(picked) ? picked : "";
  const found = all.filter((m) => matches(m, query));
  const visible = found.filter((m) => !project || m.project === project);
  const shelves = (["pending", "reviewed"] as const).map((state) => ({ state, all: all.filter((m) => m.state === state), visible: visible.filter((m) => m.state === state) }));
  const current = open && all.find((m) => m.id === open.id);
  const covered = !!current && !hidden && shown;
  const resting = hidden || !shown || (covered && settled);

  useLayoutEffect(() => onCover(covered), [covered, onCover]);
  // Hidden for real, so the mockups in it stop. Some browsers forget where it was.
  useLayoutEffect(() => {
    if (!resting && wall.current) wall.current.scrollTop = left.current;
  }, [resting]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);

  const find = (text: string) => {
    setQuery(text);
    left.current = 0;
    if (wall.current) wall.current.scrollTop = 0;
  };
  const clear = () => {
    find("");
    field.current?.focus();
  };
  const show = (id: string, from: DOMRect) => {
    setSettled(false);
    // Now and not after: it grows to the room that it will have.
    onCover(true);
    setOpen({ id, from, order: shelves.flatMap((s) => s.visible.map((m) => m.id)) });
  };
  const back = useCallback(() => {
    const id = open?.id;
    setOpen(null);
    // Its card may be hidden until it is drawn again.
    requestAnimationFrame(() => wall.current?.querySelector<HTMLElement>(`[data-mockup="${CSS.escape(id ?? "")}"]`)?.focus({ preventScroll: true }));
  }, [open?.id]);
  const change = (m: Mockup, to: MockupState) => {
    const text = { pending: "Volvió a Por revisar.", reviewed: "Pasó a Revisados.", removed: "Ya no sale aquí. Sus archivos siguen en el proyecto." }[to];
    if (to === "removed") back();
    setUndo({ text, back: () => { setUndo(null); void move(m, m.state); } });
    void move(m, to);
  };

  const order = open?.order.filter((id) => id === open.id || all.some((m) => m.id === id)) ?? [];
  const at = open ? order.indexOf(open.id) : -1;
  const go = (by: number) => open && setOpen({ ...open, from: null, id: order[(at + by + order.length) % order.length]! });

  return (
    <div className="mocks" hidden={hidden}>
      <div className="mock-tools" inert={covered}>
        {children}
        {shown && all.length > 0 && (
          <>
            <label className="field-box mock-find">
              <Search className="size-4 shrink-0" />
              <input ref={field} type="search" value={query} placeholder="Buscar un mockup" aria-label="Buscar un mockup" autoComplete="off" spellCheck={false} onChange={(e) => find(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape" && query) clear(); }} />
              {query && <button type="button" className="icon-btn" aria-label="Borrar la búsqueda" onClick={clear}><X className="size-4" /></button>}
            </label>
            {many && (
              <div className="mock-projects" role="group" aria-label="Proyecto">
                {["", ...projects].map((name) => <button type="button" key={name} className="choice" aria-pressed={name === project} onClick={() => setPicked(name)}>{name || "Todos"}<small>{found.filter((m) => !name || m.project === name).length}</small></button>)}
              </div>
            )}
          </>
        )}
      </div>

      <div className="mock-ground" hidden={!shown} />
      <div className="mock-wall" ref={wall} hidden={resting} inert={covered} onScroll={(e) => { if (!resting) left.current = e.currentTarget.scrollTop; }}>
        {shelves.map((shelf) => shelf.all.length > 0 && (
          <section key={shelf.state} className={`mock-shelf ${shelf.state}`} hidden={!shelf.visible.length} aria-label={shelf.state === "pending" ? "Por revisar" : "Revisados"}>
            <h2>{shelf.state === "pending" ? "Por revisar" : "Revisados"}<small>{shelf.visible.length}</small></h2>
            {/* What isn't found is only hidden: it doesn't open again when it comes back. */}
            <ul>{shelf.all.map((m) => <Card key={m.id} mockup={m} address={address} query={query} many={many} hidden={!shelf.visible.includes(m)} onOpen={show} />)}</ul>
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
          <section className="sheet mock-none" role="status">
            <h2>Ningún mockup coincide con «{query.trim()}»</h2>
            <p>{found.length ? `En ${project} no hay, pero en otros proyectos sí: ${found.length}.` : "Busqué en el nombre, de qué trata, sus opciones y el archivo."}</p>
            <div>{found.length > 0 && <button type="button" className="btn" onClick={() => setPicked("")}>Ver en todos</button>}<button type="button" className="btn" onClick={clear}>Borrar la búsqueda</button></div>
          </section>
        )}
      </div>

      {covered && (
        <Full mockup={current} address={address} many={many} from={open.from} at={at} of={order.length} onGo={go} onBack={back} onChange={change} onNotice={onNotice} onSettled={() => { setSettled(true); setOpen((o) => o && { ...o, from: null }); }} />
      )}
      {undo && shown && <p className="mock-undo" role="status">{undo.text}<button type="button" onClick={undo.back}>Deshacer</button></p>}
    </div>
  );
}

const about = (m: Mockup, many: boolean) => [many && m.project, m.options.length > 0 && plural(m.options.length, "opción", "opciones"), when(m.created_at)].filter(Boolean).join(", ");

const Lit = ({ text, words }: { text: string; words: string[] }) => <>{lit(text, words).map(([part, on], n) => (on ? <mark key={n}>{part}</mark> : part))}</>;

function Card({ mockup: m, address, query, many, hidden, onOpen }: { mockup: Mockup; address: string; query: string; many: boolean; hidden: boolean; onOpen: (id: string, from: DOMRect) => void }) {
  const words = wordsOf(query);
  const why = foundBy(m, query);
  const face = useRef<HTMLDivElement>(null);
  return (
    <li className="mock-card" hidden={hidden}>
      <div className={`mock-page mock-thumb${m.page ? "" : " blind"}`} ref={face}>
        {m.page ? <Frame key={m.created_at} mockup={m} address={address} small /> : (
          <>
            <EyeOff />
            <b>{m.problem === "missing" ? "Su archivo ya no está" : "No se puede ver aquí"}</b>
            <p>{m.problem === "missing" ? "Ábrelo y te digo qué hacer." : `Es un archivo ${endingOf(m.file)}. Ábrelo y te digo cómo verlo.`}</p>
          </>
        )}
      </div>
      <div className="mock-name">
        <b><Lit text={m.title} words={words} /></b>
        <small>{about(m, many)}</small>
        {(why ?? m.about) && <p className={why ? "hit" : undefined}><Lit text={why ?? m.about} words={why ? words : []} /></p>}
      </div>
      <button type="button" className="mock-open" data-mockup={m.id} aria-label={`Abrir ${m.title}`} onClick={() => face.current && onOpen(m.id, face.current.getBoundingClientRect())} />
    </li>
  );
}

/** What the agent did, as it did it. What is behind it always says something, so it is never an empty box. */
function Frame({ mockup: m, address, small, onSaid }: { mockup: Mockup; address: string; small?: boolean; onSaid?: (said: Said) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"opening" | "ready" | "empty" | "gone">("opening");
  const latest = useRef(onSaid);
  latest.current = onSaid;
  /** Every page of a mockup answers. One that loads and doesn't is not one of them, or it is too busy. */
  const waiting = useRef<{ gone: boolean; timer?: ReturnType<typeof setTimeout> }>({ gone: false });
  const loaded = () => {
    clearTimeout(waiting.current.timer);
    waiting.current.timer = setTimeout(() => {
      waiting.current.gone = true;
      setState("gone");
      latest.current?.({ mockup: "gone" });
    }, 1500);
    frame.current?.contentWindow?.postMessage({ mockup: "there?" }, "*");
  };
  useEffect(() => () => clearTimeout(waiting.current.timer), []);
  useLayoutEffect(() => {
    const hear = (e: MessageEvent) => {
      // Only what comes from this one, and only what is known: anybody can write there.
      let said = e.source === frame.current?.contentWindow ? heard(e.data) : null;
      if (said?.mockup === "here") {
        clearTimeout(waiting.current.timer);
        said = waiting.current.gone ? { mockup: "ready" } : null;
        waiting.current.gone = false;
      }
      if (!said) return;
      if (said.mockup === "ready" || said.mockup === "empty") setState(said.mockup);
      latest.current?.(said);
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, []);
  useLayoutEffect(() => {
    if (!small || !box.current) return;
    const seen = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width;
      if (width) frame.current?.style.setProperty("transform", `scale(${width / WIDE})`);
    });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [small]);
  return (
    <div className="mock-frame" ref={box} data-state={state}>
      {state !== "ready" && <span>{{ opening: "Abriendo…", empty: "Se abrió, pero está en blanco", gone: "No se pudo abrir" }[state]}</span>}
      {/* Never `allow-same-origin`: without it, it is nobody, and nothing here is its own. */}
      <iframe ref={frame} src={`${address}${m.id}/${m.page}`} title={m.title} onLoad={loaded} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" {...(small ? { loading: "lazy" as const, scrolling: "no", inert: true, tabIndex: -1, "aria-hidden": true } : {})} />
    </div>
  );
}

/** One that takes all the room: only a strip of the app is left. */
function Full({ mockup: m, address, many, from, at, of, onGo, onBack, onChange, onNotice, onSettled }: {
  mockup: Mockup;
  address: string;
  many: boolean;
  /** Where its thumbnail was: it grows from there. */
  from: DOMRect | null;
  at: number;
  of: number;
  onGo: (by: number) => void;
  onBack: () => void;
  onChange: (m: Mockup, to: MockupState) => void;
  onNotice: (text: string) => void;
  onSettled: () => void;
}) {
  const full = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const settled = useRef(onSettled);
  useLayoutEffect(() => {
    start.current?.focus({ preventScroll: true });
    const el = full.current;
    if (!el || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return settled.current();
    const to = el.getBoundingClientRect();
    const grow = el.animate(
      [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`, borderRadius: "24px" }, { transform: "none", borderRadius: "0" }],
      { duration: 280, easing: "cubic-bezier(.16, 1, .3, 1)" },
    );
    grow.onfinish = () => settled.current();
    return () => grow.cancel();
    // Only when it opens: going to the next one doesn't grow again.
  }, []);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog]")) onBack(); };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [onBack]);
  return (
    <div className="mock-full" ref={full} role="region" aria-label={m.title}>
      <header>
        <button type="button" className="btn plain" ref={start} onClick={onBack}><ArrowLeft className="size-4" />Mockups</button>
        <div><b className="ellipsis">{m.title}</b><small className="ellipsis">{about(m, many)}</small></div>
        <div>
          <Decide mockup={m} onChange={onChange} />
          {of > 1 && (
            <>
              <button type="button" className="icon-btn" aria-label="Mockup anterior" onClick={() => onGo(-1)}><ChevronLeft className="size-4" /></button>
              <small>{at + 1} de {of}</small>
              <button type="button" className="icon-btn" aria-label="Mockup siguiente" onClick={() => onGo(1)}><ChevronRight className="size-4" /></button>
            </>
          )}
        </div>
      </header>
      <Opened key={`${m.id}/${m.created_at}`} mockup={m} address={address} onEscape={onBack} onNotice={onNotice} />
    </div>
  );
}

const Decide = ({ mockup: m, onChange }: { mockup: Mockup; onChange: (m: Mockup, to: MockupState) => void }) => (m.state === "pending"
  ? <button type="button" className="btn primary" onClick={() => onChange(m, "reviewed")}><Check className="size-4" />Ya lo revisé</button>
  : <><button type="button" className="btn plain" onClick={() => onChange(m, "removed")}>Quitar</button><button type="button" className="btn" onClick={() => onChange(m, "pending")}>Volver a revisar</button></>);

interface OpenedProps {
  mockup: Mockup;
  address: string;
  onEscape?: () => void;
  onNotice: (text: string) => void;
}

function Opened(props: OpenedProps) {
  const [times, setTimes] = useState(0);
  return <Attempt key={times} {...props} onAgain={() => setTimes(times + 1)} />;
}

/** The mockup, what it lacks or, if there is nothing to see, what to do about it. */
function Attempt({ mockup: m, address, onEscape, onNotice, onAgain }: OpenedProps & { onAgain: () => void }) {
  const [said, setSaid] = useState<Said[]>([]);
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LATE);
    return () => clearTimeout(timer);
  }, []);
  const state = said.findLast((s) => s.mockup === "ready" || s.mockup === "empty" || s.mockup === "gone");
  const trouble = !m.page ? (m.problem ?? "unknown_kind")
    : state?.mockup === "empty" ? "empty"
    : state?.mockup === "gone" ? (said.some((s) => s.mockup === "ready") ? "left" : "late")
    : late && !state ? "late" : null;
  const note = m.page ? lacks(said, address) : null;
  return (
    <>
      {note && <p className="mock-lacks" role="status"><TriangleAlert className="size-4 shrink-0" />{note}</p>}
      <div className="mock-page">
        {m.page && <Frame mockup={m} address={address} onSaid={(s) => {
          if (s.mockup === "escape") onEscape?.();
          // One that never stops asking doesn't fill the memory.
          else setSaid((all) => (all.length < 100 || s.mockup !== "missing" ? [...all.slice(-100), s] : all));
        }} />}
        {trouble && <Cannot mockup={m} trouble={trouble} why={state?.mockup === "empty" ? state.why : ""} onNotice={onNotice} onAgain={onAgain} />}
      </div>
    </>
  );
}

function Cannot({ mockup: m, trouble, why, onNotice, onAgain }: { mockup: Mockup; trouble: "unknown_kind" | "missing" | "empty" | "late" | "left"; why: string; onNotice: (text: string) => void; onAgain: () => void }) {
  const file = <code>{m.file}</code>;
  const says: Record<typeof trouble, [string, ReactNode, string]> = {
    unknown_kind: ["Este mockup no se puede ver aquí", <>El agente entregó {file}, un tipo de archivo que AI Orchestra todavía no sabe mostrar.</>,
      `El mockup «${m.title}» no se puede ver en AI Orchestra. Entrégalo también como una página index.html: una versión que se pueda usar o, si no se puede, capturas.`],
    missing: ["El archivo de este mockup ya no está", <>El agente entregó {file}, pero alguien lo movió o lo borró.</>, `El mockup «${m.title}» ya no tiene su archivo, \`${m.file}\`. Vuelve a entregarlo con \`ai-orchestra mockup\`.`],
    empty: ["Este mockup se abrió, pero está en blanco", why ? <>Su código falló: <code>{why}</code></> : <>Abrí {file} y no dibujó nada.</>,
      `El mockup «${m.title}» se queda en blanco en AI Orchestra${why ? `, con este error: ${why}` : ""}. Ahí se abre aislado: sin internet y solo con los archivos de su entrega. Corrígelo y vuelve a entregarlo con \`ai-orchestra mockup\`.`],
    late: ["Este mockup no termina de abrir", <>Sigo esperando a {file}. Si abre, lo verás aquí.</>,
      `El mockup «${m.title}» no termina de abrir en AI Orchestra. Revisa que su página cargue sola, sin internet, y vuelve a entregarlo con \`ai-orchestra mockup\`.`],
    left: ["Este mockup se fue a otra página", <>Aquí solo se abre lo que entregó el agente.</>,
      `El mockup «${m.title}» intenta ir a otra página, y en AI Orchestra no puede. Haz que todo pase en la misma página o en las de su carpeta, y vuelve a entregarlo con \`ai-orchestra mockup\`.`],
  };
  const [title, text, message] = says[trouble];
  return (
    <div className="mock-cannot">
      <div>
        <div role="status"><h2><EyeOff />{title}</h2><p>{text}</p>{(trouble === "left" || trouble === "late") && <button type="button" className="btn mt-3" onClick={onAgain}><RotateCcw className="size-4" />Abrirlo otra vez</button>}</div>
        {trouble !== "missing" && (
          <div className="way">
            <h3>Ábrelo por fuera</h3>
            {m.run ? (
              <><p>El agente dice que se abre con esta orden, desde la carpeta de {m.project}. AI Orchestra no la ejecuta.</p><CopyBox text={m.run} code onNotice={onNotice} /></>
            ) : <><p>El agente no dijo cómo. Su archivo está en la carpeta de {m.project}.</p><CopyBox text={m.file} code onNotice={onNotice} /></>}
          </div>
        )}
        <div className="way">
          <h3>{trouble === "unknown_kind" ? "O pide una versión que se vea aquí" : trouble === "missing" ? "Pide que lo entregue otra vez" : "O pide que lo corrija"}</h3>
          <p>Este recado es para el agente.</p>
          <CopyBox text={message} onNotice={onNotice} />
        </div>
      </div>
    </div>
  );
}

function CopyBox({ text, code, onNotice }: { text: string; code?: boolean; onNotice: (text: string) => void }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <div className="mock-copy">
      {code ? <code className="selectable">{text}</code> : <span className="selectable">{text}</span>}
      <button type="button" className="btn" onClick={() => void copy(text).then((ok) => (ok ? setDone(true) : onNotice("No se pudo copiar. Selecciona el texto y cópialo.")))}>{done ? <Check className="size-4" /> : <Copy className="size-4" />}{done ? "Copiado" : "Copiar"}</button>
    </div>
  );
}

/** On a phone they go after the texts, in the same list. */
export function MockupRows({ mockups, onScreen }: { mockups: Mockups; onScreen: (next: At) => void }) {
  const all = mockups.list ?? [];
  const many = projectsOf(all).length > 1;
  return (["pending", "reviewed"] as const).map((state) => {
    const some = all.filter((m) => m.state === state);
    return some.length > 0 && (
      <section key={state} className="mt-4">
        <h2 className="phone-label">{state === "pending" ? "Mockups por revisar" : "Mockups revisados"}</h2>
        {some.map((m) => <Row key={m.id} icon={m.page ? AppWindow : EyeOff} name={m.title} about={about(m, many)} onClick={() => onScreen({ at: "mockup", id: m.id })} />)}
      </section>
    );
  });
}

export function MockupScreen({ id, mockups, onNotice }: { id: string; mockups: Mockups; onNotice: (text: string) => void }) {
  const m = mockups.list?.find((x) => x.id === id);
  return (
    <Screen label="Mockup">
      <Head title={m?.title ?? "Mockup"} sub={m && about(m, projectsOf(mockups.list ?? []).length > 1)} />
      {!m && mockups.list && <div className="phone-body"><p>Este mockup ya no está.</p></div>}
      {m && (
        <>
          <div className="mock-phone"><Opened key={`${m.id}/${m.created_at}`} mockup={m} address={mockups.address} onNotice={onNotice} /></div>
          <footer className="phone-foot"><Decide mockup={m} onChange={(of, to) => { void mockups.move(of, to); goBack(); }} /></footer>
        </>
      )}
    </Screen>
  );
}
