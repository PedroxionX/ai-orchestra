// A table that is written cell by cell. Only the line of the cell that changes is rewritten.
import { markdownLanguage } from "@codemirror/lang-markdown";
import { type EditorView, runScopeHandlers, WidgetType } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import type { Sign } from "./format.ts";
import { anchor, badgeOf, type Spot } from "./look.ts";

export interface Cell {
  text: string;
  /** Inside the table's text. */
  from: number;
  to: number;
}

/** The cells of each line, also the one that goes under the titles. */
export function rowsOf(source: string): { source: string; rows: Cell[][] } {
  let start = 0;
  const rows = source.split("\n").map((line) => {
    const cells: Cell[] = [];
    const lead = /^\s*\|?/.exec(line)?.[0].length ?? 0;
    let from = lead;
    for (let i = lead; i <= line.length; i++) {
      if (line[i] === "\\") i++;
      else if (line[i] === "|" || i === line.length) {
        const text = line.slice(from, i);
        // After the last bar there is nothing.
        if (i < line.length || text.trim()) cells.push({ text: text.trim().replaceAll("\\|", "|"), from: start + from, to: start + i });
        from = i + 1;
      }
    }
    start += line.length + 1;
    return cells;
  });
  return { source, rows };
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim().replaceAll("|", "\\|");

/** What to write so that one cell says something else. */
export function rewrite({ source, rows }: ReturnType<typeof rowsOf>, row: number, column: number, text: string): { from: number; to: number; insert: string } {
  const cell = rows[row]?.[column];
  if (cell) return { from: cell.from, to: cell.to, insert: ` ${clean(text)} ` };
  // The line had fewer cells than the titles.
  const cells = rows[row] ?? [];
  const from = source.split("\n").slice(0, row).reduce((n, l) => n + l.length + 1, 0);
  const line = source.split("\n")[row] ?? "";
  const closed = /\|\s*$/.test(line);
  return { from: from + line.trimEnd().length, to: from + line.length, insert: `${closed ? "" : " |"}${"  |".repeat(column - cells.length)} ${clean(text)} |` };
}

export function addColumn({ source, rows }: ReturnType<typeof rowsOf>): { from: number; insert: string }[] {
  let at = 0;
  const wide = rows[0]?.length ?? 0;
  return source.split("\n").map((line, n) => {
    const from = at + line.trimEnd().length;
    at += line.length + 1;
    const missing = "   |".repeat(Math.max(0, wide - (rows[n]?.length ?? 0)));
    return { from, insert: `${/\|\s*$/.test(line) ? "" : " |"}${missing}${n === 1 ? "---|" : "   |"}` };
  });
}

/** The format inside a cell. Made of elements, never of HTML: the text is not ours. */
function inline(text: string): Node[] {
  const tree = markdownLanguage.parser.parse(text);
  const tags: Record<string, string> = { StrongEmphasis: "strong", Emphasis: "em", Strikethrough: "s", InlineCode: "code" };
  const inside = (node: SyntaxNode, from: number, to: number): Node[] => {
    const out: Node[] = [];
    let at = from;
    const plain = (until: number) => { if (until > at) out.push(document.createTextNode(text.slice(at, until))); };
    for (let n = node.firstChild; n; n = n.nextSibling) {
      if (n.from < at || n.to > to) continue;
      const tag = tags[n.name];
      const [first, last] = [n.firstChild, n.lastChild];
      const marks = n.name === "Link" ? n.getChildren("LinkMark") : [];
      const url = n.name === "Link" ? n.getChild("URL") : null;
      if (tag && first && last) {
        plain(n.from);
        const el = document.createElement(tag);
        el.append(...inside(n, first.to, last.from));
        out.push(el);
      } else if (url && marks[0] && marks[1] && marks[0].to < marks[1].from) {
        plain(n.from);
        const el = document.createElement("span");
        el.className = "md-link";
        el.title = text.slice(url.from, n.to - 1);
        el.append(...inside(n, marks[0].to, marks[1].from));
        out.push(el);
      } else if (n.name === "Escape") {
        plain(n.from);
        at = n.from + 1;
        continue;
      } else continue;
      at = n.to;
    }
    plain(to);
    return out;
  };
  const block = tree.topNode.firstChild;
  // Something that is not a paragraph, such as `# x`, shows as it is written.
  return block?.name === "Paragraph" && !block.nextSibling ? inside(block, 0, text.length) : text ? [document.createTextNode(text)] : [];
}

/** The cell being written, if any. */
export const cellIn = (view: EditorView) => {
  const at = document.activeElement;
  return at instanceof HTMLElement && at.matches(".md-table :is(th, td)") && view.dom.contains(at) ? at : null;
};

/** Gives format to what is chosen in the cell with the cursor. */
export function signCell(cell: HTMLElement, sign: Sign | "link") {
  const chosen = getSelection()?.toString() ?? "";
  cell.ownerDocument.execCommand("insertText", false, sign === "link" ? `[${chosen || "texto"}](dirección)` : `${sign}${chosen || "texto"}${sign}`);
}

interface Options {
  editable: boolean;
  /** Its lines to look at. The first one is 0. */
  lit: ({ row: number; css: string } & Pick<Spot, "badge">)[];
  marks: { from: number; to: number }[];
  bars: boolean;
  side: "before" | "after" | null;
  threads: string[];
}

/** Nothing chosen, and nothing before the cursor, or after it. */
function atEdge(cell: HTMLElement, start: boolean): boolean {
  const at = getSelection();
  if (!at?.isCollapsed || !at.focusNode) return false;
  const rest = document.createRange();
  rest.selectNodeContents(cell);
  if (start) rest.setEnd(at.focusNode, at.focusOffset);
  else rest.setStart(at.focusNode, at.focusOffset);
  return rest.toString() === "";
}

export const tableWidget = (table: ReturnType<typeof rowsOf>, options: Options) => new TableWidget(table, options);

class TableWidget extends WidgetType {
  readonly table: ReturnType<typeof rowsOf>;
  readonly options: Options;
  readonly key: string;
  constructor(table: ReturnType<typeof rowsOf>, options: Options) {
    super();
    this.table = table;
    this.options = options;
    this.key = JSON.stringify([table.source, options]);
  }
  override eq(o: TableWidget) {
    return o.key === this.key;
  }
  override ignoreEvent() {
    return true;
  }
  override get estimatedHeight() {
    return this.table.rows.length * 36;
  }
  override toDOM(view: EditorView) {
    const { table, options } = this;
    const { rows, source } = table;
    const host = document.createElement("div");
    host.className = `md-table${options.bars && options.marks.length ? " md-new" : ""}`;
    host.append(...options.threads.map(anchor));
    const scroller = document.createElement("div");
    const grid = document.createElement("table");
    const columns = Math.max(...rows.map((r) => r.length));
    const write = (changes: { from: number; to?: number; insert: string }[]) => {
      const base = view.posAtDOM(host);
      view.dispatch({ changes: changes.map((c) => ({ from: base + c.from, to: base + (c.to ?? c.from), insert: c.insert })), userEvent: "input.table" });
    };
    rows.forEach((cells, r) => {
      if (r === 1) return;
      const line = document.createElement("tr");
      for (let c = 0; c < columns; c++) {
        const el = document.createElement(r ? "td" : "th");
        const cell = cells[c];
        const old = cell?.text ?? "";
        el.append(...inline(old));
        if (!options.bars && cell && options.marks.some((m) => m.from < cell.to && m.to > cell.from)) el.className = options.side === "before" ? "md-del" : "md-ins";
        if (options.editable) this.write(el, old, (text) => write([rewrite(table, r, c, text)]), (by) => {
          const all = [...grid.querySelectorAll<HTMLElement>("th, td")];
          return { at: view.posAtDOM(host), index: all.indexOf(el) + (by === "row" ? columns : by) };
        }, view);
        line.append(el);
      }
      for (const l of options.lit.filter((l) => l.row === r)) {
        line.classList.add(l.css);
        if (l.badge) line.lastElementChild?.append(badgeOf(l.badge));
      }
      grid.append(line);
    });
    scroller.append(grid);
    host.append(scroller);
    if (options.editable) {
      const bar = document.createElement("div");
      bar.className = "md-table-bar";
      const button = (label: string, act: () => void) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.onmousedown = (e) => e.preventDefault();
        b.onclick = act;
        bar.append(b);
      };
      button("+ Renglón", () => write([{ from: source.length, insert: `\n|${"   |".repeat(columns)}` }]));
      button("+ Columna", () => write(addColumn(table)));
      button("Quitar tabla", () => write([{ from: 0, to: source.length, insert: "" }]));
      host.append(bar);
    }
    return host;
  }

  private write(el: HTMLElement, old: string, save: (text: string) => void, target: (by: 1 | -1 | "row") => { at: number; index: number }, view: EditorView) {
    el.contentEditable = "plaintext-only";
    el.spellcheck = true;
    el.onfocus = () => { el.textContent = old; };
    el.onblur = () => {
      const now = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (now !== old) save(now);
      else el.replaceChildren(...inline(old));
    };
    el.onkeydown = (e) => {
      // The web view would choose the whole text, or erase what is outside the cell.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        return void getSelection()?.selectAllChildren(el);
      }
      if (/^(Backspace|Delete)$/.test(e.key) && atEdge(el, e.key === "Backspace")) return e.preventDefault();
      const sign = (e.ctrlKey || e.metaKey) && !e.altKey && ({ b: "**", i: "*", e: "`", k: "link" } as const)[e.key.toLowerCase()];
      if (sign) {
        e.preventDefault();
        return signCell(el, sign);
      }
      // With nothing written here, undoing is about the whole text.
      if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && el.textContent === old) {
        if (runScopeHandlers(view, e, "editor")) e.preventDefault();
        return;
      }
      if (e.key !== "Tab" && e.key !== "Enter") return;
      e.preventDefault();
      const next = target(e.key === "Enter" ? "row" : e.shiftKey ? -1 : 1);
      el.blur();
      // If something was written, the table is another one now.
      requestAnimationFrame(() => {
        const table = [...view.dom.querySelectorAll<HTMLElement>(".md-table")].find((t) => view.posAtDOM(t) === next.at);
        const cell = table?.querySelectorAll<HTMLElement>("th, td")[next.index];
        if (!cell) return view.focus();
        cell.focus();
        const selection = getSelection();
        selection?.selectAllChildren(cell);
        selection?.collapseToEnd();
      });
    };
  }
}
