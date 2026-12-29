import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkCard } from "../types/WorkCard.ts";
import type { WorkText } from "../types/WorkText.ts";
import type { WorkView } from "../types/WorkView.ts";
import { accepted, ago, arranged, BACKLOG, BLOCKED, byProgress, criteriaWords, farOf, fieldWords, isOver, moved, movedWords, nearest, NO_EPIC, NO_FILTER, ofSprint, parsed, pasted, progressOf, pushed, put, reordered, sieve, split, spotIn, storiesOf, tagsOf, waiting } from "./work.ts";

const TEXT: WorkText = { kind: "story", title: "", epic: null, priority: null, points: null, tags: [], blocked: null, note: null, about: "", criteria: [], tasks: [], links: [] };
const card = (number: number, state: string | null, text: Partial<WorkText> = {}, more: Partial<WorkCard> = {}): WorkCard => ({
  id: `${number}-x`, number, repeated: false, state, place: number, since: null, by: null, proposal: null, text: { ...TEXT, title: `Tarjeta ${number}`, ...text }, ...more,
});
const view = (cards: WorkCard[], more: Partial<WorkView> = {}): WorkView => ({
  board: { states: ["por-hacer", "en-curso", "revisar", "hecho"].map((id) => ({ id, name: id === "hecho" ? "Hecho" : id, limit: null })), reach: "revisar", options: { sprints: false, points: false, limits: false, progress: false } },
  board_hash: "", sprint: null, past: [], cards, epics: [{ id: "1-avisos", number: 1, title: "Avisos al cliente", tone: "azul", goal: "" }, { id: "2-cobro", number: 2, title: "Cobro", tone: "verde", goal: "" }], problems: [], travels: true, ...more,
});
const ids = (v: WorkView, state: string | null) => v.cards.filter((c) => c.state === state).map((c) => c.number);

test("the start of what is typed says what kind it is", () => {
  assert.deepEqual(parsed("  Falla: no abre "), { kind: "bug", title: "no abre" });
  assert.deepEqual(parsed("tarea:pintar"), { kind: "task", title: "pintar" });
  assert.deepEqual(parsed("Avisar: por correo"), { kind: "story", title: "Avisar: por correo" });
  assert.deepEqual(parsed("falla:"), { kind: "story", title: "falla:" });
});

test("what is searched and the filters are combined, without minding accents", () => {
  const all = [
    card(1, "por-hacer", { title: "Avisar por teléfono", epic: "1-avisos", tags: ["mensajes"] }), card(2, null, { title: "Cobrar", epic: "2-cobro", blocked: "" }),
    card(3, "hecho", { title: "Otra", links: [{ kind: "spec", to: "specs/002-avisos" }] }),
  ];
  const found = (f: Partial<typeof NO_FILTER>) => all.filter(sieve({ ...NO_FILTER, ...f }, view([]).epics)).map((c) => c.number);
  assert.deepEqual(found({ query: "TELEFONO avisar" }), [1]);
  assert.deepEqual(found({ query: "avisos" }), [1, 3], "the epic and the links count too");
  assert.deepEqual(found({ query: "hu 2" }), [2, 3], "«HU 2» and the 2 of the spec");
  assert.deepEqual(found({ epic: NO_EPIC }), [3]);
  assert.deepEqual(found({ state: BLOCKED }), [2], "blocked without a reason is blocked");
  assert.deepEqual(found({ state: BACKLOG }), [2]);
  assert.deepEqual(found({ query: "avis", tag: "mensajes", state: "hecho" }), []);
  assert.deepEqual(tagsOf([card(1, null, { tags: ["ñu", "ábaco"] }), card(2, null, { tags: ["nube", "ñu"] })]), ["ábaco", "nube", "ñu"]);
});

test("moving a card looks the same as it will be saved", () => {
  const v = view([card(1, "por-hacer"), card(2, "por-hacer"), card(3, "revisar"), card(4, null), card(5, "por-hacer")]);
  assert.deepEqual(ids(moved(v, "5-x", { to: null, epic: null, spot: { before: "2-x" } }), "por-hacer"), [1, 5, 2]);
  assert.deepEqual(ids(moved(v, "1-x", { to: null, epic: null, spot: { after: "2-x" } }), "por-hacer"), [2, 1, 5]);
  assert.deepEqual(ids(moved(v, "1-x", { to: { state: "revisar" }, epic: null, spot: "usual" }), "revisar"), [1, 3], "what is to be reviewed goes first");
  assert.deepEqual(ids(moved(v, "3-x", { to: "backlog", epic: null, spot: "usual" }), null), [4, 3]);
  const other = moved(v, "1-x", { to: null, epic: "1-avisos", spot: "usual" }, 9);
  assert.deepEqual(ids(other, "por-hacer"), [1, 2, 5], "changing the epic doesn't change its place");
  assert.deepEqual([other.cards[0]!.text.epic, other.cards[0]!.since], ["1-avisos", null]);
  const to = moved(view([card(1, "revisar", {}, { by: "Claude Code" })]), "1-x", { to: { state: "hecho" }, epic: "", spot: "usual" }, 9).cards[0]!;
  assert.deepEqual([to.by, to.since, to.text.epic], [null, 9, null]);
  assert.equal(moved(v, "9-x", { to: null, epic: null, spot: "usual" }), v);
});

test("with the keyboard it goes to the sides and among the ones in sight", () => {
  const [a, b, c] = [card(1, "por-hacer"), card(2, "por-hacer"), card(3, "por-hacer")];
  const v = view([a, b, c, card(4, null), card(5, "hecho")]);
  assert.deepEqual(pushed(v, a, "left", [a, b, c], false)?.to, "backlog");
  assert.deepEqual(pushed(v, a, "right", [a, b, c], false)?.to, { state: "en-curso" });
  assert.equal(pushed(v, v.cards[4]!, "right", [], false), null);
  assert.deepEqual(pushed(v, c, "up", [a, c], false)?.spot, { before: "1-x" }, "over the one in sight, not the hidden one");
  assert.deepEqual(pushed(v, a, "down", [a, b, c], false)?.spot, { after: "2-x" });
  assert.equal(pushed(v, a, "up", [a, b, c], false), null);
  assert.deepEqual(pushed(v, a, "left", [a], true), { to: null, epic: "2-cobro", spot: "usual" });
  assert.equal(pushed(v, a, "right", [a], true), null, "without an epic is the last one");
  assert.deepEqual(pushed(v, v.cards[3]!, "right", [], true)?.to, { state: "por-hacer" }, "the backlog is not in an epic");
  assert.deepEqual([spotIn(["1-x"], null), spotIn([], null), spotIn(["1-x"], "1-x")], [{ after: "1-x" }, "usual", { before: "1-x" }]);
});

test("the closest one is the one straight ahead", () => {
  const at = (left: number, top: number) => ({ left, top }) as DOMRect;
  const all = [["side", at(300, 40)], ["under", at(0, 100)], ["far", at(0, 400)]] as const;
  assert.equal(nearest(at(0, 0), all, "down"), "under");
  assert.equal(nearest(at(0, 0), all, "right"), "side");
  assert.equal(nearest(at(0, 0), all, "up"), null);
});

test("proposals aren't work, but they wait for the person", () => {
  const v = view([card(1, null, { epic: "1-avisos" }, { proposal: { by: "Claude Code", why: "" } }), card(2, "revisar", { epic: "1-avisos" }), card(3, "hecho", { epic: "1-avisos" })]);
  assert.deepEqual([accepted(v).length, waiting(v)], [2, 2]);
  assert.deepEqual(progressOf(v, "1-avisos"), { done: 1, total: 2 });
});

test("a spec counts its stories, and nothing else", () => {
  const links = [{ kind: "spec" as const, to: "specs/002-avisos" }];
  const v = view([card(1, "hecho", { links }), card(2, null, { links }), card(3, "hecho", { links, kind: "bug" }), card(4, "hecho", { links: [{ kind: "spec", to: "specs/002-avisos-b" }] })]);
  assert.deepEqual(storiesOf(v, "specs/002-avisos"), { done: 1, total: 2 });
});

test("what was finished before the sprint isn't of the sprint", () => {
  const v = view([card(1, "hecho", {}, { since: 5 }), card(2, "hecho", {}, { since: 20 }), card(3, "en-curso"), card(4, null)], { sprint: { name: "", goal: "", started: 10, ends: null, closed: null } });
  assert.deepEqual([ofSprint(v).done.map((c) => c.number), ofSprint(v).all.map((c) => c.number)], [[2], [2, 3]]);
});

test("how far a state is, whatever the states are", () => {
  const { board } = view([]);
  assert.deepEqual([farOf(board, BACKLOG), farOf(board, "por-hacer"), farOf(board, "hecho")], [null, 0, 1]);
  assert.deepEqual(byProgress(board, [card(1, null), card(2, "por-hacer"), card(3, "revisar"), card(4, "por-hacer")]).map((c) => c.number), [3, 2, 4, 1]);
  const limited = { ...board, states: board.states.map((s) => ({ ...s, limit: 2 })), options: { ...board.options, limits: true } };
  assert.deepEqual([isOver(limited, "en-curso", 2), isOver(limited, "en-curso", 3), isOver(board, "en-curso", 99), isOver(limited, BACKLOG, 99)], [false, true, false, false]);
});

test("it says where it went, and what is missing only when it is finished", () => {
  const criteria = [{ text: "a", done: true }, { text: "b", done: false }];
  const c = card(7, "en-curso", { criteria, epic: "1-avisos" });
  const v = view([c]);
  assert.equal(movedWords(v, c, { to: { state: "hecho" }, epic: null, spot: "usual" }), "HU 7 pasó a «Hecho», con 1 criterio sin marcar.");
  assert.equal(movedWords(v, c, { to: "backlog", epic: "2-cobro", spot: "usual" }), "HU 7 pasó a «Backlog» y ahora es de «Cobro».");
  assert.equal(movedWords(v, c, { to: null, epic: "", spot: "usual" }), "HU 7 ya no tiene épica.");
  assert.equal(movedWords(v, c, { to: null, epic: null, spot: "first" }), null);
  assert.deepEqual([criteriaWords(c.text), criteriaWords(TEXT)], ["1 criterio sin marcar", "Sin criterios escritos"]);
  assert.equal(fieldWords(["title", "about", "criteria"]), "el título, de qué trata y los criterios");
});

test("how long ago it was left there", () => {
  const now = new Date(2026, 11, 28, 15, 0);
  const before = (min: number) => ago(now.getTime() - min * 60_000, now);
  assert.deepEqual([before(0), before(20), before(125), before(6 * 60), before(24 * 60)], ["hace un momento", "hace 20 min", "hace 2 h", "hoy 9:00", "ayer 15:00"]);
});

test("a list that is pasted loses its marks", () => {
  assert.deepEqual(pasted("- [ ] Uno\r\n\n  * dos\n3. Tres\n[x] cuatro\n2026 fue"), ["Uno", "dos", "Tres", "cuatro", "2026 fue"]);
  const items = [{ text: "uno dos", done: true }, { text: "tres", done: false }];
  assert.deepEqual(split(items, 0, 3), [{ text: "uno", done: true }, { text: "dos", done: false }, items[1]]);
  assert.deepEqual(put(items, 1, ["x"]).map((i) => i.text), ["uno dos", "x", "tres"]);
  assert.deepEqual([reordered([1, 2, 3], 0, 2), reordered([1, 2, 3], 2, 5)], [[2, 3, 1], [1, 2, 3]]);
});

test("the areas nobody moved go in the shortest column", () => {
  const at = arranged([["a", 100], ["b", 300], ["c", 50], ["mine", 10]], { mine: { x: 5, y: 6 } }, { width: 800, top: 10 });
  assert.deepEqual([at.a!.y, at.b!.y, at.c!.y, at.c!.x === at.a!.x, at.mine], [10, 10, 130, true, { x: 5, y: 6 }]);
});
