"use strict";
/* Moverse por el mockup y responder a los botones. */
const OPCIONES = { a: ["A. En el tiempo", A], b: ["B. En el código", B] };
const app = $("#app");
function fresh() {
  const p = project(), t = failing()[0] ?? p.tests[0], c = changes()[0];
  Object.assign(S, { test: t?.id ?? null, change: c?.id ?? null, run: S.p === "a" && S.view === "pruebas" && p.many ? p.runs.at(-1).id : null, at: null, writing: false, only: false, open: new Set(), menu: false, report: false, exact: false, draft: "" });
  if (S.p === "a" && S.view === "tdd" && !c) S.writing = true;
  if (S.p === "b" && S.view === "tdd" && t && last(t) === "f" && !changes().some((x) => x.test === t.name)) S.at = t.id;
}
function meta() {
  $("#meta").innerHTML = `<div class="set" role="group" aria-label="Propuesta">${Object.entries(OPCIONES).map(([id, [n]]) => `<button data-do="p" data-a="${id}" aria-pressed="${S.p === id}">${n}</button>`).join("")}</div><select id="scene" aria-label="Situación">${Object.entries(ESCENAS).map(([id, [n]]) => `<option value="${id}" ${S.scene === id ? "selected" : ""}>${n}</option>`).join("")}</select><p>${S.p === "a" ? "Por corridas: qué falla y desde cuándo." : "Por archivo: qué está cuidado, y una falla a la vez."}</p><div class="set"><button data-do="dark" data-a="" aria-pressed="${!S.dark}">Claro</button><button data-do="dark" data-a="1" aria-pressed="${S.dark}">Oscuro</button></div>`;
}
let timer = 0;
function draw(keep = true) {
  const at = keep ? ["#main", "#side .scroll", ".queue .scroll", ".station.now .scroll"].map((q) => [q, $(q)?.scrollTop ?? 0]) : [], f = document.activeElement, focus = f?.id ? `#${f.id}` : f?.dataset?.do ? `[data-do="${f.dataset.do}"]${f.dataset.a !== undefined ? `[data-a="${CSS.escape(f.dataset.a)}"]` : ""}` : null, caret = f?.selectionStart;
  document.documentElement.className = S.dark ? "dark" : "light";
  meta();
  app.innerHTML = topbar() + (S.off ? `<div class="blank">${I("flask-conical")}<h1 class="title">La sección Pruebas está apagada</h1><p>Se prende otra vez en el menú del proyecto, en Ajustes.</p></div>` : OPCIONES[S.p][1].draw() + dock()) + (S.settings ? settings() : "") + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : "");
  at.forEach(([q, y]) => { const el = $(q); if (el) el.scrollTop = y; });
  if (focus) { const el = $(focus); el?.focus({ preventScroll: true }); if (el?.id === "draft") el.setSelectionRange(caret, caret); }
  try { history.replaceState(null, "", `#${S.p}/${S.view}/${S.scene}/${S.dark ? "oscuro" : "claro"}`); } catch { /* Dentro de AI Orchestra la dirección no se puede cambiar. */ }
}
const say = (text) => { S.toast = text; clearTimeout(timer); timer = setTimeout(() => { S.toast = ""; draw(); }, 2600); };
const go = (o) => Object.assign(S, { run: null, at: null, writing: false, report: false }, o);
const DO = {
  p: (a) => { S.p = a; fresh(); }, dark: (a) => { S.dark = !!a; }, menu: () => { S.menu = !S.menu; }, settings: () => { S.settings = !S.settings; S.menu = false; }, off: () => { S.off = !S.off; },
  same: (a) => say(a), home: () => { S.view = "pruebas"; fresh(); },
  view: (a) => { const keep = { test: S.test, change: S.change }; S.view = a; fresh(); if (S.p === "a") Object.assign(S, { test: keep.test ?? S.test, change: keep.change ?? S.change }); },
  test: (a) => go({ test: a }), change: (a) => go({ change: a }), run: (a) => { S.run = S.run === +a ? null : +a; S.at = null; },
  file: (a) => { S.open.has(a) ? S.open.delete(a) : S.open.add(a); }, only: (a) => { S.only = !!a; },
  write: () => { const on = !S.writing; go({ view: "tdd", writing: on }); if (on) setTimeout(() => $("#draft")?.focus()); }, kind: (a) => { S.kind = a; },
  add: () => { const c = { id: `n${S.added.length}`, kind: S.kind, text: S.draft.trim(), folder: project().none ? "scripts" : T, code: "", scene: S.scene }; S.added.push(c); go({ change: c.id }); S.draft = ""; say("Agregado y copiado. Pégalo en tu agente."); },
  piece: (a) => { S.pieces = S.pieces.includes(a) ? S.pieces.filter((x) => x !== a) : Object.keys(PIEZAS).filter((x) => x === a || S.pieces.includes(x)); },
  copy: () => say("Copiado. Pégalo en tu agente."), tidy: (a) => { S.tidy[a] = 1; say("Terminado."); },
  goTest: (a) => { S.view = "pruebas"; go({ test: a }); }, goChange: (a) => { S.view = "tdd"; go({ change: a }); },
  rerun: () => { if (S.p === "b") S.view = "tdd"; go({ at: "rerun" }); }, exact: (a) => { S.exact = !!a; },
  bench: (a) => { const t = project().tests.find((x) => x.id === a), c = changes().find((x) => x.test === t.name); S.view = "tdd"; go(c ? { change: c.id } : { at: a }); },
  source: (a, b) => { S.view = "tdd"; go({ at: `bare:${b}:${a}` }); }, report: (a) => { S.report = S.report === false && a !== undefined ? +a : false; },
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (!b) { if (S.menu && !e.target.closest(".menu")) { S.menu = false; draw(); } return; } const before = S.view; DO[b.dataset.do](b.dataset.a, b.dataset.b); draw(before === S.view); });
document.addEventListener("change", (e) => { if (e.target.id === "scene") { S.scene = e.target.value; fresh(); draw(false); } });
document.addEventListener("input", (e) => { if (e.target.id === "draft") { S.draft = e.target.value; draw(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && (S.settings || S.menu || S.report !== false || S.run !== null)) { Object.assign(S, { settings: false, menu: false, report: false, run: null }); draw(); } });
let width = 0; new ResizeObserver(() => { if (app.clientWidth !== width) { width = app.clientWidth; draw(); } }).observe(app);
function open() { const [p, view, scene, mode] = location.hash.slice(1).split("/"); if (OPCIONES[p]) S.p = p; if (["pruebas", "tdd"].includes(view)) S.view = view; if (ESCENAS[scene]) S.scene = scene; S.dark = mode ? mode === "oscuro" : matchMedia("(prefers-color-scheme: dark)").matches; fresh(); draw(false); }
addEventListener("hashchange", open); open();
