// What writing with format does to the text. The text is always Markdown: nothing else is kept.
import { insertNewlineContinueMarkup, deleteMarkupBackward, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { type ChangeSpec, EditorSelection, type EditorState, type StateCommand, type TransactionSpec } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

/** The sign a paragraph starts with: `##`, `>`, `-`, `- [ ]` or `1.`. Empty if it is plain. */
export type Block = "" | "#" | "##" | "###" | "####" | "#####" | "######" | ">" | "-" | "- [ ]" | "1.";
export type Sign = "**" | "*" | "`" | "~~";

const PREFIX = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;
const NODES: Record<Sign, string> = { "**": "StrongEmphasis", "*": "Emphasis", "`": "InlineCode", "~~": "Strikethrough" };

export function prefixOf(line: string): { indent: number; end: number; block: Block } {
  const [whole = "", indent = "", sign = ""] = PREFIX.exec(line) ?? [];
  const block = /^[-*+]\s+\[/.test(sign) ? "- [ ]" : /^[-*+]/.test(sign) ? "-" : /^\d/.test(sign) ? "1." : sign.trim();
  return { indent: indent.length, end: whole.length, block: block as Block };
}

/** What contains this place, from the inside out. Stops where the text of a piece starts. */
function* around(state: EditorState, pos: number, side: -1 | 0 | 1 = -1): Generator<SyntaxNode> {
  for (let n: SyntaxNode | null = syntaxTree(state).resolveInner(pos, side); n && n.name !== "Document"; n = n.parent) yield n;
}
const within = (state: EditorState, pos: number, names: RegExp, side?: -1 | 0 | 1) => [...around(state, pos, side)].find((n) => names.test(n.name));

/** What the cursor is on, to say it in the bar. */
export function formatAt(state: EditorState): { block: Block; signs: Sign[] } {
  const line = state.doc.lineAt(state.selection.main.head);
  const signs = (Object.keys(NODES) as Sign[]).filter((s) => signed(state, s));
  return { block: within(state, state.selection.main.head, /^FencedCode$/) ? "" : prefixOf(line.text).block, signs };
}

function signed(state: EditorState, sign: Sign): SyntaxNode | undefined {
  const { from, to } = state.selection.main;
  for (const side of [1, -1] as const) {
    for (const n of around(state, from, side)) if (n.name === NODES[sign] && n.from <= from && n.to >= to) return n;
  }
  return undefined;
}

/** Turns the chosen lines into titles, lists or quotes. The same one again takes it away. */
export const setBlock = (want: Block): StateCommand => ({ state, dispatch }) => {
  const { from, to } = state.selection.main;
  const lines = [];
  for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) lines.push(state.doc.line(n));
  const full = lines.length > 1 ? lines.filter((l) => l.text.trim()) : lines;
  const off = full.every((l) => prefixOf(l.text).block === want);
  const changes = state.changes(full.map((l, i) => {
    const { indent, end } = prefixOf(l.text);
    return { from: l.from + indent, to: l.from + end, insert: off || !want ? "" : want === "1." ? `${i + 1}. ` : `${want} ` };
  }));
  dispatch(state.update({ changes, selection: state.selection.map(changes, 1), userEvent: "input.format" }));
  return true;
};

/** What is chosen, or the word under the cursor. */
const chosen = (state: EditorState) => {
  const { main } = state.selection;
  return main.empty ? (state.wordAt(main.head) ?? main) : main;
};

export const toggle = (sign: Sign): StateCommand => ({ state, dispatch }) => {
  const inside = signed(state, sign);
  const { from, to } = chosen(state);
  dispatch(state.update(inside
    ? { changes: [{ from: inside.from, to: inside.from + sign.length }, { from: inside.to - sign.length, to: inside.to }], userEvent: "input.format" }
    : { changes: [{ from, insert: sign }, { from: to, insert: sign }], selection: EditorSelection.range(from + sign.length, to + sign.length), userEvent: "input.format" }));
  return true;
};

/** Leaves the address chosen, to write or paste it. */
export const link: StateCommand = ({ state, dispatch }) => {
  const { from, to } = chosen(state);
  const label = state.sliceDoc(from, to) || "texto";
  const at = from + label.length + 3;
  dispatch(state.update({ changes: { from, to, insert: `[${label}](dirección)` }, selection: EditorSelection.range(at, at + 9), userEvent: "input.format" }));
  return true;
};

/** Puts a block in its own paragraph, after the one with the cursor. */
const insertBlock = (block: string, caret: number): StateCommand => ({ state, dispatch }) => {
  const outer = [...around(state, state.selection.main.head)].at(-1);
  const line = state.doc.lineAt(Math.max(state.selection.main.head, outer?.to ?? 0));
  const lead = line.text.trim() ? "\n\n" : "";
  dispatch(state.update({ changes: { from: line.to, insert: `${lead}${block}\n` }, selection: { anchor: line.to + lead.length + caret }, userEvent: "input.format", scrollIntoView: true }));
  return true;
};
export const insertTable = insertBlock("| Qué | Dónde |\n|---|---|\n|   |   |\n", 0);
export const insertCode = insertBlock("```\n\n```", 4);

/** Enter starts another paragraph, which in Markdown needs an empty line. Lists, quotes and code go on. */
export const enter: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  const { block, end, indent } = prefixOf(line.text);
  const write = (spec: TransactionSpec) => {
    dispatch(state.update({ ...spec, scrollIntoView: true, userEvent: "input" }));
    return true;
  };
  const code = within(state, main.head, /^FencedCode$/);
  if (code) {
    const last = state.doc.lineAt(code.to);
    // An empty line at the end of the code is the way out.
    if (!main.empty || line.text || line.number !== last.number - 1 || line.number - 1 === state.doc.lineAt(code.from).number) return write(state.replaceSelection("\n"));
    const rest = last.to < state.doc.length ? "\n" : "\n\n";
    return write({ changes: [{ from: line.from - 1, to: line.to }, { from: last.to, insert: rest }], selection: { anchor: last.to + rest.length - (line.length + 1) } });
  }
  if (within(state, main.head, /^Table$/)) return write(state.replaceSelection("\n\n"));
  if (main.empty && /^#/.test(block) && main.head <= line.from + end) {
    // Before a title, it moves down; an empty one stops being a title.
    return line.length > end ? write({ changes: { from: line.from, insert: "\n\n" } }) : write({ changes: { from: line.from, to: line.to } });
  }
  const listed = /^[-1]/.test(block);
  if (main.empty && listed && !indent && line.length === end) return write({ changes: { from: line.from, to: line.to, insert: line.number > 1 ? "\n" : "" }, selection: { anchor: line.from + (line.number > 1 ? 1 : 0) } });
  if (listed || block === ">" || within(state, main.head, /^(ListItem|Blockquote)$/)) return insertNewlineContinueMarkup({ state, dispatch });
  return line.text.trim() ? write(state.replaceSelection("\n\n")) : false;
};

/** Text that joins the end of these would become part of them. */
const APART = /^(Table|FencedCode|HTMLBlock|CommentBlock)$/;
const apart = (state: EditorState, pos: number) => within(state, pos, APART, -1) ?? within(state, pos, APART, 1);

/** At the start of a title, a list or a quote, erasing takes away the format and not the text. */
export const erase: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection;
  const line = state.doc.lineAt(main.head);
  const { end, indent, block } = prefixOf(line.text);
  if (!main.empty || ranges.length > 1 || apart(state, main.head)) return false;
  const write = (changes: ChangeSpec) => {
    dispatch(state.update({ changes, userEvent: "delete.backward", scrollIntoView: true }));
    return true;
  };
  if (block && main.head <= line.from + end) {
    // Inside another list it goes out one step at a time.
    if (indent && /^[-1]/.test(block)) return deleteMarkupBackward({ state, dispatch });
    return write({ from: line.from + indent, to: line.from + end });
  }
  if (main.head !== line.from || line.number < 2) return deleteMarkupBackward({ state, dispatch });
  const above = state.doc.line(line.number - 1);
  if (above.text.trim()) return apart(state, above.to) ? (line.length ? true : write({ from: above.to, to: line.to })) : false;
  if (line.number < 3) return false;
  // Two paragraphs join at once, not first the empty line between them.
  const before = state.doc.line(line.number - 2);
  if (!line.length || !before.text.trim()) return false;
  return apart(state, before.to) ? true : write({ from: before.to, to: line.from });
};

/** The other way around, from the end of a paragraph. */
export const eraseForward: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (!main.empty || ranges.length > 1 || main.head !== line.to || !line.length || line.number + 2 > state.doc.lines || apart(state, main.head)) return false;
  const next = state.doc.line(line.number + 2);
  if (state.doc.line(line.number + 1).text.trim() || !next.text.trim()) return false;
  if (apart(state, next.from)) return true;
  dispatch(state.update({ changes: { from: line.to, to: next.from + prefixOf(next.text).end }, userEvent: "delete.forward" }));
  return true;
};

/** Moves an item of a list inside the one above, or out of it. */
export const nest = (by: 1 | -1): StateCommand => ({ state, dispatch }) => {
  const item = within(state, state.selection.main.head, /^ListItem$/);
  if (!item) return false;
  const first = state.doc.lineAt(item.from);
  const above = by > 0 ? item.prevSibling : item.parent?.parent;
  if (above?.name !== "ListItem") return true;
  const start = state.doc.lineAt(above.from);
  // Measured on the page: that is what decides who is inside whom.
  const target = by > 0 ? prefixOf(start.text.replace(/\[[ xX]\]\s+/, "")).end : prefixOf(start.text).indent;
  const shift = target - prefixOf(first.text).indent;
  const changes: ChangeSpec[] = [];
  for (let n = first.number; n <= state.doc.lineAt(item.to).number; n++) {
    const l = state.doc.line(n);
    if (!l.text.trim()) continue;
    if (shift > 0) changes.push({ from: l.from, insert: " ".repeat(shift) });
    else changes.push({ from: l.from, to: l.from + Math.min(-shift, prefixOf(l.text).indent) });
  }
  dispatch(state.update({ changes, userEvent: "input.indent" }));
  return true;
};

/** What is written right next to a table would become one more row of it: it goes to its own paragraph. */
export function besideTable(state: EditorState, at: number): { before: string; after: string } | null {
  const line = state.doc.lineAt(at);
  const here = within(state, at, /^Table$/, -1) ?? within(state, at, /^Table$/, 1);
  if (here) return at === here.to ? { before: "\n\n", after: "" } : at === here.from ? { before: "", after: "\n\n" } : null;
  if (line.text.trim() || line.number < 2) return null;
  return within(state, state.doc.line(line.number - 1).to, /^Table$/, -1) ? { before: "\n", after: "" } : null;
}

export interface Title {
  level: number;
  text: string;
  at: number;
}

export function titles(text: string): Title[] {
  const list: Title[] = [];
  markdownLanguage.parser.parse(text).iterate({
    enter({ name, from, to }) {
      const level = /^(?:ATX|Setext)Heading(\d)$/.exec(name)?.[1];
      if (!level) return name === "Document";
      const plain = (text.slice(from, to).split("\n")[0] ?? "").replace(/^#+\s*|\s#+\s*$/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*`]/g, "");
      if (plain) list.push({ level: Number(level), text: plain, at: from });
      return false;
    },
  });
  return list;
}
