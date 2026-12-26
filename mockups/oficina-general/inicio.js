"use strict";
/* Los controles de afuera, para moverse por el mockup, y lo que escucha la página. */
const SITS = {
  mesa: ["Tu mesa", () => { S.sels = ["cli"]; }],
  mover: ["Mira: una carpeta dentro de otra", () => demuestra("feria", "c:Taller")],
  juntar: ["Mira: juntar dos documentos", () => demuestra("gas", "d:inv")],
  dentro: ["Dentro de una carpeta", () => { DO.entrar("robles"); }],
  parecidos: ["Documentos parecidos sin agrupar", () => { DO.entrar("antes"); }],
  monton: ["Un montón abierto", () => { S.sels = ["m-con"]; DO.monton("m-con"); }],
  varios: ["Elegir varios", () => { S.varios = true; S.sels = ["gas", "inv", "m-rec"]; }],
  historial: ["Con el historial abierto", () => { S.hist = true; }],
  word: ["Escribir, con el estante abajo", () => { DO.abrir("gar"); S.repisa = "Clientes"; }],
  dos: ["Dos documentos a la vez", () => { DO.abrir("gas"); S.celda = "C9"; S.segunda = "inv"; }],
  power: ["PowerPoint", () => { DO.abrir("cat"); S.lamina = 1; }],
  agente: ["Cambios del agente", () => DO.abrir("cot")],
  plantilla: ["Usar una plantilla", () => DO.usar()],
  vacio: ["La primera vez", () => {}],
};
function salta(sit) { cancela(); S.demo = null; S.hist = false; S.estante = undefined; S.movido = null; S.sit = sit; W = mundo(sit === "vacio"); limpia(); app.querySelectorAll(".mano").forEach((e) => e.remove()); const f = SITS[sit][1], demo = sit === "mover" || sit === "juntar"; if (!demo) f(); pintaMeta(); draw(); if (demo) f(); }
function pintaMeta() { $("#meta").innerHTML = `<select data-meta="sit" aria-label="Situación">${Object.entries(SITS).map(([k, [t]]) => `<option value="${k}" ${S.sit === k ? "selected" : ""}>${t}</option>`).join("")}</select><button data-meta="otra">Empezar de nuevo</button><div class="set"><button data-meta="mode" data-a="light" aria-pressed="${S.mode === "light"}">Claro</button><button data-meta="mode" data-a="dark" aria-pressed="${S.mode === "dark"}">Oscuro</button></div>`; }
$("#meta").addEventListener("click", (e) => { const b = e.target.closest("button[data-meta]"); if (!b) return; if (b.dataset.meta === "otra") salta(S.sit); else { S.mode = b.dataset.a; pintaMeta(); draw(); } $(`[data-meta="${b.dataset.meta}"]${b.dataset.a ? `[data-a="${b.dataset.a}"]` : ""}`)?.focus(); });
$("#meta").addEventListener("change", (e) => { salta(e.target.value); $("#meta select").focus(); });
const listo = () => { if (!S.nombra) return false; const x = cosa(S.nombra), antes = S.antesNombre; x.n = x.n.trim() || antes; S.nombra = null; if (x.n !== antes) apunta(x.id, `Antes se llamaba ${antes}`); if (S.toast?.t.includes("Ponle nombre")) S.toast.t = `Carpeta ${x.n} creada.`; return true; };
app.addEventListener("click", async (e) => {
  if (Date.now() - (S.arrastro ?? 0) < 80 || V) return; const t = e.target; if ("nombra" in t.dataset) return;
  const u = t.closest("[data-util]"); if (u) return UTIL[u.dataset.util](u.dataset.a);
  const it = t.closest(".mundo [data-item]"), aparte = t.closest(".globo, .marca, .icon-btn, .sugiere"); S.junta = e.shiftKey || e.ctrlKey || e.metaKey;
  if (it && !aparte && !S.varios && !S.junta && (e.detail > 1 || (e.detail === 0 && S.sels[0] === it.dataset.item))) { DO.abrir(it.dataset.item); return draw(); }
  const td = t.closest("[data-calc] td"); if (td) { if (!td.isContentEditable) elige(td.dataset.ref); return; }
  const el = t.closest("[data-do]"); if (el) { if (el.dataset.do !== "nombra") listo(); if ((await DO[el.dataset.do](el.dataset.a)) !== false) draw(); return; }
  if (it) { DO.sel(it.dataset.item); return draw(); } const fuera = t.closest("[data-lienzo]") && !t.closest(".acciones");
  if (S.menu || S.busca || (fuera && (S.sels.length || S.monton))) { S.menu = null; if (!t.closest(".caja-g")) S.busca = ""; if (fuera) { S.monton = null; if (!S.varios) S.sels = []; } draw(); }
});
// Las herramientas no le quitan la selección al texto.
app.addEventListener("mousedown", (e) => { if (e.target.closest("[data-util]")) e.preventDefault(); });
app.addEventListener("dblclick", (e) => { const td = e.target.closest("[data-calc] td"); if (td && !td.isContentEditable) escribe(td); });
app.addEventListener("input", (e) => {
  const t = e.target;
  if ("nombra" in t.dataset) cosa(S.nombra).n = t.value; else if ("busca" in t.dataset) { S.busca = t.value; S.monton = S.menu = null; draw(); } else if ("pide" in t.dataset) { S.pedido = t.value; $(".pide pre").textContent = encargo(); } else if (t.dataset.campo) { (W.mano[filaVista()] ??= {})[t.dataset.campo] = t.textContent.trim(); }
  else if (t.dataset.lam) { const l = t.closest(".lamina"); doc(l.dataset.doc).laminas[l.dataset.n][t.dataset.lam] = t.textContent; apunta(l.dataset.doc, `Cambiaste la diapositiva ${+l.dataset.n + 1}`); }
  else if (t.closest("[data-doc]")) { const p = t.closest("[data-doc]").cloneNode(true), d = doc(t.closest("[data-doc]").dataset.doc); for (const c of $$("[data-k]", p)) c.replaceWith(`{{${c.dataset.k}}}`); d.html = p.innerHTML; const h = $("h1", p)?.textContent.trim(); if (d.n.startsWith("Sin título") && h && h !== "Sin título") { d.n = unico(h.slice(0, 60)); $(".nombre-d").textContent = d.n; } apunta(d.id, "Lo editaste"); }
});
app.addEventListener("focusout", (e) => { if ("nombra" in (e.target.dataset ?? {}) && !S.enfoca) setTimeout(() => { if (!document.activeElement?.matches?.("[data-nombra]") && listo()) luegoDibuja(); }); if (e.target.dataset?.campo) setTimeout(() => { if (!document.activeElement?.dataset?.campo) luegoDibuja(); }); });
app.addEventListener("keydown", (e) => {
  const t = e.target;
  if ("nombra" in t.dataset) { e.stopPropagation(); if (e.key === "Escape") cosa(S.nombra).n = S.antesNombre; if (e.key === "Enter" || e.key === "Escape") { listo(); draw(); } return; }
  if ("busca" in t.dataset && e.key === "Enter") { const b = $(".opciones button"); if (b) b.click(); return; } if ("busca" in t.dataset && e.key === "ArrowDown") { e.preventDefault(); return $(".opciones button")?.focus(); }
  if (t.closest(".opciones") && ["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); const l = $$(".opciones button"), i = l.indexOf(t) + (e.key === "ArrowDown" ? 1 : -1); return (i < 0 ? $("[data-busca]") : l[Math.min(i, l.length - 1)]).focus(); }
  if (e.key === " " && t.closest("[data-item]") && !S.presenta) { const id = t.closest("[data-item]").dataset.item, d = { d: id, m: del(id)[0]?.id }[que(id)]; if (d) { e.preventDefault(); e.stopPropagation(); DO.mira(d); return draw(); } }
  if ("formula" in t.dataset && e.key === "Enter") { pon(S.celda, t.value.trim()); const c = mueve(S.celda, 0, 1); draw(); $(".rejilla").focus({ preventScroll: true }); return elige(c); }
  if (t.classList.contains("rejilla") && $("[data-calc]", t)) { const f = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Tab: [1, 0] }[e.key]; if (f && !(e.key === "Tab" && e.shiftKey)) { e.preventDefault(); return elige(mueve(S.celda, ...f)); } if (e.key === "Delete" || e.key === "Backspace") { pon(S.celda, ""); draw(); return elige(S.celda); } if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); return escribe($(`[data-calc] [data-ref="${S.celda}"]`)); } if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return escribe($(`[data-calc] [data-ref="${S.celda}"]`), e.key); } }
});
addEventListener("keydown", (e) => {
  if (S.presenta) { if (e.key === "Escape") S.presenta = false; else if (["ArrowRight", " ", "Enter"].includes(e.key)) DO.sigue(); else if (e.key === "ArrowLeft") S.lamina = Math.max(0, S.lamina - 1); else return; e.preventDefault(); return draw(); }
  if (S.mira && ["ArrowRight", "ArrowLeft", " "].includes(e.key)) { e.preventDefault(); if (e.key === " ") S.mira = null; else DO.pasa(e.key === "ArrowRight" ? 1 : -1); return draw(); }
  const escribiendo = e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName); if ((e.ctrlKey || e.metaKey) && e.key === "z" && !escribiendo && S.previa) { e.preventDefault(); DO.deshace(); return draw(); }
  if (e.key !== "Escape" || e.target.closest?.("#meta")) return; if (V) return cancela();
  if (S.mira) S.mira = null; else if (S.mueve) S.mueve = null; else if (S.pide) S.pide = null; else if (S.menu) S.menu = null; else if (S.busca) S.busca = ""; else if (S.monton) S.monton = null; else if (S.varios) DO.varios(); else if (S.segunda) S.segunda = null; else if (S.abierta) DO.cerrar(); else if (S.sels.length) S.sels = []; else if (S.en) DO.entrar(carp(S.en).en); draw();
});
new ResizeObserver(() => { if (app.clientWidth !== S.ancho) { S.cam = null; cancela(); draw(); } }).observe(app);
document.fonts.ready.then(() => { ajusta(); VISTA.luego(); });
// Con #monton/oscuro abre directo en una situación y un modo.
const [s0, m0] = location.hash.slice(1).split("/"); if (m0 === "oscuro" || (!m0 && matchMedia("(prefers-color-scheme: dark)").matches)) S.mode = "dark";
salta(SITS[s0] ? s0 : "mesa");
