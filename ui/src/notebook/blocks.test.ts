import assert from "node:assert/strict";
import { test } from "node:test";
import { type Change, difference, insertion, insertionPoint, move, ownAt, purposeFrom, readFile, readOwn, removal, repeats, rewriteOwn, spans, unpacked, writeFile, writeOwn } from "./blocks.ts";

const A = "```pieza a\nn = 1\n```";
const text = `Uno\nsigue.\n\n${A}\n\n- x\n- y\n\n${"````"}\n${A}\n${"````"}\n`;
const apply = (t: string, c: Omit<Change, "start"> | null) => (c ? t.slice(0, c.from) + c.insert + t.slice(c.to) : t);
const parts = (t: string) => spans(t).map((s) => t.slice(s.from, s.to));

test("finds each paragraph and only the real pieces", () => {
  assert.deepEqual(spans(text).map((s) => s.kind), ["text", "piece", "text", "text"]);
  assert.equal(parts(text)[1], A);
  assert.deepEqual(spans(`  ${A}`)[0], { from: 0, to: A.length + 2, kind: "piece" });
});

test("a piece is inserted in its own paragraph", () => {
  const at = (t: string, i: number) => {
    const c = insertion(t, insertionPoint(t, i), A);
    const result = apply(t, c);
    assert.equal(result.slice(c.start, c.start + A.length), A);
    return result;
  };
  assert.equal(at("", 0), `${A}\n`);
  assert.equal(at("Uno", 1), `Uno\n\n${A}\n`);
  assert.equal(at("Uno\n\nDos\n", 1), `Uno\n\n${A}\n\nDos\n`);
  assert.equal(at("Uno\n\n\n\nDos", 5), `Uno\n\n${A}\n\nDos`);
  assert.equal(at("\n\nDos", 0), `${A}\n\nDos`);
  assert.equal(apply("Uno\n\nDos", insertion("Uno\n\nDos", 5, A)), `Uno\n\n${A}\n\nDos`);
});

test("moving a block changes the order and nothing else", () => {
  const t = "a\n\n\nb\n# c\n\nd\n";
  const to = (i: number, gap: number) => apply(t, move(t, spans(t), i, gap));
  assert.deepEqual(parts(to(0, 4)), ["b", "# c", "d", "a"]);
  assert.deepEqual(parts(to(3, 0)), ["d", "a", "b", "# c"]);
  assert.deepEqual(parts(to(1, 3)), ["a", "# c", "b", "d"]);
  assert.equal(to(1, 1), t);
  assert.equal(to(1, 2), t);
  assert.ok(to(0, 4).endsWith("a\n"));
  const c = move(t, spans(t), 0, 2);
  assert.equal(apply(t, c).slice(c?.start).slice(0, 1), "a");
});

test("removing a block leaves one blank line", () => {
  const out = (t: string, i: number) => apply(t, removal(t, spans(t)[i] ?? { from: 0, to: 0, kind: "text" }));
  assert.equal(out(`Uno\n\n${A}\n\nDos`, 1), "Uno\n\nDos");
  assert.equal(out(`${A}\n\nDos`, 0), "Dos");
  assert.equal(out(`Uno\n\n${A}\n`, 1), "Uno\n");
});

test("identical pieces are told apart by their order", () => {
  const t = `${A}\n\nx\n\n${A}\n`;
  assert.deepEqual(repeats(t, t.lastIndexOf(A)), { raw: A, nth: 1 });
  assert.equal(repeats(t, 3), null);
});

test("a piece of its own is written and read without losing anything", () => {
  for (const text of ["", "Uno", "Uno\n", "\n", "- a\n\n- b", "```pieza limites\n```", "````md\n```\n````"]) {
    const own = { purpose: "pistas-técnicas", title: "Dónde buscar", text };
    const raw = writeOwn(own);
    assert.deepEqual(readOwn(raw), own);
    const doc = `Hola\n\n${raw}\n\nAdiós`;
    assert.deepEqual(spans(doc).map((s) => s.kind), ["text", "own", "text"]);
    assert.deepEqual(ownAt(doc, 6), { ...own, to: 6 + raw.length });
  }
  assert.equal(writeOwn({ purpose: "rol", title: " a`b ", text: "x" }), "```pieza-propia rol ab\nx\n```");
  assert.equal(readOwn("```pieza-propia\nx\n```"), null);
  assert.equal(readOwn("```pieza-propia Rol\nx\n```"), null);
});

test("any word can say what a piece is", () => {
  assert.equal(purposeFrom(" Pistas  técnicas! "), "pistas-técnicas");
  assert.equal(purposeFrom("3 reglas"), "reglas");
  assert.equal(purposeFrom("¿?"), "");
});

test("only what changed is replaced", () => {
  assert.deepEqual(difference("abc", "abXc"), { from: 2, to: 2, insert: "X" });
  assert.deepEqual(difference("aa", "a"), { from: 1, to: 2, insert: "" });
  // A space typed before another one.
  assert.deepEqual(difference("a b", "a  b", 2), { from: 1, to: 1, insert: " " });
  assert.deepEqual(difference("a b", "a  b"), { from: 2, to: 2, insert: " " });
  assert.deepEqual(difference("igual", "igual"), { from: 5, to: 5, insert: "" });
});

test("writing in a piece leaves its fence as it was", () => {
  const raw = "````pieza-propia contexto  Datos\nuno\n````";
  const own = readOwn(raw);
  assert.ok(own);
  assert.equal(rewriteOwn(raw, own), raw);
  assert.equal(rewriteOwn(raw, { ...own, text: "dos" }), raw.replace("uno", "dos"));
  assert.equal(rewriteOwn(raw, { ...own, text: "" }), "````pieza-propia contexto  Datos\n````");
  // Text that would close it before time needs another one.
  assert.deepEqual(readOwn(rewriteOwn(raw, { ...own, text: "````\na\n````" }))?.text, "````\na\n````");
  assert.equal(readOwn(rewriteOwn(raw, { ...own, purpose: "rol" }))?.purpose, "rol");
});

test("a file is a block apart, whatever it says", () => {
  for (const text of ["Uno", "# Uno\n\n- a\n- b", "```pieza limites\n```", "````md\n```\n````", "+++\nformato = 1\n+++"]) {
    const raw = writeFile({ name: "mis notas.md", text });
    assert.deepEqual(readFile(raw), { name: "mis notas.md", text });
    assert.deepEqual(spans(`Hola\n\n${raw}\n\nAdiós`).map((s) => s.kind), ["text", "file", "text"]);
    // Inside a piece with its own text it is still whole.
    const own = { purpose: "contexto", title: "", text: `Antes\n\n${raw}` };
    assert.deepEqual(readOwn(writeOwn(own)), own);
  }
  assert.deepEqual(readFile(writeFile({ name: "docs/a b.md", text: null })), { name: "docs/a b.md", text: null });
  assert.equal(writeFile({ name: "a`b.md", text: "\n\n  x\n\n" }), "```archivo-externo ab.md\n  x\n```");
  for (const bad of ["```archivo-externo\nx\n```", "```archivo-externo a.md\n```", "```archivo-externo a.md\nx", "```archivo a.md\nx\n```"]) assert.equal(readFile(bad), null);
});

test("unpacking a file makes it part of the text", () => {
  assert.equal(unpacked("a.md", "\n# Uno\n\nDos\n"), "# Uno\n\nDos");
  assert.equal(unpacked("LICENSE", "MIT\n"), "MIT");
  assert.equal(unpacked("src/a.ts", "const a = `\n```\n`;\n"), "````ts\nconst a = `\n```\n`;\n````");
  assert.equal(unpacked(".gitignore", "*\n"), "*");
});
