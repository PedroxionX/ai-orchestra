// Where each paragraph and piece of a prompt starts and ends. Pure: only text goes in and out.
// What a piece means is up to the core; here it is just a place in the text.
import { parser } from "@lezer/markdown";

export interface Span {
  from: number;
  to: number;
  /** Fenced blocks marked as `pieza`, `pieza-propia`, `archivo-externo` or `archivo-proyecto`; everything else is text. */
  kind: "text" | "piece" | "own" | "file";
}

/** What the word next to the fence says the block is. */
export function blockKind(info: string): Exclude<Span["kind"], "text"> | null {
  const mark = /^(?:(pieza)(-propia)?|archivo-(?:externo|proyecto))(?=\s|$)/i.exec(info);
  return !mark ? null : !mark[1] ? "file" : mark[2] ? "own" : "piece";
}

/** Paragraphs, lists, code and pieces, in order. */
export function spans(text: string): Span[] {
  const list: Span[] = [];
  for (let node = parser.parse(text).topNode.firstChild; node; node = node.nextSibling) {
    const info = node.name === "FencedCode" ? node.getChild("CodeInfo") : null;
    const kind = (info && blockKind(text.slice(info.from, info.to))) ?? "text";
    // Up to three spaces may come before the first mark.
    list.push({ from: text.lastIndexOf("\n", node.from - 1) + 1, to: node.to, kind });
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
  const pieces = spans(text).filter((s) => s.kind !== "text");
  const own = pieces.find((s) => s.from === at);
  if (!own) return null;
  const raw = text.slice(own.from, own.to).trim();
  return { raw, nth: pieces.filter((s) => s.from < at && text.slice(s.from, s.to).trim() === raw).length };
}

/** A piece that exists only in one prompt. */
export interface Own {
  purpose: string;
  title: string;
  text: string;
}

/** The same rule as the core. */
const PURPOSE = /^\p{Ll}(?:-?[\p{Ll}\d])*$/u;

/** Turns what someone types, as in «Pistas técnicas», into `pistas-técnicas`. Empty if nothing is left. */
export function purposeFrom(text: string): string {
  const clean = text.normalize("NFC").toLowerCase().replace(/[^\p{Ll}\d]+/gu, "-").replace(/^[-\d]+/, "").slice(0, 40).replace(/-+$/, "");
  return PURPOSE.test(clean) ? clean : "";
}

export function readOwn(raw: string): Own | null {
  const lines = raw.trim().split("\n");
  const head = /^(`{3,}|~{3,})\s*pieza-propia\s+(\S+)[ \t]*(.*)$/i.exec(lines[0] ?? "");
  const [, fence = "", purpose = "", title = ""] = head ?? [];
  return head && isClosed(lines, fence) && PURPOSE.test(purpose) ? { purpose, title: title.trim(), text: lines.slice(1, -1).join("\n") } : null;
}

function isClosed(lines: string[], fence: string): boolean {
  const last = lines.at(-1)?.trim() ?? "";
  return lines.length > 1 && last.length >= fence.length && [...last].every((c) => c === fence[0]);
}

/** Longer than any fence inside, so the text can show code. */
function fenceFor(text: string): string {
  return "`".repeat(Math.max(2, ...[...text.matchAll(/^\s*(`{3,})/gm)].map((m) => m[1]?.length ?? 0)) + 1);
}

export function writeOwn({ purpose, title, text }: Own): string {
  const fence = fenceFor(text);
  const name = title.replace(/[`\n]/g, "").trim();
  return `${fence}pieza-propia ${purpose}${name && ` ${name}`}\n${text && `${text}\n`}${fence}`;
}

/** The same piece saying something else. How it was fenced stays as it was, if it still works. */
export function rewriteOwn(raw: string, own: Own): string {
  const lines = raw.split("\n");
  const old = readOwn(raw);
  const fence = /^\s*(`+|~+)/.exec(lines[0] ?? "")?.[1] ?? "";
  const inside = own.text.split("\n").some((l) => l.trimStart().startsWith(fence));
  if (!old || inside || old.purpose !== own.purpose || old.title !== own.title) return writeOwn(own);
  return [lines[0], ...(own.text ? [own.text] : []), lines.at(-1)].join("\n");
}

/** The piece of its own that starts there. */
export function ownAt(text: string, at: number): (Own & { to: number }) | null {
  const span = spans(text).find((s) => s.from === at && s.kind === "own");
  const own = span && readOwn(text.slice(span.from, span.to));
  return own ? { ...own, to: span.to } : null;
}

/** A file that someone put in the text. It is kept apart from what the user writes. */
export interface FileBlock {
  /** Its name or, if it belongs to the project, its path there. */
  name: string;
  /** What it said when it was put here. `null` if it belongs to the project: the agent reads it there. */
  text: string | null;
}

export function readFile(raw: string): FileBlock | null {
  const lines = raw.trim().split("\n");
  const [, fence = "", place = "", name = ""] = /^(`{3,}|~{3,})\s*archivo-(externo|proyecto)[ \t]+(\S.*)$/i.exec(lines[0] ?? "") ?? [];
  if (!name || !isClosed(lines, fence)) return null;
  const text = place.toLowerCase() === "proyecto" ? null : lines.slice(1, -1).join("\n");
  return text !== null && !text.trim() ? null : { name: name.trim(), text };
}

export function writeFile({ name, text }: FileBlock): string {
  const called = name.replace(/[`\n]/g, "").trim();
  if (text === null) return `\`\`\`archivo-proyecto ${called}\n\`\`\``;
  const content = trimLines(text);
  const fence = fenceFor(content);
  return `${fence}archivo-externo ${called}\n${content}\n${fence}`;
}

const trimLines = (text: string) => text.replace(/^(?:[ \t]*\n)+/, "").trimEnd();

/** The content of a file as part of the text: code goes in its own block, or Markdown would read its signs. */
export function unpacked(name: string, text: string): string {
  const content = trimLines(text);
  const type = /[^/]\.([\w-]+)$/.exec(name)?.[1]?.toLowerCase() ?? "";
  if (["", "md", "markdown", "txt"].includes(type)) return content;
  const fence = fenceFor(content);
  return `${fence}${type}\n${content}\n${fence}`;
}

/** The smallest change that turns one text into the other, so undoing goes little by little.
 *  With repeated letters it could be in several places: `caret`, where writing ended, says which. */
export function difference(before: string, after: string, caret = after.length): { from: number; to: number; insert: string } {
  const most = Math.max(0, Math.min(before.length, after.length, caret - Math.max(0, after.length - before.length)));
  let start = 0;
  while (start < most && before[start] === after[start]) start++;
  let end = 0;
  while (end < Math.min(before.length, after.length) - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}
