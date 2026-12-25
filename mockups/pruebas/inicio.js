"use strict";
/* Moverse por el mockup y responder a los botones. */
const VIEWS = { corridas: Corridas, codigo: Codigo, tdd: Tdd }, app = $("#app");
/** Con una sola corrida por carpeta todavía no hay historia: conviene empezar por Código. */
const firstView = () => { const p = project(), n = {}; for (const r of p.runs) n[r.folder] = (n[r.folder] ?? 0) + 1; return Object.values(n).some((x) => x > 1) ? "corridas" : "codigo"; };
function fresh() { const p = project(); Object.assign(S, { test: failing()[0]?.id ?? null, source: null, change: null, run: p.many ? p.runs.at(-1).id : null, at: null, writing: false, only: false, open: new Set(), menu: false, exact: false, draft: "" }); }
function meta() {
  $("#meta").innerHTML = `<p>Situación</p><select id="scene" aria-label="Situación">${Object.entries(ESCENAS).map(([id, [n]]) => `<option value="${id}" ${S.scene === id ? "selected" : ""}>${n}</option>`).join("")}</select><p>${{ corridas: "Corridas: qué falla y desde cuándo.", codigo: "Código: qué parte está cuidada y cuál no.", tdd: S.at || S.writing ? "TDD: un cambio, paso por paso." : "TDD: todos los cambios y qué sigue en cada uno." }[S.view]} Las vistas se cambian abajo.</p><div class="set"><button data-do="dark" data-a="" aria-pressed="${!S.dark}">Claro</button><button data-do="dark" data-a="1" aria-pressed="${S.dark}">Oscuro</button></div>`;
}
let timer = 0;
function draw(keep = true) {
  const at = keep ? ["#main", "#side .scroll", ".queue .scroll", ".station.now .scroll"].map((q) => [q, $(q)?.scrollTop ?? 0]) : [], f = document.activeElement, focus = f?.id ? `#${f.id}` : f?.dataset?.do ? `[data-do="${f.dataset.do}"]${f.dataset.a !== undefined ? `[data-a="${CSS.escape(f.dataset.a)}"]` : ""}` : null, caret = f?.selectionStart;
  document.documentElement.className = S.dark ? "dark" : "light";
  meta();
  app.innerHTML = topbar() + (S.off ? `<div class="blank">${I("flask-conical")}<h1 class="title">La sección Pruebas está apagada</h1><p>Se prende otra vez en el menú del proyecto, en Ajustes.</p></div>` : VIEWS[S.view].draw() + dock()) + (S.settings ? settings() : "") + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : "");
  at.forEach(([q, y]) => { const el = $(q); if (el) el.scrollTop = y; });
  if (focus) { const el = $(focus); el?.focus({ preventScroll: true }); if (el?.id === "draft") el.setSelectionRange(caret, caret); }
  try { history.replaceState(null, "", `#${S.view}/${S.scene}/${S.dark ? "oscuro" : "claro"}`); } catch { /* Dentro de AI Orchestra la dirección no se puede cambiar. */ }
}
const say = (text) => { S.toast = text; clearTimeout(timer); timer = setTimeout(() => { S.toast = ""; draw(); }, 2600); };
const go = (o) => Object.assign(S, { run: null, at: null, source: null, writing: false }, o);
const DO = {
  dark: (a) => { S.dark = !!a; }, menu: () => { S.menu = !S.menu; }, settings: () => { S.settings = !S.settings; S.menu = false; }, off: () => { S.off = !S.off; }, same: (a) => say(a),
  // Entre Corridas y Código se conserva lo elegido. TDD vuelve a su lista.
  home: () => { S.view = firstView(); }, view: (a) => { if (a === "tdd" || S.view === "tdd") Object.assign(S, { at: null, writing: false }); S.view = a; },
  test: (a) => go({ test: a }), source: (a) => go({ source: a, test: null }), file: (a) => { S.open.has(a) ? S.open.delete(a) : S.open.add(a); }, only: (a) => { S.only = !!a; },
  run: (a) => { if (S.view === "tdd") S.view = "corridas"; S.run = S.run === +a ? null : +a; S.at = null; S.source = null; }, rerun: () => { if (S.view === "tdd") S.view = "corridas"; go({ at: "rerun" }); }, goTest: (a) => { S.view = "corridas"; go({ test: a }); },
  change: (a) => { S.view = "tdd"; go({ change: a, at: "one" }); }, bench: (a) => { const t = project().tests.find((x) => x.id === a), c = changes().find((x) => x.test === t.name); S.view = "tdd"; go(c ? { change: c.id, at: "one" } : { at: a }); }, all: () => go({}),
  write: () => { S.view = "tdd"; go({ writing: true }); setTimeout(() => $("#draft")?.focus()); }, kind: (a) => { S.kind = a; },
  add: () => { const c = { id: `n${S.added.length}`, kind: S.kind, text: S.draft.trim(), folder: project().none ? "scripts" : T, code: "", scene: S.scene }; S.added.push(c); go({ change: c.id, at: "one" }); S.draft = ""; say("Agregado y copiado. Pégalo en tu agente."); },
  piece: (a) => { S.pieces = S.pieces.includes(a) ? S.pieces.filter((x) => x !== a) : Object.keys(PIEZAS).filter((x) => x === a || S.pieces.includes(x)); }, exact: (a) => { S.exact = !!a; },
  copy: () => say("Copiado. Pégalo en tu agente."), tidy: (a) => { S.tidy[a] = 1; say("Terminado."); },
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (!b) { if (S.menu && !e.target.closest(".menu")) { S.menu = false; draw(); } return; } const before = S.view; DO[b.dataset.do](b.dataset.a); draw(before === S.view); });
document.addEventListener("change", (e) => { if (e.target.id === "scene") { S.scene = e.target.value; fresh(); if (S.view !== "tdd") S.view = firstView(); draw(false); } });
document.addEventListener("input", (e) => { if (e.target.id === "draft") { S.draft = e.target.value; draw(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (S.settings || S.menu) Object.assign(S, { settings: false, menu: false }); else if (S.run !== null) S.run = null; else if (S.view === "tdd") go({}); else return; draw(); } });
let width = 0; new ResizeObserver(() => { if (app.clientWidth !== width) { width = app.clientWidth; draw(); } }).observe(app);
function open() { const [view, scene, mode] = location.hash.slice(1).split("/"); if (ESCENAS[scene]) S.scene = scene; S.dark = mode ? mode === "oscuro" : matchMedia("(prefers-color-scheme: dark)").matches; fresh(); S.view = VIEWS[view] ? view : firstView(); draw(false); }
addEventListener("hashchange", open); open();
