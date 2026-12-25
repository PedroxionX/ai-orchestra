// What a person says about the lines of a document. The rules are in the core: which line it is now, and what goes in the prompt.
import { Check, MessageSquarePlus, MessageSquareText, Pencil, X } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { messageOf, useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { plural } from "@/lib/look";
import { useUnsaved } from "@/lib/unsaved";
import type { MarkdownEditor } from "@/markdown/editor";
import { MarkdownText } from "@/markdown/MarkdownText";
import type { Below, Spot } from "@/markdown/look";
import type { Comment } from "@/types/Comment";
import type { CommentChange } from "@/types/CommentChange";
import { bare, commentsOn, goes, linesOf, lineNow, placedOn } from "./specs";

/** One that is being written. */
export interface Draft {
  path: string;
  line: number;
  quote: string;
  text: string;
  /** The one that is being changed. `null` for a new one. */
  of: Comment | null;
}
const same = (a: Draft, b: Draft) => a.path === b.path && (a.of || b.of ? a.of?.id === b.of?.id : a.line === b.line);
/** With nothing to lose, it closes by itself. */
const untouched = (d: Draft) => d.text.trim() === (d.of?.text ?? "");

export interface Comments {
  all: readonly Comment[];
  /** They stay when going somewhere else, while the project is open. */
  drafts: readonly Draft[];
  start: (draft: Draft) => void;
  type: (draft: Draft, text: string) => void;
  drop: (draft: Draft) => void;
  save: (draft: Draft) => Promise<void>;
  change: (id: string, change: CommentChange) => Promise<void>;
  /** The one that was just opened gets the cursor. */
  asked: RefObject<Draft | null>;
}

const NONE: Comment[] = [];

export function useComments(version: unknown, on: boolean, onNotice: (text: string) => void): Comments {
  const core = useCore();
  const read = useCallback(async () => (on ? core.comments() : NONE), [core, on]);
  const { value, reload } = useLatest(read, version, onNotice);
  const [drafts, setDrafts] = useState<readonly Draft[]>([]);
  const asked = useRef<Draft | null>(null);
  const [half, more] = drafts.filter((d) => !untouched(d));
  useUnsaved(half ? (more ? "Tus comentarios a medias en las specs" : `Tu comentario a medias en «${half.path}»`) : null, "specs", half?.path);
  return useMemo(() => {
    const drop = (draft: Draft) => setDrafts((all) => all.filter((d) => !same(d, draft)));
    const change = async (id: string, next: CommentChange) => {
      try {
        await core.changeComment(id, next);
      } catch (e) {
        onNotice(messageOf(e));
      }
      await reload();
    };
    return {
      all: value ?? NONE, drafts, asked, drop, change,
      start: (draft) => {
        asked.current = draft;
        setDrafts((all) => [...all.filter((d) => !untouched(d) && !same(d, draft)), all.find((d) => same(d, draft)) ?? draft]);
      },
      type: (draft, text) => setDrafts((all) => all.map((d) => (same(d, draft) ? { ...d, text } : d))),
      save: async (draft) => {
        try {
          await (draft.of ? core.changeComment(draft.of.id, { text: draft.text }) : core.addComment({ path: draft.path, line: draft.line, quote: draft.quote, text: draft.text }));
        } catch (e) {
          // What was written stays where it is.
          return onNotice(messageOf(e));
        }
        await reload();
        drop(draft);
      },
    };
  }, [core, value, drafts, reload, onNotice]);
}

/** Where what was said is seen: under its line, at the side of the page, or only a number that leads to it. */
export type Where = "below" | "aside" | "numbers";

interface TextProps {
  path: string;
  text: string;
  label: string;
  exact: boolean;
  spots: readonly Spot[];
  comments: Comments;
  where: Where;
  onLink: (href: string) => void;
  editor: MarkdownEditor | null;
  onEditor: (editor: MarkdownEditor | null) => void;
}

/** A document that can be commented line by line. */
export function CommentedText({ path, text, label, exact, spots, comments, where, onLink, editor, onEditor }: TextProps) {
  const { all, drafts, start } = comments;
  const lines = useMemo(() => linesOf(text), [text]);
  const placed = useMemo(() => placedOn(all, path, lines), [all, path, lines]);
  const writing = drafts.filter((d) => d.path === path).map((d) => ({ draft: d, line: lineNow(lines, d.line, d.quote) }));
  const numbers = useMemo(() => new Map(commentsOn(all, path).filter(goes).map((c, n) => [c.id, String(n + 1)])), [all, path]);

  const marked = useMemo(() => {
    const starts = [0];
    for (const l of lines) starts.push((starts.at(-1) ?? 0) + l.length + 1);
    return [...spots, ...[...new Set(placed.map((c) => c.line))].map((line): Spot => {
      const at = starts[line - 1] ?? 0;
      const text = placed.filter((c) => c.line === line).map((c) => numbers.get(c.id)).join(",");
      return { from: at, to: at, css: "md-noted", line: true, ...(where === "numbers" ? { badge: { text, wire: `line-${line}` } } : {}) };
    })];
  }, [spots, placed, lines, where, numbers]);

  const slots = useRef(new Map<string, HTMLElement>());
  const inside: { key: string; line: number; what: ReactNode }[] = [
    ...(where === "below" ? placed.filter((c) => !writing.some((w) => w.draft.of?.id === c.id)) : []).map((c) => ({ key: c.id, line: c.line, what: <Note comment={c} comments={comments} /> })),
    ...writing.map(({ draft, line }) => ({ key: draft.of ? `${draft.of.id} edit` : `new ${draft.line}`, line, what: <Composer draft={draft} comments={comments} /> })),
  ];
  const slot = (key: string) => {
    let el = slots.current.get(key);
    if (!el) {
      el = document.createElement("div");
      el.className = "spec-slot";
      slots.current.set(key, el);
    }
    return el;
  };
  const places = JSON.stringify(inside.map(({ key, line }) => [key, line]));
  const below = useMemo(() => (JSON.parse(places) as [string, number][]).map(([key, line]): Below => ({ line, el: slot(key) })), [places]);

  // One that is changed from the side may be about a line that is far.
  const far = writing.find((w) => comments.asked.current && same(comments.asked.current, w.draft));
  useLayoutEffect(() => {
    if (far && editor && !editor.view.coordsAtPos(editor.view.state.doc.line(far.line).from)) editor.goToLine(far.line, 120);
  });

  const host = useRef<HTMLDivElement>(null);
  /** The line that is pointed at, and how far from the top of the page. */
  const [near, setNear] = useState<{ line: number; top: number } | null>(null);
  const point = (line: number | null) => {
    const box = host.current?.getBoundingClientRect();
    if (!editor || !box || line === null || !lines[line - 1]?.trim()) return setNear(null);
    const top = editor.topOf(line) - box.top;
    setNear((old) => (old?.line === line && Math.abs(old.top - top) < 1 ? old : { line, top }));
  };
  const follow = (e: MouseEvent) => {
    const over = e.target as Element;
    if (over.closest(".spec-say")) return;
    point(over.closest(".spec-slot") ? null : (editor?.lineAt(over) ?? null));
  };
  // From the keyboard, it goes with the cursor.
  useEffect(() => editor?.watch(() => {
    const { state, hasFocus } = editor.view;
    if (hasFocus) point(state.doc.lineAt(state.selection.main.head).number);
  }), [editor, lines]);
  useEffect(() => setNear(null), [places, exact, text]);
  const open = (line: number) => {
    setNear(null);
    const quote = lines[line - 1] ?? "";
    const old = placed.find((c) => c.line === line) ?? null;
    start({ path, line, quote, text: old?.text ?? "", of: old });
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !near || !(e.target as Element).matches(".cm-content")) return;
    e.preventDefault();
    open(near.line);
  };
  const noted = near && placed.some((c) => c.line === near.line);
  return (
    <div ref={host} className="spec-lines" data-where={where} onMouseMove={follow} onMouseLeave={() => setNear(null)} onKeyDown={key}>
      <MarkdownText value={text} label={label} exact={exact} spots={marked} below={below} onLink={onLink} onReady={onEditor} />
      {near && (
        <button type="button" className="spec-say" style={{ top: near.top }} title={noted ? "Cambiar el comentario" : "Comentar esta línea"} aria-label={`${noted ? "Cambiar el comentario de" : "Comentar"} la línea ${near.line}`} onClick={() => open(near.line)}>
          {noted ? <Pencil /> : <MessageSquarePlus />}
        </button>
      )}
      {inside.map(({ key, what }) => createPortal(what, slot(key), key))}
    </div>
  );
}

function Composer({ draft, comments: { asked, type, drop, save } }: { draft: Draft; comments: Comments }) {
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!asked.current || !same(asked.current, draft)) return;
    asked.current = null;
    // A long text only draws what is near: its line may still be on its way.
    const enter = (tries: number) => {
      if (!box.current) return;
      if (!box.current.isConnected) return void (tries && requestAnimationFrame(() => enter(tries - 1)));
      box.current.focus({ preventScroll: true });
      box.current.setSelectionRange(draft.text.length, draft.text.length);
      form.current?.scrollIntoView({ block: "nearest" });
    };
    enter(20);
  });
  const ready = draft.text.trim() !== "" && !busy;
  const send = async () => {
    if (!ready) return;
    if (draft.of && untouched(draft)) return drop(draft);
    setBusy(true);
    await save(draft);
    setBusy(false);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
    else if (e.key === "Escape" && untouched(draft)) drop(draft);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <form ref={form} className="spec-write" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <textarea ref={box} className="field selectable" rows={2} value={draft.text} placeholder="Qué hay que cambiar aquí" aria-label="Tu comentario" onChange={(e) => type(draft, e.target.value)} onKeyDown={key} />
      <div><button type="submit" className="btn primary small" disabled={!ready}>{draft.of ? "Guardar" : "Comentar"}</button><button type="button" className="btn plain small" onClick={() => drop(draft)}>Cancelar</button></div>
    </form>
  );
}

/** What can be done with one. Changing it opens the box where its line is. */
function Actions({ comment: c, comments }: { comment: Comment; comments: Comments }) {
  const { line } = c;
  return (
    <span className="spec-acts">
      {line !== null && <button type="button" title="Cambiar" aria-label="Cambiar el comentario" onClick={() => comments.start({ path: c.path, line, quote: c.quote, text: c.text, of: c })}><Pencil /></button>}
      <button type="button" title="Quitar" aria-label="Quitar el comentario" onClick={() => void comments.change(c.id, "remove")}><X /></button>
    </span>
  );
}

export function Note({ comment, comments, line }: { comment: Comment; comments: Comments; line?: number }) {
  return <article className="spec-note" data-line={line}><MessageSquareText aria-hidden /><p className="selectable">{comment.text}</p><Actions comment={comment} comments={comments} /></article>;
}

/** The notes at the side of the page, each one at the height of its line. If two would touch, the second one goes down. */
export function Margin({ path, text, editor, comments, children }: { path: string; text: string; editor: MarkdownEditor | null; comments: Comments; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const placed = useMemo(() => placedOn(comments.all, path, linesOf(text)), [comments.all, path, text]);
  const list = placed.filter((c) => !comments.drafts.some((d) => d.of?.id === c.id));
  const which = list.map((c) => `${c.id} ${c.line} ${c.text}`).join("\n");
  useLayoutEffect(() => {
    const el = host.current;
    if (!editor || !el) return;
    const notes = [...el.querySelectorAll<HTMLElement>("[data-line]")];
    const align = () => editor.view.requestMeasure({
      key: el,
      read: () => {
        const { top } = el.getBoundingClientRect();
        let free = -Infinity;
        return notes.map((n) => {
          const y = Math.max(editor.topOf(Number(n.dataset.line)) - top, free);
          free = y + n.offsetHeight + 8;
          return y;
        });
      },
      write: (all) => all.forEach((y, n) => notes[n]?.style.setProperty("top", `${y}px`)),
    });
    align();
    const watch = new ResizeObserver(align);
    for (const it of [editor.view.dom, el, ...notes]) watch.observe(it);
    const page = editor.view.dom.closest("[data-clip]");
    page?.addEventListener("scroll", align, { passive: true });
    return () => {
      watch.disconnect();
      page?.removeEventListener("scroll", align);
    };
  }, [editor, which]);
  return (
    <aside className="spec-margin" aria-label="Comentarios">
      <div ref={host}>{list.map((c) => <Note key={c.id} comment={c} comments={comments} line={c.line} />)}</div>
      {children}
    </aside>
  );
}

/** The ones that wait for the person, above the text: no line says anymore what they were about. */
export function Waiting({ path, comments }: { path: string; comments: Comments }) {
  const list = commentsOn(comments.all, path).filter((c) => c.line === null);
  if (!list.length) return null;
  return (
    <section className="spec-moved" aria-label="Su línea cambió">
      <h3 className="heading">{list.length === 1 ? "Su línea cambió" : `Su línea cambió: ${list.length} comentarios`}</h3>
      <p>Puede que tu agente ya lo haya corregido. No van en el prompt, a menos que digas que siguen haciendo falta.</p>
      <ul>
        {list.map((c) => (
          <li key={c.id}>
            <small>{c.under && `En «${c.under}», `}{c.under ? "antes decía" : "Antes decía"}: <q>{bare(c.quote)}</q></small>
            <p className="selectable">{c.text}</p>
            <div>
              {c.state === "kept" ? <span className="tag brand"><Check />Va en el prompt</span> : <button type="button" className="btn small" onClick={() => void comments.change(c.id, "keep")}>Sigue haciendo falta</button>}
              <button type="button" className="btn plain small" onClick={() => void comments.change(c.id, "remove")}>Quitar</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The ones whose document isn't there, such as when it is in another branch. */
export function Homeless({ comments }: { comments: Comments }) {
  const list = comments.all.filter((c) => c.state === "gone");
  if (!list.length) return null;
  return (
    <section className="spec-homeless" aria-label="Comentarios sin su documento">
      <h3>Comentarios sin su documento</h3>
      <p>Su documento no está en la carpeta. Si vuelve, por ejemplo al cambiar de rama, vuelven a su lugar.</p>
      <ul>{list.map((c) => <li key={c.id}><small>{c.path}</small><p className="selectable">{c.text}</p><Actions comment={c} comments={comments} /></li>)}</ul>
    </section>
  );
}

/** How many a document has. */
export function Count({ of, path }: { of: Comments; path: string }) {
  const n = commentsOn(of.all, path).length;
  return n ? <span className="count" title={plural(n, "comentario")}>{n}</span> : null;
}

/** What goes in the prompt, numbered as there. The thread of each one starts in its line. */
export function Said({ path, comments, onGo }: { path: string; comments: Comments; onGo: (line: number) => void }) {
  return (
    <div className="spec-said" data-purpose="instrucciones">
      <header><MessageSquareText aria-hidden /><b>Comentarios</b></header>
      <ol>
        {commentsOn(comments.all, path).filter(goes).map((c, n) => (
          <li key={c.id}>
            <i data-wire={`goes-${c.id}`} />
            <span>{n + 1}.</span>
            <div>{c.line !== null ? <button type="button" title={c.quote.trim()} onClick={() => onGo(c.line ?? 1)}>Línea {c.line}: {bare(c.quote)}</button> : <small>Antes decía: {bare(c.quote)}</small>}<p className="selectable">{c.text}</p></div>
            <Actions comment={c} comments={comments} />
          </li>
        ))}
      </ol>
    </div>
  );
}
