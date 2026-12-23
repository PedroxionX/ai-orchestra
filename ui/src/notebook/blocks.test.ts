import assert from "node:assert/strict";
import { test } from "node:test";
import { type Change, insertion, insertionPoint, move, removal, repeats, spans } from "./blocks.ts";

const A = "```pieza a\nn = 1\n```";
const text = `Uno\nsigue.\n\n${A}\n\n- x\n- y\n\n${"````"}\n${A}\n${"````"}\n`;
const apply = (t: string, c: Omit<Change, "start"> | null) => (c ? t.slice(0, c.from) + c.insert + t.slice(c.to) : t);
const parts = (t: string) => spans(t).map((s) => t.slice(s.from, s.to));

test("finds each paragraph and only the real pieces", () => {
  assert.deepEqual(spans(text).map((s) => s.piece), [false, true, false, false]);
  assert.equal(parts(text)[1], A);
  assert.deepEqual(spans(`  ${A}`)[0], { from: 0, to: A.length + 2, piece: true });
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
  const out = (t: string, i: number) => apply(t, removal(t, spans(t)[i] ?? { from: 0, to: 0, piece: false }));
  assert.equal(out(`Uno\n\n${A}\n\nDos`, 1), "Uno\n\nDos");
  assert.equal(out(`${A}\n\nDos`, 0), "Dos");
  assert.equal(out(`Uno\n\n${A}\n`, 1), "Uno\n");
});

test("identical pieces are told apart by their order", () => {
  const t = `${A}\n\nx\n\n${A}\n`;
  assert.deepEqual(repeats(t, t.lastIndexOf(A)), { raw: A, nth: 1 });
  assert.equal(repeats(t, 3), null);
});
