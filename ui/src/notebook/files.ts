// Files dropped on a text: where they go, and how they are kept in it.
import { type EditorState, type Extension, type Range, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import type { ProjectCore } from "@/lib/core";
import { takesFiles } from "@/lib/drop";
import { readFront } from "@/markdown/front";
import { FRONT_MATTER } from "@/markdown/look";
import type { ReceivedFile } from "@/types/ReceivedFile";
import { insertion, readFile, type Span, spans, unpacked, writeFile } from "./blocks";
import { FileChip } from "./fileChip";

export const CHANGED = "El texto cambió mientras leía el archivo. Suéltalo otra vez.";

/** Each one apart, in its own block. Of one that is in the project, only where it is. */
export const blocksOf = (files: ReceivedFile[]) => files.map(({ name, text, paths }) => writeFile(paths.length === 1 && paths[0] ? { name: paths[0], text: null } : { name, text })).join("\n\n");

/** What a file of the project starts with, or a piece, is not part of its text. */
function bodySpans(text: string): Span[] {
  const start = readFront(text)?.end ?? FRONT_MATTER.exec(text)?.[0].length ?? 0;
  return spans(text.slice(start)).map((s) => ({ ...s, from: s.from + start, to: s.to + start }));
}

/** The gaps between the blocks of a text, and the line that shows one. */
export class Gaps {
  private readonly view: EditorView;
  private readonly spans: () => Span[];
  private readonly marker = document.createElement("div");
  constructor(view: EditorView, spans: () => Span[]) {
    this.view = view;
    this.spans = spans;
    this.marker.className = "drop-marker";
    this.marker.hidden = true;
    view.dom.append(this.marker);
  }

  /** The one closest to a height of the window. */
  aim(y: number): { gap: number; at: number } {
    const { view, marker } = this;
    const list = this.spans();
    const top = view.documentTop;
    const edges = list.map((s) => ({ top: view.lineBlockAt(s.from).top + top, bottom: view.lineBlockAt(s.to).bottom + top }));
    const gap = edges.filter((e) => (e.top + e.bottom) / 2 < y).length;
    const [above, below] = [edges[gap - 1], edges[gap]];
    const line = above && below ? (above.bottom + below.top) / 2 : (above?.bottom ?? below?.top ?? top);
    marker.hidden = false;
    marker.style.top = `${line - view.dom.getBoundingClientRect().top}px`;
    return { gap, at: list[gap]?.from ?? view.state.doc.length };
  }

  stop(): null {
    this.marker.hidden = true;
    return null;
  }
}

export interface Receives {
  /** In the notebook, a block that says it is a file; in a document of the project, its text. */
  as: "block" | "text";
  /** Where it goes, for the person: «la pieza X». */
  into: () => string;
}

/** Lets files be dropped on a text that is being written. */
export function receivesFiles(el: HTMLElement, view: EditorView, core: ProjectCore, how: Receives | (() => Receives | undefined)) {
  const gaps = new Gaps(view, () => bodySpans(view.state.doc.toString()));
  takesFiles(el, core, () => {
    const now = typeof how === "function" ? how() : how;
    if (!now || view.state.readOnly) return null;
    return {
      says: `Suelta para ponerlo en ${now.into()}`,
      over: (_, y) => void gaps.aim(y),
      leave: () => void gaps.stop(),
      drop: (_, y) => {
        const { at } = gaps.aim(y);
        const before = view.state.doc;
        return (files) => {
          if (!view.dom.isConnected || !view.state.doc.eq(before)) return CHANGED;
          const text = now.as === "block" ? blocksOf(files) : files.map((f) => unpacked(f.name, f.text)).join("\n\n");
          const { from, to, insert } = insertion(before.toString(), at, text);
          view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true, userEvent: "input.drop" });
          return null;
        };
      },
    };
  });
}

/** Draws the files that a text carries. In a prompt they are drawn with its pieces. */
export function fileBlocks(core: ProjectCore): Extension {
  const build = (state: EditorState): DecorationSet => {
    const text = state.doc.toString();
    const ranges: Range<Decoration>[] = [];
    if (!/archivo-(externo|proyecto)/i.test(text)) return Decoration.none;
    for (const s of bodySpans(text)) {
      const file = s.kind === "file" && readFile(text.slice(s.from, s.to));
      if (file) ranges.push(Decoration.replace({ widget: new FileChip(file, core), block: true }).range(s.from, s.to));
    }
    return Decoration.set(ranges);
  };
  const field = StateField.define<DecorationSet>({
    create: build,
    update: (value, tr) => (tr.docChanged ? build(tr.state) : value),
    provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((v) => v.state.field(f))],
  });
  return field;
}
