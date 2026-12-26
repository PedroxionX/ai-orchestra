"use strict";
/* Las situaciones para recorrer, el dibujo y la barra de afuera. */
const PROPUESTAS = {
  a: ["A. Resumen", "Todo a la mano en una ficha, y los archivos cambian al lado. Una sola pantalla."],
  b: ["B. Mesa", "Un lienzo libre: pon lo que sea donde sea, muévelo, únelo y ponle nombre. Luego se revisa y se crea."],
};
const SITUACIONES = {
  inicio: ["Desde el inicio", "Toca «Crear proyecto». También puedes escribir un nombre que no exista, como «huerto»."],
  columna: ["Desde la columna", "Con otros proyectos abiertos: «Abrir otro» también crea. El nuevo tiene su renglón desde el principio."],
  empezar: ["Con qué empiezas", "Una combinación ya hecha, o vacío. Ninguna te amarra: todo se cambia después."],
  sencillo: ["Uno sencillo", "Una página con una combinación ya hecha: solo faltaba el nombre. Ya se puede crear."],
  partes: ["Con más partes", "Escritorio con base de datos, para Linux, Windows y Mac. Escribe algo para agregarlo, o toca cualquier cosa para cambiarla."],
  libre: ["A tu manera", "Una aplicación, una página, un servidor y una impresora que no está en ninguna lista."],
  chocan: ["Dos que chocan", "WinUI 3 es para Windows, y también se pidió Linux y Mac. Una salida nueva: usarla solo en Windows y dejar otra para lo demás."],
  nose: ["Algo que no sé", "Solo se sabe que es para Android. Lo demás se deja al agente y pasa al prompt como «Lo que debes proponer»."],
  resumen: ["Antes de aceptar", "Cada archivo completo, con formato o tal cual, y dónde queda. En la A es la misma pantalla."],
  creado: ["Ya creado", "Copia el prompt para tu agente. La aplicación no lo ejecuta."],
  ocupada: ["Carpeta ocupada", "La carpeta ya tiene 14 archivos. No se toca: se abre, o se usa otro nombre."],
};
const app = $("#app"), alturas = {};
function hecho(nombre, trata, combo) { const d = nuevo(); d.nombre = nombre; d.trata = trata; ponerCombo(d, combo); return d; }
const LIBRETA = ["Libreta de taller", "Anota las bicicletas que entran al taller, qué se les hace y cuándo se entregan. Funciona sin internet.", "tauri"];
/** Un proyecto armado a mano: nada de esto sale de una combinación. */
function cooperativa() {
  const d = nuevo(); d.nombre = "Ruta de la cooperativa"; d.trata = "Quien reparte ve sus entregas y las marca, aunque no haya señal. En la oficina se arman las rutas y se imprimen las etiquetas."; d.tipo = "una aplicación de teléfono, una página y su servidor"; d.vacio = true;
  const p = (rol, v, x, y, mas = {}) => agregar(d, { rol, v, x, y, solo: false, ...mas });
  const app = p("pantalla", "Jetpack Compose", 0, 130, { alias: "App de reparto" }), pag = p("pantalla", "Svelte", 420, 100, { alias: "Página de la oficina" }), srv = p("servidor", "FastAPI", 200, 270), pg = p("datos", "PostgreSQL", 120, 410), sq = p("datos", "SQLite", -110, 270, { alias: "Copia sin señal", porque: "En la sierra no hay señal." }), imp = p("", [], 470, 260, { alias: "Impresora de etiquetas" });
  const k = p("lenguaje", ["Kotlin"], -250, 130), py = p("lenguaje", ["Python"], 400, 410), a = p("telefono", "Android", 0, 0, { desde: "10" }), c = p("navegador", "Chrome", 420, -20);
  for (const [x, y, t] of [[app, a], [pag, c], [app, srv, "pide las entregas a"], [pag, srv, "manda las rutas a"], [srv, pg], [app, sq], [pag, imp, "imprime en"], [app, k, ""], [srv, py]]) conectar(d, x.id, y.id, t);
  return d;
}
function ir(sit) {
  if (document.activeElement?.closest("#app")) document.activeElement.blur();
  Object.assign(S, { sit, d: nuevo(), hist: [], pantalla: "crear", columna: false, abridor: false, abierta: null, archivo: "DECISIONES.md", exacto: false, vistos: null, busca: "", punto: null, encajar: true, otraDe: null, q: "", toast: "", hecho: null, foco: null, tocado: false }); for (const k in alturas) delete alturas[k];
  if (sit === "inicio") S.pantalla = "inicio";
  if (sit === "columna") Object.assign(S, { pantalla: "columna", columna: true, abridor: true });
  if (sit === "sencillo") S.d = hecho("Huerto escolar", "Una página para que las familias vean qué se sembró y a quién le toca regar.", "sencilla");
  if (["partes", "chocan", "resumen", "creado"].includes(sit)) { S.d = hecho(...LIBRETA); S.d.nodos.find((n) => n.v[0] === "Mac").desde = "12"; uno(S.d, "datos").porque = "Es un solo taller y una sola computadora."; }
  if (sit === "libre") S.d = cooperativa();
  if (sit === "chocan") { poner(S.d, uno(S.d, "pantalla").id, "WinUI 3"); for (const r of ["pruebas", "herramientas"]) uno(S.d, r).v = []; if (S.prop === "b") S.abierta = uno(S.d, "pantalla").id; }
  if (sit === "nose") { const d = S.d; d.nombre = "Ruta de la cooperativa"; d.trata = "Quien reparte ve sus entregas del día y las marca, aunque no haya señal."; d.tipo = "telefono"; d.vacio = true; for (const [rol, v] of [["pantalla", []], ["datos", []], ["telefono", "Android"]]) agregar(d, { rol, v }); acomodar(d); S.abierta = uno(d, "pantalla").id; }
  if (sit === "ocupada") { S.d = hecho("Faro de niebla", "Un juego corto sobre cuidar un faro.", "godot"); S.abierta = S.prop === "b" ? "proyecto" : null; }
  if (S.prop === "b" && !S.abierta && ["sencillo"].includes(sit) && app.clientWidth > 1100) S.abierta = "proyecto";
  if (sit === "resumen" && S.prop === "b") S.pantalla = "revisar";
  if (sit === "creado") { S.hecho = archivos(S.d); S.pantalla = "creado"; }
  pintar();
}
function pintar() {
  const el = document.activeElement?.closest("#app") ? document.activeElement : null, campo = el?.dataset.campo, valor = campo && el.value, sel = campo && [el.selectionStart, el.selectionEnd];
  const llave = campo ? `[data-campo="${campo}"]` : el?.dataset.do ? `[data-do="${el.dataset.do}"]${el.dataset.a === undefined ? "" : `[data-a="${CSS.escape(el.dataset.a)}"]`}${el.dataset.b === undefined ? "" : `[data-b="${CSS.escape(el.dataset.b)}"]`}` : null;
  for (const x of $$("[data-keep]", app)) alturas[x.dataset.keep] = x.scrollTop;
  document.documentElement.className = S.mode; $("#frame").classList.toggle("chico", S.chico);
  afuera(); S.appAncho = app.clientWidth; S.ancho = S.appAncho - (S.columna ? (S.appAncho >= 1180 ? 240 : 64) : 0);
  const dentro = S.pantalla === "inicio" ? inicio() : S.pantalla === "columna" ? otroProyecto() : `<main class="stage prop-${S.prop} ${angosto() ? "narrow" : ""}">${VISTA[S.prop][S.pantalla]()}</main>`;
  app.innerHTML = columna() + dentro + (S.toast ? `<div class="toast" role="status">${S.toast}</div>` : "");
  for (const x of $$("[data-keep]", app)) x.scrollTop = alturas[x.dataset.keep] ?? 0;
  for (const x of $$("textarea.trata", app)) { x.style.height = "auto"; x.style.height = `${x.scrollHeight}px`; }
  if (S.foco) { $(S.foco, app)?.focus(); S.foco = null; } else if (llave) { const x = $(llave, app); if (x) { x.focus({ preventScroll: true }); if (campo) { if (x.value !== valor) x.value = valor; if (sel[0] !== null) x.setSelectionRange(...sel); } } }
  if (S.mostrar) { const x = $(`.ficha-p [data-parte="${S.mostrar}"]`, app), v = x?.closest(".scroll"); if (x) { const r = x.getBoundingClientRect(), q = v.getBoundingClientRect(); if (r.top < q.top + 60 || r.bottom > q.bottom) v.scrollTop += r.top - q.top - 74; } S.mostrar = null; }
  if (S.alRenglon) { S.alRenglon = false; const m = $(".leido .marcada"), v = m?.closest(".leido"); if (m) v.scrollTop += m.getBoundingClientRect().top - v.getBoundingClientRect().top - v.clientHeight / 3; }
  if (["crear"].includes(S.pantalla)) VISTA[S.prop].despues?.();
}
function afuera() {
  const b = (g, id, n, on) => `<button data-meta="${g}" data-a="${id}" aria-pressed="${on}">${n}</button>`;
  $("#meta").innerHTML = `<div class="row"><div class="set">${Object.entries(PROPUESTAS).map(([id, [n]]) => b("prop", id, n, S.prop === id)).join("")}</div><div class="set pasos"><button data-meta="paso" data-a="-1" aria-label="Situación anterior">${I("arrow-left")}</button><select data-meta-sit aria-label="Situación">${Object.entries(SITUACIONES).map(([id, [n]], i) => `<option value="${id}" ${S.sit === id ? "selected" : ""}>${i + 1}. ${n}</option>`).join("")}</select><button data-meta="paso" data-a="1" aria-label="Situación siguiente">${I("arrow-right")}</button></div><div class="set fin">${b("chico", "", "900 × 600", S.chico)}${b("modo", "", S.mode === "dark" ? "Oscuro" : "Claro", S.mode === "dark")}</div></div><p class="hint"><b>${PROPUESTAS[S.prop][1]}</b> ${SITUACIONES[S.sit][1]}</p>`;
}
document.addEventListener("click", (e) => {
  const m = e.target.closest("[data-meta]");
  if (m) { const { meta, a } = m.dataset, l = Object.keys(SITUACIONES); if (meta === "prop") { S.prop = a; if (S.tocado) { S.abierta = null; S.punto = null; S.encajar = true; if (a === "a" && S.pantalla === "revisar") S.pantalla = "crear"; pintar(); } else ir(S.sit); } if (meta === "paso") ir(l.at((l.indexOf(S.sit) + +a + l.length) % l.length)); if (meta === "chico") { S.chico = !S.chico; pintar(); S.encajar = true; pintar(); } if (meta === "modo") { S.mode = S.mode === "dark" ? "light" : "dark"; pintar(); } return $(`#meta [data-meta="${meta}"][data-a="${a}"]`)?.focus(); }
  if (e.target.closest("#meta")) return;
  const el = e.target.closest("[data-do]");
  if (el) { const que = el.dataset.do, antes = JSON.stringify(S.d); DO[que](el.dataset.a, el.dataset.b); if (que !== "deshacer") recuerda(antes); return pintar(); }
  if (S.abridor && !e.target.closest(".opener")) { S.abridor = false; return pintar(); }
});
document.addEventListener("change", (e) => { if ("metaSit" in e.target.dataset) { ir(e.target.value); $("[data-meta-sit]").focus(); } const q = e.target.dataset.elige; if (q && e.target.value) { const antes = JSON.stringify(S.d); elegir(q, e.target.value); recuerda(antes); pintar(); } });
const alEscribir = (e) => { const c = e.target.dataset?.campo; if (c && !e.isComposing && escribir(c, e.target.value)) pintar(); };
document.addEventListener("input", alEscribir); document.addEventListener("compositionend", alEscribir);
document.addEventListener("keydown", (e) => {
  if (e.isComposing || e.target.closest?.("#meta")) return;
  const c = e.target.dataset?.campo ?? "";
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && S.pantalla === "crear" && !e.target.matches?.("input, textarea")) { e.preventDefault(); DO.deshacer(); return pintar(); }
  if (e.key === "Enter" && c === "busca") { e.preventDefault(); return $(".hallados button")?.click(); }
  if (["ArrowDown", "ArrowUp"].includes(e.key) && e.target.closest?.(".busca-caja")) { const l = [$('[data-campo="busca"]'), ...$$(".hallados button")], x = l[l.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1)]; e.preventDefault(); return x?.focus(); }
  if (e.key === "Enter" && c.startsWith("otra:")) { e.preventDefault(); const antes = JSON.stringify(S.d); DO.otra(c.slice(5)); recuerda(antes); pintar(); }
  if (e.key === "Enter" && c === "q" && S.q.trim()) { e.preventDefault(); if ($(".ninguno")) DO.crearCon(); else DO.igual("Aquí se abriría el primero de la lista, como hoy."); pintar(); }
  if (e.key === "Escape" && (S.abridor || S.abierta || S.punto || S.busca)) { const k = S.abierta; S.abridor = false; S.abierta = null; S.punto = null; S.busca = ""; if (k) S.foco = `[data-do="abrir"][data-a="${k}"]`; pintar(); }
});
let ultimo = 0; new ResizeObserver(() => { if (app.clientWidth !== ultimo) { ultimo = app.clientWidth; pintar(); } }).observe(app);
// Con #b/chocan/oscuro/900 abre directo en una propuesta, una situación, un modo y un tamaño.
const [pr, si, mo, ta] = location.hash.slice(1).split("/");
S.prop = PROPUESTAS[pr] ? pr : "a"; S.chico = ta === "900";
S.mode = mo === "oscuro" || (!mo && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
ir(SITUACIONES[si] ? si : "inicio"); document.fonts?.ready.then(pintar);
