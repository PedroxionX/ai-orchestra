// What agents propose: the current version next to the proposed one, who and why. Nothing changes until it is accepted.
import { Check, Inbox, Pencil, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Code } from "@/components/IssueList";
import { type Link, Wires } from "@/components/Wires";
import { core, messageOf } from "@/lib/core";
import { plural, withTilde } from "@/lib/look";
import { useUnsaved } from "@/lib/unsaved";
import { when } from "@/lib/when";
import type { MarkdownEditor } from "@/markdown/editor";
import { FormatBar } from "@/markdown/FormatBar";
import { Changes } from "@/markdown/Changes";
import { MarkdownText, useSides } from "@/markdown/MarkdownText";
import { ApproveDialog } from "@/notebook/dialogs";
import { Body, Head, Row, Screen, Seg } from "@/phone/parts";
import { goBack, type Screen as At } from "@/phone/screens";
import type { Diagnostic } from "@/types/Diagnostic";
import type { Proposal } from "@/types/Proposal";
import type { TrayState } from "@/types/TrayState";

/** More threads than these would not help to see anything. */
const MAX_WIRES = 12;
type Mode = "compare" | "read" | "exact";
const MODES: [Mode, string][] = [["compare", "Comparar"], ["read", "Leer"], ["exact", "Texto exacto"]];
const keyOf = (p: Proposal) => `${p.tray}/${p.id}`;

/** Agents write while the app is open: it looks again when the project changes and when the user comes back. */
export function useTray(version: unknown, onNotice: (text: string) => void) {
  const [tray, setTray] = useState<TrayState | null>(null);
  const turn = useRef(0);
  const last = useRef<Promise<void>>(undefined);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const reading = (async () => {
      try {
        const next = await core.proposals();
        // If somebody else asked meanwhile, whoever waits for this one wants the last answer.
        if (mine === turn.current) setTray(next);
        else await last.current;
      } catch (e) {
        onNotice(messageOf(e));
      }
    })();
    last.current = reading;
    return reading;
  }, [onNotice]);
  useEffect(() => void reload(), [version, reload]);
  useEffect(() => {
    const again = () => void reload();
    addEventListener("focus", again);
    return () => removeEventListener("focus", again);
  }, [reload]);
  return { tray, reload };
}

/** It stays mounted while hidden, so what was being corrected is not lost. */
export function Proposals({ tray, home, hidden, reload, onNotice, screen, onScreen }: {
  tray: TrayState | null;
  home: string;
  hidden: boolean;
  reload: () => Promise<void>;
  onNotice: (text: string) => void;
  /** On a phone, which one is in sight, and how to go to another. */
  screen?: At;
  onScreen?: (next: At) => void;
}) {
  const [picked, setChosen] = useState<string | null>(null);
  const chosen = screen?.at === "proposal" ? screen.key : picked;
  const [tab, setTab] = useState<"changes" | "why">("changes");
  const [draft, setDraft] = useState<{ of: string; seen: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>("compare");
  const [editor, setEditor] = useState<MarkdownEditor | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const pair = useRef<HTMLDivElement>(null);

  const list = tray?.proposals ?? [];
  const p = list.find((x) => keyOf(x) === chosen) ?? list[0];
  const shown = p && keyOf(p);
  const editing = draft !== null && draft.of === shown ? draft : null;
  const corrected = list.find((x) => keyOf(x) === draft?.of);
  useUnsaved(draft && corrected && draft.text !== corrected.text ? `Tu corrección de la propuesta «${corrected.title}»` : null);
  const sides = useSides(p?.before ?? null, p?.after ?? null);
  const reading = mode === "read";
  const links = useMemo<Link[]>(
    () => (reading ? [] : Array.from({ length: Math.min(p?.changes ?? 0, MAX_WIRES) }, (_, n) => ({ from: `before-${n}`, to: `after-${n}`, tone: "brand" as const }))),
    [p?.changes, shown, reading],
  );
  const blocked = p !== undefined && (p.errors.length > 0 || p.outdated);
  const warned = blocked || error !== null || (p?.breaks.length ?? 0) > 0;
  // What changes is what matters: it starts there. If something is wrong, that goes first.
  useEffect(() => {
    const el = page.current;
    if (el && warned) el.scrollTop = 0;
    if (!el || !editor || warned) return;
    el.scrollTop = 0;
    const first = sides.after?.marks[0]?.from;
    if (first !== undefined) editor.reveal(first, el);
  }, [shown, warned, error, editor, mode]);

  const choose = (x: Proposal) => {
    setChosen(keyOf(x));
    setError(null);
  };
  /** Whatever happens, what is on screen is what there is. What was being corrected leaves once the new text is there. */
  const attempt = async (action: () => Promise<void>, corrected = false) => {
    setBusy(true);
    setError(null);
    let done = false;
    try {
      await action();
      done = true;
    } catch (e) {
      setError(messageOf(e));
    } finally {
      await reload();
      if (done && corrected) setDraft(null);
      setBusy(false);
    }
    // On a phone, what was decided leaves the screen.
    if (done && !corrected && onScreen) goBack();
  };
  const accept = (x: Proposal) => attempt(async () => {
    const replaced = await core.acceptProposal(x.tray, x.id, x.seen);
    onNotice(replaced ? "Cambios aceptados. La versión anterior se borró." : `Listo: creé ${withTilde(x.path, home)}.`);
  });
  const reject = (x: Proposal) => attempt(async () => {
    await core.rejectProposal(x.tray, x.id);
    setDraft(null);
    onNotice(x.before ? "Propuesta rechazada. Tu versión sigue igual." : "Propuesta rechazada. No creé nada.");
  });
  const correct = (x: Proposal, text: string, seen: string) => attempt(async () => {
    await core.editProposal(x.tray, x.id, text, seen);
  }, true);

  const no = (x: Proposal) => <button type="button" className="btn plain text-error!" disabled={busy} onClick={() => void reject(x)}><X className="size-4" />Rechazar</button>;
  const yes = (x: Proposal) => <button type="button" className="btn primary" disabled={busy || blocked} onClick={() => (x.needs_approval ? setApproving(true) : void accept(x))}><Check className="size-4" />{onScreen ? "Aceptar" : "Aceptar cambios"}</button>;

  const frame = { style: hidden ? { visibility: "hidden" as const } : undefined, inert: hidden };
  const elsewhere = tray !== null && tray.elsewhere > 0 && <p className="px-3 py-2 text-[13px] text-soft">{tray.elsewhere === 1 ? "Hay 1 más para otro proyecto. Ábrelo para revisarla." : `Hay ${tray.elsewhere} más para otros proyectos. Ábrelos para revisarlas.`}</p>;
  const problems = p && (
    <>
            {error && <Warning><span className="whitespace-pre-line"><Code text={error} /></span></Warning>}
            {p.outdated && !editing && <Warning><b>Cambiaste este archivo después de esta propuesta.</b> No lo toqué, y así no se puede aceptar. Con «Editar» la ajustas a lo que hay ahora; si no, recházala y pide otra.</Warning>}
            {p.errors.length > 0 && !error && <Warning><b>Hay que corregirla.</b> {p.errors.map((e, n) => <span key={n} className="block"><Code text={explain(e)} /></span>)}</Warning>}
            {p.breaks.length > 0 && !editing && !error && (
              <Warning><b>Si la aceptas, {p.breaks.length === 1 ? "algo deja" : `${p.breaks.length} cosas dejan`} de funcionar.</b>
                {p.breaks.map((b, n) => <span key={n} className="block">{b.kind === "prompt" ? "El prompt" : "La pieza"} «{b.title}»: <Code text={explain(b.error)} /></span>)}
              </Warning>
            )}
    </>
  );
  const approval = approving && tray && p && (
        <ApproveDialog folder={tray.folder} onClose={() => setApproving(false)} onApprove={async () => {
          await core.approveNotebook();
          setApproving(false);
          await accept(p);
        }} />
  );
  const none = "Cuando un agente quiera cambiar una pieza, un prompt, el índice o el contexto, su versión llega aquí para que la compares con la tuya.";
  if (onScreen) {
    // One that is gone is not replaced by the next one: it would be easy to accept something else.
    const one = p && shown === chosen ? p : null;
    return (
      <>
        <Screen label="Propuestas" hidden={hidden || screen?.at !== "tray"}>
          <Body id="tray">
            {tray && !list.length && <><h2 className="phone-label">No hay nada por decidir</h2><p className="text-soft">{none}</p></>}
            {list.length > 0 && <h2 className="phone-label">Por decidir</h2>}
            {list.map((x) => <Row key={keyOf(x)} icon={x.errors.length || x.outdated ? TriangleAlert : Inbox} name={x.title} about={<>{x.action}<br />{x.author || "Un agente"}, {when(x.created_at)}</>} onClick={() => { setTab("changes"); setError(null); onScreen({ at: "proposal", key: keyOf(x) }); }} />)}
            {elsewhere && <div className="-mx-3 mt-2">{elsewhere}</div>}
          </Body>
        </Screen>
        <Screen label="Propuesta" hidden={hidden || screen?.at !== "proposal"}>
          <Head title={one?.title ?? "Propuesta"} sub={one && `${one.author || "Un agente"}, ${when(one.created_at)}`} />
          {!one && tray && !busy && <div className="phone-body"><p>Esta propuesta ya no está.</p></div>}
          {one && (
            <>
              <Seg label="Qué ver" at={tab} names={{ changes: "Cambios", why: "Por qué" }} onPick={setTab} />
              <div className="phone-body" key={`${shown}/${tab}`}>
                {problems}
                {tab === "changes" ? <Changes before={one.before} after={one.after} /> : <p className="selectable whitespace-pre-line">{one.reason || "No dijo por qué."}</p>}
                <div className="phone-note"><Inbox /><span>{one.action}<br /><code className="selectable">{withTilde(one.path, home)}</code></span></div>
              </div>
              <footer className="phone-foot">{no(one)}{yes(one)}</footer>
            </>
          )}
        </Screen>
        {approval}
      </>
    );
  }
  if (!p || !shown) {
    return (
      <div {...frame} className="tray empty">
        {tray && (
          <section className="sheet p-6" aria-label="Propuestas">
            <h1 className="title">No hay propuestas</h1>
            <p className="mt-1.5 text-soft">{none} La deja con este comando:</p>
            <p className="mt-2"><code className="selectable">ai-orchestra propose archivo.md --reason "…"</code></p>
            {elsewhere && <div className="mt-2 -ml-3">{elsewhere}</div>}
          </section>
        )}
      </div>
    );
  }
  return (
    <div {...frame} className="tray">
      <aside className="panel" aria-label="Propuestas">
        <header><h1 className="heading">Propuestas</h1><small>Nada se cambia hasta que aceptes</small></header>
        <nav aria-label="Propuestas por revisar">
          {list.map((x) => (
            <button type="button" key={keyOf(x)} aria-current={x === p} onClick={() => choose(x)}>
              <b>{x.title}</b><small>{x.action}</small><small className="who">{x.author || "Un agente"}, {when(x.created_at)}</small><State of={x} />
            </button>
          ))}
        </nav>
        {elsewhere}
      </aside>

      <div className="tray-page" ref={page}>
        <div className="view-row">
          <code className="selectable">{withTilde(p.path, home)}</code>
          <div className="seg" role="group" aria-label="Cómo verla">{MODES.map(([m, name]) => <button type="button" key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>{name}</button>)}</div>
        </div>
        <div className={`tray-pair${reading ? " one" : ""}`} key={shown} ref={pair}>
          <Wires host={pair} links={links} />
          {!reading && <section className="sheet" aria-label="Antes">
            <header><h2 className="heading flex-1">Antes</h2><small>{p.before ? "Tu versión actual" : "Todavía no existe"}</small></header>
            {sides.before ? <MarkdownText value={sides.before.text} marked={sides.before} side="before" exact={mode === "exact"} label="Texto actual" /> : <p className="nothing">Aquí no había nada</p>}
          </section>}
          <section className="sheet proposed" aria-label="Después">
            <header><h2 className="heading flex-1">Después</h2>{p.changes > 0 && <span className="tag brand">{plural(p.changes, "cambio")}</span>}<State of={p} /></header>
            {editing && <FormatBar target={editor} exact={mode === "exact"} />}
            <div className="why"><b>{p.author || "Un agente que no dijo su nombre"}</b><p className="selectable">{p.reason || "No dijo por qué."}</p></div>
            {problems}
            <MarkdownText value={editing?.text ?? p.text} {...(sides.after ? { marked: sides.after } : {})} side="after" bars={reading} exact={mode === "exact"} label="Texto propuesto" editable={editing !== null} autoFocus
              onChange={(text) => setDraft((d) => d && { ...d, text })} onReady={setEditor} />
          </section>
        </div>
      </div>

      <div className="glass bar tray-decide" role="group" aria-label="Decidir">
        {editing ? (
          <>
            <span>Corriges la propuesta, no tu archivo</span>
            <button type="button" className="btn plain" disabled={busy} onClick={() => { setDraft(null); setError(null); }}>Cancelar</button>
            <button type="button" className="btn primary" disabled={busy || editing.text === p.text && !p.outdated} onClick={() => void correct(p, editing.text, editing.seen)}><Check className="size-4" />Guardar corrección</button>
          </>
        ) : (
          <>
            <span>{blocked ? "Así no se puede aceptar" : p.before ? "Al aceptar se borra tu versión anterior" : "Al aceptar se crea el archivo"}</span>
            {no(p)}
            <button type="button" className="btn" disabled={busy || !p.seen} onClick={() => { setError(null); setDraft({ of: shown, seen: p.seen, text: p.text }); }}><Pencil className="size-4" />Editar</button>
            {yes(p)}
          </>
        )}
      </div>
      {approval}
    </div>
  );
}

function State({ of }: { of: Proposal }) {
  if (of.errors.length) return <span className="tag error"><TriangleAlert />Con errores</span>;
  if (of.outdated) return <span className="tag warning"><TriangleAlert />Tu archivo cambió</span>;
  return <span className="tag ok"><Check />Válida</span>;
}

const Warning = ({ children }: { children: React.ReactNode }) => <div className="notice" role="alert"><TriangleAlert aria-hidden /><p className="selectable">{children}</p></div>;

const explain = (e: Diagnostic) => {
  const place = [e.piece && `pieza ${e.piece}`, e.line && `línea ${e.line}`].filter(Boolean).join(", ");
  return `${place ? `${place.charAt(0).toUpperCase()}${place.slice(1)}: ` : ""}${e.message} ${e.fix}`.trim();
};
