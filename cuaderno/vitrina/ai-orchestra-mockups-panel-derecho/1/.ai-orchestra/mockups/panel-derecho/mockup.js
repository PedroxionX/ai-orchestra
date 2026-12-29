"use strict";
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const [lienzo, atras, lineas, frente, detalles, agente, barras, boton] = ["lienzo", "atras", "lineas", "frente", "detalles", "agente", "barras", "boton-panel"].map((id) => document.getElementById(id));
const S = { panel: true, agente: false, conexiones: true, mano: false, elegido: "", vista: { x: 104, y: 96, z: 0.8 } };
const AYUDA = "Mockup. El botón nuevo está en la barra izquierda, debajo de «Conexiones»: oculta y muestra el panel derecho.";
const avisar = (texto) => { $("#aviso").textContent = texto; };
const herramienta = (nombre) => $(`[role=toolbar] [aria-label^="${nombre}"]`);

atras.innerHTML = DATOS.atras;
frente.innerHTML = DATOS.frente;
const cajas = [...atras.children, ...$$("[data-tile]", frente)].map((e) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), w: parseFloat(e.style.width), h: parseFloat(e.style.height) }));
const todo = { w: Math.max(...cajas.map((c) => c.x + c.w)), h: Math.max(...cajas.map((c) => c.y + c.h)) };

/* ===== Lo que cambia con el panel ===== */
const anchoPanel = () => (lienzo.clientWidth < 1180 ? 304 : 360);
/** Lo que el panel le quita al lienzo. Oculto, nada. */
const ocupado = () => (S.panel ? anchoPanel() + 16 : 0);
function acomodar() {
  $("#project").style.setProperty("--vw", `${lienzo.clientWidth / 100}px`);
  detalles.style.width = `${anchoPanel()}px`;
  detalles.inert = !S.panel;
  boton.setAttribute("aria-pressed", S.panel);
  barras.style.right = `${ocupado() + 16}px`;
  agente.style.right = `${ocupado() + 16}px`;
  agente.hidden = !S.agente;
}
boton.addEventListener("click", () => { S.panel = !S.panel; acomodar(); });

/* ===== El lienzo de siempre ===== */
function mover() {
  const { x, y, z } = S.vista;
  for (const capa of [atras, lineas, frente]) capa.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
  frente.classList.toggle("small", z < 0.6);
  lienzo.style.background = `var(--canvas) radial-gradient(var(--dot) 1px, transparent 1.4px) ${x}px ${y}px / ${22 * z}px ${22 * z}px`;
}
function dibujar() {
  const { panel, agente: texto, lineas: rutas } = DATOS.cuadros[S.elegido];
  detalles.innerHTML = panel;
  agente.innerHTML = texto ?? "";
  for (const e of $$("[data-tile]", frente)) e.firstElementChild.classList.toggle("selected", e.dataset.tile === S.elegido);
  lineas.innerHTML = !S.conexiones ? "" : rutas.map(({ p, dash, strong }) => {
    const color = `var(--${dash ? "error" : strong ? "brand" : "line-2"})`, a = Math.atan2(p[7] - p[5], p[6] - p[4]);
    const punta = [0.42, -0.42].map((g) => `L${p[6] - 9 * Math.cos(a + g)} ${p[7] - 9 * Math.sin(a + g)}`).join("");
    return `<path d="M${p[0]} ${p[1]}C${p.slice(2).join(" ")}" fill="none" style="stroke:${color}" stroke-width="${strong ? 2.25 : 1.75}" ${dash ? 'stroke-dasharray="5 5"' : ""}/><path d="M${p[6]} ${p[7]}${punta}Z" style="fill:${color}"/>`;
  }).join("");
}
function acercar(factor, px = 88 + (lienzo.clientWidth - 112 - ocupado()) / 2, py = lienzo.clientHeight / 2) {
  const v = S.vista, z = Math.min(2, Math.max(0.2, v.z * factor));
  S.vista = { z, x: px - ((px - v.x) * z) / v.z, y: py - ((py - v.y) * z) / v.z };
  mover();
}
/** «Ver todo» aprovecha el espacio que deja el panel. */
function verTodo() {
  const w = lienzo.clientWidth - 112 - ocupado(), h = lienzo.clientHeight - 84 - barras.offsetHeight - 40, z = Math.min(1, w / todo.w, h / todo.h);
  S.vista = { z, x: 88 + (w - todo.w * z) / 2, y: 84 + (h - todo.h * z) / 2 };
  mover();
}

let toque = null;
lienzo.addEventListener("pointerdown", (e) => {
  if (e.button > 1 || e.target.closest("button")) return;
  toque = { x: e.clientX, y: e.clientY, vista: S.vista, cuadro: e.target.closest("[data-tile]")?.dataset.tile ?? "", movio: false };
  lienzo.setPointerCapture(e.pointerId);
});
lienzo.addEventListener("pointermove", (e) => {
  if (!toque) return;
  const dx = e.clientX - toque.x, dy = e.clientY - toque.y;
  if (!toque.movio && Math.hypot(dx, dy) < 5) return;
  toque.movio = true;
  lienzo.classList.add("panning");
  S.vista = { ...toque.vista, x: toque.vista.x + dx, y: toque.vista.y + dy };
  mover();
});
const soltar = (e) => {
  if (toque && !toque.movio && e.type === "pointerup") { S.elegido = toque.cuadro; dibujar(); }
  toque = null;
  lienzo.classList.remove("panning");
};
lienzo.addEventListener("pointerup", soltar);
lienzo.addEventListener("pointercancel", soltar);
lienzo.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = lienzo.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) return acercar(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.006), e.clientX - r.x, e.clientY - r.y);
  S.vista = { ...S.vista, x: S.vista.x - e.deltaX, y: S.vista.y - e.deltaY };
  mover();
}, { passive: false });

/* ===== Los botones que ya existen ===== */
const prender = (nombre, clave, luego) => herramienta(nombre).addEventListener("click", (e) => { S[clave] = !S[clave]; e.currentTarget.setAttribute("aria-pressed", S[clave]); luego(); });
prender("Conexiones", "conexiones", dibujar);
prender("Ver como agente", "agente", acomodar);
herramienta("Ver todo").addEventListener("click", verTodo);
$("[aria-label=Acercar]").addEventListener("click", () => acercar(1.25));
$("[aria-label=Alejar]").addEventListener("click", () => acercar(0.8));
agente.addEventListener("click", (e) => { if (e.target.closest("[aria-label^=Cerrar]")) herramienta("Ver como agente").click(); });

const FUNCIONAN = "#boton-panel, #lienzo, [data-modo], [aria-label=Conexiones], [aria-label='Ver como agente'], [aria-label='Ver todo'], [aria-label=Acercar], [aria-label=Alejar], [aria-label^=Seleccionar], #agente [aria-label^=Cerrar]";
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) avisar(b.matches(FUNCIONAN) || b.getAttribute("aria-current") ? AYUDA : "Ese botón no cambia y no funciona en este mockup.");
});
for (const b of $$("[data-modo]")) b.addEventListener("click", () => {
  document.documentElement.className = `${b.dataset.modo} lagoon`;
  for (const o of $$("[data-modo]")) o.setAttribute("aria-pressed", o === b);
});

avisar(AYUDA);
dibujar();
acomodar();
mover();
new ResizeObserver(acomodar).observe(lienzo);
