import assert from "node:assert/strict";
import { test } from "node:test";
import type { SyncProblem } from "../types/SyncProblem.ts";
import type { SyncStatus } from "../types/SyncStatus.ts";
import type { SyncView } from "../types/SyncView.ts";
import { counted, orders, saying, settled, specsMissing, thing, uploads, wordOf } from "./sync.ts";

const change = (path: string) => ({ path, action: "changed" as const, author: null, at: null, before: "a", after: "b" });
const view = (status: Partial<SyncStatus> = {}, settings: Partial<SyncView["settings"]> = {}): SyncView => ({
  settings: { on: true, pull: "auto", push: "button", ...settings }, known: true, problem: null,
  status: { address: "github.com/a/b", remote: "origin", branch: "main", paused: null, carried: [], incoming: [], outgoing: [], arrived: [], checked: null, conflicts: [], held: [], specs: null, ...status },
});
const problem = (kind: SyncProblem["kind"]): SyncProblem => ({ kind, text: "…" });

test("says first what matters most", () => {
  const all = { conflicts: ["a.md"], incoming: [change("a.md")], outgoing: [change("a.md")] };
  assert.equal(saying(view(all), problem("offline"), null).text, "1 choque por decidir");
  assert.equal(saying(view(all), null, "pull").text, "Trayendo");
  assert.equal(saying(view({ incoming: [change("a.md")] }), problem("offline"), null).text, "Sin conexión");
  assert.equal(saying(view({ outgoing: [change("a.md")] }), null, null).text, "Falta subir");
  assert.equal(saying(view({ outgoing: [change("a.md")] }, { push: "never" }), null, null).text, "No sube");
  assert.deepEqual(saying(view(), null, null), { tone: "ok", sign: "check", text: "Al día" });
});

test("never says that all is fine when it isn't known, or something stays out", () => {
  assert.equal(saying({ ...view(), status: null }, null, null).text, "Algo falló");
  assert.equal(saying(view({ paused: "main", carried: ["main"] }), null, null).text, "main tiene su propia copia");
  assert.equal(saying(view({ held: [{ path: "a.md", why: "…", line: 1, fingerprint: "x" }] }), null, null).tone, "warning");
  assert.equal(saying(view({ held: [{ path: ".env", why: "…", line: null, fingerprint: null }] }), null, null).text, "Al día", "nothing to decide");
  assert.equal(saying(null, null, null).tone, "off");
});

test("it isn't up to date while a spec is only in this computer", () => {
  const specs = { uncommitted: ["specs/002-b"], unpushed: ["specs/001-a"], ignored: [] };
  assert.deepEqual(saying(view({ specs }), null, null), { tone: "warning", sign: "up", text: "Specs sin respaldo" });
  assert.equal(saying(view({ specs, outgoing: [change("a.md")] }), null, null).text, "Falta subir");
  assert.deepEqual(specsMissing(specs, "main").map((x) => x.todo), ["Falta hacer commit y subir la rama main.", "Solo falta subir la rama main."]);
  assert.deepEqual(specsMissing({ uncommitted: [], unpushed: ["a", "b", "c", "d", "e"], ignored: [] }, null), [{ folders: "a, b, c y 2 más", todo: "Solo falta subir tu rama." }]);
});

test("the column only says what needs the person", () => {
  assert.equal(wordOf(view({ outgoing: [change("a.md")] }), null), null);
  assert.equal(wordOf(view({}, { on: false }), problem("offline")), null);
  assert.deepEqual(wordOf(view({ incoming: [change("a.md"), change("b.md")] }), null), { kind: "sync", text: "2 por traer" });
  assert.equal(wordOf(view(), problem("no_push"))?.kind, "syncError");
});

test("it goes up by itself only if the person chose it and nothing is in the way", () => {
  const outgoing = [change("a.md")];
  assert.equal(uploads(view({ outgoing }, { push: "auto" }), null), true);
  for (const [v, p] of [[view({ outgoing }), null], [view({}, { push: "auto" }), null], [view({ outgoing, conflicts: ["a.md"] }, { push: "auto" }), null],
    [view({ outgoing, paused: "main" }, { push: "auto" }), null], [view({ outgoing }, { push: "auto", on: false }), null], [view({ outgoing }, { push: "auto" }), problem("no_push")]] as const) {
    assert.equal(uploads(v, p), false);
  }
});

test("looking for what is new doesn't mean that it can be uploaded", () => {
  assert.equal(settled(problem("no_push"), "check", null)?.kind, "no_push");
  assert.equal(settled(problem("no_push"), "push", null), null);
  assert.equal(settled(problem("offline"), "check", null), null);
  assert.equal(settled(problem("no_push"), "check", problem("offline"))?.kind, "offline");
});

test("each file by its name", () => {
  assert.deepEqual(thing("cuaderno/prompts/uno.md"), { kind: "prompt", name: "uno" });
  assert.deepEqual(thing("INDICE.md"), { kind: "index", name: "Índice" });
  assert.deepEqual(thing("cuaderno/CUADERNO.md"), { kind: "file", name: "CUADERNO.md" });
  assert.equal(counted(["cuaderno/prompts/a.md", "cuaderno/prompts/b.md", "cuaderno/piezas/c.md", "INDICE.md", "ajustes.toml"]), "2 prompts, 1 pieza, el índice y 1 archivo más");
  assert.equal(counted(["ajustes.toml"]), "1 archivo");
});

test("a strange name can't become another order", () => {
  assert.match(orders({ remote: "origin", conflicts: ["a.md", "b; rm x.md", "d'e.md"] }), /git add a\.md 'b; rm x\.md' 'd'\\''e\.md'/);
});
