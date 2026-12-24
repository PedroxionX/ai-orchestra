// The text of a prompt. Pieces show as chips; everything else is plain Markdown.
import { defaultKeymap, history, historyKeymap, redo, undo } from "@codemirror/commands";
import { EditorState, type Extension, Prec, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, GutterMarker, gutter, keymap, placeholder, showTooltip, type Tooltip, WidgetType } from "@codemirror/view";
import { ChevronRight, GripVertical, type LucideIcon, Maximize2, Plus, Puzzle, SlidersHorizontal } from "lucide-react";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { MarkdownEditor, settle, type Target, writing } from "@/markdown/editor";
import { change, looking } from "@/markdown/look";
import type { BlockView } from "@/types/BlockView";
import type { OptionSpec } from "@/types/OptionSpec";
import type { OptionValue } from "@/types/OptionValue";
import { difference, insertion, insertionPoint, move, type Own, readOwn, removal, rewriteOwn, type Span, spans, writeOwn } from "./blocks";
import { PURPOSE_ICONS, purposeIcon, purposeName, TASK } from "./purpose";

/** The editor draws without React, so its icons are drawn once and kept as text. */
const drawn = new Map<LucideIcon, string>();
{
  const all = [...new Set([...PURPOSE_ICONS, Puzzle, ChevronRight, Plus, GripVertical, Maximize2, SlidersHorizontal])];
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(all.map((Icon, key) => createElement(Icon, { key, "aria-hidden": true }))));
  all.forEach((Icon, i) => void drawn.set(Icon, host.children[i]?.outerHTML ?? ""));
  root.unmount();
}
const icon = (Icon: LucideIcon) => drawn.get(Icon) ?? "";
const PUZZLE = icon(Puzzle);
const CHEVRON = icon(ChevronRight);
const PLUS = icon(Plus);
const GRIP = icon(GripVertical);
const ADJUST = icon(SlidersHorizontal);
const GROW = icon(Maximize2);

export interface EditorEvents {
  onChange: (text: string) => void;
  /** The selected chip, or `null`. */
  onSelect: (at: number | null) => void;
  onInsert: () => void;
  onConvert: (from: number, to: number) => void;
  /** The text with the cursor: the prompt's, or the one of a piece. */
  onTarget: (target: Target) => void;
  /** To write a piece with the whole screen. */
  onGrow: (at: number) => void;
  /** What the piece says it is, and its options in order. */
  about: (piece: string) => { purpose: string | null; options: OptionSpec[] } | undefined;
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
    const about = this.events.about(block.piece ?? "");
    const purpose = about?.purpose ?? null;
    if (purpose) chip.dataset.purpose = purpose;
    chip.innerHTML = `<div class="chip-name">${icon(purposeIcon(purpose))}<span class="chip-title"><b></b></span>${CHEVRON}</div>`;
    (chip.querySelector("b") as HTMLElement).textContent = block.piece;
    // Saying it twice adds nothing.
    if (purpose && purpose !== block.piece) chip.querySelector(".chip-title")?.append(purposeLabel(purpose));
    const options = document.createElement("div");
    options.className = "chip-options";
    for (const { name, label: called } of about?.options ?? []) {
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

function purposeLabel(purpose: string) {
  const el = document.createElement("span");
  el.className = "purpose";
  el.textContent = purposeName(purpose);
  return el;
}

/** What a piece of this prompt only needs from the editor it is in. */
interface Home {
  edit: (el: HTMLElement, own: Own, caret: number, typed: boolean) => void;
  steps: Pick<Target, "undo" | "redo">;
  exact: () => boolean;
  grow: (at: number) => void;
  join: (editor: MarkdownEditor) => void;
  enter: (editor: MarkdownEditor) => void;
  leave: (editor: MarkdownEditor) => void;
}

/** A piece of this prompt only: its text is written right there. */
class OwnChip extends WidgetType {
  readonly own: Own;
  readonly selected: boolean;
  readonly home: Home;
  constructor(own: Own, selected: boolean, home: Home) {
    super();
    this.own = own;
    this.selected = selected;
    this.home = home;
  }
  override eq(o: OwnChip) {
    return o.selected === this.selected && writeOwn(o.own) === writeOwn(this.own);
  }
  override toDOM(view: EditorView) {
    const { own, home } = this;
    const el = document.createElement("div");
    el.className = "chip-line";
    el.innerHTML = `<div class="chip own"><div class="chip-name"><span class="chip-icon"></span><span class="chip-title"><b></b><span class="purpose"></span></span><button type="button" aria-label="Abrir en grande" title="Abrir en grande">${GROW}</button><button type="button" aria-label="Decir qué es, cambiar el título o guardarla" title="Ajustar">${ADJUST}</button></div><div class="own-text"></div></div>`;
    const editor = new MarkdownEditor(el.querySelector(".own-text") as HTMLElement, {
      text: own.text, label: own.title || purposeName(own.purpose), placeholder: "Escribe lo que el agente debe saber.", look: { editable: true, exact: home.exact() }, steps: home.steps,
      // Whoever edits now is the last widget painted here, not this one.
      onChange: (text, caret, typed) => home.edit(el, { ...(shown.get(el)?.own ?? own), text }, caret, typed),
      onFocus: home.enter,
    });
    editors.set(el, editor);
    home.join(editor);
    const [grow, adjust] = el.querySelectorAll("button");
    if (grow) grow.onclick = () => home.grow(view.posAtDOM(el));
    if (adjust) adjust.onclick = () => view.dispatch({ effects: select.of(shown.get(el)?.selected ? null : view.posAtDOM(el)) });
    this.paint(el);
    return el;
  }
  /** Keeps the same element, so writing does not lose the cursor. */
  override updateDOM(el: HTMLElement) {
    if (!shown.has(el)) return false;
    this.paint(el);
    return true;
  }
  override destroy(el: HTMLElement) {
    const editor = editors.get(el);
    if (!editor) return;
    this.home.leave(editor);
    editor.destroy();
  }
  private paint(el: HTMLElement) {
    const { own, selected } = this;
    const before = shown.get(el)?.own;
    shown.set(el, this);
    const chip = el.firstElementChild as HTMLElement;
    chip.classList.toggle("selected", selected);
    if (selected) chip.dataset.wire = "block";
    else delete chip.dataset.wire;
    chip.dataset.purpose = own.purpose;
    if (before?.purpose !== own.purpose) (chip.querySelector(".chip-icon") as HTMLElement).innerHTML = icon(purposeIcon(own.purpose));
    (chip.querySelector("b") as HTMLElement).textContent = own.title || purposeName(own.purpose);
    (chip.querySelector(".chip-title .purpose") as HTMLElement).textContent = own.title ? purposeName(own.purpose) : "";
    editors.get(el)?.set(own.text);
  }
  override ignoreEvent() {
    return true;
  }
}
const editors = new WeakMap<HTMLElement, MarkdownEditor>();
const shown = new WeakMap<HTMLElement, OwnChip>();

/** Says that what the user writes is the task. */
class TaskLabel extends WidgetType {
  override eq() {
    return true;
  }
  override toDOM() {
    const el = document.createElement("div");
    el.className = "task-label";
    el.innerHTML = `<span class="purpose" data-purpose="${TASK}">${icon(purposeIcon(TASK))}${purposeName(TASK)}</span>`;
    return el;
  }
}
const TASK_LABEL = new TaskLabel();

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
    el.innerHTML = `${PLUS}Escribir o insertar una pieza<kbd>/</kbd>`;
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

export class PromptEditor implements Target {
  readonly view: EditorView;
  private readonly listeners = new Set<() => void>();
  /** Those of the pieces on screen. */
  private readonly inner = new Set<MarkdownEditor>();
  private writingIn: Target = this;
  private exactly = false;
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
    settle(this.view);
  }

  destroy() {
    this.view.destroy();
  }

  get text() {
    return this.view.state.doc.toString();
  }

  /** The bar acts where the cursor is. */
  private aimBar(target: Target) {
    this.writingIn = target;
    this.events.onTarget(target);
  }

  undo = () => void undo(this.view);
  redo = () => void redo(this.view);
  watch = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** With every sign in sight, also inside the pieces. */
  exact(on: boolean) {
    if (on === this.exactly) return;
    this.exactly = on;
    this.view.dispatch({ effects: change.of({ exact: on }) });
    for (const e of this.inner) e.show({ exact: on });
  }

  /** Replaces everything and forgets what could be undone. */
  open(text: string) {
    this.view.setState(this.state(text));
    settle(this.view);
  }

  learn(blocks: BlockView[]) {
    this.view.dispatch({ effects: learn.of(blocks) });
  }

  /** What the core said about the chip that starts there. `own` if its text is right there. */
  block(at: number): BlockView | "own" | undefined {
    const { spans, known } = this.view.state.field(this.field);
    const span = spans.find((s) => s.from === at);
    return span?.kind === "own" ? "own" : span && known.get(this.text.slice(span.from, span.to).trim());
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
    this.view.dispatch({ effects: learn.of([block]) });
    this.put(at, block.raw);
  }

  /** Puts an empty piece of this prompt only, ready to write in it. */
  insertOwn(own: Own) {
    this.focusOwn(this.put(this.insertionPoint(), writeOwn(own)));
  }

  /** Puts the cursor in the text of the piece that starts there. */
  focusOwn(at: number) {
    const el = [...this.view.dom.querySelectorAll<HTMLElement>(".chip-line")].find((e) => editors.has(e) && this.view.posAtDOM(e) === at);
    if (el) editors.get(el)?.view.focus();
  }

  private put(at: number, raw: string): number {
    const { from, to, insert, start } = insertion(this.text, at, raw);
    this.view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: Math.min(from + insert.length, start + raw.length + 1) },
      effects: [showHole.of(null), select.of(start)],
      scrollIntoView: true,
      userEvent: "input",
    });
    return start;
  }

  /** Writes a piece of this prompt only where another block was. */
  setOwn(at: number, own: Own) {
    this.rewrite(at, own, true);
  }

  /** The text of a piece, as it is being written. `caret` is where writing ended. */
  writeOwn(at: number, own: Own, caret: number, typed: boolean) {
    this.rewrite(at, own, false, caret, typed);
  }

  private rewrite(at: number, own: Own, selected: boolean, caret?: number, typed = true) {
    const span = this.view.state.field(this.field).spans.find((s) => s.from === at);
    if (!span) return;
    const before = this.text.slice(span.from, span.to);
    const raw = span.kind === "own" ? rewriteOwn(before, own) : writeOwn(own);
    const { from, to, insert } = difference(before, raw, caret === undefined ? undefined : raw.indexOf("\n") + 1 + caret);
    this.view.dispatch({ changes: { from: at + from, to: at + to, insert }, effects: selected ? [select.of(at)] : [], userEvent: typed ? "input.type.own" : "input.own" });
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
    const home: Home = {
      edit: (el, own, caret, typed) => this.writeOwn(this.view.posAtDOM(el), own, caret, typed),
      steps: this,
      exact: () => this.exactly,
      grow: (at) => this.events.onGrow(at),
      join: (editor) => this.inner.add(editor),
      enter: (editor) => this.aimBar(editor),
      leave: (editor) => {
        this.inner.delete(editor);
        if (this.writingIn === editor) this.aimBar(this);
      },
    };
    const build = (state: EditorState, base: Omit<Chips, "chips" | "all">): Chips => {
      const text = state.doc.toString();
      const ranges: Range<Decoration>[] = [];
      let selected: number | null = null;
      for (const s of base.spans) {
        const raw = text.slice(s.from, s.to).trim();
        const chosen = s.from === base.selected;
        const own = s.kind === "own" && readOwn(raw);
        const block = s.kind === "piece" && base.known.get(raw);
        // Until it can be read, a block shows as it is written, so it can be fixed.
        const widget = own ? new OwnChip(own, chosen, home) : block ? new Chip(block, chosen, this.events) : null;
        if (!widget) continue;
        if (chosen) selected = s.from;
        ranges.push(Decoration.replace({ widget, block: true }).range(s.from, s.to));
      }
      const chips = Decoration.set(ranges);
      const line = state.doc.lineAt(state.selection.main.head);
      const extra: Range<Decoration>[] = [];
      base.spans.forEach((s, i) => {
        if (s.kind === "text" && base.spans[i - 1]?.kind !== "text") extra.push(Decoration.widget({ widget: TASK_LABEL, block: true, side: -1 }).range(s.from));
      });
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
        // Moving the cursor or writing leaves the chip, except from inside it.
        const inOwn = tr.isUserEvent("input.type.own") || tr.isUserEvent("input.own") || ((tr.isUserEvent("undo") || tr.isUserEvent("redo")) && value.spans.some((s) => s.from === value.selected && s.kind === "own"));
        if (!inOwn && (tr.selection || tr.isUserEvent("input.type"))) selected = null;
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
      looking({ editable: true, pieces: true, exact: this.exactly }),
      history(),
      writing(this.listeners),
      placeholder("Escribe tu encargo. Con / insertas una pieza."),
      EditorView.contentAttributes.of({ "aria-label": "Texto del prompt", spellcheck: "true", lang: "es" }),
      gutter({
        class: "grips",
        lineMarker: (view, line) => (starts(view, line.from) ? GRIP_MARK : null),
        widgetMarker: (view, widget, block) => ((widget instanceof Chip || widget instanceof OwnChip) && starts(view, block.from) ? GRIP_MARK : null),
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
        if (u.focusChanged && u.view.hasFocus) this.aimBar(this);
        if (u.docChanged) events.onChange(u.state.doc.toString());
        const [was, is] = [u.startState.field(field, false)?.selected ?? null, u.state.field(field).selected];
        if (was !== is) events.onSelect(is);
      }),
    ];
    return EditorState.create({ doc: text, extensions });
  }
}
