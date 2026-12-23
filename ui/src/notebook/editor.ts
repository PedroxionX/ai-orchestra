// The text of a prompt. Pieces show as chips; everything else is plain Markdown.
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState, type Extension, Prec, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, GutterMarker, gutter, keymap, placeholder, showTooltip, type Tooltip, WidgetType } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { BlockView } from "@/types/BlockView";
import type { OptionSpec } from "@/types/OptionSpec";
import type { OptionValue } from "@/types/OptionValue";
import { insertion, insertionPoint, move, removal, type Span, spans } from "./blocks";

const icon = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const PUZZLE = icon('<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>');
const CHEVRON = icon('<path d="m9 18 6-6-6-6"/>');
const PLUS = icon('<path d="M5 12h14"/><path d="M12 5v14"/>');
const GRIP = icon([5, 12, 19].map((y) => `<circle cx="9" cy="${y}" r="1"/><circle cx="15" cy="${y}" r="1"/>`).join(""));

export interface EditorEvents {
  onChange: (text: string) => void;
  /** The selected chip, or `null`. */
  onSelect: (at: number | null) => void;
  onInsert: () => void;
  onConvert: (from: number, to: number) => void;
  /** What the piece declares, in its order. */
  optionsOf: (piece: string) => OptionSpec[];
}

const learn = StateEffect.define<BlockView[]>();
const select = StateEffect.define<number | null>();
/** Where a piece is about to be inserted. */
const showHole = StateEffect.define<{ at: number; name: string } | null>({ map: (h, c) => h && { ...h, at: c.mapPos(h.at) } });

interface Chips {
  spans: Span[];
  /** What the core said about each block, by its text. */
  known: ReadonlyMap<string, BlockView>;
  selected: number | null;
  hole: { at: number; name: string } | null;
  chips: DecorationSet;
  all: DecorationSet;
}

const LIST = new Intl.ListFormat("es");

function shortValue(v: OptionValue): string {
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (!Array.isArray(v)) return String(v);
  const all = LIST.format(v).replaceAll("`", "");
  return v.length === 0 ? "ninguno" : all.length > 32 ? String(v.length) : all;
}

class Chip extends WidgetType {
  readonly block: BlockView;
  readonly selected: boolean;
  readonly events: EditorEvents;
  constructor(block: BlockView, selected: boolean, events: EditorEvents) {
    super();
    this.block = block;
    this.selected = selected;
    this.events = events;
  }
  override eq(o: Chip) {
    return o.block === this.block && o.selected === this.selected;
  }
  override toDOM(view: EditorView) {
    const { block, selected } = this;
    const el = document.createElement("div");
    el.className = "chip-line";
    const chip = document.createElement("div");
    chip.className = `chip${selected ? " selected" : ""}${block.errors.length ? " bad" : ""}`;
    chip.tabIndex = 0;
    chip.role = "button";
    chip.ariaPressed = String(selected);
    if (selected) chip.dataset.wire = "block";
    chip.innerHTML = `<div class="chip-name">${PUZZLE}<b></b>${CHEVRON}</div>`;
    (chip.querySelector("b") as HTMLElement).textContent = block.piece;
    const options = document.createElement("div");
    options.className = "chip-options";
    for (const { name, label: called } of this.events.optionsOf(block.piece)) {
      const value = block.values[name];
      const usual = !block.written.includes(name);
      // What was not touched shows only if it says something.
      if (value === undefined || (usual && (typeof value === "boolean" || value === "" || (Array.isArray(value) && !value.length)))) continue;
      const o = document.createElement("span");
      const label = document.createElement("i");
      label.textContent = `${called.toLowerCase()} `;
      o.append(label, shortValue(value));
      options.append(o);
    }
    if (options.childElementCount) chip.append(options);
    for (const e of block.errors) {
      const p = document.createElement("p");
      p.textContent = e.message;
      chip.append(p);
    }
    const pick = () => view.dispatch({ effects: select.of(view.posAtDOM(el)) });
    chip.onclick = pick;
    chip.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pick();
      }
    };
    el.append(chip);
    return el;
  }
  override ignoreEvent() {
    return true;
  }
}

class Hole extends WidgetType {
  readonly name: string;
  constructor(name: string) {
    super();
    this.name = name;
  }
  override eq(o: Hole) {
    return o.name === this.name;
  }
  override toDOM() {
    const el = document.createElement("div");
    el.className = "chip-line";
    el.innerHTML = `<div class="hole" data-wire="block">${PUZZLE}<span></span></div>`;
    (el.querySelector("span") as HTMLElement).textContent = `Aquí va «${this.name}»`;
    return el;
  }
}

class InsertHere extends WidgetType {
  readonly events: EditorEvents;
  constructor(events: EditorEvents) {
    super();
    this.events = events;
  }
  override eq() {
    return true;
  }
  override toDOM() {
    const el = document.createElement("button");
    el.type = "button";
    el.tabIndex = -1;
    el.className = "insert-here";
    el.innerHTML = `${PLUS}Insertar pieza aquí<kbd>/</kbd>`;
    // Before the editor moves the cursor.
    el.onmousedown = (e) => {
      e.preventDefault();
      this.events.onInsert();
    };
    return el;
  }
  override ignoreEvent() {
    return true;
  }
}

class Grip extends GutterMarker {
  override toDOM() {
    const el = document.createElement("span");
    el.innerHTML = GRIP;
    el.title = "Arrastra para mover. También Alt + flechas";
    return el;
  }
}
const GRIP_MARK = new Grip();

export class PromptEditor {
  readonly view: EditorView;
  private readonly field: StateField<Chips>;
  private readonly events: EditorEvents;
  private readonly marker = document.createElement("div");

  constructor(parent: HTMLElement, text: string, events: EditorEvents) {
    this.events = events;
    this.field = this.chips();
    this.marker.className = "drop-marker";
    this.marker.hidden = true;
    this.view = new EditorView({ parent, state: this.state(text) });
    this.view.dom.append(this.marker);
  }

  destroy() {
    this.view.destroy();
  }

  get text() {
    return this.view.state.doc.toString();
  }

  /** Replaces everything and forgets what could be undone. */
  open(text: string) {
    this.view.setState(this.state(text));
  }

  learn(blocks: BlockView[]) {
    this.view.dispatch({ effects: learn.of(blocks) });
  }

  /** What the core said about the chip that starts there. */
  block(at: number): BlockView | undefined {
    const { spans, known } = this.view.state.field(this.field);
    const span = spans.find((s) => s.from === at);
    return span && known.get(this.text.slice(span.from, span.to).trim());
  }

  select(at: number | null) {
    this.view.dispatch({ effects: select.of(at) });
  }

  hole(hole: { at: number; name: string } | null) {
    this.view.dispatch({ effects: showHole.of(hole) });
  }

  /** Where a new piece would go now. */
  insertionPoint() {
    return insertionPoint(this.text, this.view.state.selection.main.head);
  }

  insert(at: number, block: BlockView) {
    const { from, to, insert, start } = insertion(this.text, at, block.raw);
    this.view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: Math.min(from + insert.length, start + block.raw.length + 1) },
      effects: [learn.of([block]), showHole.of(null), select.of(start)],
      scrollIntoView: true,
      userEvent: "input",
    });
  }

  /** Changes the options of a chip. */
  replace(at: number, block: BlockView) {
    const span = this.view.state.field(this.field).spans.find((s) => s.from === at);
    if (span) this.view.dispatch({ changes: { from: span.from, to: span.to, insert: block.raw }, effects: [learn.of([block]), select.of(at)], userEvent: "input" });
  }

  remove(at: number) {
    const span = this.view.state.field(this.field).spans.find((s) => s.from === at);
    if (!span) return;
    this.view.dispatch({ changes: removal(this.text, span), effects: select.of(null), userEvent: "delete" });
    this.view.focus();
  }

  /** The paragraphs a selection touches, whole. */
  whole(from: number, to: number): { from: number; to: number; text: string } | null {
    const touched = spans(this.text).filter((s) => s.from < to && s.to > from);
    const [first, last] = [touched[0], touched.at(-1)];
    return first && last ? { from: first.from, to: last.to, text: this.text.slice(first.from, last.to) } : null;
  }

  /** Puts a block instead of some paragraphs. */
  convert(from: number, to: number, block: BlockView) {
    this.view.dispatch({ changes: { from, to, insert: block.raw }, selection: { anchor: from + block.raw.length }, effects: [learn.of([block]), select.of(from)], userEvent: "input" });
  }

  /** The gap between blocks closest to a point of the window, and shows it. `null` outside the text. */
  aim(x: number, y: number): { gap: number; at: number } | null {
    const box = this.view.scrollDOM.getBoundingClientRect();
    if (x < box.left - 40 || x > box.right + 40) return this.stopAiming();
    const list = this.view.state.field(this.field).spans;
    const top = this.view.documentTop;
    const edges = list.map((s) => ({ top: this.view.lineBlockAt(s.from).top + top, bottom: this.view.lineBlockAt(s.to).bottom + top }));
    const gap = edges.filter((e) => (e.top + e.bottom) / 2 < y).length;
    const [above, below] = [edges[gap - 1], edges[gap]];
    const line = above && below ? (above.bottom + below.top) / 2 : (above?.bottom ?? below?.top ?? top);
    this.marker.hidden = false;
    this.marker.style.top = `${line - this.view.dom.getBoundingClientRect().top}px`;
    return { gap, at: list[gap]?.from ?? this.view.state.doc.length };
  }

  stopAiming(): null {
    this.marker.hidden = true;
    return null;
  }

  private moveTo(index: number, gap: number): boolean {
    const change = move(this.text, this.view.state.field(this.field).spans, index, gap);
    if (!change) return false;
    const { from, to, insert, start } = change;
    this.view.dispatch({ changes: { from, to, insert }, selection: { anchor: start }, scrollIntoView: true, userEvent: "move" });
    return true;
  }

  private startDrag(from: number, e: PointerEvent) {
    const index = this.view.state.field(this.field).spans.findIndex((s) => s.from === from);
    if (index < 0 || e.button !== 0) return false;
    e.preventDefault();
    let target: { gap: number } | null = null;
    const go = (e: PointerEvent) => {
      target = this.aim(e.clientX, e.clientY);
    };
    const end = (e: PointerEvent) => {
      removeEventListener("pointermove", go);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      this.stopAiming();
      if (target && e.type === "pointerup") this.moveTo(index, target.gap);
    };
    addEventListener("pointermove", go);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
    return true;
  }

  private nudge(by: -1 | 1): boolean {
    const { spans, selected } = this.view.state.field(this.field);
    const at = selected ?? this.view.state.selection.main.head;
    const index = spans.findIndex((s) => at >= s.from && at <= s.to);
    return index >= 0 && this.moveTo(index, by < 0 ? index - 1 : index + 2);
  }

  private chips(): StateField<Chips> {
    const build = (state: EditorState, base: Omit<Chips, "chips" | "all">): Chips => {
      const text = state.doc.toString();
      const ranges: Range<Decoration>[] = [];
      let selected: number | null = null;
      for (const s of base.spans) {
        const block = s.piece && base.known.get(text.slice(s.from, s.to).trim());
        // Until the core can read it, a block shows as it is written, so it can be fixed.
        if (!block) continue;
        if (s.from === base.selected) selected = s.from;
        ranges.push(Decoration.replace({ widget: new Chip(block, s.from === base.selected, this.events), block: true }).range(s.from, s.to));
      }
      const chips = Decoration.set(ranges);
      const line = state.doc.lineAt(state.selection.main.head);
      const extra: Range<Decoration>[] = [];
      if (base.hole) extra.push(Decoration.widget({ widget: new Hole(base.hole.name), block: true, side: 1 }).range(Math.min(base.hole.at, state.doc.length)));
      else if (state.selection.main.empty && !line.text) extra.push(Decoration.widget({ widget: new InsertHere(this.events), side: 1 }).range(line.from));
      return { ...base, selected, chips, all: chips.update({ add: extra, sort: true }) };
    };
    return StateField.define<Chips>({
      create: (state) => build(state, { spans: spans(state.doc.toString()), known: new Map(), selected: null, hole: null }),
      update: (value, tr) => {
        let { known, selected, hole } = value;
        if (tr.docChanged) {
          selected = selected === null ? null : tr.changes.mapPos(selected, 1);
          hole = hole && { ...hole, at: tr.changes.mapPos(hole.at) };
        }
        // Moving the cursor or writing leaves the chip.
        if (tr.selection || tr.isUserEvent("input.type")) selected = null;
        let touched = tr.docChanged || tr.selection !== undefined;
        for (const e of tr.effects) {
          if (e.is(learn)) known = new Map([...known, ...e.value.map((b) => [b.raw, b] as const)]);
          else if (e.is(select)) selected = e.value;
          else if (e.is(showHole)) hole = e.value;
          else continue;
          touched = true;
        }
        if (!touched) return value;
        return build(tr.state, { spans: tr.docChanged ? spans(tr.state.doc.toString()) : value.spans, known, selected, hole });
      },
      provide: (f) => [EditorView.decorations.from(f, (c) => c.all), EditorView.atomicRanges.of((v) => v.state.field(f).chips)],
    });
  }

  private state(text: string): EditorState {
    const { events, field } = this;
    const starts = (view: EditorView, at: number) => view.state.field(field).spans.some((s) => s.from === at);
    const bubble = (state: EditorState): Tooltip | null => {
      const { from, to, empty } = state.selection.main;
      if (empty || !state.sliceDoc(from, to).trim()) return null;
      return {
        pos: from,
        above: true,
        create: () => {
          const dom = document.createElement("button");
          dom.type = "button";
          dom.className = "convert";
          dom.innerHTML = `${PUZZLE}Convertir en pieza`;
          dom.onmousedown = (e) => {
            e.preventDefault();
            this.view.dispatch({ selection: { anchor: to } });
            events.onConvert(from, to);
          };
          return { dom };
        },
      };
    };
    const extensions: Extension[] = [
      field,
      history(),
      markdown(),
      syntaxHighlighting(HIGHLIGHT),
      EditorView.lineWrapping,
      placeholder("Escribe tu encargo. Con / insertas una pieza."),
      EditorView.contentAttributes.of({ "aria-label": "Texto del prompt", spellcheck: "true", lang: "es" }),
      gutter({
        class: "grips",
        lineMarker: (view, line) => (starts(view, line.from) ? GRIP_MARK : null),
        widgetMarker: (view, widget, block) => (widget instanceof Chip && starts(view, block.from) ? GRIP_MARK : null),
        lineMarkerChange: (u) => u.docChanged,
        domEventHandlers: { pointerdown: (_, line, e) => this.startDrag(line.from, e as PointerEvent) },
      }),
      StateField.define<Tooltip | null>({ create: bubble, update: (v, tr) => (tr.docChanged || tr.selection ? bubble(tr.state) : v), provide: (f) => showTooltip.from(f) }),
      Prec.high(
        keymap.of([
          { key: "Alt-ArrowUp", run: () => this.nudge(-1) },
          { key: "Alt-ArrowDown", run: () => this.nudge(1) },
          {
            key: "/",
            run: ({ state }) => {
              const { head, empty } = state.selection.main;
              if (!empty || state.doc.lineAt(head).text.trim()) return false;
              events.onInsert();
              return true;
            },
          },
        ]),
      ),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) events.onChange(u.state.doc.toString());
        const [was, is] = [u.startState.field(field, false)?.selected ?? null, u.state.field(field).selected];
        if (was !== is) events.onSelect(is);
      }),
    ];
    return EditorState.create({ doc: text, extensions });
  }
}

const HIGHLIGHT = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "650" },
  { tag: tags.strong, fontWeight: "600" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.monospace, fontFamily: "var(--font-mono)", fontSize: "0.92em" },
  { tag: [tags.processingInstruction, tags.url], color: "var(--soft)" },
]);
