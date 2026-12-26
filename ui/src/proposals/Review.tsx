// One mockup, to say what to change in it: its page, what a person said about it, and all its versions in a line.
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Columns2, Copy, EyeOff, MapPin, RotateCcw } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { copy } from "@/lib/hooks";
import { plural } from "@/lib/look";
import { when } from "@/lib/when";
import type { Mockup } from "@/types/Mockup";
import type { MockupNote } from "@/types/MockupNote";
import type { MockupPoint } from "@/types/MockupPoint";
import type { MockupReview } from "@/types/MockupReview";
import type { MockupVersion } from "@/types/MockupVersion";
import { Frame, Opened, versionOf, wideOf } from "./Frame";
import { isOpen, type Said } from "./showcase";

/** Thumbnails that are open at once, to each side of the one in sight. */
const NEAR = 3;

export interface Deciding {
  mockup: Mockup;
  address: string;
  /** What is being written and hasn't been added yet. */
  draft: string;
  onDraft: (text: string) => void;
  /** Whether it was saved. */
  onReview: (m: Mockup, review: MockupReview, said: string) => Promise<boolean>;
  onNotes: (m: Mockup, notes: MockupNote[]) => Promise<boolean>;
  onSay: (text: string, back?: () => void) => void;
}

export function Full({ about, from, onBack, onSettled, onNotice, ...deciding }: Deciding & {
  about: string;
  /** Where its thumbnail was: it grows from there. */
  from: DOMRect | null;
  onBack: () => void;
  onSettled: () => void;
  onNotice: (text: string) => void;
}) {
  const { mockup: m, address, onReview, onSay } = deciding;
  const last = m.versions.length;
  const [at, setAt] = useState(last);
  const [compare, setCompare] = useState(false);
  const [pointing, setPointing] = useState(false);
  const [pin, setPin] = useState<MockupPoint | null>(null);
  const [asking, setAsking] = useState(false);
  const [lit, setLit] = useState<{ n: number } | null>(null);
  const full = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const settled = useRef(onSettled);

  const go = useCallback((to: number) => {
    setAt(Math.max(1, Math.min(last, to)));
    setPin(null);
    setPointing(false);
    setLit(null);
  }, [last]);
  // The one that the agent just delivered is what the person was waiting for.
  const known = useRef(last);
  useEffect(() => {
    if (last > known.current) {
      go(last);
      onSay(`Llegó la versión ${last}.`);
    }
    known.current = last;
  }, [last, go, onSay]);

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
    // Only when it opens.
  }, []);
  const leave = useCallback(() => {
    if (asking) setAsking(false);
    else if (pointing || pin) {
      setPointing(false);
      setPin(null);
    } else onBack();
  }, [asking, pointing, pin, onBack]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector("[role=dialog]:not(.mock-ask)")) return;
      if (e.key === "Escape") return leave();
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      go(at + by);
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [leave, go, at]);

  const version = m.versions[at - 1] ?? m.versions[last - 1]!;
  const before = m.versions[at - 2];
  const comparing = compare && !!before?.page && !!version.page;
  const add = (notes: MockupNote[]) => {
    setPin(null);
    return deciding.onNotes(m, notes);
  };
  return (
    <div className="mock-full" ref={full} role="region" aria-label={m.title}>
      <header>
        <button type="button" className="btn plain" ref={start} onClick={onBack}><ArrowLeft className="size-4" />Mockups</button>
        <div><b className="ellipsis">{m.title}</b><small className="ellipsis">{about}</small></div>
        <div>
          {m.state === "approved" ? <button type="button" className="btn plain" onClick={() => void onReview(m, TO_REVIEW, "Volvió a Por revisar.")}>Volver a revisar</button>
            : m.state !== "discarded" && <>
              <span className="mock-spot">
                <button type="button" className="btn plain" aria-expanded={asking} onClick={() => setAsking(!asking)}>Descartar</button>
                {asking && <Ask onCancel={() => setAsking(false)} onDiscard={async (why) => { if (await onReview(m, { state: "discarded", approved: null, why }, "Pasó a Descartados.")) onBack(); }} />}
              </span>
              <button type="button" className="btn" onClick={() => void onReview(m, { state: "approved", approved: at, why: "" }, `Aprobaste la versión ${at}.`)}><Check className="size-4" />Aprobar la versión {at}</button>
            </>}
        </div>
      </header>
      <div className="mock-mid">
        <Stage key={`${version.id}/${version.created_at}`} mockup={m} version={version} before={comparing ? before : null} address={address} pointing={pointing} pin={pin}
          onPin={(p) => { setPin(p); setPointing(false); }} onCancel={() => setPointing(false)} onLit={(n) => setLit({ n })} onEscape={leave} onNotice={onNotice} />
        <Side {...deciding} onNotes={(_, notes) => add(notes)} at={at} onGo={go} pin={pin} pointing={pointing} lit={lit} onPoint={version.page ? () => { setCompare(false); if (pin) setPin(null); else setPointing(!pointing); } : null} />
      </div>
      <Line mockup={m} address={address} at={at} comparing={comparing} onGo={go} onCompare={before?.page && version.page ? () => { setCompare(!compare); setPointing(false); } : null} />
    </div>
  );
}

const TO_REVIEW: MockupReview = { state: "pending", approved: null, why: "" };

function Ask({ onCancel, onDiscard }: { onCancel: () => void; onDiscard: (why: string) => void }) {
  const [why, setWhy] = useState("");
  return (
    <div className="mock-ask panel" role="dialog" aria-label="Descartar">
      <label htmlFor="mock-why"><b>¿Por qué no?</b> <small>Opcional</small></label>
      <textarea className="field" id="mock-why" rows={3} autoFocus placeholder="En tus palabras" value={why} onChange={(e) => setWhy(e.target.value)} />
      <div><button type="button" className="btn plain" onClick={onCancel}>Cancelar</button><button type="button" className="btn primary" onClick={() => onDiscard(why)}>Descartar</button></div>
    </div>
  );
}

/** The page, and over it only what a person put there: the mockup is still used as always. */
function Stage({ mockup: m, version: v, before, address, pointing, pin, onPin, onCancel, onLit, onEscape, onNotice }: {
  mockup: Mockup;
  version: MockupVersion;
  /** The one it is compared to. */
  before: MockupVersion | null | undefined;
  address: string;
  pointing: boolean;
  pin: MockupPoint | null;
  onPin: (point: MockupPoint) => void;
  onCancel: () => void;
  onLit: (n: number) => void;
  onEscape: () => void;
  onNotice: (text: string) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [split, setSplit] = useState(50);
  /** Where each point is, in the pixels of the page. */
  const [places, setPlaces] = useState<([number, number] | null)[]>([]);
  const [size, setSize] = useState({ scale: 1, width: 0, height: 0 });
  const asked = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const points = [...v.notes.map((n) => n.point), pin];
  const follow = JSON.stringify(points.map((p) => ({ path: p?.path ?? "", x: p?.x ?? 0, y: p?.y ?? 0 })));

  const tell = useCallback((what: object) => frame.current?.contentWindow?.postMessage(what, "*"), []);
  const watch = useCallback(() => tell({ mockup: "follow", points: JSON.parse(follow) as unknown }), [tell, follow]);
  useEffect(watch, [watch]);
  useLayoutEffect(() => {
    const el = stage.current?.querySelector<HTMLElement>(".mock-page");
    if (!el) return;
    const seen = new ResizeObserver(() => setSize({ scale: el.clientWidth / wideOf(el), width: el.clientWidth, height: el.clientHeight }));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  useEffect(() => () => clearTimeout(asked.current?.timer), []);

  const answer = (point: MockupPoint) => {
    if (!asked.current) return;
    clearTimeout(asked.current.timer);
    asked.current = null;
    onPin(point);
  };
  const hear = (s: Said) => {
    if (s.mockup === "escape") onEscape();
    else if (s.mockup === "ready") watch();
    else if (s.mockup === "places") setPlaces(s.at);
    else if (s.mockup === "that") answer(s.point);
  };
  const point = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const plain = { x: (x / r.width) * 100, y: (y / r.height) * 100, on: "", path: "" };
    // One that doesn't answer still has a place to point at.
    asked.current = { x, y, timer: setTimeout(() => answer(plain), 500) };
    tell({ mockup: "what?", x: x / size.scale, y: y / size.scale });
  };
  return (
    <div className="mock-stage" ref={stage} data-pointing={pointing || undefined}>
      <Opened mockup={versionOf(m, v)} address={address} fit frame={frame} onSaid={hear} onNotice={onNotice} />
      {v.page && (
        // Exactly over the page, which may have a notice above.
        <div className="mock-over" style={{ height: size.height }}>
          {before ? <>
            <div className="mock-before" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}><Frame key={before.id} mockup={versionOf(m, before)} address={address} fit /></div>
            <span className="mock-which left">Versión {before.number}</span><span className="mock-which right">Versión {v.number}</span>
            <input type="range" min={0} max={100} value={split} aria-label={`Cuánto se ve de la versión ${before.number}`} onChange={(e) => setSplit(+e.target.value)} />
            <i className="mock-cut" style={{ left: `${split}%` }} />
          </> : points.map((p, n) => {
            if (!p) return null;
            const now = p.path ? places[n] : [((size.width / size.scale) * p.x) / 100, ((size.height / size.scale) * p.y) / 100];
            if (!now) return null;
            const [left, top] = [now[0]! * size.scale, now[1]! * size.scale];
            if (left < 0 || top < 0 || left > size.width || top > size.height) return null;
            const own = n === v.notes.length;
            return own ? <span key="new" className="mock-pin new" style={{ left, top }}>{n + 1}</span>
              : <button key={n} type="button" className="mock-pin" style={{ left, top }} title={v.notes[n]!.text} aria-label={`Comentario ${n + 1}: ${v.notes[n]!.text}`} onClick={() => onLit(n)}>{n + 1}</button>;
          })}
          {pointing && <div className="mock-point" onClick={point} onWheel={(e) => { const r = e.currentTarget.getBoundingClientRect(); tell({ mockup: "move", x: (e.clientX - r.left) / size.scale, y: (e.clientY - r.top) / size.scale, dx: e.deltaX, dy: e.deltaY }); }} />}
        </div>
      )}
      {pointing && <p className="mock-hint" role="status">Toca el lugar que quieres comentar<button type="button" onClick={onCancel}>Cancelar</button></p>}
    </div>
  );
}

/** All the versions, with how much was said between them. It is walked by dragging, with its arrows or with the keyboard. */
function Line({ mockup: m, address, at, comparing, onGo, onCompare }: { mockup: Mockup; address: string; at: number; comparing: boolean; onGo: (to: number) => void; onCompare: (() => void) | null }) {
  const last = m.versions.length;
  const track = useRef<HTMLOListElement>(null);
  const dragging = useRef(false);
  // In braces: some browsers answer something, and it isn't for React.
  useLayoutEffect(() => { void track.current?.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [at, last, m.state]);
  const nearest = (x: number) => {
    let best = { far: Number.POSITIVE_INFINITY, number: at };
    for (const el of track.current?.querySelectorAll<HTMLElement>("[data-number]") ?? []) {
      const r = el.getBoundingClientRect();
      const far = Math.abs(r.left + r.width / 2 - x);
      if (far < best.far) best = { far, number: Number(el.dataset.number) };
    }
    if (best.number !== at) onGo(best.number);
  };
  useEffect(() => {
    const end = () => { dragging.current = false; };
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
    return () => { removeEventListener("pointerup", end); removeEventListener("pointercancel", end); };
  }, []);
  const between = (v: MockupVersion, soon = false) => <li className={`mock-between${soon ? " soon" : ""}`}><span>{plural(v.notes.length, "comentario")}</span></li>;
  return (
    <section className="mock-line" aria-label="Versiones">
      <button type="button" className="icon-btn" aria-label="Versión anterior" disabled={at === 1} onClick={() => onGo(at - 1)}><ChevronLeft className="size-4" /></button>
      <ol ref={track} onPointerDown={(e) => { if (e.button === 0) { dragging.current = true; nearest(e.clientX); } }} onPointerMove={(e) => { if (dragging.current) nearest(e.clientX); }}>
        {m.versions.map((v, i) => (
          <Between key={v.number} before={i > 0 && between(m.versions[i - 1]!)}>
            <button type="button" className="mock-stop" data-number={v.number} aria-current={v.number === at} onClick={() => onGo(v.number)}>
              <span className="mock-mini">{v.page && Math.abs(v.number - at) <= NEAR ? <Frame key={v.created_at} mockup={versionOf(m, v)} address={address} small /> : !v.page && <EyeOff className="size-5" />}</span>
              <b>Versión {v.number}{m.state === "approved" && m.approved === v.number && <Check aria-label="Aprobada" />}</b><small>{when(v.created_at)}</small>
            </button>
          </Between>
        ))}
        {m.state === "waiting" && (
          <Between before={between(m.versions[last - 1]!, true)}>
            <div className="mock-stop soon"><span className="mock-mini"><Clock className="size-5" /></span><b>Versión {last + 1}</b><small>La hace tu agente</small></div>
          </Between>
        )}
      </ol>
      <button type="button" className="icon-btn" aria-label="Versión siguiente" disabled={at === last} onClick={() => onGo(at + 1)}><ChevronRight className="size-4" /></button>
      <button type="button" className="btn mock-compare" aria-pressed={comparing} title="Comparar con la anterior" aria-label="Comparar con la anterior" disabled={!onCompare} onClick={() => onCompare?.()}><Columns2 className="size-4" /><span>Comparar con la anterior</span></button>
    </section>
  );
}

const Between = ({ before, children }: { before: ReactNode; children: ReactNode }) => <>{before}<li>{children}</li></>;

/** What a person says about a version, and what to do next with it. On a phone it takes the whole screen. */
export function Side({ mockup: m, draft, onDraft, onReview, onNotes, onSay, at, onGo, pin, pointing, lit, onPoint }: Omit<Deciding, "address"> & {
  at: number;
  onGo?: (to: number) => void;
  pin?: MockupPoint | null;
  pointing?: boolean;
  /** The one that was touched on the page. */
  lit?: { n: number } | null;
  /** Without it, comments are about the whole mockup. */
  onPoint?: (() => void) | null;
}) {
  const [tab, setTab] = useState<"notes" | "prompt">("notes");
  const [busy, setBusy] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const last = m.versions.length;
  const old = at < last;
  const notes = m.versions[at - 1]?.notes ?? [];
  const open = isOpen(m) && !old;
  const answered = old ? [] : (m.versions[at - 2]?.notes ?? []);
  const prompt = tab === "prompt" && !old && m.state !== "discarded";

  useEffect(() => {
    if (!lit) return;
    setTab("notes");
    requestAnimationFrame(() => body.current?.querySelector(`[data-note="${lit.n}"]`)?.scrollIntoView({ block: "center" }));
  }, [lit]);
  // Of a new version, what matters first is what the agent did.
  useEffect(() => setTab("notes"), [last]);
  // After pointing at something, what follows is to write.
  useEffect(() => {
    if (!pin) return;
    setTab("notes");
    requestAnimationFrame(() => field.current?.focus());
  }, [pin]);

  const add = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    const done = await onNotes(m, [...notes, { text, point: pin ?? null, did: null }]);
    setBusy(false);
    if (!done) return;
    onDraft("");
    requestAnimationFrame(() => {
      if (body.current) body.current.scrollTop = body.current.scrollHeight;
      field.current?.focus();
    });
  };
  const erase = async (n: number) => {
    if (await onNotes(m, notes.filter((_, i) => i !== n))) onSay("Se borró el comentario.", () => void onNotes(m, notes));
  };
  const take = async () => {
    if (!(await copy(m.prompt))) {
      setTab("prompt");
      return onSay("No se pudo copiar. Selecciona el texto y cópialo.");
    }
    if (isOpen(m)) await onReview(m, { state: "waiting", approved: null, why: "" }, "Copiado. Pégalo en tu agente.");
    else onSay("Copiado.");
  };
  return (
    <aside className="mock-side" aria-label="Comentarios">
      {!old && m.state !== "discarded" && (
        <div className="seg" role="group" aria-label="Qué ver">
          <button type="button" aria-pressed={!prompt} onClick={() => setTab("notes")}>Comentarios</button><button type="button" aria-pressed={prompt} onClick={() => setTab("prompt")}>Prompt</button>
        </div>
      )}
      <div className="mock-said" ref={body}>
        {prompt ? (isOpen(m) && !notes.length ? <p className="soft">Aquí sale el prompt en cuanto agregues un comentario.</p> : <pre className="exact">{m.prompt}</pre>) : <>
          {answered.length > 0 && (
            <details className="mock-asked" open>
              <summary>Lo que pediste antes, y qué hizo tu agente<ChevronDown className="size-4" /></summary>
              <ul className="mock-notes">{answered.map((n, i) => <Note key={i} note={n} n={i} />)}</ul>
            </details>
          )}
          <h2>{old ? `Lo que pediste en la versión ${at}` : "Tus comentarios"}</h2>
          {notes.length > 0 ? <ul className="mock-notes">{notes.map((n, i) => <Note key={i} note={n} n={i} own lit={lit?.n === i} {...(open && { onErase: () => void erase(i) })} />)}</ul>
            : <p className="soft">{open ? "Escribe qué cambiarías. Con eso se arma el prompt para tu agente." : "No le hiciste ninguno."}</p>}
          {open && (
            <div className="mock-write">
              <textarea ref={field} className="field" rows={3} aria-label="Escribir un comentario" placeholder="Qué cambiarías" value={draft} onChange={(e) => onDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void add(); } }} />
              <div>
                {onPoint ? <button type="button" className="btn small" aria-pressed={!!pin || !!pointing} title={pin ? "Quitar el punto" : undefined} onClick={onPoint}><MapPin className="size-3.5 shrink-0" /><span className="ellipsis">{pin ? where(pin) : "Señalar un punto"}</span></button> : <span />}
                <button type="button" className="btn small" disabled={!draft.trim() || busy} onClick={() => void add()}>Agregar</button>
              </div>
            </div>
          )}
        </>}
      </div>
      <footer>
        {old ? <><p>Estás viendo una versión anterior.</p><button type="button" className="btn" onClick={() => onGo?.(last)}>Ir a la versión {last}</button></>
          : m.state === "discarded" ? <><p>Lo descartaste{m.why ? `: «${m.why}»` : ", sin decir por qué."}</p><button type="button" className="btn" onClick={() => void onReview(m, TO_REVIEW, "Volvió a Por revisar.")}><RotateCcw className="size-4" />Recuperar</button></>
          : m.state === "approved" ? <><p>Aprobaste la versión {m.approved}.</p><button type="button" className="btn primary" onClick={() => void take()}><Copy className="size-4" />Copiar prompt para construirlo</button></>
          : m.state === "waiting" ? <><p>Pega el prompt en tu agente. Su versión {last + 1} llega aquí sola.</p><button type="button" className="btn" onClick={() => void take()}><Copy className="size-4" />Copiar otra vez</button></>
          : <button type="button" className="btn primary" disabled={!notes.length || busy} onClick={() => void take()}><Copy className="size-4" />Copiar prompt de corrección</button>}
      </footer>
    </aside>
  );
}

const where = (p: MockupPoint) => (p.on ? `En «${p.on}»` : "En ese lugar");

const Note = ({ note, n, own, lit, onErase }: { note: MockupNote; n: number; own?: boolean; lit?: boolean; onErase?: () => void }) => (
  <li data-note={own ? n : undefined} data-lit={lit || undefined}>
    <span>{n + 1}</span>
    <div className="selectable">
      <p>{note.text}</p>
      {note.point && <small><MapPin />{where(note.point)}</small>}
      {note.did && <p className="did"><Check />{note.did}</p>}
      {onErase && <button type="button" className="plain-link" onClick={onErase}>Borrar</button>}
    </div>
  </li>
);
