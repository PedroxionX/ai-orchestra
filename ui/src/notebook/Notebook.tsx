import { Bookmark, Check, ChevronDown, Copy, Download, FileText, History, Network, Plus, TriangleAlert, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type Link, Wires } from "@/components/Wires";
import { core, messageOf } from "@/lib/core";
import { copy } from "@/lib/hooks";
import { plural } from "@/lib/look";
import type { BlockView } from "@/types/BlockView";
import type { NotebookState } from "@/types/NotebookState";
import type { Origin } from "@/types/Origin";
import type { PieceView } from "@/types/PieceView";
import type { Preview } from "@/types/Preview";
import type { UsedPrompt } from "@/types/UsedPrompt";
import { insertion, ownAt, repeats } from "./blocks";
import { ApproveDialog, EditPieceDialog, EmptyState, NewPieceDialog, NewPromptDialog, UsedDialog } from "./dialogs";
import { Draft } from "./draft";
import { PromptEditor } from "./editor";
import { type Panel, PiecePanel } from "./PiecePanel";

type Layout = "canvas" | "document";
type Asking =
  | { what: "approve"; then?: () => Promise<void> }
  | { what: "prompt" }
  | { what: "piece"; from: number; to: number; text: string; purpose?: string; title?: string }
  | { what: "edit"; piece: PieceView }
  | { what: "used"; used: UsedPrompt };

const LIST: Panel = { mode: "list" };
const EMPTY: Preview = { text: null, parts: [], blocks: [], errors: [] };
const NO_TARGETS = {};
const nothing = () => {};
const stamp = (d = new Date()) => {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
};

/** `version` changes when the project's files do. */
export function Notebook({ root, version, active, onNotice }: { root: string; version: unknown; active: boolean; onNotice: (text: string) => void }) {
  const [state, setState] = useState<NotebookState | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [body, setBody] = useState("");
  const [panel, setPanel] = useState<Panel>(LIST);
  const [preview, setPreview] = useState<Preview>(EMPTY);
  const [layout, setLayout] = useState<Layout>("canvas");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const host = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const editor = useRef<PromptEditor | null>(null);
  const latest = useRef({ state, draft, panel, body });
  latest.current = { state, draft, panel, body };
  const fail = useCallback((e: unknown) => onNotice(messageOf(e)), [onNotice]);

  const load = useCallback(() => core.notebook().then((s) => (setState(s), s)), []);

  const show = useCallback((d: Draft) => {
    setDraft(d);
    setBody(d.body);
    setPanel(LIST);
    editor.current?.open(d.body);
  }, []);

  const open = useCallback(async (origin: Origin, name: string, approved?: boolean) => {
    const before = latest.current.draft;
    if (before && !(await before.flush())) {
      onNotice("El prompt abierto tiene cambios sin guardar. Resuélvelo antes de cambiar.");
      return;
    }
    try {
      const doc = await core.readPrompt(origin, name);
      show(new Draft(origin, name, doc, approved ?? latest.current.state?.approved ?? false, { read: core.readPrompt, save: core.savePrompt }, redraw));
      setChoosing(false);
    } catch (e) {
      fail(e);
    }
  }, [fail, onNotice, show]);

  // The first time, open whatever there is.
  useEffect(() => {
    load().then((s) => {
      const first = s.view.prompts.find((p) => !p.errors.length) ?? s.view.prompts[0];
      if (first && !latest.current.draft) void open(first.origin, first.name, s.approved);
    }, fail);
  }, [load, open, fail]);

  // Others may write in the notebooks: agents, an editor, Git.
  const refresh = useCallback(() => {
    load().catch(fail);
    const d = latest.current.draft;
    d?.reload().then((changed) => changed && latest.current.draft === d && show(d), nothing);
  }, [load, fail, show]);
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    refresh();
  }, [version, refresh]);
  useEffect(() => {
    addEventListener("focus", refresh);
    return () => removeEventListener("focus", refresh);
  }, [refresh]);
  useEffect(() => () => void latest.current.draft?.flush(), []);

  const startInsert = useCallback(async (name: string, at?: number) => {
    const ed = editor.current;
    if (!ed) return;
    try {
      const block = await core.newBlock(name);
      if (!block) return;
      const place = at ?? ed.insertionPoint();
      setPanel({ mode: "insert", block, at: place });
      ed.hole({ at: place, name });
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  const has = draft !== null;
  useEffect(() => {
    if (!holder.current || !has) return;
    const ed = new PromptEditor(holder.current, latest.current.draft?.body ?? "", {
      about: (piece) => latest.current.state?.view.pieces.find((p) => p.name === piece && !p.overridden),
      onInsert: () => search.current?.focus(),
      onConvert: (from, to) => {
        const whole = ed.whole(from, to);
        if (whole) setAsking({ what: "piece", ...whole });
      },
      onChange: (text) => {
        latest.current.draft?.edit({ body: text });
        setBody(text);
      },
      onSelect: (at) => {
        const block = at === null ? undefined : ed.block(at);
        setPanel(at === null || !block ? LIST : block === "own" ? { mode: "own", at } : { mode: "adjust", at, block });
        ed.hole(null);
      },
    });
    editor.current = ed;
    return () => {
      ed.destroy();
      editor.current = null;
    };
  }, [has]);

  // The result, also with the piece that is about to be inserted.
  const coming = panel.mode === "insert" ? panel : null;
  const shown = useMemo(() => {
    if (!coming) return body;
    const c = insertion(body, coming.at, coming.block.raw);
    return body.slice(0, c.from) + c.insert + body.slice(c.to);
  }, [body, coming]);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      core.preview(shown).then((p) => {
        if (!current) return;
        setPreview(p);
        editor.current?.learn(p.blocks);
      }, fail);
    }, 30);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [shown, state, fail]);

  // Keeps the form's errors up to date.
  const focus = panel.mode === "list" ? null : repeats(shown, coming ? insertion(body, coming.at, coming.block.raw).start : panel.at);
  const lit = focus ? preview.blocks.map((b, i) => (b.raw === focus.raw ? i : -1)).filter((i) => i >= 0)[focus.nth] : undefined;
  const live = lit === undefined ? undefined : preview.blocks[lit];
  const own = panel.mode === "own" ? ownAt(body, panel.at) : null;
  const made = preview.parts.find((p) => p.block !== null && p.block === lit)?.text;
  /** The piece becomes what it wrote here, to change it without touching the original. */
  const makeLocal = panel.mode === "adjust" && made && !live?.errors.length ? () => {
    const piece = panel.block.piece ?? "";
    const purpose = state?.view.pieces.find((p) => p.name === piece && !p.overridden)?.purpose;
    editor.current?.setOwn(panel.at, { purpose: purpose ?? "instrucciones", title: piece, text: made });
    setPanel({ mode: "own", at: panel.at });
  } : null;

  // What a piece produces is always in sight while it is being adjusted.
  useEffect(() => {
    if (lit !== undefined) host.current?.querySelector(".result-part.lit")?.scrollIntoView({ block: "nearest" });
  }, [lit, preview]);

  const turn = useRef(0);
  const change = async (values: BlockView["values"]) => {
    if (panel.mode === "list" || panel.mode === "own") return;
    const mine = ++turn.current;
    try {
      const block = await core.editBlock(panel.block.raw, values);
      if (!block || mine !== turn.current) return;
      if (panel.mode === "adjust") editor.current?.replace(panel.at, block);
      setPanel({ ...panel, block });
    } catch (e) {
      fail(e);
    }
  };

  const cancel = () => {
    setPanel(LIST);
    editor.current?.hole(null);
    editor.current?.select(null);
    editor.current?.view.focus();
  };

  /** Asks for permission first if it is about the project and there is none yet. */
  const allowed = async (origin: Origin, action: () => Promise<void>) => {
    if (origin === "personal" || latest.current.state?.approved) return action();
    setAsking({ what: "approve", then: action });
  };
  const approve = async (then?: () => Promise<void>) => {
    await core.approveNotebook();
    await load();
    await latest.current.draft?.approve();
    setAsking(null);
    await then?.().catch(fail);
  };

  const dragged = (name: string, e: React.PointerEvent) => {
    if (e.button !== 0 || !editor.current) return;
    const start = [e.clientX, e.clientY] as const;
    let target: { at: number } | null = null;
    let moving = false;
    const go = (e: PointerEvent) => {
      moving ||= Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6;
      if (moving) target = editor.current?.aim(e.clientX, e.clientY) ?? null;
    };
    const end = (e: PointerEvent) => {
      removeEventListener("pointermove", go);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      editor.current?.stopAiming();
      if (!moving) return;
      // The click that follows a drag must not insert it again somewhere else.
      addEventListener("click", (c) => c.stopPropagation(), { capture: true, once: true });
      setTimeout(() => dispatchEvent(new Event("click")));
      if (target && e.type === "pointerup") void startInsert(name, target.at);
    };
    addEventListener("pointermove", go);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };

  const markUsed = async () => {
    if (!draft) return;
    await allowed(draft.origin, async () => {
      try {
        if (!(await draft.flush())) return onNotice("Primero hay que guardar el prompt.");
        const file = await core.markUsed(draft.origin, draft.name, stamp());
        await load();
        onNotice(`Guardé el texto exacto en usados/${file}. Ya no cambia.`);
      } catch (e) {
        fail(e);
      }
    });
  };
  const exportText = async () => {
    try {
      if (preview.text && draft && (await core.exportText(draft.name, preview.text))) onNotice("Resultado guardado.");
    } catch (e) {
      fail(e);
    }
  };

  const problems = preview.errors.length + preview.blocks.reduce((n, b) => n + b.errors.length, 0);
  const words = preview.parts.reduce((n, p) => n + (p.text.match(/\S+/g)?.length ?? 0), 0);
  const ready = preview.text !== null && !coming;
  const links = useMemo<Link[]>(() => [
    ...(layout === "document" || panel.mode === "list" ? [] : [{ from: "pieces", to: "block", tone: "brand" } as const]),
    ...(layout === "document" || !has ? [] : [{ from: "sheet", to: "result", tone: "piece" } as const]),
  ], [panel, layout, has]);

  return (
    <div ref={host} className={`notebook ${layout}`} style={active ? undefined : { visibility: "hidden" }} inert={!active}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !asking && (panel.mode !== "list" || e.target === search.current)) {
          e.stopPropagation();
          cancel();
        }
      }}>
      <Wires host={host} links={links} />
      <div className="notebook-side">
        <aside data-wire="pieces" className="panel relative flex max-h-full min-h-0 flex-col overflow-hidden" aria-label="Piezas">
          <PiecePanel pieces={state?.view.pieces ?? []} own={own} panel={panel.mode === "list" || panel.mode === "own" ? panel : { ...panel, block: { ...panel.block, errors: live?.errors ?? panel.block.errors } }} search={search} disabled={!has}
            onPick={(name) => void startInsert(name)} onChange={(v) => void change(v)} onCancel={cancel} onDone={cancel} onDrag={dragged}
            onInsert={() => coming && editor.current?.insert(coming.at, coming.block)}
            onRemove={() => (panel.mode === "adjust" || panel.mode === "own") && editor.current?.remove(panel.at)}
            onEdit={(piece) => setAsking({ what: "edit", piece })}
            onOwn={(o) => panel.mode === "own" && editor.current?.setOwn(panel.at, o)} onNewOwn={() => editor.current?.insertOwn({ purpose: "contexto", title: "", text: "" })} onLocal={makeLocal}
            onSave={() => own && panel.mode === "own" && setAsking({ what: "piece", from: panel.at, ...own })} />
        </aside>
      </div>

      <div className="notebook-main">
        <section data-wire="sheet" className="notebook-sheet" aria-label="Prompt">
          {draft && (
            <header className="notebook-title">
              <input className="selectable" aria-label="Título" value={draft.title} onChange={(e) => { draft.edit({ title: e.target.value }); redraw(); }} />
              <div className="flex flex-wrap items-center gap-x-2">
                <small>{draft.origin === "project" ? "Prompt del proyecto" : "Prompt personal"}, <Status draft={draft} onApprove={() => setAsking({ what: "approve" })} onLoad={() => void draft.reload(true).then(() => show(draft), fail)} /></small>
                <Popover open={choosing} onOpenChange={setChoosing}>
                  <PopoverTrigger className="btn plain h-7! px-2! text-[12.5px]">Otros prompts<ChevronDown className="size-3.5" /></PopoverTrigger>
                  <PopoverContent align="start" className="max-h-[60vh] w-[340px] overflow-y-auto p-2">
                    <Prompts state={state} draft={draft} onOpen={(o, n) => void open(o, n)} onNew={() => { setChoosing(false); setAsking({ what: "prompt" }); }} onUsed={(used) => { setChoosing(false); setAsking({ what: "used", used }); }} />
                  </PopoverContent>
                </Popover>
              </div>
            </header>
          )}
          {state && !draft && (state.view.prompts.length ? null : <EmptyState onNew={() => setAsking({ what: "prompt" })} />)}
          <div ref={holder} hidden={!has} />
        </section>
      </div>

      <div className="notebook-result">
        <section data-wire="result" className="notebook-sheet flex max-h-full flex-col" aria-label="Resultado" hidden={!has}>
          <header className="flex items-start gap-2 px-4 py-3.5">
            <div className="min-w-0 flex-1"><h2 className="heading">Lo que recibe el agente</h2><small>{plural(words, "palabra")}, sin etiquetas</small></div>
            {problems ? <span className="tag error"><TriangleAlert />{plural(problems, "cosa")} por corregir</span> : <span className="tag ok"><Zap />En vivo</span>}
          </header>
          <div className="result min-h-0 flex-1 overflow-y-auto px-4 py-2" tabIndex={0} aria-label="Texto final">
            {preview.errors.map((e, i) => <p key={`e${i}`} className="mb-2 rounded-[9px] bg-error-soft px-3 py-2 text-[13px] text-error">{e.message} {e.fix}</p>)}
            {preview.parts.map((p, i) => (
              <div key={i} className={`result-part ${p.block !== null && p.block === lit ? "lit" : ""}`}><Markdown text={p.text} targets={NO_TARGETS} onOpen={nothing} compact /></div>
            ))}
            {!preview.parts.length && !problems && <p className="text-soft">Aquí aparece el texto completo mientras escribes.</p>}
          </div>
          <footer className="flex flex-wrap items-center gap-2 px-4 py-3">
            <button type="button" className="btn primary" disabled={!ready} onClick={async () => preview.text && onNotice((await copy(preview.text)) ? "Copiado. Pégalo donde quieras." : "No pude copiar el texto.")}><Copy className="size-4" />Copiar</button>
            <button type="button" className="btn" disabled={!ready} onClick={() => void exportText()}><Download className="size-4" />Guardar</button>
            <button type="button" className="btn plain" disabled={!ready} onClick={() => void markUsed()}><Bookmark className="size-4" />Marcar como usado</button>
          </footer>
        </section>
      </div>

      <nav className="glass bar absolute bottom-4 left-1/2 z-[6] -translate-x-1/2" aria-label="Vista">
        <button type="button" className="nav" aria-pressed={layout === "canvas"} onClick={() => setLayout("canvas")}><Network className="size-4" />Lienzo</button>
        <button type="button" className="nav" aria-pressed={layout === "document"} onClick={() => setLayout("document")}><FileText className="size-4" />Documento</button>
      </nav>

      {asking?.what === "approve" && <ApproveDialog root={root} onClose={() => setAsking(null)} onApprove={() => approve(asking.then)} />}
      {asking?.what === "prompt" && (
        <NewPromptDialog onClose={() => setAsking(null)} onCreate={(origin, title) => allowed(origin, async () => {
          const name = await core.createPrompt(origin, title);
          const s = await load();
          setAsking(null);
          await open(origin, name, s.approved);
          editor.current?.view.focus();
        })} />
      )}
      {asking?.what === "piece" && (
        <NewPieceDialog from={asking} onClose={() => setAsking(null)} onCreate={(origin, { name, description, purpose, content }) => allowed(origin, async () => {
          if (state?.view.pieces.some((p) => p.name === name && p.origin === origin)) throw new Error(`Ya existe la pieza «${name}».`);
          await core.createPiece(origin, name, description, purpose, content);
          await load();
          const block = await core.newBlock(name);
          if (block) editor.current?.convert(asking.from, asking.to, block);
          setAsking(null);
          onNotice(`La pieza «${name}» está lista.`);
        })} />
      )}
      {asking?.what === "edit" && (
        state?.approved || asking.piece.origin === "personal"
          ? <EditPieceDialog piece={asking.piece} onClose={() => setAsking(null)} onSaved={() => { setAsking(null); load().catch(fail); onNotice("Pieza guardada."); }} />
          : <ApproveDialog root={root} onClose={() => setAsking(null)} onApprove={() => approve(async () => setAsking(asking))} />
      )}
      {asking?.what === "used" && <UsedDialog used={asking.used} onNotice={onNotice} onClose={() => setAsking(null)} />}
    </div>
  );
}

function Status({ draft, onApprove, onLoad }: { draft: Draft; onApprove: () => void; onLoad: () => void }) {
  switch (draft.status) {
    case "saved": return <>guardado</>;
    case "saving": return <>guardando…</>;
    case "not_approved": return <span className="text-warning">sin guardar. <button type="button" className="underline underline-offset-2" onClick={onApprove}>Activar el cuaderno del proyecto</button></span>;
    case "failed": return <span className="text-error">no se pudo guardar: {messageOf(draft.error)} <button type="button" className="underline underline-offset-2" onClick={() => void draft.flush()}>Reintentar</button></span>;
    case "conflict": return (
      <span className="text-error">cambió por fuera y no lo toqué.{" "}
        <button type="button" className="underline underline-offset-2" onClick={onLoad}>Cargar el de fuera</button> o{" "}
        <button type="button" className="underline underline-offset-2" onClick={() => void draft.keepMine()}>dejar el mío</button>
      </span>
    );
  }
}

function Prompts({ state, draft, onOpen, onNew, onUsed }: { state: NotebookState | null; draft: Draft; onOpen: (origin: Origin, name: string) => void; onNew: () => void; onUsed: (used: UsedPrompt) => void }) {
  const groups: [string, Origin][] = [["Del proyecto", "project"], ["Personales", "personal"]];
  const used = state?.view.used ?? [];
  return (
    <>
      <button type="button" className="tree-row font-[550] text-brand" onClick={onNew}><Plus className="text-brand!" />Nuevo prompt</button>
      {groups.map(([label, origin]) => {
        const list = state?.view.prompts.filter((p) => p.origin === origin) ?? [];
        return list.length > 0 && (
          <div key={origin} className="mt-1.5">
            <h3 className="heading px-2 py-1 text-[12.5px] text-soft">{label}</h3>
            {list.map((p) => {
              const current = p.origin === draft.origin && p.name === draft.name;
              return <button type="button" key={p.name} className="tree-row" aria-current={current} title={p.name} onClick={() => onOpen(p.origin, p.name)}>{current ? <Check /> : <FileText />}<span className="ellipsis">{p.title}</span></button>;
            })}
          </div>
        );
      })}
      {used.length > 0 && (
        <div className="mt-1.5">
          <h3 className="heading px-2 py-1 text-[12.5px] text-soft">Usados</h3>
          {used.slice(0, 30).map((u) => <button type="button" key={`${u.origin}/${u.file}`} className="tree-row" title={u.file} onClick={() => onUsed(u)}><History /><span className="ellipsis">{u.file}</span></button>)}
        </div>
      )}
    </>
  );
}
