"use strict";
/* Moverse por el mockup y responder a los botones. */
const app = $("#app");
/** Lo que salió mal llega marcado; lo demás lo marca la persona. */
const preset = () => Object.fromEntries(Object.values(ENTREGAS).flatMap((e) => e.items.filter((i) => i.group === "bad").map((i) => [i.id, true])));
function meta() {
  $("#meta").innerHTML = `<label for="scene">Situación</label><select id="scene">${Object.entries(ESCENAS).map(([id, [n]]) => `<option value="${id}" ${S.scene === id ? "selected" : ""}>${n}</option>`).join("")}</select><p>${ESCENAS[S.scene][2]}</p><div class="set"><button data-do="dark" data-a="" aria-pressed="${!S.dark}">Claro</button><button data-do="dark" data-a="1" aria-pressed="${S.dark}">Oscuro</button></div>`;
}
let timer = 0;
function draw(keep = true) {
  const at = keep ? ["#main", "#side"].map((q) => [q, $(q)?.scrollTop ?? 0]) : [], f = document.activeElement, caret = f?.selectionStart;
  const focus = f?.id ? `#${f.id}` : f?.dataset?.do ? `[data-do="${f.dataset.do}"]${f.dataset.a !== undefined ? `[data-a="${CSS.escape(f.dataset.a)}"]` : ""}` : null;
  document.documentElement.className = S.dark ? "dark" : "light";
  meta();
  app.innerHTML = topbar() + (S.view === "entrega" ? Entrega() : Bitacora() + dock()) + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : "");
  at.forEach(([q, y]) => { const el = $(q); if (el) el.scrollTop = y; });
  if (focus) { const el = $(focus); el?.focus({ preventScroll: true }); if (el && "selectionStart" in el && el.id !== "scene") el.setSelectionRange(caret, caret); }
  try { history.replaceState(null, "", `#${S.scene}/${S.dark ? "oscuro" : "claro"}`); } catch { /* Dentro de AI Orchestra la dirección no se puede cambiar. */ }
}
const say = (text) => { S.toast = text; clearTimeout(timer); timer = setTimeout(() => { S.toast = ""; draw(); }, 2600); };
/** Copia de verdad si el navegador lo permite. Dentro de la Vitrina puede no permitirlo, y se dice. */
async function copyText() {
  const text = plainText(); let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } t.remove(); }
  if (ENTREGAS[S.n].answered) Object.assign(S, { copied: true, drawer: "prompt" });
  say(ok ? "Copiado. Pégalo en tu agente." : "Aquí no se pudo copiar. En la aplicación, quedaría copiado."); draw();
}
const DO = {
  dark: (a) => { S.dark = !!a; }, same: (a) => say(a), copy: () => { copyText(); }, raw: () => { S.raw = !S.raw; }, pick: () => { S.pick = !S.pick; }, close: () => { S.drawer = ""; },
  go: (a) => { Object.assign(S, { n: +a, pick: false, drawer: "", copied: false, used: false, extra: "" }); },
  view: (a) => { if (a === "entrega" && !ENTREGAS[S.n]) { if (S.view === "bitacora" && S.n === 16) say("La 16 todavía no tiene entrega. Esta es la 14."); S.n = 14; } S.view = a; S.drawer = ""; S.pick = false; },
  row: (a) => { Object.assign(S, { n: +a, raw: false, copied: false, extra: "" }); }, see: (a) => { S.drawer = S.drawer === a ? "" : a; S.pick = false; },
  mark: (a) => { S.marks[a] = !S.marks[a]; S.copied = false; delete S.confirmed[S.n]; }, confirm: () => { S.confirmed[S.n] = true; S.drawer = ""; }, use: () => { S.used = true; },
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (!b) { if (S.pick && !e.target.closest(".menu")) { S.pick = false; draw(); } return; } const before = S.view; DO[b.dataset.do](b.dataset.a); draw(before === S.view); });
document.addEventListener("change", (e) => { if (e.target.id === "scene") enter(e.target.value); });
document.addEventListener("input", (e) => { const t = e.target; if (t.id === "q") S.q = t.value; else if (t.id === "extra") { S.extra = t.value; S.copied = false; delete S.confirmed[S.n]; } else if (t.dataset.note) { S.notes[t.dataset.note] = t.value; S.copied = false; if (t.value.trim()) S.marks[t.dataset.note] = true; } else return; draw(); });
function enter(id) { S.scene = ESCENAS[id] ? id : "problemas"; Object.assign(S, { marks: preset(), notes: {}, extra: "", copied: false, used: false, confirmed: {}, drawer: "", pick: false, raw: false, q: "", toast: "" }, ESCENAS[S.scene][1]); draw(false); }
function open() { const [id, mode] = location.hash.slice(1).split("/"); S.dark = mode ? mode === "oscuro" : matchMedia("(prefers-color-scheme: dark)").matches; enter(id); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && (S.drawer || S.pick)) { S.drawer = ""; S.pick = false; draw(); } });
addEventListener("hashchange", open); open();
