"use strict";
/* La columna de proyectos, las situaciones, el dibujo y los eventos. */
const PROPUESTAS = { a: ["Columnas"], b: ["Mesa"], c: ["Lista"] };
const SITUACIONES = {
  tablero: ["El trabajo, con 30 tarjetas", { a: "Arrastra una tarjeta, o elígela con Tab y usa Mayús y flechas. Clic la abre.", b: "Arrastra una tarjeta a la barra de abajo o a otra épica. Un área se mueve desde su título, y el fondo se arrastra.", c: "Con ↑ y ↓ eliges; con 0 a 4 la mandas a esa parte; con Mayús y ↑ ↓ cambia de lugar. El círculo la avanza un paso." }],
  vacio: ["Sin tarjetas", "Escribe la primera y presiona Enter. Con «falla: …» o «tarea: …» se crea de ese tipo."],
  backlog: ["El backlog", { a: "Arriba, lo que propone un agente. La flecha de cada renglón la pasa a «Por hacer».", b: "La pila sale desde su lugar en la barra. Arrastra una a la mesa, o usa su flecha.", c: "El backlog es otra parte de la misma lista. El círculo, la tecla 1 o arrastrar la pasan a «Por hacer»." }],
  buscar: ["Buscando", { a: "Busca «avis» sin importar acentos, y se combina con los filtros.", b: "Lo que no coincide se atenúa y nada cambia de lugar.", c: "Lo que no coincide se va; las terminadas salen aunque estén guardadas." }],
  grupo: ["Agrupadas al revés", { a: "Las columnas son épicas: soltar una tarjeta en otra cambia su épica, y el estado se lee en ella.", b: "Las áreas son los estados, y las épicas pasan a la barra de abajo.", c: "Las partes son épicas; el círculo sigue diciendo el estado." }],
  hu: ["Editar una HU", "Todo se corrige en su lugar: selecciona texto y usa la barra. En criterios y tareas, Enter agrega otro, pegar varios renglones los separa y el asa los ordena. El botón de las flechas la abre en grande."],
  spec: ["Las HU en Specs", "Cada spec dice cuántas de sus HU están hechas, y lleva a ellas. No la marca como terminada: 001 ya tiene sus tareas y le faltan HU."],
  epica: ["Una épica", "Su para qué y sus tarjetas, por estado."],
  bloqueada: ["Bloqueada", "Dice por qué, también desde fuera. No impide moverla."],
  falla: ["Una falla", "Tiene su propio ícono, nombre y color."],
  propuesta: ["Propuesta por un agente", "Punteada, con quién y por qué. No cuenta como trabajo hasta que la aceptas."],
  revisar: ["La dejó en «Por revisar»", "Dice quién, cuándo y qué falta marcar. Pasarla a «Hecho» solo te toca a ti."],
  prompt: ["Copiar como prompt", "Se ve el texto exacto antes. El nombre del comando es de ejemplo."],
  columnas: ["Cambiar las columnas", "Prueba quitar «En curso», agregar otra o darle el papel del agente a otra columna."],
  sprint: ["Con un sprint", "Están prendidos también puntos, límites y avance. Cada uno se apaga por separado en Columnas."],
};
const TRABAJO = {};
const insignia = (id) => { const w = TRABAJO[id]; if (!w) return ""; const n = w.propuestas.length + w.tarjetas.filter((t) => t.col === w.revisar).length; return n ? `<span class="count brand" title="Esperan que las revises">${n}</span>` : ""; };
let avisoTimer;
function say(t, ir = null) { S.toast = t; S.toastIr = ir; clearTimeout(avisoTimer); avisoTimer = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, ir ? 7000 : 4200); }
const angosta = () => S.appWidth < 1180;
const lone = (t) => () => `<div class="sheet lone"><h2 class="title">${t}</h2><p>Igual que hoy. Lo nuevo está en Trabajo.</p></div>`;
Object.assign(SECTIONS, { work: () => VIEW[S.prop].seccion(), tests: lone("Pruebas"), mockups: lone("Mockups") });
function columna() {
  const rail = angosta(), ini = (n) => { const w = n.split("-").filter((x) => !["de", "la"].includes(x)); return (w[0][0] + (w.length > 1 ? w.at(-1)[0] : w[0][1])).toUpperCase(); };
  return `<div id="nav" class="column ${rail ? "rail" : "wide"}"><div class="inner"><div role="tablist" aria-orientation="vertical" aria-label="Proyectos abiertos">${S.open.map((id) => `<div class="entry ${S.now === id ? "on" : ""}" role="presentation" data-tab="${id}"><button role="tab" aria-selected="${S.now === id}" data-do="go" data-a="${id}" aria-label="${esc(P(id).name)}">${rail ? `<span class="letters">${ini(P(id).name)}</span>` : `<b>${esc(P(id).name)}</b><small>${signWords(id) || "Al día"}</small>`}</button></div>`).join("")}</div><button class="add" data-do="same" aria-label="Abrir otro proyecto">${I("plus")}${rail ? "" : "Abrir otro"}</button><span class="grow"></span><div class="foot"><button class="add" data-do="same" aria-label="Ajustes">${I("settings-2")}${rail ? "" : "Ajustes"}</button></div></div></div>`;
}
const limpiaVista = () => Object.assign(S, { q: "", fe: null, ft: null, fs: null, abre: null, epi: null, modal: null, bl: false, blA: null, nueva: null, vh: new Set(), pos: {}, z: 1, px: 0, py: 0, plegadas: new Set(["hecho"]), destino: "backlog", elige: false, ancha: false, exacto: false });
function proyecto(id) { S.now = id; if (!TRABAJO[id]) { llena(id !== "taller"); TRABAJO[id] = W; } W = TRABAJO[id]; }
Object.assign(DO, {
  go(id) { S.menu = null; limpiaVista(); proyecto(id); }, section(s) { at(S.now).section = s; S.menu = null; }, view(v) { at(S.now).view = v; }, menu(m) { S.menu = S.menu === m ? null : m; },
  sel(p) { const v = at(S.now); v.sel = v.sel === p ? null : p; }, proposal(i) { at(S.now).prop = +i; }, decide(how) { const v = at(S.now); v.waiting.splice(Math.min(v.prop, v.waiting.length - 1), 1); v.prop = 0; say(how === "si" ? "Aceptada" : "Descartada"); },
  save() { const v = at(S.now); v.saved = v.draft; S.focus = "[data-draft]"; }, same() { S.menu = null; say("Lleva a lo que ya existe. En este mockup no hace nada."); },
});

function salta(prop, sit) {
  Object.assign(S, { grupo: { a: "estado", b: "epica", c: "estado" }, prop, sit, open: [...VARIOS], per: {}, menu: null, toast: "", foco: null }); limpiaVista(); for (const k in TRABAJO) delete TRABAJO[k]; for (const k in scrolls) delete scrolls[k];
  proyecto(sit === "vacio" ? "espiga" : "taller"); at(S.now).section = "work"; let foco = null;
  if (sit === "vacio") foco = { a: '[data-foco="crea-hacer-"]', b: '[data-foco="crea-hacer-"]', c: '[data-foco="escribe"]' }[prop];
  if (sit === "backlog") { S.blA = S.bl = true; foco = '[data-foco="t36"]'; }
  if (sit === "buscar") S.q = "avis"; if (["hu", "prompt"].includes(sit)) S.abre = 21; if (sit === "epica") { S.epi = "avisos"; if (prop === "c") S.fe = "avisos"; }
  if (sit === "bloqueada") S.abre = 28; if (sit === "falla") S.abre = 32; if (sit === "revisar") S.abre = 16; if (sit === "propuesta") S.blA = true;
  if (sit === "grupo") S.grupo[prop] = prop === "b" ? "estado" : "epica"; if (sit === "spec") at("taller").section = "specs"; if (sit === "hu" && prop === "a") S.ancha = false;
  if (sit === "prompt") DO.prompt(21); if (sit === "columnas") S.modal = "ajusta";
  if (sit === "sprint") { W.extra = { sprints: true, puntos: true, limites: true, avance: true }; W.sprint = { nombre: "Sprint 3", objetivo: "Que el cliente sepa solo cómo va su bicicleta", fin: "8 de enero" }; W.tarjetas.filter((t) => t.col === "hecho" && t.n < 11).forEach((t) => { t.sprint = "antes"; }); }
  S.focus ??= foco; draw(); if (foco) $(foco, app)?.scrollIntoView({ block: "center" });
}

/* ===== Dibujar ===== */
const app = $("#app"), scrolls = {};
const crece = (el) => { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; };
function draw() {
  const had = document.activeElement?.closest("#app") ? document.activeElement : null, key = had?.dataset.foco ? `[data-foco="${had.dataset.foco}"]` : had?.dataset.do ? `[data-do="${had.dataset.do}"][data-a="${CSS.escape(had.dataset.a ?? "")}"], [data-do="${had.dataset.do}"]:not([data-a])` : null, cur = had && "selectionStart" in had && had.type !== "number" ? had.selectionStart : null;
  for (const el of $$("[data-keep]", app)) scrolls[el.dataset.keep] = el.scrollTop; for (const el of $$("[data-keep-x]", app)) scrolls[el.dataset.keepX] = el.scrollLeft;
  document.documentElement.className = S.mode; $("#frame").classList.toggle("chica", !!S.chica); S.appWidth = app.clientWidth; S.stageWidth = S.appWidth - (angosta() ? 64 : 240); app.dataset.forma = S.prop; TRABAJO[S.now] = W;
  const id = S.now;
  app.innerHTML = `${columna()}<main class="stage ${isNarrow() ? "narrow" : ""}" id="stage" aria-label="${esc(P(id).name)}"><div class="under">${topbar(id, angosta() ? projectButton(id) : "")}${inside(id)}</div></main>${modal()}${S.toast ? `<div class="toast" role="status">${esc(S.toast)}${S.toastIr ? `<button data-do="${S.toastIr[0]}" data-a="${S.toastIr[1]}">Deshacer</button>` : ""}</div>` : ""}`;
  if (at(id).section === "work") VIEW[S.prop].luego?.(); $$(".f-titulo, .f-desc, .f-item", app).forEach(crece);
  for (const el of $$("[data-keep]", app)) el.scrollTop = scrolls[el.dataset.keep] ?? 0; for (const el of $$("[data-keep-x]", app)) el.scrollLeft = scrolls[el.dataset.keepX] ?? 0;
  meta(); const to = [S.focus, key].filter(Boolean).map((s) => $(s, app)).find(Boolean); to?.focus({ preventScroll: !S.focus }); if (to && S.cursor && to.setSelectionRange) { const n = S.cursor === "end" ? to.value.length : 0; to.setSelectionRange(n, n); } S.cursor = null; if (to && S.elige) to.select?.(); else if (to && !S.focus && cur !== null) try { to.setSelectionRange(cur, cur); } catch {} S.focus = null; S.elige = false; S.nueva = null;
  if (S.modal && !document.activeElement?.closest(".ask")) $(".ask input, .ask button", app)?.focus();
}

/* ===== Lo de afuera ===== */
function meta() {
  const b = (g, a, n, on, t = "") => `<button data-meta="${g}" data-a="${a}" ${on === null ? "" : `aria-pressed="${on}"`} ${t}>${n}</button>`; let mira = SITUACIONES[S.sit][1]; if (typeof mira !== "string") mira = mira[S.prop];
  $("#meta").innerHTML = `<div class="row"><b>Trabajo</b><div class="set">${b("va", "-1", I("chevron-left"), null, 'aria-label="Situación anterior"')}<select data-meta-sit aria-label="Situación">${Object.entries(SITUACIONES).map(([id, [n]]) => `<option value="${id}" ${S.sit === id ? "selected" : ""}>${n}</option>`).join("")}</select>${b("va", "1", I("chevron-right"), null, 'aria-label="Situación siguiente"')}</div><div class="set fin">${b("agente", "", `${I("bot")}Simular a un agente`, null, 'title="Un agente deja en «Por revisar» la primera que está en curso"')}${b("chica", "", "900 × 600", !!S.chica)}${b("mode", S.mode === "light" ? "dark" : "light", S.mode === "light" ? "Oscuro" : "Claro", null)}</div></div><p class="mira">${mira}</p>`;
}
$("#meta").addEventListener("click", (e) => {
  const el = e.target.closest("[data-meta]"); if (!el) return; const { meta: g, a } = el.dataset, l = Object.keys(SITUACIONES);
  if (g === "prop") salta(a, S.sit); if (g === "va") salta(S.prop, l.at((l.indexOf(S.sit) + +a + l.length) % l.length)); if (g === "mode") { S.mode = a; draw(); } if (g === "chica") { S.chica = !S.chica; $("#frame").classList.toggle("chica", S.chica); draw(); } if (g === "agente") { DO.agente(); draw(); }
  $(`[data-meta="${g}"]${g === "mode" ? "" : `[data-a="${a}"]`}`)?.focus({ preventScroll: true });
});
$("#meta").addEventListener("change", (e) => { if ("metaSit" in e.target.dataset) { salta(S.prop, e.target.value); $("[data-meta-sit]").focus(); } });

document.addEventListener("click", (e) => {
  if (e.target.closest("#meta, summary, label, select, input, textarea")) return; const el = e.target.closest("[data-do]");
  if (el) { if (arrastro) { arrastro = false; return; } if (el.disabled) return; DO[el.dataset.do](el.dataset.a); return draw(); }
  if (S.menu && !e.target.closest(".menu")) { S.menu = null; draw(); }
});
document.addEventListener("submit", (e) => {
  e.preventDefault(); const f = e.target, i = $("input", f), v = i?.value.trim(), d = f.dataset;
  if ("sprint" in d) { if (v) W.sprint = { nombre: v, objetivo: f.objetivo.value.trim(), fin: "" }; return draw(); } if (!v) return;
  if (d.crea) { const t = agrega(d.crea, v, d.epica); if (!pasa(t)) say(`Se agregó ${TIPOS[t.tipo][0]} ${t.n}, pero tu filtro no la muestra.`); S.plegadas.delete(d.crea); }
  if ("nuevacol" in d) { guarda(); W.columnas.splice(W.columnas.length - 1, 0, { id: `c${Date.now()}`, nombre: v, limite: null }); }
  if (d.suma === "tags") { if (!act().tags.includes(v)) act().tags.push(v); } else if (d.suma) act()[d.suma].push({ t: v, ok: false });
  i.value = ""; draw();
});
const busca = () => { S.q = $("[data-q]", app).value; draw(); };
document.addEventListener("input", (e) => {
  const el = e.target, d = el.dataset; if ("q" in d && !e.isComposing) return busca();
  if (d.texto) { const t = act(); t[d.texto] = el.type === "number" ? (el.value ? +el.value : null) : el.value; if (d.texto === "titulo") { t.titulo = el.value.replace(/\n/g, " ") || "Sin título"; $$(`[data-card="${t.n}"] .tj-b`, app).forEach((x) => { x.textContent = t.titulo; }); } if (el.tagName === "TEXTAREA") crece(el); }
  if (d.epi) { ep(S.epi)[d.epi] = el.value; crece(el); } if (d.colnombre) columna_(d.colnombre).nombre = el.value || "Sin nombre"; if (d.collimite) columna_(d.collimite).limite = el.value ? +el.value : null;
  if ("draft" in d) { at(S.now).draft = el.value; $("[data-result]", app).innerHTML = resultOf(S.now); $("[data-status]", app).innerHTML = status(S.now); $("[data-save]", app).disabled = !isDirty(S.now); }
});
document.addEventListener("compositionend", (e) => { if ("q" in (e.target.dataset ?? {})) busca(); });
document.addEventListener("change", (e) => { const d = e.target.dataset; if (d.set) { S[d.set] = e.target.value || null; if (d.set === "fe" && S.epi && S.epi !== "*") S.epi = null; draw(); } if (d.campo) { act()[d.campo] = e.target.value || null; draw(); } });
document.addEventListener("keydown", (e) => {
  const caja = $(".ask", app), escribe = e.target.closest?.("input, textarea, select, [contenteditable]");
  if (e.key === "Tab" && caja) { const all = $$("button:not(:disabled), input, [tabindex]", caja), i = all.indexOf(document.activeElement); if ((e.shiftKey && i <= 0) || (!e.shiftKey && i === all.length - 1)) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0).focus(); } return; }
  if (e.key === "Escape") { if (toma?.sombra) { suelta_(); arrastro = false; return; } if (S.modal) S.modal = null; else if (S.menu) S.menu = null; else if (S.ancha) S.ancha = false; else if (S.abre || S.epi) DO.cierra(); else if (S.bl) S.bl = false; else if (filtra()) DO.limpia(); else return; return draw(); }
  if (caja || e.target.closest?.("#meta") || at(S.now).section !== "work" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Enter" && e.target.matches?.(".f-titulo")) { e.preventDefault(); return; } if (escribe) return;
  if (e.key === "/") { e.preventDefault(); return $("[data-q]", app)?.focus(); } if (e.key.toLowerCase() === "n") { e.preventDefault(); return ($("[data-foco=escribe]", app) ?? $(".crea input", app))?.focus(); }
  const c = e.target.closest?.("[data-card]"), n = c?.dataset.card; if (!n || !e.target.matches(".tj-b")) return;
  if (S.prop === "c" && /^\d$/.test(e.key) && estados()[+e.key]) { e.preventDefault(); mueve(n, estados()[+e.key]); S.plegadas.delete(estados()[+e.key]); S.focus = `[data-foco="t${n}"]`; return draw(); }
  if (!e.key.startsWith("Arrow")) return; e.preventDefault(); if (e.shiftKey) return conTeclas(e, n) && draw();
  const r = c.getBoundingClientRect(), [dx, dy] = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  const cerca = $$("[data-card]", app).filter((x) => x !== c).map((x) => { const q = x.getBoundingClientRect(), a = q.left - r.left, b = q.top - r.top, f = a * dx + b * dy, l = Math.abs(dx ? b : a); return [x, f, f + l * 3]; }).filter(([, f]) => f > 8).sort((p, q) => p[2] - q[2])[0]?.[0];
  if (cerca) { const m = cerca.dataset.card; if (S.prop === "c" && anchaC()) { S.abre = +m; S.epi = null; S.focus = `[data-foco="t${m}"]`; draw(); } else $(".tj-b", cerca).focus(); }
});
new ResizeObserver(() => { if (app.clientWidth !== S.appWidth) draw(); }).observe(app);
document.fonts.ready.then(() => { $$(".f-titulo, .f-desc, .f-item", app).forEach(crece); if (at(S.now).section === "work") VIEW[S.prop].luego?.(); });
// Con #b/hu/oscuro abre directo en una propuesta, una situación y un modo.
const [prop, sit, mode, chica] = location.hash.slice(1).split("/"); S.chica = chica === "chica";
if (mode === "oscuro" || (!mode && matchMedia("(prefers-color-scheme: dark)").matches)) S.mode = "dark";
salta(PROPUESTAS[prop] ? prop : "a", SITUACIONES[sit] ? sit : "tablero");
