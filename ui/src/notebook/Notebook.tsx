import { Archive, ArchiveRestore, Check, ChevronDown, ChevronRight, Copy, FileText, History, Network, NotebookPen, Pin, Plus, Puzzle } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type Link, Wires } from "@/components/Wires";
import { messageOf, useCore } from "@/lib/core";
import { type DropZone, useDrop } from "@/lib/drop";
import { copy } from "@/lib/hooks";
import { plural } from "@/lib/look";
import { useShown } from "@/lib/room";
import { useUnsaved } from "@/lib/unsaved";
import { when } from "@/lib/when";
import { plain } from "@/lib/words";
import type { Target } from "@/markdown/editor";
import { FormatBar } from "@/markdown/FormatBar";
import { Head, Row, Screen, Seg } from "@/phone/parts";
import type { Screen as At } from "@/phone/screens";
import type { BlockView } from "@/types/BlockView";
import type { LogbookView } from "@/types/LogbookView";
import type { LogChange } from "@/types/LogChange";
import type { LogPlan } from "@/types/LogPlan";
import type { NotebookState } from "@/types/NotebookState";
import type { Origin } from "@/types/Origin";
import type { PieceView } from "@/types/PieceView";
import type { PreparedStep } from "@/types/PreparedStep";
import type { Preview } from "@/types/Preview";
import type { PromptState } from "@/types/PromptState";
import type { PromptView } from "@/types/PromptView";
import type { UsedPrompt } from "@/types/UsedPrompt";
import { BigPiece } from "./BigPiece";
import { insertion, ownAt, repeats } from "./blocks";
import { ApproveDialog, EditPieceDialog, EmptyState, NewPieceDialog, NewPromptDialog, UsedDialog } from "./dialogs";
import { Draft } from "./draft";
import { PromptEditor } from "./editor";
import { blocksOf, CHANGED } from "./files";
import { Logbook } from "./Logbook.tsx";
import { same } from "./logbook";
import { Marked, MarkStrip } from "./MarkStrip";
import { type Panel, PiecePanel } from "./PiecePanel";
import { COMMAND, Purpose, purposeName } from "./purpose";
import { Mistakes, Parts, Result, Summary } from "./Result";

type Layout = "canvas" | "document" | "logbook";
type Asking =
  | { what: "approve"; then?: () => Promise<void> }
  | { what: "prompt"; made?: PreparedStep }
  | { what: "piece"; from: number; to: number; text: string; purpose?: string; title?: string }
  | { what: "edit"; piece: PieceView }
  | { what: "used"; used: UsedPrompt };

const LIST: Panel = { mode: "list" };
const EMPTY: Preview = { command: null, text: null, plain: null, parts: [], blocks: [], errors: [] };
const nothing = () => {};
const stamp = (d = new Date()) => {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
};

/** `version` changes when the project's files do. */
export function Notebook({ version, active, made, onMade, onOpenFile, onNotice, screen, onScreen }: {
  version: unknown;
  active: boolean;
  /** A prompt that was prepared somewhere else, to keep it here. Another one each time it is asked for. */
  made?: PreparedStep | null;
  /** It was kept, and it is open. */
  onMade?: () => void;
  onOpenFile: (path: string) => void;
  onNotice: (text: string) => void;
  /** The one to read. On a phone, which one is in sight, and how to go to another. */
  screen?: At;
  onScreen?: (next: At, instead?: boolean) => void;
}) {
  const core = useCore();
  const phone = onScreen !== undefined;
  const wanted = screen?.at === "prompt" ? screen : null;
  const [tab, setTab] = useState<"write" | "result">("write");
  /** On a phone the pieces are not in sight until they are asked for. */
  const [picking, setPicking] = useState(false);
  const [state, setState] = useState<NotebookState | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [body, setBody] = useState("");
  const [panel, setPanel] = useState<Panel>(LIST);
  const [preview, setPreview] = useState<Preview>(EMPTY);
  const [layout, setLayout] = useState<Layout>("canvas");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [choosing, setChoosing] = useState(false);
  /** Where the cursor is: what the bar acts on. */
  const [target, setTarget] = useState<Target | null>(null);
  const [exact, setExact] = useState(false);
  /** The piece that has the whole screen. */
  const [grown, setGrown] = useState<number | null>(null);
  /** What was taken from the open prompt, to keep exactly that when it is marked as used. */
  const [copied, setCopied] = useState<{ from: Draft; text: string } | null>(null);
  const [log, setLog] = useState<LogbookView | null>(null);
  /** The line of the chosen row in the logbook. */
  const [row, setRow] = useState<string | null>(null);
  /** The text about to be marked as used, and the last one that was. */
  const [marking, setMarking] = useState<{ from: Draft; text: string; busy: boolean } | null>(null);
  const [marked, setMarked] = useState<{ from: Draft; body: string; at: number; says: string; row: string | null } | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const host = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const editor = useRef<PromptEditor | null>(null);
  const latest = useRef({ state, draft, panel, body, wanted });
  latest.current = { state, draft, panel, body, wanted };
  const fail = useCallback((e: unknown) => onNotice(messageOf(e)), [onNotice]);

  const load = useCallback(async () => {
    const [s, l] = await Promise.all([core.notebook(), core.logbook()]);
    setState(s);
    setLog(l);
    return s;
  }, [core]);

  const show = useCallback((d: Draft) => {
    setDraft(d);
    setBody(d.body);
    setPanel(LIST);
    setGrown(null);
    editor.current?.open(d.body);
  }, []);

  const open = useCallback(async (origin: Origin, name: string, approved?: boolean) => {
    const before = latest.current.draft;
    if (before && same(before, { origin, name })) return setChoosing(false);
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
  }, [core, fail, onNotice, show]);

  // The first time, open whatever there is.
  useEffect(() => {
    load().then((s) => {
      const first = latest.current.wanted ?? s.view.prompts.find((p) => p.state !== "archived" && !p.errors.length) ?? s.view.prompts.find((p) => p.state !== "archived") ?? s.view.prompts[0];
      if (first && !latest.current.draft) void open(first.origin, first.name, s.approved);
    }, fail);
  }, [load, open, fail]);

  useEffect(() => {
    setTab("write");
    if (wanted && latest.current.state) void open(wanted.origin, wanted.name);
  }, [wanted?.origin, wanted?.name]);

  // Others may write in the notebooks: agents, an editor, Git.
  const refresh = useCallback(() => {
    load().catch(fail);
    const d = latest.current.draft;
    d?.reload().then((changed) => changed && latest.current.draft === d && show(d), nothing);
  }, [load, fail, show]);
  const visible = useShown();
  const seen = useRef({ version, visible });
  useEffect(() => {
    const before = seen.current;
    seen.current = { version, visible };
    if (!visible) return;
    if (before.version !== version || !before.visible) refresh();
    addEventListener("focus", refresh);
    return () => removeEventListener("focus", refresh);
  }, [version, visible, refresh]);
  useEffect(() => () => void latest.current.draft?.flush(), []);

  useEffect(() => { if (made) setAsking({ what: "prompt", made }); }, [made]);

  const startInsert = useCallback(async (name: string, at?: number) => {
    const ed = editor.current;
    if (!ed) return;
    try {
      const block = await core.newBlock(name);
      if (!block) return;
      const place = at ?? ed.insertionPoint();
      setPanel({ mode: "insert", block, at: place });
      setPicking(false);
      ed.hole({ at: place, name });
    } catch (e) {
      fail(e);
    }
  }, [core, fail]);

  const has = draft !== null;
  useEffect(() => {
    if (!holder.current || !has) return;
    const ed = new PromptEditor(holder.current, latest.current.draft?.body ?? "", {
      core,
      about: (piece) => latest.current.state?.view.pieces.find((p) => p.name === piece && !p.overridden),
      onInsert: () => (phone ? setPicking(true) : search.current?.focus()),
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
      onTarget: setTarget,
      onGrow: setGrown,
    });
    editor.current = ed;
    setTarget(ed);
    return () => {
      ed.destroy();
      editor.current = null;
      setTarget(null);
    };
  }, [has]);
  useEffect(() => editor.current?.exact(exact), [exact, has]);

  const command = draft?.command ?? null;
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
      core.preview(command, shown, draft && { origin: draft.origin, name: draft.name }).then((p) => {
        if (!current) return;
        setPreview(p);
        editor.current?.learn(p.blocks);
      }, fail);
    }, 30);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // Another prompt with the same text also has to learn its pieces.
  }, [command, shown, state, draft, fail]);

  // Keeps the form's errors up to date.
  const focus = panel.mode === "list" ? null : repeats(shown, coming ? insertion(body, coming.at, coming.block.raw).start : panel.at);
  const lit = focus ? preview.blocks.map((b, i) => (b.raw === focus.raw ? i : -1)).filter((i) => i >= 0)[focus.nth] : undefined;
  const live = lit === undefined ? undefined : preview.blocks[lit];
  const own = panel.mode === "own" ? ownAt(body, panel.at) : null;
  const big = grown === null ? null : ownAt(body, grown);
  const written = preview.parts.find((p) => p.block !== null && p.block === lit)?.text;
  /** The piece becomes what it wrote here, to change it without touching the original. */
  const makeLocal = panel.mode === "adjust" && written && !live?.errors.length ? () => {
    const piece = panel.block.piece ?? "";
    const purpose = state?.view.pieces.find((p) => p.name === piece && !p.overridden)?.purpose;
    editor.current?.setOwn(panel.at, { purpose: purpose ?? "instrucciones", title: piece, text: written });
    setPanel({ mode: "own", at: panel.at });
  } : null;

  // What a piece produces is always in sight while it is being adjusted.
  useEffect(() => {
    if (lit !== undefined) host.current?.querySelector(".result .lit")?.scrollIntoView({ block: "nearest" });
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
    setPicking(false);
    editor.current?.hole(null);
    editor.current?.select(null);
    // On a phone it would bring up the keyboard.
    if (!phone) editor.current?.view.focus();
  };
  // Behind the panel, the piece it is about.
  const place = panel.mode === "list" ? null : panel.at;
  useEffect(() => {
    if (!phone || place === null) return;
    const later = requestAnimationFrame(() => holder.current?.querySelector(".chip.selected, .hole")?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(later);
  }, [phone, place]);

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

  /** A file on the sheet goes between two blocks of the prompt. On a piece with its own text, that one takes it. */
  const receive: DropZone | null = draft && {
    says: `Suelta para ponerlo en el prompt «${draft.title}»`,
    over: (_, y) => void editor.current?.aimAt(y),
    leave: () => void editor.current?.stopAiming(),
    drop: (_, y) => {
      const ed = editor.current;
      const at = ed?.aimAt(y).at;
      const before = ed?.text;
      return (files) => {
        if (!ed || at === undefined || ed !== editor.current || latest.current.draft !== draft || ed.text !== before) return CHANGED;
        ed.insertText(at, blocksOf(files));
        return null;
      };
    },
  };
  const sheet = useDrop(receive);

  const take = async (text: string, tagged: boolean) => {
    if (!(await copy(text))) return onNotice("No pude copiar el texto.");
    if (draft) setCopied({ from: draft, text });
    onNotice(tagged ? "Copiado. Pégalo donde quieras." : "Copiado sin etiquetas.");
  };
  const startMarking = async () => {
    const text = copied?.from === draft ? copied?.text : preview.text;
    if (!draft || !text) return;
    // The row says its title: the one on screen.
    await draft.flush();
    setMarked(null);
    setMarking({ from: draft, text, busy: false });
  };
  const finishMarking = async (write: (text: string) => Promise<{ says: string; row: string | null }>) => {
    if (!marking) return;
    const { from, text } = marking;
    await allowed(from.origin, async () => {
      setMarking({ ...marking, busy: true });
      try {
        await from.flush();
        const done = await write(text);
        const s = await load();
        // Its file says now that it is archived.
        await from.reload();
        if (s.view.prompts.some((p) => same(p, from) && p.state === "archived")) done.says += ". Lo archivé";
        setMarking(null);
        setMarked({ from, body: from.body, at: Date.now(), ...done });
      } catch (e) {
        // It may have changed outside: what would be written is shown again.
        await load().catch(nothing);
        setMarking({ ...marking, busy: false });
        fail(e);
      }
    });
  };
  const mark = (change: LogChange, seen: LogPlan) => finishMarking(async (text) => {
    await core.markInLog(change, seen, text, stamp());
    return { says: `Quedó en ${seen.path}${seen.number ? `, fila ${seen.number}` : ""}`, row: seen.row };
  });
  const keep = () => finishMarking(async (text) => {
    const file = marking && (await core.markUsed(marking.from.origin, marking.from.name, text, stamp()));
    return { says: `Guardé el texto exacto en usados/${file}`, row: null };
  });
  const setPromptState = async (d: Draft, to: PromptState) => {
    await allowed(d.origin, async () => {
      if (!(await d.flush())) return onNotice("El prompt tiene cambios sin guardar. Resuélvelo antes.");
      await core.setPromptState(d.origin, d.name, to);
      await Promise.all([load(), d.reload()]);
    }).catch(fail);
  };
  const seeRow = (raw: string) => {
    setRow(raw);
    setLayout("logbook");
  };
  const exportText = async () => {
    try {
      if (preview.text && draft && (await core.exportText(draft.name, preview.text))) onNotice("Resultado guardado.");
    } catch (e) {
      fail(e);
    }
  };

  const ready = preview.text !== null && !coming;
  const answerOffer = async (add: boolean) => {
    const names = state?.offered.map((p) => p.name) ?? [];
    try {
      await (add ? core.addPieces(names) : core.declinePieces(names));
      await load();
      if (add) onNotice(names.length === 1 ? "Agregué la pieza a tu cuaderno." : `Agregué ${names.length} piezas a tu cuaderno.`);
    } catch (e) {
      fail(e);
    }
  };
  useUnsaved(draft && draft.status !== "saved" ? `El prompt «${draft.title}»` : null, "notebook");
  const uses = draft ? (log?.table?.rows.filter((r) => r.prompts.some((p) => same(p, draft))) ?? []) : [];
  const just = marked?.from === draft && marked?.body === body ? marked : null;
  const strip = marking && marking.from === draft && log
    ? <MarkStrip log={log} prompt={draft} date={stamp().slice(0, 10)} busy={marking.busy} onMark={(c, p) => void mark(c, p)} onKeep={() => void keep()} onCancel={() => setMarking(null)} />
    : just && <Marked text={just.says} onSee={just.row === null ? null : () => seeRow(just.row ?? "")} />;
  const links = useMemo<Link[]>(() => [
    ...(layout === "document" || panel.mode === "list" ? [] : [{ from: "pieces", to: "block", tone: "brand" } as const]),
    ...(layout === "document" || !has ? [] : [{ from: "sheet", to: "result", tone: "piece" } as const]),
  ], [panel, layout, has]);

  const insert = () => {
    if (!coming) return;
    editor.current?.insert(coming.at, coming.block);
    // Its options were already chosen: what matters now is the text.
    if (phone) cancel();
  };
  const remove = () => {
    if (panel.mode !== "adjust" && panel.mode !== "own") return;
    editor.current?.remove(panel.at);
    if (phone) editor.current?.view.contentDOM.blur();
  };
  const write = () => {
    editor.current?.insertOwn({ purpose: "contexto", title: "", text: "" });
    setPicking(false);
    if (phone) editor.current?.select(null);
  };
  const status = draft && <Status draft={draft} onApprove={() => setAsking({ what: "approve" })} onLoad={() => void draft.reload(true).then(() => show(draft), fail)} />;
  const about = draft && state?.view.prompts.find((p) => same(p, draft));
  const keeping = draft && about && <Keeping state={about.state} brief={!phone} onChange={(to) => void setPromptState(draft, to)} />;
  const title = draft && <input className="selectable" aria-label="Título" value={draft.title} onChange={(e) => { draft.edit({ title: e.target.value }); redraw(); }} />;
  const first = command && <p className="prompt-command" data-purpose={COMMAND} title="Va primero y sin etiqueta, para que tu agente lo reconozca"><Purpose of={COMMAND} /><code className="selectable">{command}</code></p>;
  const pieces = (
          <PiecePanel pieces={state?.view.pieces ?? []} offered={state?.offered ?? []} onOffered={(add) => void answerOffer(add)} own={own} panel={panel.mode === "list" || panel.mode === "own" ? panel : { ...panel, block: { ...panel.block, errors: live?.errors ?? panel.block.errors } }} search={search} disabled={!has}
            onPick={(name) => void startInsert(name)} onChange={(v) => void change(v)} onCancel={cancel} onDone={cancel} onDrag={dragged}
            onInsert={insert}
            onRemove={remove}
            onEdit={(piece) => setAsking({ what: "edit", piece })}
            onOwn={(o) => panel.mode === "own" && editor.current?.setOwn(panel.at, o)} onNewOwn={write} onLocal={makeLocal}
            onSave={() => own && panel.mode === "own" && setAsking({ what: "piece", from: panel.at, ...own })} />
  );
  const dialogs = (
    <>
      {asking?.what === "approve" && <ApproveDialog folder={state?.folder ?? ""} onClose={() => setAsking(null)} onApprove={() => approve(asking.then)} />}
      {asking?.what === "prompt" && (
        <NewPromptDialog made={asking.made} onClose={() => setAsking(null)} onCreate={(origin, title) => allowed(origin, async () => {
          const name = await core.createPrompt(origin, title, asking.made?.command ?? null, asking.made?.body ?? "");
          const s = await load();
          setAsking(null);
          if (onScreen) return onScreen({ at: "prompt", origin, name });
          await open(origin, name, s.approved);
          if (asking.made) {
            setLayout((l) => (l === "logbook" ? "canvas" : l));
            onMade?.();
          }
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
          : <ApproveDialog folder={state?.folder ?? ""} onClose={() => setAsking(null)} onApprove={() => approve(async () => setAsking(asking))} />
      )}
      {big && grown !== null && draft && (
        <BigPiece title={big.title || purposeName(big.purpose)} of={draft.title} text={big.text} status={status}
          onChange={(text, caret, typed) => editor.current?.writeOwn(grown, { purpose: big.purpose, title: big.title, text }, caret, typed)}
          onClose={() => { setGrown(null); requestAnimationFrame(() => editor.current?.focusOwn(grown)); }} />
      )}
      {asking?.what === "used" && <UsedDialog used={asking.used} onNotice={onNotice} onClose={() => setAsking(null)} />}
    </>
  );

  if (phone) {
    const taken = draft !== null && copied?.from === draft && copied.text === preview.text;
    return (
      <>
        <Screen label="Prompt" hidden={!active || !wanted}>
          <Head title={title ?? ""} sub={<>{status}{keeping}</>} />
          <Seg label="Qué ver" at={tab} names={{ write: "Escribir", result: "Resultado" }} onPick={setTab} />
          <div className="phone-main">
            <div className="phone-body prompt-page" data-covered={panel.mode !== "list" || undefined} style={tab === "write" ? undefined : { visibility: "hidden" }} inert={tab !== "write"}>
              {first}
              <div ref={holder} className="prompt-text" hidden={!has} />
            </div>
            {tab === "result" && <div className="phone-body result"><p className="mb-2"><Summary preview={preview} /></p><Mistakes preview={preview} /><Parts preview={preview} lit={undefined} /></div>}
          </div>
          <footer className="phone-foot">
            <button type="button" className="btn" disabled={!has} onClick={() => { setTab("write"); setPicking(true); }}><Puzzle className="size-5" />Pieza</button>
            <button type="button" className="btn primary" disabled={!ready} onClick={() => preview.text && void take(preview.text, true)}>{taken ? <Check className="size-5" /> : <Copy className="size-5" />}{taken ? "Copiado" : "Copiar"}</button>
          </footer>
          {wanted && has && (picking || panel.mode !== "list") && pieces}
        </Screen>
        {log && (
          <Logbook log={log} used={state?.view.used ?? []} prompts={state?.view.prompts ?? []} hidden={!active} selected={screen?.at === "row" ? screen.raw : null} onSelect={(raw) => onScreen({ at: "row", raw })} onOpenFile={onOpenFile} onNotice={onNotice}
            onOpenPrompt={(p) => onScreen({ at: "prompt", ...p })} onLog={(l, raw) => { setLog(l); onScreen({ at: "row", raw }, true); }}
            above={<PromptRows state={state} onOpen={(origin, name) => onScreen({ at: "prompt", origin, name })} onNew={() => setAsking({ what: "prompt" })} />} at={screen?.at === "row" ? "row" : screen?.at === "notebook" ? "list" : null} />
        )}
        {dialogs}
      </>
    );
  }

  const shows = active && layout !== "logbook";
  return (
    <>
    <div ref={host} className={`notebook ${layout === "document" ? "document" : "canvas"}`} style={shows ? undefined : { visibility: "hidden" }} inert={!shows}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !asking && (panel.mode !== "list" || e.target === search.current)) {
          e.stopPropagation();
          cancel();
        }
      }}>
      <Wires host={host} links={links} />
      <div className="notebook-side">
        <aside data-wire="pieces" className="panel relative flex max-h-full min-h-0 flex-col overflow-hidden" aria-label="Piezas">
          {pieces}
        </aside>
      </div>

      <div className="notebook-main">
        <section ref={sheet} data-wire="sheet" className="notebook-sheet" aria-label="Prompt">
          {draft && (
            <header className="notebook-title">
              {title}
              <div className="flex flex-wrap items-center gap-x-2">
                <small>{draft.origin === "project" ? "Prompt del proyecto" : "Prompt personal"}, {status}</small>
                {uses[0] && <button type="button" className="doc-link text-[12.5px]" title="Ver en la bitácora" onClick={() => seeRow(uses[0]?.raw ?? "")}>Usado {plural(uses.length, "vez", "veces")}</button>}
                {keeping}
                <Popover open={choosing} onOpenChange={setChoosing}>
                  <PopoverTrigger className="btn plain h-7! px-2! text-[12.5px]">Otros prompts<ChevronDown className="size-3.5" /></PopoverTrigger>
                  <PopoverContent align="start" className="max-h-[60vh] w-[340px] overflow-y-auto p-2">
                    <Prompts state={state} draft={draft} onOpen={(o, n) => void open(o, n)} onNew={() => { setChoosing(false); setAsking({ what: "prompt" }); }} onUsed={(used) => { setChoosing(false); setAsking({ what: "used", used }); }} />
                  </PopoverContent>
                </Popover>
              </div>
              <FormatBar target={target} exact={exact} onExact={setExact} />
            </header>
          )}
          {state && !draft && (state.view.prompts.length ? null : <EmptyState onNew={() => setAsking({ what: "prompt" })} />)}
          {first}
          <div ref={holder} className="prompt-text" hidden={!has} />
        </section>
      </div>

      <div className="notebook-result">
        <section data-wire="result" className="notebook-sheet flex max-h-full flex-col" aria-label="Resultado" hidden={!has}>
          <Result preview={preview} lit={lit} ready={ready} used={just && `Usado ${when(just.at)}`} strip={strip} asking={marking?.from === draft} onCopy={(text, tagged) => void take(text, tagged)} onExport={() => void exportText()} onUsed={() => void startMarking()} />
        </section>
      </div>

      {dialogs}
    </div>
    {log && <Logbook log={log} used={state?.view.used ?? []} prompts={state?.view.prompts ?? []} hidden={!active || layout !== "logbook"} selected={row} onSelect={setRow} onOpenFile={onOpenFile} onNotice={onNotice}
      onOpenPrompt={(p) => { setLayout("canvas"); void open(p.origin, p.name); }} onLog={(l, raw) => { setLog(l); setRow(raw); }} />}
    {/* Over the list, never over the buttons of the row next to it. */}
    <div className="pointer-events-none absolute bottom-4 left-4 z-[6] flex justify-center" style={{ right: layout === "logbook" && log?.table?.rows.length ? "calc(clamp(320px, 33 * var(--vw), 470px) + 32px)" : 16, visibility: active ? undefined : "hidden" }} inert={!active}>
      <nav className="glass bar pointer-events-auto" aria-label="Vista">
        <button type="button" className="nav" aria-pressed={layout === "canvas"} onClick={() => setLayout("canvas")}><Network className="size-4" />Lienzo</button>
        <button type="button" className="nav" aria-pressed={layout === "document"} onClick={() => setLayout("document")}><FileText className="size-4" />Documento</button>
        <button type="button" className="nav" aria-pressed={layout === "logbook"} onClick={() => { setLayout("logbook"); load().catch(fail); }}><NotebookPen className="size-4" />Bitácora</button>
      </nav>
    </div>
    </>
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

/** What happens with a prompt once it is used. `brief` leaves only the icons, where a pointer says what they are. */
function Keeping({ state, brief, onChange }: { state: PromptState; brief: boolean; onChange: (to: PromptState) => void }) {
  const button = "btn plain h-7! px-2! text-[12.5px]";
  if (state === "archived") return <><span className="tag"><Archive />Archivado</span><button type="button" className={button} onClick={() => onChange("active")}><ArchiveRestore className="size-3.5" />Recuperar</button></>;
  const kept = state === "kept";
  const pin = kept ? "Dejar de conservar" : "Conservar";
  return (
    <span className="flex">
      <button type="button" className={button} aria-label={pin} title={kept ? "Lo conservas: no se archiva al usarlo. Toca para que sí" : "Conservar: para uno que usas varias veces, no se archiva al usarlo"} onClick={() => onChange(kept ? "active" : "kept")}><Pin className="size-3.5" fill={kept ? "currentColor" : "none"} />{!brief && pin}</button>
      <button type="button" className={button} aria-label="Archivar" title="Archivar: sale de la lista, sin borrarse" onClick={() => onChange("archived")}><Archive className="size-3.5" />{!brief && "Archivar"}</button>
    </span>
  );
}

const GROUPS: [string, string, Origin][] = [["Del proyecto", "Prompts del proyecto", "project"], ["Personales", "Prompts personales", "personal"]];

/** The ones that were already used: out of the way until they are asked for. */
function Archived({ list, children }: { list: PromptView[]; children: (p: PromptView) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState("");
  const all = list.filter((p) => p.state === "archived");
  if (!all.length) return null;
  const found = all.filter((p) => plain(`${p.title} ${p.name}`).includes(plain(asked.trim())));
  return (
    <section className="mt-1.5">
      <button type="button" className="tree-row text-soft" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <ChevronDown /> : <ChevronRight />}<span className="flex-1">Archivados</span><small>{all.length}</small></button>
      {open && (
        <>
          {all.length > 6 && <input type="search" className="field selectable my-1.5" aria-label="Buscar en los archivados" placeholder="Buscar en los archivados" value={asked} onChange={(e) => setAsked(e.target.value)} />}
          {found.map(children)}
          {!found.length && <p className="px-2 py-1.5 text-[13px] text-soft">Ninguno dice eso.</p>}
        </>
      )}
    </section>
  );
}

/** The same list, as the first screen of the notebook on a phone. */
function PromptRows({ state, onOpen, onNew }: { state: NotebookState | null; onOpen: (origin: Origin, name: string) => void; onNew: () => void }) {
  return (
    <>
      {GROUPS.map(([, label, origin]) => {
        const list = state?.view.prompts.filter((p) => p.origin === origin && p.state !== "archived") ?? [];
        return list.length > 0 && (
          <section key={origin}>
            <h2 className="phone-label">{label}</h2>
            {list.map((p) => <Row key={p.name} icon={NotebookPen} name={p.title} about={p.errors.length ? "Tiene algo por corregir" : `${plural(p.pieces, "pieza")}, ${plural(p.words, "palabra")}`} onClick={() => onOpen(p.origin, p.name)} />)}
          </section>
        );
      })}
      <button type="button" className="btn my-3 w-full" disabled={!state} onClick={onNew}><Plus className="size-5" />Nuevo prompt</button>
      <Archived list={state?.view.prompts ?? []}>
        {(p) => <Row key={`${p.origin}/${p.name}`} icon={Archive} name={p.title} about={p.origin === "project" ? "Del proyecto" : "Personal"} onClick={() => onOpen(p.origin, p.name)} />}
      </Archived>
    </>
  );
}

function Prompts({ state, draft, onOpen, onNew, onUsed }: { state: NotebookState | null; draft: Draft; onOpen: (origin: Origin, name: string) => void; onNew: () => void; onUsed: (used: UsedPrompt) => void }) {
  const used = state?.view.used ?? [];
  return (
    <>
      <button type="button" className="tree-row font-[550] text-brand" onClick={onNew}><Plus className="text-brand!" />Nuevo prompt</button>
      {GROUPS.map(([label, , origin]) => {
        const list = state?.view.prompts.filter((p) => p.origin === origin && p.state !== "archived") ?? [];
        return list.length > 0 && (
          <div key={origin} className="mt-1.5">
            <h3 className="heading px-2 py-1 text-[12.5px] text-soft">{label}</h3>
            {list.map((p) => {
              const current = same(p, draft);
              return <button type="button" key={p.name} className="tree-row" aria-current={current} title={p.name} onClick={() => onOpen(p.origin, p.name)}>{current ? <Check /> : <FileText />}<span className="ellipsis">{p.title}</span></button>;
            })}
          </div>
        );
      })}
      <Archived list={state?.view.prompts ?? []}>
        {(p) => <button type="button" key={`${p.origin}/${p.name}`} className="tree-row" aria-current={same(p, draft)} title={p.name} onClick={() => onOpen(p.origin, p.name)}>{same(p, draft) ? <Check /> : <Archive />}<span className="ellipsis">{p.title}</span></button>}
      </Archived>
      {used.length > 0 && (
        <div className="mt-1.5">
          <h3 className="heading px-2 py-1 text-[12.5px] text-soft">Usados</h3>
          {used.slice(0, 30).map((u) => <button type="button" key={`${u.origin}/${u.file}`} className="tree-row" title={u.file} onClick={() => onUsed(u)}><History /><span className="ellipsis">{u.file}</span></button>)}
        </div>
      )}
    </>
  );
}
