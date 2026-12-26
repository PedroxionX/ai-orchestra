// What agents propose: what would change, who asks for it and why. Nothing changes until it is accepted.
import { BookOpen, Check, Compass, FileText, Inbox, type LucideIcon, Pencil, Puzzle, TriangleAlert, Workflow, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Code } from "@/components/IssueList";
import { messageOf, useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { plural, withTilde } from "@/lib/look";
import { useUnsaved } from "@/lib/unsaved";
import { when } from "@/lib/when";
import type { MarkdownEditor } from "@/markdown/editor";
import { FormatBar } from "@/markdown/FormatBar";
import { Changes } from "@/markdown/Changes";
import { MarkdownText } from "@/markdown/MarkdownText";
import { linesOf, unified } from "@/markdown/unified";
import { ApproveDialog } from "@/notebook/dialogs";
import { Body, Head, Row, Screen, Seg } from "@/phone/parts";
import { goBack, type Screen as At } from "@/phone/screens";
import type { Diagnostic } from "@/types/Diagnostic";
import type { Proposal } from "@/types/Proposal";
import type { TrayState } from "@/types/TrayState";

const keyOf = (p: Proposal) => `${p.tray}/${p.id}`;
/** The diagram isn't a text to read. */
const isExact = (p: Proposal) => p.path.endsWith(".toml");
function sameFile(all: Proposal[]) {
  const groups = new Map<string, Proposal[]>();
  for (const p of all) groups.set(p.path || keyOf(p), [...(groups.get(p.path || keyOf(p)) ?? []), p]);
  return [...groups.values()];
}
const LOOKS: [RegExp, LucideIcon][] = [[/(^|\/)piezas\/[^/]+$/, Puzzle], [/(^|\/)prompts\/[^/]+$/, FileText], [/(^|\/)INDICE\.md$/, Compass], [/\.toml$/, Workflow]];
const iconOf = (p: Proposal) => LOOKS.find(([like]) => like.test(p.path))?.[1] ?? BookOpen;

export function useTray(version: unknown, onNotice: (text: string) => void) {
  const core = useCore();
  const { value: tray, reload } = useLatest<TrayState>(core.proposals, version, onNotice);
  return { tray, reload };
}

/** It stays mounted while hidden, so what was being corrected is not lost. */
export function Proposals({ tray, home, hidden, reload, onNotice, screen, onScreen, more }: {
  tray: TrayState | null;
  home: string;
  hidden: boolean;
  reload: () => Promise<void>;
  onNotice: (text: string) => void;
  /** On a phone, which one is in sight, and how to go to another. */
  screen?: At;
  onScreen?: (next: At) => void;
  /** What goes after them in the list of a phone. */
  more?: ReactNode;
}) {
  const core = useCore();
  const [picked, setChosen] = useState<string | null>(null);
  const chosen = screen?.at === "proposal" ? screen.key : picked;
  const [tab, setTab] = useState<"changes" | "why">("changes");
  const [whole, setWhole] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ of: string; seen: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<MarkdownEditor | null>(null);
  const page = useRef<HTMLDivElement>(null);

  const list = tray?.proposals ?? [];
  const p = list.find((x) => keyOf(x) === chosen) ?? list[0];
  const shown = p && keyOf(p);
  /** The ones for the same file are one decision: only one of them can be left. */
  const groups = useMemo(() => sameFile(tray?.proposals ?? []), [tray]);
  const at = p ? groups.findIndex((g) => g.includes(p)) : -1;
  const rivals = groups[at] ?? [];
  const editing = draft !== null && draft.of === shown ? draft : null;
  const corrected = list.find((x) => keyOf(x) === draft?.of);
  useUnsaved(draft && corrected && draft.text !== corrected.text ? `Tu corrección de la propuesta «${corrected.title}»` : null, "proposals");
  const lines = useMemo(() => (p ? linesOf(unified(p.before && p.before.map((x) => x.text).join(""), p.after.map((x) => x.text).join(""))) : { add: 0, del: 0 }), [p]);
  const blocked = p !== undefined && (p.errors.length > 0 || p.outdated);
  useEffect(() => { void page.current?.scrollTo(0, 0); }, [shown, error]);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 8000);
    return () => clearTimeout(timer);
  }, [said]);

  const choose = (x: Proposal) => {
    setChosen(keyOf(x));
    setError(null);
  };
  const move = useCallback((by: number) => {
    const next = groups[at + by]?.[0];
    if (!next) return;
    setChosen(keyOf(next));
    setError(null);
  }, [groups, at]);
  const still = hidden || busy || approving || draft !== null || onScreen !== undefined;
  useEffect(() => {
    if (still) return;
    const keys = (e: KeyboardEvent) => {
      const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!by || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || document.querySelector("[role=dialog], [role=menu]") || (e.target as Element).closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      move(by);
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [still, move]);
  /** What was decided leaves the list: the next one takes its place. */
  const decided = (text: string) => {
    const next = groups[at + 1] ?? groups[at - 1];
    if (onScreen) return onNotice(text);
    setChosen(next?.[0] ? keyOf(next[0]) : null);
    setSaid(text);
  };
  const undo = async () => {
    setSaid(null);
    try {
      const back = await core.undoProposal();
      await reload();
      if (back) setChosen(`${back.tray}/${back.id}`);
    } catch (e) {
      onNotice(messageOf(e));
    }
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
    const others = rivals.filter((o) => o !== x).map(({ tray, id }) => ({ tray, id }));
    const replaced = await core.acceptProposal(x.tray, x.id, x.seen, others);
    decided(replaced ? `Aceptaste «${x.title}».` : `Aceptaste «${x.title}». Creé ${withTilde(x.path, home)}.`);
  });
  const reject = (x: Proposal) => attempt(async () => {
    await core.rejectProposal(x.tray, x.id);
    setDraft(null);
    // With another one for the same file, that is what is left to decide.
    const other = rivals.find((o) => o !== x);
    decided(`Rechazaste «${x.title}». ${x.before ? "Tu versión sigue igual." : "No creé nada."}`);
    if (other && !onScreen) setChosen(keyOf(other));
  });
  const correct = (x: Proposal, text: string, seen: string) => attempt(async () => {
    await core.editProposal(x.tray, x.id, text, seen);
  }, true);

  const no = (x: Proposal) => <button type="button" className="btn plain text-error!" disabled={busy} onClick={() => void reject(x)}><X className="size-4" />Rechazar</button>;
  const yes = (x: Proposal) => <button type="button" className="btn primary" disabled={busy || blocked} onClick={() => (x.needs_approval ? setApproving(true) : void accept(x))}><Check className="size-4" />Aceptar</button>;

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
            {list.map((x) => <Row key={keyOf(x)} icon={x.errors.length || x.outdated ? TriangleAlert : iconOf(x)} name={x.title} about={<>{x.action}<br />{x.author || "Un agente"}, {when(x.created_at)}</>} onClick={() => { setTab("changes"); setError(null); onScreen({ at: "proposal", key: keyOf(x) }); }} />)}
            {elsewhere && <div className="-mx-3 mt-2">{elsewhere}</div>}
            {more}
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
                {rivals.length > 1 && <p className="phone-note"><Inbox /><span>Hay {rivals.length} para este mismo archivo. Al aceptar una, {rivals.length === 2 ? "la otra se rechaza" : "las otras se rechazan"}.</span></p>}
                {tab === "changes" ? <Changes before={one.before} after={one.after} exact={isExact(one)} /> : <p className="selectable whitespace-pre-line">{one.reason || "No dijo por qué."}</p>}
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
  const toast = said && !hidden && <p className="mock-undo" role="status">{said}<button type="button" onClick={() => void undo()}>Deshacer</button></p>;
  if (!p || !shown) {
    return (
      <div {...frame} className="tray empty">
        {tray && (
          <section className="sheet p-6" aria-label="Propuestas">
            <h1 className="title">No hay nada por decidir</h1>
            <p className="mt-1.5 text-soft">{none} La deja con este comando:</p>
            <p className="mt-2"><code className="selectable">ai-orchestra propose archivo.md --reason "…"</code></p>
            {elsewhere && <div className="mt-2 -ml-3">{elsewhere}</div>}
          </section>
        )}
        {toast}
      </div>
    );
  }
  return (
    <div {...frame} className="tray">
      <nav className="panel" aria-label="Por decidir">
        <h1>Por decidir</h1>
        <ul>
          {groups.map((g) => {
            const x = g.includes(p) ? p : g[0]!;
            const Icon = iconOf(x);
            return (
              <li key={x.path || keyOf(x)}>
                <button type="button" aria-current={g.includes(p)} onClick={() => choose(x)}>
                  <Icon className="size-4 shrink-0" />
                  <span>
                    <b>{x.title}</b><small>{x.action}, {when(x.created_at)}</small>
                    {g.length > 1 && <small className="more">{g.length} versiones para escoger</small>}
                    {g.some((o) => o.errors.length > 0) ? <small className="warn">Con errores</small> : g.some((o) => o.outdated) && <small className="warn">Tu archivo cambió</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {elsewhere}
      </nav>

      <article className="sheet" aria-label={p.title}>
        <header>
          <div><h2>{p.title}</h2><small className="ellipsis" title={withTilde(p.path, home)}>{p.action}{p.before && !blocked && !editing && ". Al aceptar se borra tu versión anterior"}</small></div>
          {editing ? <>
            <button type="button" className="btn plain" disabled={busy} onClick={() => { setDraft(null); setError(null); }}>Cancelar</button>
            <button type="button" className="btn primary" disabled={busy || editing.text === p.text && !p.outdated} onClick={() => void correct(p, editing.text, editing.seen)}><Check className="size-4" />Guardar corrección</button>
          </> : <>
            {no(p)}
            <button type="button" className="btn" disabled={busy || !p.seen} onClick={() => { setError(null); setDraft({ of: shown, seen: p.seen, text: p.text }); }}><Pencil className="size-4" />Editar</button>
            {yes(p)}
          </>}
        </header>
        {rivals.length > 1 && !editing && (
          <div className="tray-pick">
            <div className="seg" role="group" aria-label="Cuál ver">{rivals.map((x) => <button type="button" key={keyOf(x)} aria-pressed={x === p} onClick={() => choose(x)}>{x.author || "Un agente"}, {when(x.created_at)}</button>)}</div>
            <small>Son para el mismo archivo. Al aceptar una, {rivals.length === 2 ? "la otra se rechaza" : "las otras se rechazan"}.</small>
          </div>
        )}
        {problems}
        {editing ? <>
          {!isExact(p) && <div className="md-bar-host"><FormatBar target={editor} exact={false} /></div>}
          <div className="tray-text" ref={page}>
            <MarkdownText key={shown} value={editing.text} side="after" exact={isExact(p)} label="Tu corrección" editable autoFocus onChange={(text) => setDraft((d) => d && { ...d, text })} onReady={setEditor} />
          </div>
        </> : <>
          <div className="tray-why"><p className="selectable">{p.reason || "No dijo por qué."}</p><small>{p.author || "Un agente que no dijo su nombre"}, {when(p.created_at)}</small></div>
          <div className="tray-how">
            {lines.add > 0 && <span className="text-ok">{plural(lines.add, "línea nueva", "líneas nuevas")}</span>}
            {lines.del > 0 && <span className="text-error">{plural(lines.del, "línea menos", "líneas menos")}</span>}
            {p.before && <div className="seg" role="group" aria-label="Cómo verlo"><button type="button" aria-pressed={!whole} onClick={() => setWhole(false)}>Solo lo que cambia</button><button type="button" aria-pressed={whole} onClick={() => setWhole(true)}>Completo</button></div>}
          </div>
          <div className="tray-text" ref={page} tabIndex={0} role="region" aria-label="Qué cambia">
            <Changes key={shown} before={p.before} after={p.after} whole={whole} exact={isExact(p)} />
          </div>
        </>}
      </article>
      {toast}
      {approval}
    </div>
  );
}

const Warning = ({ children }: { children: ReactNode }) => <div className="notice" role="alert"><TriangleAlert aria-hidden /><p className="selectable">{children}</p></div>;

const explain = (e: Diagnostic) => {
  const place = [e.piece && `pieza ${e.piece}`, e.line && `línea ${e.line}`].filter(Boolean).join(", ");
  return `${place ? `${place.charAt(0).toUpperCase()}${place.slice(1)}: ` : ""}${e.message} ${e.fix}`.trim();
};
