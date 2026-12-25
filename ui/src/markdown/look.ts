// How a text in Markdown looks while it is read or written: with its format, and its signs out of sight.
// The text itself never changes here. Nothing it says stays hidden: what cannot be shown with format is shown as written.
import { markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { type EditorState, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import type { SyntaxNode, Tree } from "@lezer/common";
import { blockKind } from "../notebook/blocks.ts";
import { readFront } from "./front.ts";
import { rowsOf, tableWidget } from "./table.ts";
import { FrontCard } from "./frontCard.ts";

/** A run of text that is not the same in the other version. Both use the same number. */
export interface Mark {
  from: number;
  to: number;
  change: number;
}

/** A place to look at, such as what comes next. With `line`, all of its line. */
export interface Spot {
  from: number;
  to: number;
  css: string;
  line?: boolean;
  /** Next to its line, with the name of the thread that starts there. */
  badge?: { text: string; wire: string };
}

/** Something of the page that goes under a line. The first line is 1. */
export interface Below {
  line: number;
  el: HTMLElement;
}

export interface Look {
  /** As it is saved, with every sign. */
  exact: boolean;
  editable: boolean;
  focused: boolean;
  /** The options of a piece, as they are written. */
  front: boolean;
  marks: readonly Mark[];
  /** Which version it is, if it is being compared. */
  side: "before" | "after" | null;
  /** Points at the lines that changed instead of coloring them. */
  bars: boolean;
  /** In a prompt, pieces are drawn by someone else. */
  pieces: boolean;
  /** The same, only for the files it carries. */
  files: boolean;
  spots: readonly Spot[];
  below: readonly Below[];
}
export const PLAIN: Look = { exact: false, editable: false, focused: false, front: false, marks: [], side: null, bars: false, pieces: false, files: false, spots: [], below: [] };

export const change = StateEffect.define<Partial<Look>>();

interface Shown extends Look {
  all: DecorationSet;
  /** What the cursor jumps over. */
  hidden: DecorationSet;
  /** Where the text of a line starts, after the signs that are out of sight. */
  starts: ReadonlyMap<number, number>;
}

/** The end of the version's thread. */
export function anchor(name: string): HTMLElement {
  const el = document.createElement("i");
  el.dataset.wire = name;
  return el;
}

class Small extends WidgetType {
  readonly key: string;
  readonly draw: (view: EditorView, el: HTMLElement) => void;
  constructor(key: string, draw: Small["draw"]) {
    super();
    this.key = key;
    this.draw = draw;
  }
  override eq(o: Small) {
    return o.key === this.key;
  }
  override toDOM(view: EditorView) {
    const el = document.createElement("span");
    this.draw(view, el);
    return el;
  }
  override ignoreEvent() {
    return this.key.startsWith("box");
  }
}
class Anchor extends WidgetType {
  readonly name: string;
  constructor(name: string) {
    super();
    this.name = name;
  }
  override eq(o: Anchor) {
    return o.name === this.name;
  }
  override toDOM() {
    return anchor(this.name);
  }
}

/** What it holds belongs to the page: here it only gets a place. */
class Slot extends WidgetType {
  readonly el: HTMLElement;
  constructor(el: HTMLElement) {
    super();
    this.el = el;
  }
  override eq(o: Slot) {
    return o.el === this.el;
  }
  override toDOM() {
    return this.el;
  }
  override ignoreEvent() {
    return true;
  }
}
export function badgeOf({ text, wire }: NonNullable<Spot["badge"]>): HTMLElement {
  const el = anchor(wire);
  el.className = "md-badge";
  el.textContent = text;
  return el;
}
const badge = (b: NonNullable<Spot["badge"]>) => new Small(`badge ${b.text} ${b.wire}`, (_, el) => { el.append(badgeOf(b)); });

/** What is not the same in the sign of an item: its color, and the ends of its threads. */
interface Touched {
  css: string;
  threads: string[];
}
const bullet = (sign: string, { css, threads }: Touched) => new Small(`mark ${sign} ${css} ${threads}`, (_, el) => {
  el.className = `md-mark ${css}`;
  el.textContent = /\d/.test(sign) ? sign : "•";
  el.prepend(...threads.map(anchor));
});
const checkbox = (done: boolean, editable: boolean, after: number, { css, threads }: Touched) => new Small(`box ${done} ${editable} ${after} ${css} ${threads}`, (view, el) => {
  el.className = `md-mark ${css}`;
  el.append(...threads.map(anchor));
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = done;
  box.disabled = !editable;
  box.setAttribute("aria-label", "Hecho");
  box.onchange = () => {
    const at = view.posAtDOM(el) + after + 1;
    view.dispatch({ changes: { from: at, to: at + 1, insert: done ? " " : "x" }, userEvent: "input.check" });
  };
  el.append(box);
});
const rule = new Small("rule", (_, el) => { el.className = "md-rule"; });

const INLINE: Record<string, [css: string, sign: string]> = {
  StrongEmphasis: ["md-strong", "EmphasisMark"], Emphasis: ["md-em", "EmphasisMark"], Strikethrough: ["md-strike", "StrikethroughMark"], InlineCode: ["md-code", "CodeMark"],
};
export const FRONT_MATTER = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?=\n|$)/;

/** Pure: from the text and how it is being looked at, what to draw. */
export function draw(state: EditorState, look: Look): Pick<Shown, "all" | "hidden" | "starts"> {
  const { doc } = state;
  const text = doc.toString();
  const ranges: Range<Decoration>[] = [];
  let hides: { from: number; to: number }[] = [];
  const jumps: Range<Decoration>[] = [];
  const starts = new Map<number, number>();
  const lines = new Map<number, string>();
  const styled = (n: number, css: string) => lines.set(n, `${lines.get(n) ?? ""} ${css}`.trim());
  const hide = (from: number, to: number) => { if (from < to) hides.push({ from, to }); };
  const mark = (from: number, to: number, css: string, title?: string) => { if (from < to) ranges.push(Decoration.mark({ class: css, ...(title ? { attributes: { title } } : {}) }).range(from, to)); };
  const near = (from: number, to: number) => look.focused && look.editable && state.selection.ranges.some((r) => r.from <= to && r.to >= from);
  const changed = (from: number, to: number) => look.marks.some((m) => m.from < to && m.to > from);
  /** Threads that start inside something drawn whole leave from it. */
  const threads = (from: number, to: number) => look.marks.filter((m, i) => m.from >= from && m.from < to && first(i)).map((m) => `${look.side}-${m.change}`);
  const first = (i: number) => look.marks.findIndex((m) => m.change === look.marks[i]?.change) === i;
  const whole: { from: number; to: number }[] = [];
  /** The signs of items, which draw their own threads. */
  const items: { from: number; to: number }[] = [];

  const finish = () => {
    // The text may have changed before its spots did.
    for (const s of look.spots.filter((s) => s.to <= doc.length)) {
      if (!s.line) mark(s.from, s.to, s.css);
      // What is drawn whole says it itself.
      else if (!whole.some((w) => s.from >= w.from && s.from < w.to)) {
        const { from } = doc.lineAt(s.from);
        ranges.push(Decoration.line({ class: s.css }).range(from));
        if (s.badge) ranges.push(Decoration.widget({ widget: badge(s.badge), side: -1 }).range(from));
      }
    }
    for (const [i, { line, el }] of look.below.entries()) {
      if (line > doc.lines) continue;
      const l = doc.line(line);
      const at = whole.find((w) => l.from >= w.from && l.from < w.to)?.to ?? l.to;
      ranges.push(Decoration.widget({ widget: new Slot(el), block: true, side: i + 1 }).range(at));
    }
    for (const [i, m] of look.marks.entries()) {
      if (!look.bars) mark(m.from, m.to, look.side === "before" ? "md-del" : "md-ins");
      if (look.side && first(i) && ![...whole, ...items].some((w) => m.from >= w.from && m.from < w.to)) ranges.push(Decoration.widget({ widget: new Anchor(`${look.side}-${m.change}`), side: -1 }).range(m.from));
    }
    const replaced = hides.map((h) => Decoration.replace({}).range(h.from, h.to));
    return { all: Decoration.set([...ranges, ...replaced, ...jumps], true), hidden: Decoration.set([...replaced, ...jumps], true), starts };
  };
  if (look.exact) return finish();

  let begin = 0;
  const front = readFront(text);
  const yaml = front ? null : FRONT_MATTER.exec(text);
  if (front || yaml) {
    begin = front?.end ?? yaml?.[0].length ?? 0;
    const readable = front && front.data.length + front.options.length > 0;
    if (readable && !look.front && !changed(0, begin)) {
      whole.push({ from: 0, to: begin });
      jumps.push(Decoration.replace({ block: true, widget: new FrontCard(text.slice(0, begin), look.editable, () => change.of({ front: true })) }).range(0, begin));
    } else box(1, doc.lineAt(begin).number, "md-block");
  }
  for (const m of text.slice(begin).matchAll(/\{\{([\w-]+)\}\}/g)) {
    const from = begin + m.index;
    const to = from + m[0].length;
    mark(from, to, "md-option", "Aquí entra lo que se elija en esta opción");
    if (!near(from, to)) {
      hide(from, from + 2);
      hide(to - 2, to);
    }
  }

  function box(from: number, to: number, css: string) {
    for (let n = from; n <= to; n++) styled(n, `${css}${n === from ? " first" : ""}${n === to ? " last" : ""}`);
  }

  function walk(tree: Tree, base: number) {
    tree.iterate({ enter: ({ name, node, ...at }) => {
      const [from, to] = [at.from + base, at.to + base];
      if (name === "Document") return undefined;
      if (to <= begin) return false;
      const line = doc.lineAt(from);
      const child = (kind: string) => node.getChildren(kind).map((c: SyntaxNode) => ({ from: c.from + base, to: c.to + base }));
      const signs = (list: { from: number; to: number }[], show: boolean) => { for (const s of list) show ? mark(s.from, s.to, "md-sign") : hide(s.from, s.to); };

      const heading = /^(ATX|Setext)Heading(\d)$/.exec(name);
      if (heading) {
        styled(line.number, `md-h${heading[2]}`);
        const [open, ...rest] = child("HeaderMark");
        if (heading[1] === "Setext") signs(open ? [open] : [], true);
        else if (open) {
          const end = Math.min(open.to + (/^[ \t]*/.exec(text.slice(open.to, line.to))?.[0].length ?? 0), line.to);
          hide(open.from, end);
          starts.set(line.from, end);
          signs(rest, near(from, to));
        }
      } else if (INLINE[name]) {
        const [css, sign] = INLINE[name];
        mark(from, to, css);
        signs(child(sign), near(from, to));
      } else if (name === "Link") {
        const [open, close] = child("LinkMark");
        const url = child("URL")[0];
        if (!open || !close || !url) return undefined;
        mark(open.to, close.from, "md-link", text.slice(url.from, to - 1));
        // Without a name there would be nothing to see, nor if what changes is where it leads.
        const moved = look.marks.some((m) => m.from >= close.from && m.to <= to);
        signs([{ from, to: open.to }, { from: close.from, to }], near(from, to) || open.to === close.from || moved);
      } else if (name === "Image") {
        mark(from, to, "md-sign", "Las imágenes no se cargan");
        return false;
      } else if (name === "URL" || name === "Autolink") {
        mark(from, to, "md-link");
        return false;
      } else if (name === "Escape") {
        if (!near(from, to)) hide(from, from + 1);
      } else if (name === "ListItem") {
        let depth = 0;
        for (let p = node.parent; p; p = p.parent) if (/List$/.test(p.name)) depth++;
        const [sign] = child("ListMark");
        const task = node.getChild("Task")?.getChild("TaskMarker");
        if (!sign) return undefined;
        const last = doc.lineAt(to).number;
        for (let n = line.number; n <= last; n++) {
          const l = doc.line(n);
          const old = (lines.get(n) ?? "").replace(/md-item(-start)?|md-in-\d/g, "").trim();
          lines.set(n, `${old} ${n === line.number ? "md-item-start" : "md-item"} md-in-${Math.min(depth, 6)}`.trim());
          const indent = /^\s*/.exec(l.text)?.[0].length ?? 0;
          if (n === line.number || !indent || indent === l.length) continue;
          hide(l.from, l.from + indent);
          starts.set(l.from, l.from + indent);
        }
        const todo = task ? { from: task.from + base, to: task.to + base } : null;
        const end = Math.min((todo ?? sign).to + 1, line.to);
        const done = todo !== null && /x/i.test(text.slice(todo.from, todo.to));
        if (/^\s*$/.test(text.slice(line.from, sign.from))) hide(line.from, sign.from);
        const touched: Touched = { css: look.bars || !changed(sign.from, end) ? "" : look.side === "before" ? "md-del" : "md-ins", threads: threads(sign.from, end) };
        items.push({ from: sign.from, to: end });
        jumps.push(Decoration.replace({ widget: todo ? checkbox(done, look.editable, todo.from - sign.from, touched) : bullet(text.slice(sign.from, sign.to), touched) }).range(sign.from, end));
        starts.set(line.from, end);
        if (done) mark(end, line.to, "md-done");
      } else if (name === "Blockquote") {
        for (let n = line.number; n <= doc.lineAt(to).number; n++) styled(n, "md-quote");
      } else if (name === "QuoteMark") {
        const end = to + (text[to] === " " ? 1 : 0);
        hide(from, end);
        starts.set(line.from, end);
      } else if (name === "FencedCode") {
        const info = child("CodeInfo")[0];
        const kind = info && blockKind(text.slice(info.from, info.to));
        const last = doc.lineAt(to);
        if (kind && (look.pieces || (look.files && kind === "file"))) {
          for (let n = line.number; n <= last.number; n++) styled(n, "md-as-is");
          return false;
        }
        const closed = last.number > line.number && /^\s*[`~]{3,}\s*$/.test(last.text);
        box(line.number, last.number, kind === "own" ? "md-own" : "md-block");
        styled(line.number, "md-fence");
        if (!near(line.from, line.to)) hide(from, info?.from ?? line.to);
        if (closed) {
          styled(last.number, "md-fence");
          if (!near(last.from, last.to)) hide(last.from, last.to);
        }
        // The text of a piece is also Markdown.
        const inner = line.to + 1;
        const end = closed ? last.from - 1 : to;
        if (kind === "own" && inner < end) walk(markdownLanguage.parser.parse(text.slice(inner, end)), inner);
        return false;
      } else if (name === "CodeBlock") {
        box(line.number, doc.lineAt(to).number, "md-block");
        return false;
      } else if (name === "HorizontalRule") {
        if (!near(from, to)) jumps.push(Decoration.replace({ widget: rule }).range(from, to));
      } else if (name === "Table") {
        const end = doc.lineAt(to).to;
        const source = text.slice(line.from, end);
        const [row, column] = [line.from + (source.indexOf("\n") + 1 || source.length), line.from + (source.indexOf("\n", source.indexOf("\n") + 1) + 1 || source.length)];
        // A change that only touches the line under the titles would not be seen.
        const unseen = look.marks.some((m) => m.from >= row && m.to <= column && m.to > m.from);
        if (unseen || line.from !== from) return false;
        whole.push({ from: line.from, to: end });
        const marks = look.marks.flatMap((m) => (m.from < end && m.to > line.from ? [{ from: m.from - line.from, to: m.to - line.from }] : []));
        const lit = look.spots.flatMap((s) => (s.line && s.from >= line.from && s.from < end ? [{ row: doc.lineAt(s.from).number - line.number, css: s.css, ...(s.badge ? { badge: s.badge } : {}) }] : []));
        jumps.push(Decoration.replace({ block: true, widget: tableWidget(rowsOf(source), { editable: look.editable, lit, marks, bars: look.bars, side: look.side, threads: threads(line.from, end) }) }).range(line.from, end));
        return false;
      } else if (/^(HTML|Comment|ProcessingInstruction)/.test(name)) {
        mark(from, to, "md-html", "Se muestra tal cual: el agente también lo recibe");
      }
      return undefined;
    } });
  }
  walk(ensureSyntaxTree(state, doc.length, 400) ?? syntaxTree(state), 0);

  // If all that changes is out of sight, such as going from a list to another, it is brought back.
  for (const m of look.marks) {
    let seen = text.slice(m.from, m.to);
    for (const h of hides.filter((h) => h.from < m.to && h.to > m.from).sort((a, b) => b.from - a.from)) seen = seen.slice(0, Math.max(0, h.from - m.from)) + seen.slice(h.to - m.from);
    if (!seen.trim() && text.slice(m.from, m.to).trim()) hides = hides.filter((h) => h.from >= m.to || h.to <= m.from);
  }
  // In a prompt, the empty line with the cursor says what can be done there.
  const here = look.editable && (look.focused || look.pieces) ? doc.lineAt(state.selection.main.head).number : 0;
  for (let n = 1; n <= doc.lines; n++) {
    const l = doc.line(n);
    if (whole.some((w) => l.from >= w.from && l.from < w.to)) continue;
    const css = lines.get(n) ?? "";
    const more = `${!l.text.trim() && !/md-(block|as-is|own|item)/.test(css) && n !== here ? "md-gap" : ""} ${look.bars && l.length && changed(l.from, l.to) ? "md-new" : ""}`;
    const all = `${css} ${more}`.trim();
    if (all) ranges.push(Decoration.line({ class: all }).range(l.from));
  }
  return finish();
}

/** Where writing starts in the line of the cursor, if it is before that. */
export function settled(state: EditorState): number | null {
  const { starts, exact, editable } = state.field(lookField);
  const { main, ranges } = state.selection;
  const start = starts.get(state.doc.lineAt(main.head).from);
  return !exact && editable && main.empty && ranges.length === 1 && start !== undefined && main.head < start ? start : null;
}

const FOCUS = StateEffect.define<boolean>();

export const lookField = StateField.define<Shown>({
  create: (state) => ({ ...PLAIN, ...draw(state, PLAIN) }),
  update(value, tr) {
    let look: Look = value;
    for (const e of tr.effects) {
      if (e.is(change)) look = { ...look, ...e.value };
      if (e.is(FOCUS)) look = { ...look, focused: e.value };
    }
    if (tr.docChanged && look.marks.length) {
      look = { ...look, marks: look.marks.map((m) => ({ ...m, from: tr.changes.mapPos(m.from, 1), to: tr.changes.mapPos(m.to, -1) })).filter((m) => m.from < m.to) };
    }
    const moved = tr.selection !== undefined && look.editable && look.focused;
    if (look === value && !tr.docChanged && !moved && syntaxTree(tr.startState) === syntaxTree(tr.state)) return value;
    return { ...look, ...draw(tr.state, look) };
  },
  provide: (f) => [EditorView.decorations.from(f, (v) => v.all), EditorView.atomicRanges.of((view) => view.state.field(f).hidden)],
});

export const looking = (look: Partial<Look>) => [
  lookField.init((state) => {
    const whole = { ...PLAIN, ...look };
    return { ...whole, ...draw(state, whole) };
  }),
  EditorView.focusChangeEffect.of((_, focused) => FOCUS.of(focused)),
];
