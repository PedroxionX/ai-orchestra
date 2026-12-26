// What an agent made, as it made it. The app only puts the frame: what is inside is somebody else's code, so it opens apart from
// everything. What keeps it apart is in `core/src/notebook/showcase.rs`.
import { Check, Copy, EyeOff, RotateCcw, TriangleAlert } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { copy } from "@/lib/hooks";
import type { Mockup } from "@/types/Mockup";
import type { MockupVersion } from "@/types/MockupVersion";
import { heard, lacks, type Said } from "./showcase";

/** A page draws itself for a screen this wide, and its thumbnail is that, smaller. */
const [WIDE, TALL] = [1440, 900];
/** After this, whoever waits deserves to know that something may be wrong. */
const LATE = 9000;

/** One of its versions, to open it like any other. */
export const versionOf = (m: Mockup, v: MockupVersion): Mockup => ({ ...m, id: v.id, page: v.page, problem: v.problem, created_at: v.created_at });

/** What is behind it always says something, so it is never an empty box. */
export function Frame({ mockup: m, address, small, fit, frame: given, onSaid }: {
  mockup: Mockup;
  address: string;
  /** Only to be looked at. */
  small?: boolean;
  /** As wide as the window, although it has less room. */
  fit?: boolean;
  frame?: RefObject<HTMLIFrameElement | null>;
  onSaid?: (said: Said) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const own = useRef<HTMLIFrameElement>(null);
  const frame = given ?? own;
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
  }, [frame]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!(small || fit) || !el) return;
    const seen = new ResizeObserver(() => {
      const page = frame.current;
      if (!page || !el.clientWidth) return;
      const wide = small ? WIDE : wideOf(el);
      const scale = el.clientWidth / wide;
      Object.assign(page.style, { width: `${wide}px`, height: `${small ? TALL : el.clientHeight / scale}px`, transform: `scale(${scale})` });
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [small, fit, frame]);
  return (
    <div className="mock-frame" ref={box} data-state={state}>
      {state !== "ready" && <span>{{ opening: "Abriendo…", empty: "Se abrió, pero está en blanco", gone: "No se pudo abrir" }[state]}</span>}
      {/* Never `allow-same-origin`: without it, it is nobody, and nothing here is its own. */}
      <iframe ref={frame} src={`${address}${m.id}/${m.page}`} title={m.title} onLoad={loaded} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" {...(small ? { loading: "lazy" as const, scrolling: "no", inert: true, tabIndex: -1, "aria-hidden": true } : {})} />
    </div>
  );
}

/** How wide a page is drawn where it has less room than the window. */
export const wideOf = (inside: Element) => Math.max(inside.closest(".mock-full")?.clientWidth ?? 0, inside.clientWidth);

interface OpenedProps {
  mockup: Mockup;
  address: string;
  fit?: boolean;
  frame?: RefObject<HTMLIFrameElement | null>;
  onSaid?: (said: Said) => void;
  onNotice: (text: string) => void;
}

export function Opened(props: OpenedProps) {
  const [times, setTimes] = useState(0);
  return <Attempt key={times} {...props} onAgain={() => setTimes(times + 1)} />;
}

/** The mockup, what it lacks or, if there is nothing to see, what to do about it. */
function Attempt({ mockup: m, address, fit, frame, onSaid, onNotice, onAgain }: OpenedProps & { onAgain: () => void }) {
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
        {m.page && <Frame mockup={m} address={address} {...(fit && { fit })} {...(frame && { frame })} onSaid={(s) => {
          onSaid?.(s);
          if (s.mockup === "that" || s.mockup === "places" || s.mockup === "escape") return;
          // One that never stops asking doesn't fill the memory.
          setSaid((all) => (all.length < 100 || s.mockup !== "missing" ? [...all.slice(-100), s] : all));
        }} />}
        {trouble && <Cannot mockup={m} trouble={trouble} why={state?.mockup === "empty" ? state.why : ""} onNotice={onNotice} onAgain={onAgain} />}
      </div>
    </>
  );
}

function Cannot({ mockup: m, trouble, why, onNotice, onAgain }: { mockup: Mockup; trouble: "unknown_kind" | "missing" | "not_kept" | "empty" | "late" | "left"; why: string; onNotice: (text: string) => void; onAgain: () => void }) {
  const file = <code>{m.file}</code>;
  // There is nothing to ask for: the agent doesn't have it anymore either.
  if (trouble === "not_kept") return <div className="mock-cannot"><div role="status"><h2><EyeOff />De esta versión no quedó copia</h2><p>Sus comentarios sí siguen aquí.</p></div></div>;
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
