"use strict";
/* Las situaciones para recorrer, el dibujo y la barra de afuera. */
const PROPUESTAS = {
  a: ["A. Resumen", "Empiezas por el final: lo decidido a un lado y los archivos al otro. Una sola pantalla."],
  b: ["B. Mesa", "El proyecto se arma en el lienzo, como cuadros. Luego se revisa y se crea."],
  c: ["C. Texto", "El proyecto se describe en frases y cambias las palabras. Luego se lee y se crea."],
};
const SITUACIONES = {
  inicio: ["Desde el inicio", "Toca «Crear proyecto». También puedes escribir un nombre que no exista, como «huerto»."],
  columna: ["Desde la columna", "Con otros proyectos abiertos: «Abrir otro» también crea. El nuevo tiene su renglón desde el principio, y puedes ir y volver."],
  sencillo: ["Uno sencillo", "Una página con una combinación ya hecha: solo faltaba el nombre. Ya se puede crear."],
  partes: ["Con más partes", "Escritorio con base de datos, para Linux, Windows y Mac. Cambia lo que quieras: los archivos y el prompt cambian de verdad."],
  chocan: ["Dos que chocan", "WinUI 3 es para Windows, y también se pidió Linux y Mac. Prueba cada salida. Otro choque: Electron con Mac 12 como mínimo."],
  nose: ["Algo que no sé", "La pantalla, la base de datos y las versiones se dejan al agente. Pasan al prompt como «Lo que debes proponer»."],
  resumen: ["Antes de aceptar", "Cada archivo completo, y dónde queda. En la A es la misma pantalla."],
  creado: ["Ya creado", "Copia el prompt para tu agente. La aplicación no lo ejecuta."],
  ocupada: ["Carpeta ocupada", "La carpeta ya tiene 14 archivos. No se toca: se abre, o se usa otro nombre."],
};
const app = $("#app"), alturas = {};
function hecho(nombre, trata, combo) { const d = nuevo(); d.nombre = nombre; d.trata = trata; ponerCombo(d, combo); return d; }
const LIBRETA = ["Libreta de taller", "Anota las bicicletas que entran al taller, qué se les hace y cuándo se entregan. Funciona sin internet.", "tauri"];
function ir(sit) {
  document.activeElement?.closest("#app")?.contains(document.activeElement) && document.activeElement.blur();
  Object.assign(S, { sit, d: nuevo(), pantalla: "crear", columna: false, abridor: false, abierta: null, archivo: 1, q: "", toast: "", hecho: null, foco: null }); for (const k in alturas) delete alturas[k];
  if (sit === "inicio") S.pantalla = "inicio";
  if (sit === "columna") Object.assign(S, { pantalla: "columna", columna: true, abridor: true });
  if (sit === "sencillo") S.d = hecho("Huerto escolar", "Una página para que las familias vean qué se sembró y a quién le toca regar.", "sencilla");
  if (["partes", "chocan", "resumen", "creado"].includes(sit)) { S.d = hecho(...LIBRETA); ponerMinimo(S.d, "Mac", "12"); S.d.razon.datos = "Es un solo taller y una sola computadora."; }
  if (sit === "chocan") { poner(S.d, "pantalla", "WinUI 3"); for (const k of ["pruebas", "herramientas"]) DO.agente(k); if (S.prop === "b") S.abierta = "pantalla"; }
  if (sit === "nose") { S.d = nuevo(); S.d.nombre = "Ruta de la cooperativa"; S.d.trata = "Quien reparte ve sus entregas del día y las marca, aunque no haya señal."; ponerTipo(S.d, "telefono"); poner(S.d, "telefonos", "Android"); S.abierta = S.prop === "c" ? null : "pantalla"; }
  if (sit === "ocupada") { S.d = hecho("Faro de niebla", "Un juego corto sobre cuidar un faro.", "godot"); S.abierta = S.prop === "a" ? "carpeta" : null; }
  if (sit === "resumen" && S.prop !== "a") S.pantalla = "revisar";
  if (sit === "creado") { S.hecho = archivos(S.d); S.pantalla = "creado"; }
  VISTA.a.antes = undefined; pintar();
}
function pintar() {
  const el = document.activeElement?.closest("#app") ? document.activeElement : null, campo = el?.dataset.campo, valor = campo && el.value, sel = campo && [el.selectionStart, el.selectionEnd];
  const llave = campo ? `[data-campo="${campo}"]` : el?.dataset.do ? `[data-do="${el.dataset.do}"]${el.dataset.a === undefined ? "" : `[data-a="${CSS.escape(el.dataset.a)}"]`}${el.dataset.b === undefined ? "" : `[data-b="${CSS.escape(el.dataset.b)}"]`}` : null;
  for (const x of $$("[data-keep]", app)) alturas[x.dataset.keep] = x.scrollTop;
  document.documentElement.className = S.mode; $("#frame").classList.toggle("chico", S.chico);
  S.appAncho = app.clientWidth; S.ancho = S.appAncho - (S.columna ? (S.appAncho >= 1180 ? 240 : 64) : 0);
  const dentro = S.pantalla === "inicio" ? inicio() : S.pantalla === "columna" ? otroProyecto() : `<main class="stage prop-${S.prop} ${angosto() ? "narrow" : ""}">${VISTA[S.prop][S.pantalla]()}</main>`;
  app.innerHTML = columna() + dentro + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : "");
  for (const x of $$("[data-keep]", app)) x.scrollTop = alturas[x.dataset.keep] ?? 0;
  for (const x of $$("textarea.trata", app)) { x.style.height = "auto"; x.style.height = `${x.scrollHeight}px`; }
  if (S.foco) { $(S.foco, app)?.focus(); S.foco = null; } else if (llave) { const x = $(llave, app); if (x) { x.focus({ preventScroll: true }); if (campo) { if (x.value !== valor) x.value = valor; if (sel[0] !== null) x.setSelectionRange(...sel); } } }
  if (S.mostrar) { $(`[data-parte="${S.mostrar}"]`, app)?.scrollIntoView({ block: "center" }); S.mostrar = null; }
  if (S.bajar !== undefined && S.bajar !== null) { $(`#hoja-${S.bajar}`)?.scrollIntoView({ block: "start" }); S.bajar = null; }
  if (["crear"].includes(S.pantalla)) VISTA[S.prop].despues?.();
  S.recien = false; afuera();
}
const draw = pintar;
function afuera() {
  const b = (g, id, n, on) => `<button data-meta="${g}" data-a="${id}" aria-pressed="${on}">${n}</button>`;
  $("#meta").innerHTML = `<div class="row"><div class="set">${Object.entries(PROPUESTAS).map(([id, [n]]) => b("prop", id, n, S.prop === id)).join("")}</div><div class="set pasos"><button data-meta="paso" data-a="-1" aria-label="Situación anterior">${I("arrow-left")}</button><select data-meta-sit aria-label="Situación">${Object.entries(SITUACIONES).map(([id, [n]], i) => `<option value="${id}" ${S.sit === id ? "selected" : ""}>${i + 1}. ${n}</option>`).join("")}</select><button data-meta="paso" data-a="1" aria-label="Situación siguiente">${I("arrow-right")}</button></div><div class="set fin">${b("chico", "", "900 × 600", S.chico)}${b("modo", "", S.mode === "dark" ? "Oscuro" : "Claro", S.mode === "dark")}</div></div><p class="hint"><b>${PROPUESTAS[S.prop][1]}</b> ${SITUACIONES[S.sit][1]}</p>`;
}
document.addEventListener("click", (e) => {
  const m = e.target.closest("[data-meta]");
  if (m) { const { meta, a } = m.dataset, l = Object.keys(SITUACIONES); if (meta === "prop") { S.prop = a; ir(S.sit); } if (meta === "paso") ir(l.at((l.indexOf(S.sit) + +a + l.length) % l.length)); if (meta === "chico") { S.chico = !S.chico; pintar(); pintar(); } if (meta === "modo") { S.mode = S.mode === "dark" ? "light" : "dark"; pintar(); } return $(`#meta [data-meta="${meta}"][data-a="${a}"]`)?.focus(); }
  if (e.target.closest("#meta")) return;
  const el = e.target.closest("[data-do]");
  if (el) { const antes = S.abierta; DO[el.dataset.do](el.dataset.a, el.dataset.b); S.recien = S.abierta !== antes; return pintar(); }
  if (S.abridor && !e.target.closest(".opener")) { S.abridor = false; return pintar(); }
  if (S.prop === "c" && S.abierta && S.pantalla === "crear" && !e.target.closest(".globo")) { S.abierta = null; pintar(); }
});
document.addEventListener("change", (e) => { if ("metaSit" in e.target.dataset) { ir(e.target.value); $("[data-meta-sit]").focus(); } });
const alEscribir = (e) => { const c = e.target.dataset?.campo; if (c && !e.isComposing && escribir(c, e.target.value)) pintar(); };
document.addEventListener("input", alEscribir); document.addEventListener("compositionend", alEscribir);
document.addEventListener("keydown", (e) => {
  if (e.isComposing || e.target.closest?.("#meta")) return;
  const c = e.target.dataset?.campo ?? "";
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.('span[role="button"]')) { e.preventDefault(); return e.target.click(); }
  if (e.key === "Enter" && c.startsWith("otra:")) { e.preventDefault(); DO.otra(c.slice(5)); pintar(); }
  if (e.key === "Enter" && c === "q" && S.q.trim()) { e.preventDefault(); if ($(".ninguno")) DO.crearCon(); else DO.igual("Aquí se abriría el primero de la lista, como hoy."); pintar(); }
  if (e.key === "Escape" && (S.abridor || S.abierta)) { const k = S.abierta; S.abridor = false; S.abierta = null; if (k) S.foco = `[data-do="abrir"][data-a="${k}"]`; pintar(); }
});
let ultimo = 0; new ResizeObserver(() => { if (app.clientWidth !== ultimo) { ultimo = app.clientWidth; pintar(); } }).observe(app);
// Con #b/chocan/oscuro/900 abre directo en una propuesta, una situación, un modo y un tamaño.
const [pr, si, mo, ta] = location.hash.slice(1).split("/");
S.prop = PROPUESTAS[pr] ? pr : "a"; S.chico = ta === "900";
S.mode = mo === "oscuro" || (!mo && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
ir(SITUACIONES[si] ? si : "inicio"); document.fonts?.ready.then(pintar);
