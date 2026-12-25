// The editor for any text in Markdown: it shows the format, and what it keeps is the exact text.
import { defaultKeymap, history, historyKeymap, redo, undo } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { Annotation, Compartment, EditorState, type Extension, Prec, type StateCommand } from "@codemirror/state";
import { type Command, EditorView, keymap, placeholder, type ViewUpdate } from "@codemirror/view";
import { difference } from "@/notebook/blocks";
import { besideTable, enter, erase, eraseForward, link, nest, setBlock, toggle } from "./format.ts";
import { change, type Look, lookField, looking, type Mark, settled } from "./look.ts";

/** What the bar acts on: where the cursor is. */
export interface Target {
  readonly view: EditorView;
  undo: () => void;
  redo: () => void;
  /** Tells when the text or the cursor changes. */
  watch: (listener: () => void) => () => void;
}

/** It came from outside, so nobody has to be told. */
const outside = Annotation.define<boolean>();

/** What typing does in every text with format, also in a whole prompt. */
export function writing(listeners: ReadonlySet<() => void>): Extension {
  const tell = () => { for (const l of listeners) l(); };
  /** With every sign in sight, keys do what they do in any text. */
  const format = (command: StateCommand): Command => (view) => {
    const { exact, editable } = view.state.field(lookField);
    return !exact && editable && command(view);
  };
  return [
    markdown({ base: markdownLanguage, addKeymap: false }),
    EditorView.lineWrapping,
    EditorView.editorAttributes.of((view) => {
      const { exact, editable } = view.state.field(lookField);
      return { class: `md${exact ? " md-exact" : ""}${editable ? " md-editable" : ""}` };
    }),
    EditorView.inputHandler.of((view, from, to, text) => {
      const beside = from === to && !view.composing && !view.state.field(lookField).exact && besideTable(view.state, from);
      if (!beside) return false;
      view.dispatch({ changes: { from, insert: beside.before + text + beside.after }, selection: { anchor: from + beside.before.length + text.length }, userEvent: "input.type" });
      return true;
    }),
    EditorView.clipboardInputFilter.of((text, state) => {
      const { from, empty } = state.selection.main;
      const beside = empty && !state.field(lookField).exact && besideTable(state, from);
      return beside ? beside.before + text + beside.after : text;
    }),
    Prec.high(keymap.of([
      { key: "Enter", run: format(enter) },
      { key: "Backspace", run: format(erase) },
      { key: "Delete", run: format(eraseForward) },
      { key: "Tab", run: format(nest(1)), shift: format(nest(-1)) },
      { key: "ArrowLeft", run: format(leave) },
      { key: "Mod-b", run: format(toggle("**")) },
      { key: "Mod-i", run: format(toggle("*")) },
      { key: "Mod-e", run: format(toggle("`")) },
      { key: "Mod-k", run: format(link) },
      { key: "Mod-Alt-1", run: format(setBlock("#")) },
      { key: "Mod-Alt-2", run: format(setBlock("##")) },
      { key: "Mod-Alt-3", run: format(setBlock("###")) },
    ])),
    EditorView.domEventObservers({ focusin: tell, focusout: () => queueMicrotask(tell) }),
    EditorView.updateListener.of((u) => { if (u.docChanged || u.selectionSet || u.focusChanged) tell(); }),
    EditorView.updateListener.of((u) => { if (u.transactions.length) settle(u.view); }),
  ];
}

/** Writing before the signs that are out of sight would break them: the cursor goes after. */
export function settle(view: EditorView) {
  const at = view.composing ? null : settled(view.state);
  if (at !== null) view.dispatch({ selection: { anchor: at } });
}

/** Going back from there leads to the line above. */
const leave: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (!main.empty || !line.from || state.field(lookField).starts.get(line.from) !== main.head) return false;
  dispatch(state.update({ selection: { anchor: line.from - 1 }, scrollIntoView: true, userEvent: "select" }));
  return true;
};

export interface TextOptions {
  text: string;
  /** What it is, for those who do not see it. */
  label: string;
  look?: Partial<Look>;
  placeholder?: string;
  /** What else this text can do. */
  extensions?: Extension;
  /** Who remembers what can be undone, if it is not this editor. */
  steps?: Pick<Target, "undo" | "redo">;
  /** `caret` is where writing ended; `typed`, whether it was letter by letter. */
  onChange?: (text: string, caret: number, typed: boolean) => void;
  onFocus?: (editor: MarkdownEditor) => void;
}

export class MarkdownEditor implements Target {
  readonly view: EditorView;
  private readonly listeners = new Set<() => void>();
  private readonly writable = new Compartment();
  private readonly steps: TextOptions["steps"];

  constructor(parent: HTMLElement, { text, label, look, placeholder: empty, extensions = [], steps, onChange, onFocus }: TextOptions) {
    this.steps = steps;
    const told = (u: ViewUpdate) => {
      if (u.focusChanged && u.view.hasFocus) onFocus?.(this);
      const own = u.transactions.filter((tr) => tr.docChanged && !tr.annotation(outside));
      if (own.length) onChange?.(this.text, u.state.selection.main.head, own.every((tr) => tr.isUserEvent("input.type") || tr.isUserEvent("delete")));
    };
    const undoing = steps ? keymap.of([
      { key: "Mod-z", run: () => (steps.undo(), true), shift: () => (steps.redo(), true) },
      { key: "Mod-y", run: () => (steps.redo(), true) },
    ]) : [history(), keymap.of(historyKeymap)];
    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: text,
        extensions: [
          extensions, looking(look ?? {}), this.writable.of(rules(look?.editable ?? false)), writing(this.listeners), undoing, keymap.of(defaultKeymap),
          EditorView.contentAttributes.of({ "aria-label": label, lang: "es" }), empty ? placeholder(empty) : [], EditorView.updateListener.of(told),
        ],
      }),
    });
    settle(this.view);
  }

  get text() {
    return this.view.state.doc.toString();
  }

  /** What it says now, if it is not what is here. The cursor goes to what changed, as when undoing. */
  set(text: string) {
    const next = text.replace(/\r\n?/g, "\n");
    if (next === this.text) return;
    const changes = difference(this.text, next);
    this.view.dispatch({ changes, ...(this.view.hasFocus ? { selection: { anchor: changes.from + changes.insert.length }, scrollIntoView: true } : {}), annotations: outside.of(true) });
  }

  show(look: Partial<Look>) {
    this.view.dispatch({ effects: [change.of(look), ...(look.editable === undefined ? [] : [this.writable.reconfigure(rules(look.editable))])] });
  }

  /** Marks what changes, only if it is about this very text. */
  mark(text: string, marks: readonly Mark[]) {
    if (text === this.text) this.show({ marks });
  }

  /** Goes to a place of the text, only if it is not in sight. */
  reveal(at: number, page: HTMLElement) {
    const { view } = this;
    const box = page.getBoundingClientRect();
    if (view.lineBlockAt(at).top + view.documentTop > box.bottom - 160) this.goTo(at, 160);
  }

  /** The first line is 1. */
  goToLine(line: number, margin?: number) {
    const { doc } = this.view.state;
    this.goTo(doc.line(Math.min(Math.max(line, 1), doc.lines)).from, margin);
  }

  /** The line that an element is in. In a table, each row is a line. `null` if it is something drawn whole. */
  lineAt(over: Element): number | null {
    const { view } = this;
    const at = over.closest<HTMLElement>(".cm-line, .md-table");
    if (!at) return null;
    const { number } = view.state.doc.lineAt(view.posAtDOM(at));
    if (at.matches(".cm-line")) return number;
    // The line between the titles and the rows isn't drawn.
    const row = over.closest("tr")?.rowIndex;
    return row === undefined ? null : number + (row && row + 1);
  }

  /** Where the text of a line starts in the window, even if it is not drawn yet. */
  topOf(number: number): number {
    const { view } = this;
    const { doc } = view.state;
    const line = doc.line(Math.min(Math.max(number, 1), doc.lines));
    const block = view.lineBlockAt(line.from);
    const row = line.number - doc.lineAt(block.from).number;
    const table = block.to > line.to || row ? [...view.contentDOM.querySelectorAll<HTMLElement>(".md-table")].find((t) => view.posAtDOM(t) === block.from) : undefined;
    if (table) return table.querySelectorAll("tr")[row && row - 1]?.getBoundingClientRect().top ?? table.getBoundingClientRect().top;
    return view.coordsAtPos(line.from, 1)?.top ?? view.documentTop + block.top;
  }

  goTo(at: number, margin = 24) {
    this.view.dispatch({ effects: EditorView.scrollIntoView(at, { y: "start", yMargin: margin }) });
  }

  undo = () => void (this.steps ? this.steps.undo() : undo(this.view));
  redo = () => void (this.steps ? this.steps.redo() : redo(this.view));

  watch = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  destroy() {
    this.view.destroy();
  }
}

// Without being able to write, it can still be chosen and copied from the keyboard.
const rules = (on: boolean): Extension => [EditorState.readOnly.of(!on), EditorView.editable.of(on), EditorView.contentAttributes.of(on ? { spellcheck: "true" } : { tabindex: "0" })];
