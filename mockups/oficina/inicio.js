"use strict";
/* Los controles de afuera, para moverse por el mockup, y lo que escucha la página. */
const SITS = { biblioteca: "Biblioteca", word: "Escribir en Word", excel: "Hoja de Excel", power: "PowerPoint", plantilla: "Usar una plantilla", agente: "Cambios del agente", vacio: "La primera vez" };
function salta(prop, sit) {
  Object.assign(S, { prop, sit, toast: null, pedido: "" }); W = mundo(sit === "vacio"); limpia();
  if (sit === "biblioteca" && prop === "a") S.sel = "cot"; if (sit === "word") DO.abrir("gar"); if (sit === "excel") { DO.abrir("gas"); S.celda = "C9"; if (prop === "b") S.segunda = "inv"; } if (sit === "power") { DO.abrir("cat"); S.lamina = 1; } if (sit === "plantilla") DO.usar(); if (sit === "agente") DO.abrir("cot");
  pintaMeta(); draw();
}
function pintaMeta() { $("#meta").innerHTML = `<div class="set" role="group" aria-label="Propuesta">${["a", "b", "c"].map((k) => `<button data-meta="prop" data-a="${k}" aria-pressed="${S.prop === k}">${k.toUpperCase()}. ${PROP[k].n}</button>`).join("")}</div><select data-meta="sit" aria-label="Situación">${Object.entries(SITS).map(([k, t]) => `<option value="${k}" ${S.sit === k ? "selected" : ""}>${t}</option>`).join("")}</select><div class="set"><button data-meta="mode" data-a="light" aria-pressed="${S.mode === "light"}">Claro</button><button data-meta="mode" data-a="dark" aria-pressed="${S.mode === "dark"}">Oscuro</button></div>`; }
$("#meta").addEventListener("click", (e) => { const b = e.target.closest("button[data-meta]"); if (!b) return; if (b.dataset.meta === "prop") salta(b.dataset.a, S.sit); else { S.mode = b.dataset.a; pintaMeta(); draw(); } $(`[data-meta="${b.dataset.meta}"][data-a="${b.dataset.a}"]`)?.focus(); });
$("#meta").addEventListener("change", (e) => { salta(S.prop, e.target.value); $("#meta select").focus(); });
app.addEventListener("click", async (e) => {
  if (Date.now() - (S.arrastro ?? 0) < 80) return; const u = e.target.closest("[data-util]"); if (u) return UTIL[u.dataset.util](u.dataset.a);
  const nodo = S.prop === "a" && e.detail > 1 && e.target.closest("[data-nodo]"); if (nodo && !e.target.closest(".globo")) { DO.abrir(nodo.dataset.nodo); return draw(); }
  const td = e.target.closest("[data-calc] td"); if (td) { if (!td.isContentEditable) elige(td.dataset.ref); return; }
  const el = e.target.closest("[data-do]"); if (el) { if (await DO[el.dataset.do](el.dataset.a) !== false) draw(); return; }
  if (S.menu || (S.sel && e.target.closest("[data-lienzo]") && !e.target.closest(".acciones"))) { S.menu = null; if (e.target.closest("[data-lienzo]")) S.sel = null; draw(); }
});
// Las herramientas no le quitan la selección al texto.
app.addEventListener("mousedown", (e) => { if (e.target.closest("[data-util]")) e.preventDefault(); });
app.addEventListener("dblclick", (e) => { const td = e.target.closest("[data-calc] td"); if (td && !td.isContentEditable) escribe(td); });
app.addEventListener("input", (e) => {
  const t = e.target;
  if ("busca" in t.dataset) { S.busca = t.value; draw(); } else if ("pide" in t.dataset) { S.pedido = t.value; $(".pide pre").textContent = encargo(); } else if (t.dataset.campo) { (W.mano[filaVista()] ??= {})[t.dataset.campo] = t.textContent.trim(); }
  else if (t.dataset.lam) { const l = t.closest(".lamina"); doc(l.dataset.doc).laminas[l.dataset.n][t.dataset.lam] = t.textContent; }
  else if (t.closest("[data-doc]")) { const p = t.closest("[data-doc]").cloneNode(true), d = doc(t.closest("[data-doc]").dataset.doc); for (const c of $$("[data-k]", p)) c.replaceWith(`{{${c.dataset.k}}}`); d.html = p.innerHTML; Object.assign(d, { hizo: "Lo editaste", quien: "tu", hora: "ahora", dia: "Hoy" }); if (d.n.startsWith("Sin título") && $("h1", p)?.textContent.trim() && $("h1", p).textContent !== "Sin título") { d.n = $("h1", p).textContent.trim().slice(0, 60); $$(".topbar .nombre, .papel > header > b, .hoja-b > header > b").slice(0, 1).forEach((x) => (x.textContent = d.n)); } }
});
app.addEventListener("focusout", (e) => { if (e.target.dataset?.campo) setTimeout(() => { if (!document.activeElement?.dataset?.campo) luegoDibuja(); }); });
app.addEventListener("keydown", (e) => {
  const t = e.target;
  if ("formula" in t.dataset && e.key === "Enter") { pon(S.celda, t.value.trim()); const c = mueve(S.celda, 0, 1); draw(); $(".rejilla").focus({ preventScroll: true }); return elige(c); }
  if (t.classList.contains("rejilla") && $("[data-calc]", t)) { const f = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Tab: [1, 0] }[e.key]; if (f && !(e.key === "Tab" && e.shiftKey)) { e.preventDefault(); return elige(mueve(S.celda, ...f)); } if (e.key === "Delete" || e.key === "Backspace") { pon(S.celda, ""); draw(); return elige(S.celda); } if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); return escribe($(`[data-calc] [data-ref="${S.celda}"]`)); } if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return escribe($(`[data-calc] [data-ref="${S.celda}"]`), e.key); } }
});
addEventListener("keydown", (e) => {
  if (S.presenta) { if (e.key === "Escape") S.presenta = false; else if (["ArrowRight", " ", "Enter"].includes(e.key)) DO.sigue(); else if (e.key === "ArrowLeft") S.lamina = Math.max(0, S.lamina - 1); else return; e.preventDefault(); return draw(); }
  if (e.key !== "Escape" || e.target.closest?.("#meta")) return; if (S.pide) S.pide = null; else if (S.menu) S.menu = null; else if (S.busca) S.busca = ""; else if (S.abierta) DO.cerrar(); else S.sel = null; draw();
});
new ResizeObserver(() => { if (app.clientWidth !== S.ancho) { S.cam = null; draw(); } }).observe(app);
document.fonts.ready.then(() => { ajusta(); PROP[S.prop].luego?.(); });
// Con #b/agente/oscuro abre directo en una propuesta, una situación y un modo.
const [p0, s0, m0] = location.hash.slice(1).split("/"); if (m0 === "oscuro" || (!m0 && matchMedia("(prefers-color-scheme: dark)").matches)) S.mode = "dark";
salta(PROP[p0] ? p0 : "a", SITS[s0] ? s0 : "biblioteca");
