import assert from "node:assert/strict";
import { test } from "node:test";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState, type StateCommand, type Transaction } from "@codemirror/state";
import { besideTable, enter, erase, eraseForward, formatAt, insertTable, link, nest, setBlock, titles, toggle } from "./format.ts";
import { readFront } from "./front.ts";
import { draw, type Look, looking, PLAIN, settled } from "./look.ts";
import { marksOf } from "./marks.ts";
import { addColumn, rewrite, rowsOf } from "./table.ts";

/** `|` is the cursor, or both ends of what is chosen. */
function stateOf(marked: string) {
  const [a = "", b, c] = marked.split("¦");
  const doc = a + (b ?? "") + (c ?? "");
  const selection = { anchor: a.length, head: a.length + (c === undefined ? 0 : (b ?? "").length) };
  const state = EditorState.create({ doc, selection, extensions: [markdown({ base: markdownLanguage })] });
  ensureSyntaxTree(state, doc.length, 1000);
  return state;
}
function run(marked: string, command: StateCommand) {
  let state = stateOf(marked);
  const done = command({ state, dispatch: (tr: Transaction) => void (state = tr.state) });
  const { from, to } = state.selection.main;
  const text = state.doc.toString();
  return done ? (from === to ? `${text.slice(0, from)}¦${text.slice(from)}` : `${text.slice(0, from)}¦${text.slice(from, to)}¦${text.slice(to)}`) : null;
}

test("paragraphs turn into titles, lists and quotes, and back", () => {
  assert.equal(run("ho¦la", setBlock("##")), "## ho¦la");
  assert.equal(run("## ho¦la", setBlock("##")), "ho¦la");
  assert.equal(run("## ho¦la", setBlock("")), "ho¦la");
  assert.equal(run("- [x] ho¦la", setBlock("-")), "- ho¦la");
  assert.equal(run("¦uno\n\ndos¦", setBlock("1.")), "1. ¦uno\n\n2. dos¦");
  assert.equal(run("> ho¦la", setBlock("- [ ]")), "- [ ] ho¦la");
});

test("bold, italics, code and links", () => {
  assert.equal(run("una pa¦labra más", toggle("**")), "una **¦palabra¦** más");
  assert.equal(run("una **pa¦labra** más", toggle("**")), "una pa¦labra más");
  assert.equal(run("una ¦dos tres¦", toggle("`")), "una `¦dos tres¦`");
  assert.equal(run("lee ¦esto¦ ya", link), "lee [esto](¦dirección¦) ya");
  assert.deepEqual(formatAt(stateOf("## a **b¦** c")), { block: "##", signs: ["**"] });
});

test("enter starts another paragraph and goes on with lists", () => {
  assert.equal(run("uno¦", enter), "uno\n\n¦");
  assert.equal(run("- uno¦", enter), "- uno\n- ¦");
  assert.equal(run("- [x] uno¦", enter), "- [x] uno\n- [ ] ¦");
  assert.equal(run("- uno\n- ¦", enter), "- uno\n\n¦");
  assert.equal(run("```\na¦\n```", enter), "```\na\n¦\n```");
  assert.equal(run("```\na\n¦\n```\n\nb", enter), "```\na\n```\n¦\n\nb");
  assert.equal(run("## ¦Título", enter), "\n\n## ¦Título");
  assert.equal(run("¦", enter), null);
});

test("erasing takes away the format before the text", () => {
  assert.equal(run("## ¦Título", erase), "¦Título");
  assert.equal(run("- ¦uno", erase), "¦uno");
  assert.equal(run("uno\n\n¦dos", erase), "uno¦dos");
  assert.equal(run("un¦o", erase), null);
  // A table or some code never swallow the paragraph that follows.
  assert.equal(run("|a|\n|-|\n|b|\n\n¦dos", erase), "|a|\n|-|\n|b|\n\n¦dos");
  assert.equal(run("uno¦\n\n- dos", eraseForward), "uno¦dos");
  assert.equal(run("uno¦\n\n```\na\n```", eraseForward), "uno¦\n\n```\na\n```");
});

test("items of a list go in and out with their own", () => {
  assert.equal(run("- a\n- b¦\n  - c", nest(1)), "- a\n  - b¦\n    - c");
  assert.equal(run("1. a\n2. b¦", nest(1)), "1. a\n   2. b¦");
  assert.equal(run("- a\n  - b¦", nest(-1)), "- a\n- b¦");
  assert.equal(run("- a¦", nest(1)), "- a¦");
  assert.equal(run("texto¦", nest(1)), null);
});

test("what is written next to a table does not become a row", () => {
  const table = "|a|\n|-|\n|b|";
  assert.deepEqual(besideTable(stateOf(`${table}¦`), table.length), { before: "\n\n", after: "" });
  assert.deepEqual(besideTable(stateOf(`${table}\n¦`), table.length + 1), { before: "\n", after: "" });
  assert.deepEqual(besideTable(stateOf(`¦${table}`), 0), { before: "", after: "\n\n" });
  assert.equal(besideTable(stateOf(`${table}\n\n¦`), table.length + 2), null);
  assert.equal(run("uno¦", insertTable), "uno\n\n¦| Qué | Dónde |\n|---|---|\n|   |   |\n\n");
});

test("writing in a cell changes only that cell", () => {
  const source = "| a | b |\n|:--|--:|\n| `x \\| y` | 2 |\n| solo |";
  const table = rowsOf(source);
  const write = (row: number, column: number, text: string) => {
    const { from, to, insert } = rewrite(table, row, column, text);
    return (source.slice(0, from) + insert + source.slice(to)).split("\n");
  };
  assert.equal(table.rows[2]?.[0]?.text, "`x | y`");
  const old = source.split("\n");
  assert.deepEqual(write(2, 1, "3|4\n5"), [old[0], old[1], "| `x \\| y` | 3\\|4 5 |", old[3]]);
  assert.deepEqual(write(3, 1, "ya"), [...old.slice(0, 3), "| solo | ya |"]);
  const wide = addColumn(table).reduceRight((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.from), source);
  assert.deepEqual(rowsOf(wide).rows.map((r) => r.length), [3, 3, 3, 3]);
  assert.match(wide.split("\n")[1] ?? "", /^\|:--\|--:\|---\|$/);
});

test("reads what a piece says about itself, or nothing at all", () => {
  const front = readFront('+++\nnombre = "encargo"\nformato = 1\n\n[opciones.archivo]\ntipo = "texto"\netiqueta = "El \\"archivo\\""\nobligatoria = true\n\n[opciones.uso]\ntipo = "varias"\nvalores = ["uno", "dos"]\n+++\n\nLee {{archivo}}.');
  assert.deepEqual(front?.data[0], { key: "nombre", value: "encargo" });
  assert.deepEqual(front?.options.map((o) => o.name), ["archivo", "uso"]);
  assert.deepEqual(front?.options[0]?.fields.map((f) => f.value), ["texto", 'El "archivo"', "sí"]);
  assert.equal(front?.options[1]?.fields[1]?.value, "uno, dos");
  // Something it does not understand is not left out: nothing is, because it shows as written.
  assert.deepEqual(readFront("+++\nnombre = 'a'\nraro = {a = 1}\n+++\n")?.data, []);
  assert.equal(readFront("# Hola\n+++"), null);
});

const seen = (text: string, look: Partial<Look> = {}) => {
  const state = stateOf(text);
  const { hidden } = draw(state, { ...PLAIN, ...look });
  let out = "";
  let at = 0;
  for (const i = hidden.iter(); i.value; i.next()) {
    out += state.doc.sliceString(at, i.from) + (i.value.spec.widget ? "▪" : "");
    at = Math.max(at, i.to);
  }
  return out + state.doc.sliceString(at);
};

test("signs go out of sight, never what the text says", () => {
  assert.equal(seen("## Hola **tú**, lee `a.md`"), "Hola tú, lee a.md");
  assert.equal(seen("- [x] uno\n- dos\n  1. tres"), "▪uno\n▪dos\n▪tres");
  assert.equal(seen("ve [aquí](a.md)"), "ve aquí");
  assert.equal(seen("ve [](a.md)"), "ve [](a.md)");
  assert.equal(seen("a <!-- oculto --> b\n\n<div onclick=x>c</div>"), "a <!-- oculto --> b\n\n<div onclick=x>c</div>");
  assert.equal(seen("![foto](https://x.y/z.png)"), "![foto](https://x.y/z.png)");
  assert.equal(seen("usa {{rutas}} ya"), "usa rutas ya");
  assert.equal(seen("## Hola", { exact: true }), "## Hola");
  assert.equal(seen("## Ho¦la **a**", { editable: true, focused: true }), "Hola a");
  assert.equal(seen("Hola **a¦b**", { editable: true, focused: true }), "Hola **ab**");
});

test("the cursor never stays before the signs out of sight", () => {
  const at = (text: string, look: Partial<Look> = { editable: true }) => {
    const [a = "", b = ""] = text.split("¦");
    return settled(EditorState.create({ doc: a + b, selection: { anchor: a.length }, extensions: [markdown({ base: markdownLanguage }), looking(look)] }));
  };
  assert.equal(at("¦## Hola"), 3);
  assert.equal(at("## ¦Hola"), null);
  assert.equal(at("a\n\n¦- [ ] b"), 9);
  assert.equal(at("> ¦> a"), 4);
  assert.equal(at("¦## Hola", { editable: true, exact: true }), null);
});

test("a change that would not be seen is brought back", () => {
  const text = "ve [aquí](b.md)";
  assert.equal(seen(text, { marks: [{ from: 10, to: 14, change: 0 }], side: "after" }), "ve [aquí](b.md)");
  const table = "|a|\n|-:|\n|b|";
  assert.equal(seen(table, { marks: [{ from: 5, to: 7, change: 0 }], side: "after" }), table);
});

test("marks count each line ending once", () => {
  const list = [{ text: "a\r\nb\r", change: null }, { text: "\nc\r\n", change: 0 }, { text: "d", change: null }];
  assert.deepEqual(marksOf(list), { text: "a\nb\nc\nd", marks: [{ from: 3, to: 6, change: 0 }] });
});

test("titles say what is in the text", () => {
  assert.deepEqual(titles("# Uno\n\n```\n# no\n```\n\n## Dos `a` #").map((t) => [t.level, t.text]), [[1, "Uno"], [2, "Dos a"]]);
});

test("what goes under a line stays out of what is drawn whole", () => {
  const slots = (text: string, line: number) => {
    const el = { id: "slot" } as unknown as HTMLElement;
    const state = EditorState.create({ doc: text, extensions: [markdown({ base: markdownLanguage })] });
    ensureSyntaxTree(state, text.length, 1000);
    const found: number[] = [];
    draw(state, { ...PLAIN, below: [{ line, el }] }).all.between(0, text.length, (from, _, d) => { if ((d.spec.widget as { el?: unknown } | undefined)?.el === el) found.push(from); });
    return found;
  };
  assert.deepEqual(slots("uno\ndos", 1), [3]);
  assert.deepEqual(slots("uno\ndos", 9), []);
  const table = "| a |\n|---|\n| b |\n| c |";
  assert.deepEqual(slots(`${table}\n\nfin`, 3), [table.length]);
});
