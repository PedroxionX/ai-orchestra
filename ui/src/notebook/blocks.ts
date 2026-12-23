// Where each paragraph and piece of a prompt starts and ends. Pure: only text goes in and out.
// What a piece means is up to the core; here it is just a place in the text.
import { parser } from "@lezer/markdown";

export interface Span {
  from: number;
  to: number;
  /** A fenced block marked as `pieza`. */
  piece: boolean;
}

/** Paragraphs, lists, code and pieces, in order. */
export function spans(text: string): Span[] {
  const list: Span[] = [];
  for (let node = parser.parse(text).topNode.firstChild; node; node = node.nextSibling) {
    const info = node.name === "FencedCode" ? node.getChild("CodeInfo") : null;
    const piece = info !== null && /^pieza(\s|$)/i.test(text.slice(info.from, info.to));
    // Up to three spaces may come before the first mark.
    list.push({ from: text.lastIndexOf("\n", node.from - 1) + 1, to: node.to, piece });
  }
  return list;
}

export interface Change {
  from: number;
  to: number;
  insert: string;
  /** Where the block ends up. */
  start: number;
}

/** Puts a block in its own paragraph. `at` is a blank line, or the edge of another block. */
export function insertion(text: string, at: number, block: string): Change {
  const before = text.slice(0, at).trimEnd();
  const blank = /^(?:[ \t]*\n)*(?:[ \t]*$)?/.exec(text.slice(at))?.[0].length ?? 0;
  const from = before.length;
  const to = at + blank;
  const lead = before ? "\n\n" : "";
  return { from, to, insert: lead + block + (to < text.length ? "\n\n" : "\n"), start: from + lead.length };
}

/** Where a new block goes if the cursor is at `at`: right there on a blank line, or after the paragraph it is in. */
export function insertionPoint(text: string, at: number): number {
  return spans(text).find((s) => at >= s.from && at <= s.to)?.to ?? at;
}

/** Moves a block to a gap: 0 is before the first one. What separates the blocks stays in its place. */
export function move(text: string, list: Span[], index: number, gap: number): Change | null {
  const to = gap > index ? gap - 1 : gap;
  if (to === index || !list[index] || !list[to]) return null;
  const [low, high] = [Math.min(index, to), Math.max(index, to)];
  const region = list.slice(low, high + 1);
  const gaps = region.slice(1).map((s, i) => text.slice(region[i]?.to, s.from));
  const blocks = region.map((s) => text.slice(s.from, s.to));
  blocks.splice(to - low, 0, ...blocks.splice(index - low, 1));
  const from = region[0]?.from ?? 0;
  let insert = "";
  let start = from;
  blocks.forEach((block, i) => {
    // Without a blank line, two paragraphs would become one.
    if (i > 0) insert += /\n[ \t]*\n/.test(gaps[i - 1] ?? "") ? gaps[i - 1] : "\n\n";
    if (i === to - low) start = from + insert.length;
    insert += block;
  });
  return { from, to: region.at(-1)?.to ?? from, insert, start };
}

/** Takes a block out, with the blank lines it leaves. */
export function removal(text: string, span: Span): Omit<Change, "start"> {
  const from = text.slice(0, span.from).trimEnd().length;
  const rest = text.slice(span.to);
  const to = span.to + (/^\s*\n/.exec(rest)?.[0].length ?? 0);
  return { from, to, insert: from > 0 && to < text.length ? "\n\n" : from > 0 ? "\n" : "" };
}

/** Which of the identical pieces this one is, to find it in what the core answers. */
export function repeats(text: string, at: number): { raw: string; nth: number } | null {
  const pieces = spans(text).filter((s) => s.piece);
  const own = pieces.find((s) => s.from === at);
  if (!own) return null;
  const raw = text.slice(own.from, own.to).trim();
  return { raw, nth: pieces.filter((s) => s.from < at && text.slice(s.from, s.to).trim() === raw).length };
}
