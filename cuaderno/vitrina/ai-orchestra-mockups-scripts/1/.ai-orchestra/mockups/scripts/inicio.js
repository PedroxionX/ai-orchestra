"use strict";
/* La columna de proyectos, el dibujo y las situaciones. */
const PROPUESTAS = {
  a: ["A. Tablero", "Una sección más: todos los scripts a la izquierda y, a la derecha, el que elegiste."],
  b: ["B. Cajón", "Sale desde abajo en cualquier sección, con Ctrl J. Lo que corre se queda en su pestaña."],
};
const SITUACIONES = {
  lista: { nombre: "Lista", mira: "Todo responde: elige uno, córrelo, detenlo. El interruptor de los agentes empieza apagado." },
  primera: { nombre: "Primera vez", variantes: { nueva: "Nunca se ha corrido", cambio: "Cambió desde entonces" }, mira: { nueva: "Se ve la orden exacta, su carpeta y el contenido. Al correrlo te pide una contraseña.", cambio: "Alguien le agregó un renglón que borra respaldos viejos. Se vuelve a enseñar antes de correr." } },
  corre: { nombre: "Corriendo", variantes: { termina: "Uno que termina", abierto: "Uno que se queda abierto", clave: "Pide una contraseña", si: "Espera una respuesta" }, mira: { termina: "Dice cuánto lleva y se puede detener. Déjalo: termina en unos segundos.", abierto: "Un disco verde, no un giro: sigue hasta que lo detengas.", clave: "La pantalla lo dice. Escribe cualquier cosa y envía.", si: "No es seguro que esté esperando, y así lo dice. Escribe s y envía." } },
  termino: { nombre: "Terminó", variantes: { bien: "Bien", mal: "Falló" }, mira: { bien: "Lo que escribió se queda a la vista, sin guardarse.", mal: "El error a la vista y el texto listo para un agente, con la contraseña tapada." } },
  delicado: { nombre: "Delicado", mira: "Dice qué se pierde con tus palabras. Enter no lo corre: el foco empieza en «No correr»." },
  lejos: { nombre: "Sigue abierto", variantes: { seccion: "En otra sección", proyecto: "En otro proyecto", cerrar: "Al cerrar la ventana" }, mira: { seccion: { a: "Lo dicen la barra, en Scripts, y la columna.", b: "Lo dice la tira de abajo. Tócala para abrirlo." }, proyecto: { a: "Lo dice la columna, en su proyecto.", b: "La tira de abajo es la misma en todos los proyectos, y dice de cuál es." }, cerrar: "Se detiene lo que siga corriendo, y al volver a abrir nada corre solo." } },
  pruebas: { nombre: "Con Pruebas", mira: { a: "«Correr las pruebas» te lleva a Scripts. Al terminar, el reporte pasa a Pruebas.", b: "«Correr las pruebas» abre el cajón debajo, y arriba aparece la corrida nueva." } },
  vacio: { nombre: "Sin scripts", mira: "Un proyecto sin ninguno que se reconozca." },
  fuera: { nombre: "Fuera de la ventana", variantes: { nav: "Navegador", tel: "Teléfono" }, mira: { nav: "Se ven, pero no se corren, y lo dice.", tel: "Igual en las dos propuestas." } },
};
let avisoTimer;
const say = (t, ir = null) => { S.toast = t; S.toastIr = ir; clearTimeout(avisoTimer); avisoTimer = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, ir ? 8000 : 4200); };
const angosta = () => S.appWidth < 1180;
function columna() {
  const rail = angosta(), ini = (n) => { const w = n.split("-").filter((x) => !["de", "la"].includes(x)); return (w[0][0] + (w.length > 1 ? w.at(-1)[0] : w[0][1])).toUpperCase(); };
  return `<div id="nav" class="column ${rail ? "rail" : "wide"}"><div class="inner"><div role="tablist" aria-orientation="vertical" aria-label="Proyectos abiertos">${S.open.map((id) => { const s = signo(id), dice = s + signWords(id); return `<div class="entry ${S.now === id ? "on" : ""}" role="presentation" data-tab="${id}"><button role="tab" aria-selected="${S.now === id}" data-do="go" data-a="${id}" aria-label="${esc(P(id).name)}">${rail ? `<span class="letters">${ini(P(id).name)}</span>${s ? `<span class="warn">${insignia(id)}</span>` : ""}` : `<b>${esc(P(id).name)}</b><small>${dice || "Al día"}</small>`}</button></div>`; }).join("")}</div><button class="add" data-do="same" aria-label="Abrir otro proyecto">${I("plus")}${rail ? "" : "Abrir otro"}</button><span class="grow"></span><div class="foot"><button class="add" data-do="same" aria-label="Ajustes">${I("settings-2")}${rail ? "" : "Ajustes"}</button></div></div></div>`;
}
Object.assign(DO, {
  go(id) { S.now = id; S.menu = null; suelta(); S.sel = null; S.busca = ""; if (S.tab !== "todos" && proy(S.tab) !== id) S.cajon = false; },
  section(s) { at(S.now).section = s; S.menu = null; suelta(); if (s === "scripts") { const r = vivas(S.now)[0]; if (!S.sel && r) DO.elige(r.k); } },
  view(v) { at(S.now).view = v; }, menu(m) { S.menu = S.menu === m ? null : m; },
  sel(p) { const v = at(S.now); v.sel = v.sel === p ? null : p; }, proposal(i) { at(S.now).prop = +i; },
  decide(how) { const v = at(S.now); v.waiting.splice(Math.min(v.prop, v.waiting.length - 1), 1); v.prop = 0; say(how === "si" ? "Aceptada" : "Descartada"); },
  save() { const v = at(S.now); v.saved = v.draft; S.focus = "[data-draft]"; },
  same() { S.menu = null; say("Igual que hoy. En este mockup no hace nada."); },
});

/* ===== El teléfono: igual en las dos ===== */
const telefono = () => `<div class="tel"><header><button class="icon-btn" data-do="same" aria-label="Atrás">${I("chevron-left")}</button><b>Scripts</b></header><div class="scroll grow">${avisoFuera()}${agrupa(lista()).map(([n, x]) => `<h2 class="shelf">${esc(n || "Sin grupo")}</h2>${x.map((g) => `<details class="telfila"><summary><span class="grow"><b>${esc(nom(g))}</b><small>${esc(g.que || g.coment || g.archivo)}</small></span>${g.delicado ? etiquetas({ ...g, visto: true, cambio: false }) : ""}${I("chevron-right")}</summary>${ordenDe(llave(g))}</details>`).join("")}`).join("")}</div><nav>${[["boxes", "Proyecto", true], ["book-open", "Cuaderno"], ["inbox", "Propuestas"]].map(([i, n, on]) => `<button data-do="same" ${on ? 'aria-current="page"' : ""}>${I(i)}${n}</button>`).join("")}</nav></div>`;

/* ===== Cada situación, lista para verse ===== */
const copiaDe = (x) => JSON.parse(JSON.stringify(x));
function salta(prop, sit, variante) {
  const s = SITUACIONES[sit], v = s.variantes ? (s.variantes[variante] ? variante : Object.keys(s.variantes)[0]) : null, b = prop === "b", k = (id) => `taller/${id}`;
  suelta(); Object.assign(S, { prop, sit, variante: v, open: [...VARIOS], now: "taller", per: {}, menu: null, toast: "", guiones: copiaDe(GUIONES), reportes: copiaDe(REPORTES), corridas: {}, agentes: {}, sel: null, cara: "ficha", cierra: false, cerrada: false, fuera: null, busca: "", cajon: b, tab: "todos" });
  const pon = (r) => { S.corridas[r.k] = r; S.sel = r.k; S.cara = "salida"; S.tab = r.k; return r; }, abierto = () => adelanta(nueva(k("abrir")), 184);
  at("taller").section = b ? "notebook" : "scripts"; de(k("respaldar")).cambio = true;
  if (sit === "lista") { S.sel = k("abrir"); }
  if (sit === "primera") { const id = v === "nueva" ? "preparar" : "respaldar"; if (v === "nueva") de(k(id)).visto = false; S.sel = S.revisa = k(id); }
  if (sit === "corre") {
    if (v === "termina") pon(adelanta(nueva(k("llenar")), 4)); if (v === "abierto") pon(abierto()); if (v === "clave") pon(adelanta(nueva(k("preparar")), 1));
    if (v === "si") { const r = pon(nueva(k("preparar"))); r.plan = r.plan.slice(1); r.lineas = ["[sudo] contraseña para ana: "]; r.falta = 1; adelanta(r, 40); r.t = 47; }
  }
  if (sit === "termino") pon(v === "bien" ? adelanta(nueva(k("llenar")), 30) : adelanta(nueva(k("llenar"), GUIONES.taller[2].planMal), 30));
  if (sit === "delicado") S.sel = S.delicado = k("llenar");
  if (sit === "lejos") { pon(abierto()); S.cajon = false; at("taller").section = "project"; if (v === "proyecto") { S.now = "mirador"; at("mirador").section = "architecture"; S.sel = null; } if (v === "cerrar") S.cierra = true; }
  if (sit === "pruebas") { at("taller").section = "tests"; S.cajon = false; }
  if (sit === "vacio") { S.now = "faro"; at("faro").section = b ? "project" : "scripts"; }
  if (sit === "fuera") { S.fuera = v; S.sel = k("abrir"); }
  S.focus = S.delicado ? '[data-do="cancela"]' : null; draw();
}

/* ===== Dibujar ===== */
const app = $("#app"), scrolls = {}, pegado = {};
function draw() {
  const had = document.activeElement?.closest("#app") ? document.activeElement : null, key = had?.dataset.foco ? `[data-foco="${had.dataset.foco}"]` : had?.dataset.do ? `[data-do="${had.dataset.do}"][data-a="${CSS.escape(had.dataset.a ?? "")}"], [data-do="${had.dataset.do}"]:not([data-a])` : null;
  for (const el of $$("[data-keep]", app)) { scrolls[el.dataset.keep] = el.scrollTop; pegado[el.dataset.keep] = el.scrollHeight - el.scrollTop - el.clientHeight < 30; }
  document.documentElement.className = S.mode; $("#frame").classList.toggle("chica", S.chica);
  S.appWidth = app.clientWidth; S.stageWidth = S.appWidth - (angosta() ? 64 : 240); app.dataset.prop = S.prop;
  const id = S.now, V = VIEW[S.prop], alto = V.alto?.() ?? "", bajo = app.clientHeight < 640;
  app.innerHTML = S.cerrada ? `<div class="closed"><p>La ventana se cerró y se detuvo lo que corría.</p><button class="btn" data-do="reabre">Volver a abrirla</button></div>` : S.fuera === "tel" ? `<div class="telmesa">${telefono()}</div>`
    : `${columna()}<main class="stage ${isNarrow() ? "narrow" : ""} ${alto} ${bajo ? "bajo" : ""}" id="stage" aria-label="${esc(P(id).name)}"><div class="under">${topbar(id, angosta() ? projectButton(id) : "")}${inside(id)}</div>${V.sobre(id)}</main>${S.cierra ? alCerrar() : ""}${S.toast ? `<div class="toast" role="status">${esc(S.toast)}${S.toastIr ? `<button data-do="${S.toastIr[0]}" data-a="${S.toastIr[1]}">Ver</button>` : ""}</div>` : ""}`;
  for (const el of $$("[data-keep]", app)) el.scrollTop = "fin" in el.dataset && (pegado[el.dataset.keep] ?? true) ? el.scrollHeight : (scrolls[el.dataset.keep] ?? 0);
  meta(); const to = [S.focus, key].filter(Boolean).map((s) => $(s, app)).find(Boolean); S.focus = null; to?.focus({ preventScroll: true });
}

/* ===== Lo de afuera ===== */
function meta() {
  const b = (group, id, name, on) => `<button data-meta="${group}" data-a="${id}" aria-pressed="${on}">${name}</button>`, s = SITUACIONES[S.sit]; let mira = s.mira;
  if (typeof mira !== "string") mira = mira[S.variante ?? S.prop]; if (typeof mira !== "string") mira = mira[S.prop];
  $("#meta").innerHTML = `<div class="row"><div class="set">${Object.entries(PROPUESTAS).map(([id, [n]]) => b("prop", id, n, S.prop === id)).join("")}</div><p class="de">${PROPUESTAS[S.prop][1]}</p><div class="set">${b("cerrar", "", "Cerrar la ventana", false)}${b("chica", "", "900 × 600", S.chica)}</div><div class="set">${b("mode", "light", "Claro", S.mode === "light")}${b("mode", "dark", "Oscuro", S.mode === "dark")}</div></div>
<div class="row"><div class="set ancho">${Object.entries(SITUACIONES).map(([id, x]) => b("sit", id, x.nombre, S.sit === id)).join("")}</div><select class="angosto" data-meta-sit aria-label="Situación">${Object.entries(SITUACIONES).map(([id, x]) => `<option value="${id}" ${S.sit === id ? "selected" : ""}>${x.nombre}</option>`).join("")}</select>${s.variantes ? `<div class="set ancho variantes">${Object.entries(s.variantes).map(([id, n]) => b("var", id, n, S.variante === id)).join("")}</div><select class="angosto" data-meta-var aria-label="Variante">${Object.entries(s.variantes).map(([id, n]) => `<option value="${id}" ${S.variante === id ? "selected" : ""}>${n}</option>`).join("")}</select>` : ""}<p>${mira}</p></div>`;
}
$("#meta").addEventListener("click", (e) => {
  const el = e.target.closest("[data-meta]"); if (!el) return; const { meta: group, a } = el.dataset;
  if (group === "prop") salta(a, S.sit, S.variante); if (group === "sit") salta(S.prop, a); if (group === "var") salta(S.prop, S.sit, a);
  if (group === "mode") { S.mode = a; draw(); } if (group === "chica") { S.chica = !S.chica; $("#frame").classList.toggle("chica", S.chica); draw(); } if (group === "cerrar") { suelta(); S.cierra = !S.cerrada; draw(); }
  $(`[data-meta="${group}"][data-a="${a}"]`)?.focus({ preventScroll: true });
});
$("#meta").addEventListener("change", (e) => { if ("metaSit" in e.target.dataset) salta(S.prop, e.target.value); if ("metaVar" in e.target.dataset) salta(S.prop, S.sit, e.target.value); });
document.addEventListener("click", (e) => {
  if (e.target.closest("#meta, summary, label")) return; const el = e.target.closest("[data-do]");
  if (el) { DO[el.dataset.do](el.dataset.a); return draw(); }
  if (S.menu && !e.target.closest(".menu")) { S.menu = null; draw(); }
});
document.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.dataset.envia) { DO.responde(e.target.dataset.envia); draw(); } });
document.addEventListener("input", (e) => {
  if ("valor" in e.target.dataset) S.valor = e.target.value;
  if ("draft" in e.target.dataset) { at(S.now).draft = e.target.value; $("[data-result]", app).innerHTML = resultOf(S.now); $("[data-status]", app).innerHTML = status(S.now); $("[data-save]", app).disabled = !isDirty(S.now); }
});
document.addEventListener("keydown", (e) => {
  const modal = $(".ask", app);
  if (e.key === "Tab" && modal) { const all = $$("button", modal), i = all.indexOf(document.activeElement); e.preventDefault(); all.at((i + (e.shiftKey ? -1 : 1)) % all.length).focus(); }
  if (e.key !== "Escape") return;
  if (S.cierra || S.edita || S.revisa || S.confirma || S.delicado || S.menu) { DO.cancela(); S.menu = null; draw(); } else if (S.cajon) { S.cajon = false; draw(); }
});
new ResizeObserver(() => { if (app.clientWidth !== S.appWidth) draw(); }).observe(app);
// Con #b/corre/oscuro/clave abre directo en una propuesta, una situación, un modo y una variante.
const [prop, sit, mode, vari] = location.hash.slice(1).split("/");
if (mode === "oscuro" || (!mode && matchMedia("(prefers-color-scheme: dark)").matches)) S.mode = "dark";
salta(PROPUESTAS[prop] ? prop : "a", SITUACIONES[sit] ? sit : "lista", vari);
