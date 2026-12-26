"use strict";
/* Lo que comparten Resumen y Mesa: el estado, por dónde se entra, el buscador, el editor de una parte y lo que se puede hacer. */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n, c = "") => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const S = { prop: "a", sit: "inicio", mode: "light", chico: false, d: nuevo(), hist: [], pantalla: "inicio", columna: false, abridor: false, abierta: null, archivo: "DECISIONES.md", exacto: false, rutas: new Set(), vistos: null, busca: "", punto: null, vista: { x: 0, y: 0, z: 1 }, q: "", toast: "" };
const angosto = () => S.ancho < 1100;
const VISTA = {};

/* ===== Con qué se empieza ===== */
const arranques = () => `<div class="arranques">${Object.entries(COMBINACIONES).map(([id, c]) => `<button class="arranque" data-do="combo" data-a="${id}" aria-pressed="${S.d.combo === id}"><span class="tile-badge" style="--tone:var(--${{ pagina: "blue", escritorio: "plum", telefono: "green", comando: "gray", servidor: "ochre", juego: "orange" }[c.tipo]})">${I(TIPOS[c.tipo][2])}</span><span><b>${c.nombre}</b><small>${c.trata}</small></span></button>`).join("")}<button class="arranque libre" data-do="vacio"><span class="tile-badge">${I("square-plus")}</span><span><b>Vacío, a mi manera</b><small>Pones solo lo que quieras. Lo demás lo propone tu agente.</small></span></button></div>`;

/* ===== El buscador: se escribe cualquier cosa y se agrega. Lo que no está en la lista también entra. ===== */
const TODO = Object.entries(CATALOGO).flatMap(([rol, l]) => l.map((v) => ({ v, rol })));
function resultados(q) {
  const t = llano(q); if (!t) return [];
  const varios = q.split(",").map((x) => x.trim()).filter(Boolean);
  if (varios.length > 1) return [{ varios: varios.map((v) => TODO.find((x) => llano(x.v) === llano(v)) ?? { v, rol: "" }) }];
  const clases = Object.entries(ROLES).filter(([, r]) => llano(r.nombre).startsWith(t) && !r.lugar).map(([rol]) => ({ v: "", rol }));
  const l = [...TODO.filter((x) => llano(x.v).startsWith(t)), ...TODO.filter((x) => !llano(x.v).startsWith(t) && llano(x.v).includes(t) && t.length > 1)].sort((a, b) => (llano(b.v) === t) - (llano(a.v) === t));
  return [...l, ...clases].slice(0, 6);
}
function buscador(donde) {
  const q = S.busca.trim(), r = resultados(q), igual = r.some((x) => llano(x.v ?? "") === llano(q) || x.varios), P = (rol) => ROLES[rol] ?? PROPIA;
  const fila = (x, i) => (x.varios ? `<button data-do="agregarVarios">${I("plus")}<span class="grow"><b>Agregar las ${x.varios.length}</b><small>${x.varios.map((y) => `${esc(y.v)}: ${P(y.rol).nombre.toLowerCase()}`).join(" · ")}</small></span><kbd>Enter</kbd></button>` : `<button data-do="agregar" data-a="${esc(x.v)}" data-b="${x.rol}"><span class="tile-badge" style="--tone:var(--${P(x.rol).tono})">${I(P(x.rol).icono)}</span><span class="grow"><b>${esc(x.v || P(x.rol).nombre)}</b><small>${x.v ? P(x.rol).nombre : "Que lo proponga el agente"}${avisoDe(x.v) ? `. ${avisoDe(x.v)}` : ""}</small></span>${i ? "" : "<kbd>Enter</kbd>"}</button>`);
  const propia = q && !igual ? `<div class="propia"><button data-do="agregar" data-a="${esc(q)}" data-b=""><span class="tile-badge" style="--tone:var(--${PROPIA.tono})">${I(PROPIA.icono)}</span><span class="grow"><b>Agregar «${esc(q)}»</b><small>Una parte propia, sin decir qué es</small></span>${r.length ? "" : "<kbd>Enter</kbd>"}</button><div class="como"><small>o como</small>${["pantalla", "lenguaje", "servidor", "datos", "herramientas", "sistema", "lugar"].map((k) => `<button class="opt" data-do="agregar" data-a="${esc(q)}" data-b="${k}">${{ herramientas: "Herramienta" }[k] ?? ROLES[k].nombre}</button>`).join("")}</div></div>` : "";
  const nada = !q && donde === "mesa" ? `<div class="como">${Object.entries(ROLES).filter(([, r2]) => !r2.lugar).map(([k, r2]) => `<button class="opt" data-do="agregar" data-a="" data-b="${k}">${I(r2.icono)}${r2.nombre}</button>`).join("")}</div>` : "";
  return `<div class="busca-caja"><label class="busca">${I("plus")}<input data-campo="busca" value="${esc(S.busca)}" placeholder="${donde === "mesa" ? "Escribe lo que sea" : angosto() ? "Agrega lo que quieras: Redis, iPhone…" : "Agrega lo que quieras: Svelte, Redis, iPhone, una impresora…"}" aria-label="Agregar algo al proyecto" autocomplete="off" spellcheck="false"></label>${q || nada ? `<div class="hallados">${r.map(fila).join("")}${propia}${nada}</div>` : ""}</div>`;
}

/* ===== El editor de una parte: el mismo en las dos ===== */
const opt = (hacer, a, b, on, t, nota = "") => `<button class="opt" data-do="${hacer}" data-a="${esc(a)}" data-b="${esc(b)}" aria-pressed="${on}">${on ? I("check") : ""}${esc(t)}${nota ? `<small>${esc(nota)}</small>` : ""}</button>`;
const bloqueChoque = (c) => `<div class="choque" role="alert"><b>${I("triangle-alert")}${esc(c.titulo)}</b><p>${esc(c.porque)}</p><small>Fuente: ${esc(c.fuente)}.</small><div class="arreglos"><span>Qué puedes cambiar</span>${c.arreglos.map((a, i) => `<button class="arreglo" data-do="arreglar" data-a="${esc(c.id)}" data-b="${i}"><b>${esc(a.texto)}</b><small>${esc(a.detalle)}</small></button>`).join("")}<button class="arreglo" data-do="dejar" data-a="${esc(c.id)}"><b>Dejarlo así</b><small>Queda anotado, y el agente busca si hay una forma.</small></button></div></div>`;
/** Lo que se sabe de lo escogido, y de cuándo es. Lo que no, se dice. */
function saber(n) {
  if (!n.rol || n.rol === "procesadores" || esLugar(n) || !n.v.length) return "";
  const { d } = S, sin = n.v.filter((x) => !TECNOLOGIAS[x]?.dato);
  return n.v.filter((x) => TECNOLOGIAS[x]?.dato).map((x) => `<p class="saber">${I("book-check")}<span>${esc(TECNOLOGIAS[x].dato[0])}<small>${esc(fuente(x))}</small></span></p>${TECNOLOGIAS[x].duda && lugares(d).some((l) => l.v[0] === TECNOLOGIAS[x].duda[0]) ? `<p class="saber duda">${I("circle-help")}<span>${esc(TECNOLOGIAS[x].duda[1])}<small>Lo comprueba el agente antes de construir.</small></span></p>` : ""}`).join("") + (sin.length ? `<p class="saber duda">${I("circle-help")}<span>Sin datos de ${esc(lista(sin))}.<small>Lo comprueba el agente en la documentación oficial.</small></span></p>` : "");
}
const campoLab = (t, campo, v, ph = "", c = "") => `<label class="lab">${t}<input class="field ${c}" data-campo="${campo}" value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false"></label>`;
function desdeDe(l) { const p = pideDe(S.d, l); return `${campoLab("Desde qué versión", `desde:${l.id}`, l.desde, "Que la proponga el agente")}${p ? `<p class="saber">${I("book-check")}<span>${esc(p[0])} pide ${esc(l.v[0])} ${p[1]} o más.<small>${esc(fuente(p[0]))}</small></span></p>` : ""}`; }
function editor(n) {
  const { d } = S, id = n.id, L = lugares(d);
  if (esLugar(n)) return `<div class="editor">${campoLab("Lugar", `v:${id}`, n.v[0] ?? "")}${desdeDe(n)}</div>`;
  const ops = opcionesDe(d, n), corre = principales(d).includes(n) && L.length > 1;
  return `<div class="editor">${ops.length || n.rol ? `<div class="grupo"><h4>${rolDe(n).varias ? "Con qué, una o varias" : "Con qué"}</h4><div class="opts" role="group" aria-label="Con qué">${ops.map((x) => opt("poner", id, x, n.v.includes(x), x, avisoDe(x))).join("")}${n.rol ? `<button class="opt agente" data-do="agente" data-a="${id}" aria-pressed="${deAgente(n)}">${I("bot")}Que lo proponga el agente</button>` : ""}</div></div>` : ""}
<div class="otra"><input class="field" data-campo="otra:${id}" placeholder="${n.rol ? "Otra que no está en la lista" : "Con qué se hace, si ya lo sabes"}" aria-label="Escribir otra" autocomplete="off"><button class="btn small" data-do="otra" data-a="${id}">Usar</button></div>
${corre ? `<div class="grupo"><h4>Corre en</h4><div class="opts" role="group" aria-label="Corre en">${L.map((l) => opt("correEn", id, l.id, enDe(d, n).includes(l), l.v[0])).join("")}</div></div>` : ""}${saber(n)}
<div class="par">${campoLab("Cómo se llama", `es:${id}`, nombreDe(d, n))}${deAgente(n) ? "" : campoLab("Por qué", `porque:${id}`, n.porque, buena(n) || "Si quieres anotarlo")}</div></div>`;
}

/* ===== Lo general del proyecto ===== */
function editorCarpeta() {
  const { d } = S, n = ocupada(d), donde = carpeta(d);
  return `<div class="editor">${campoLab("Se crea en", "carpeta", donde, "~/proyectos/…", "mono")}
${n ? `<div class="choque" role="alert"><b>${I("triangle-alert")}Esa carpeta ya existe y tiene ${plural(n, "archivo", "archivos")}</b><p>No se toca nada de lo que hay ahí. Puedes abrirla, o crear el proyecto en otra.</p><div class="acts"><button class="btn small" data-do="usarOtra">Usar ${esc(libre(d).split("/").at(-1))}</button><button class="btn small" data-do="abrirla">${I("folder-open")}Abrir la que ya existe</button></div></div>` : `<p class="saber">${I(donde ? "folder-check" : "folder-plus")}<span>${!donde ? "Sale del nombre." : n === 0 ? "Ya existe y está vacía: se usa esa." : "No existe todavía. Se crea cuando aceptes."}</span></p>`}</div>`;
}
const editorTipo = () => `<div class="editor"><div class="opts" role="group" aria-label="Qué es">${Object.entries(TIPOS).filter(([id]) => id !== "otro").map(([id, [n, , icon]]) => `<button class="opt" data-do="tipo" data-a="${id}" aria-pressed="${S.d.tipo === id}">${I(icon)}${n}</button>`).join("")}</div>${campoLab("O dilo con tus palabras", "tipo", TIPOS[S.d.tipo] ? "" : S.d.tipo, "Una página y una aplicación de teléfono")}<p><small>Solo cambia lo que se sugiere. Lo que ya pusiste se queda.</small></p></div>`;
function general() {
  const { d } = S, k = ocupada(d) ? "carpeta" : ["tipo", "carpeta", "combo"].includes(S.abierta) ? S.abierta : null, b = (id, icon, t, c = "") => `<button class="btn small ${c}" data-do="abrir" data-a="${id}" aria-expanded="${k === id}">${I(icon)}<span class="cut">${esc(t)}</span>${I("chevron-down", "gira")}</button>`;
  return `<input class="nombre" data-campo="nombre" value="${esc(d.nombre)}" placeholder="Nombre del proyecto" aria-label="Nombre del proyecto" autocomplete="off" spellcheck="false"><textarea class="trata" data-campo="trata" rows="1" placeholder="¿De qué trata? Una o dos frases." aria-label="De qué trata" spellcheck="false">${esc(d.trata)}</textarea>
<div class="generales">${b("tipo", TIPOS[d.tipo]?.[2] ?? "shapes", tipoNombre(d) || "Qué es, si quieres")}${b("carpeta", "folder", (angosto() ? carpeta(d).split("/").at(-1) : carpeta(d)) || "Carpeta", ocupada(d) ? "danger" : "")}${d.combo || d.vacio ? b("combo", "layers", d.combo ? `De «${COMBINACIONES[d.combo].nombre}»` : "Desde vacío") : ""}</div>
${k ? `<div class="abierto" data-parte="${k}">${{ tipo: editorTipo, carpeta: editorCarpeta, combo: () => `<p>Cambiar de combinación reemplaza las partes. Se puede deshacer.</p>${arranques()}` }[k]()}</div>` : ""}`;
}
function trabajo() {
  const t = S.d.trabajo, sel = (k) => { const [n, o] = TRABAJO[k], otra = !o.includes(t[k]), abierta = S.otraDe === k || otra; return `<label class="lab">${n}<select class="field" data-elige="${k}">${o.map((x) => `<option ${x === t[k] && !abierta ? "selected" : ""}>${x}</option>`).join("")}${k === "idioma" ? "" : `<option value="…" ${abierta ? "selected" : ""}>Otra…</option>`}</select>${abierta && k !== "idioma" ? `<input class="field" data-campo="t:${k}" value="${otra ? esc(t[k]) : ""}" placeholder="Escríbela" aria-label="${n}, otra" autocomplete="off">` : ""}</label>`; };
  return `<div class="trabajo"><div class="llaves">${["git", "bitacora", "specs", "tdd"].map((k) => `<button class="llave" role="switch" aria-checked="${t[k]}" data-do="alternar" data-a="${k}">${I(TRABAJO[k][1])}<span class="grow">${TRABAJO[k][0]}</span><i></i></button>`).join("")}</div><div class="selectos">${["licencia", "versiones", "idioma"].map(sel).join("")}</div><div class="grupo"><h4>Piezas para tus prompts</h4><div class="opts">${TRABAJO.piezas[1].map((p) => opt("pieza", p, "", t.piezas.includes(p), p)).join("")}</div></div></div>`;
}

/* ===== Lo que ya existe en la aplicación, resumido ===== */
const RECIENTES = [["Central de reservas Mirador", "~/proyectos/central-reservas-mirador", "2 problemas"], ["Faro de niebla", "~/proyectos/faro-de-niebla", ""], ["Taller Ronda", "~/proyectos/taller-ronda", ""]];
const empezado = () => S.d.nombre.trim() || S.d.nodos.length;
const textoCrear = () => (empezado() ? `Seguir con ${S.d.nombre.trim() ? `«${S.d.nombre.trim()}»` : "el proyecto nuevo"}` : "Crear proyecto");
const recientes = (corto) => {
  const q = S.q.trim().toLowerCase(), l = RECIENTES.filter(([n, r]) => `${n} ${r}`.toLowerCase().includes(q));
  if (!l.length) return `<div class="ninguno"><p>Ningún proyecto reciente se llama así.</p><button class="btn" data-do="crearCon">${I("folder-plus")}Crear «${esc(S.q.trim())}»</button></div>`;
  return `<ul class="recent">${l.map(([n, r, p]) => `<li><button data-do="igual" data-a="Aquí se abriría ${esc(n)}, como hoy."><span class="grow"><b>${n}</b><small><code>${r}</code></small></span>${corto && n !== "Faro de niebla" ? `<span class="tag brand">Ya abierto</span>` : p ? `<span class="tag warning">${I("triangle-alert")}${p}</span>` : `<span class="tag ok">${I("check")}Sin problemas</span>`}</button></li>`).join("")}</ul>`;
};
const inicio = () => `<main class="stage"><div class="start" data-keep="inicio"><div><h1>¿Qué quieres leer hoy?</h1><div class="glass find">${I("search")}<input data-campo="q" aria-label="Busca un proyecto o escribe una ruta" placeholder="Busca un proyecto o escribe una ruta" value="${esc(S.q)}" autocomplete="off" spellcheck="false"><button class="btn primary" data-do="igual" data-a="Abre el diálogo del sistema, como hoy.">${I("folder-open")}Abrir carpeta</button></div>
<button class="crear-aqui" data-do="crear">${I("folder-plus")}<span class="grow"><b>${esc(textoCrear())}</b><small>Decides qué es y con qué se hace. Tu agente lo construye.</small></span>${I("chevron-right")}</button>
<h2>Recientes</h2>${recientes()}<p class="pie">${I("lock")}Los proyectos se abren en solo lectura. Nada cambia sin tu aprobación.</p></div></div></main>`;
function columna() {
  if (!S.columna) return "";
  const ancha = S.appAncho >= 1180, dentro = S.pantalla !== "columna", listo = S.pantalla === "creado", nom = S.d.nombre.trim() || "Proyecto nuevo";
  const renglon = (n, sub, on, siglas, extra = "") => `<div class="entry ${on ? "on" : ""}"><button ${extra} aria-label="${esc(n)}, ${esc(sub.replace(/<[^>]+>/g, ""))}">${ancha ? `<b>${esc(n)}</b><small>${sub}</small>` : `<span class="letters">${siglas}</span>`}</button></div>`;
  const sig = nom.split(/\s+/).filter((w) => w.length > 2), ini = ((sig[0]?.[0] ?? "P") + (sig.at(-1)?.[0] ?? "N")).toUpperCase();
  return `<div class="column ${ancha ? "wide" : "rail"}"><div class="inner">${renglon("Central de reservas Mirador", `<span class="sign brand">${I("inbox")}1 propuesta</span>`, !dentro, "CM", 'data-do="alOtro"')}${renglon("Taller Ronda", "Al día", false, "TR", 'data-do="alOtro"')}${dentro || empezado() ? renglon(nom, listo ? "Recién creado" : `<span class="sign">${I("circle-dashed")}Sin crear</span>`, dentro, ini, 'data-do="crear"') : ""}
<button class="add" data-do="abridor" aria-expanded="${S.abridor}" aria-label="Abrir otro proyecto">${I("plus")}${ancha ? "Abrir otro" : ""}</button></div>
${S.abridor ? `<section class="menu opener" role="dialog" aria-label="Abrir otro proyecto"><h2 class="title">Abrir otro proyecto</h2><div class="glass find">${I("search")}<input data-campo="q" aria-label="Busca o escribe una ruta" placeholder="Busca o escribe una ruta" value="${esc(S.q)}" autocomplete="off"><button class="btn small primary" data-do="igual" data-a="Abre el diálogo del sistema, como hoy.">Abrir carpeta</button></div><button class="crear-aqui" data-do="crear">${I("folder-plus")}<span class="grow"><b>${esc(textoCrear())}</b><small>El que estás viendo sigue abierto.</small></span>${I("chevron-right")}</button>${recientes(true)}</section>` : ""}</div>`;
}
const barraHoy = (nombre, extra = "") => `<header class="topbar"><div class="glass bar"><span class="nav quieto">${I("folder-open")}<b class="cut">${esc(nombre)}</b></span></div><nav class="glass bar" aria-label="Secciones">${[["Proyecto", "boxes"], ["Cuaderno", "book-open"], ["Arquitectura", "workflow"]].map(([n, i], j) => `<button class="nav" ${j ? 'data-do="igual" data-a="Es la sección de hoy."' : 'aria-current="page"'} aria-label="${n}">${I(i)}${angosto() && j ? "" : n}</button>`).join("")}</nav><div class="glass bar">${extra || `<button class="nav" data-do="igual" data-a="Busca, como hoy." aria-label="Buscar">${I("search")}<kbd>Ctrl K</kbd></button>`}</div></header>`;
const cuadro = (icon, n, a, c = "", tono = "blue") => `<div class="tile ${c}" style="--tone:var(--${tono})"><span class="tile-head"><span class="tile-badge">${I(icon)}</span><span class="grow"><b>${esc(n)}</b><small>${esc(a)}</small></span></span></div>`;
const otroProyecto = () => `<main class="stage">${barraHoy("Central de reservas Mirador")}<div class="fondo">${cuadro("compass", "AGENTS.md", "Guía", "guide")}${cuadro("folder", "reservas", "14 archivos", "folder", "gray")}${cuadro("folder", "cobros", "9 archivos", "folder", "gray")}${cuadro("file-text", "Horarios.md", "Documento", "leaf")}</div></main>`;

/* ===== La barra de crear: salir a la izquierda, crear a la derecha ===== */
function barraCrear({ centro = "", accion = "Crear proyecto", hacer = "aceptar" } = {}) {
  const t = traba(S.d), n = porProponer(S.d).length;
  return `<header class="topbar crear-barra"><div class="glass bar"><button class="nav" data-do="salir">${I("arrow-left")}Salir</button><button class="icon-btn" data-do="deshacer" ${S.hist.length ? "" : "disabled"} aria-label="Deshacer" title="Deshacer, Ctrl Z">${I("undo-2")}</button>${angosto() ? "" : '<span class="tag">Todavía no se escribe nada</span>'}</div><div>${centro}</div>
<div class="glass bar">${t ? `<span class="estado ${t.mal ? "mal" : ""}" role="status">${I(t.mal ? "triangle-alert" : "circle-dashed")}${t.texto}</span><button class="btn ${t.mal ? "" : "primary"}" data-do="ir" data-a="${t.ir}">${t.boton}</button>` : `${angosto() || !n ? "" : `<span class="estado" title="${esc(porProponer(S.d).join("\n"))}">${I("bot")}El agente propone ${n}</span>`}<button class="btn primary" data-do="${hacer}">${accion}</button>`}</div></header>`;
}
const botonCopiar = () => `<button class="btn primary" data-do="copiar">${I("copy")}Copiar el prompt</button>`;
const nota = () => `La aplicación no ejecuta a tu agente ni instala nada. Ábrelo en <code>${esc(carpeta(S.d))}</code> y pégalo.`;

/* ===== Lo que se puede hacer ===== */
let reloj;
const di = (t, deshacer) => { S.toast = esc(t) + (deshacer ? '<button data-do="deshacer">Deshacer</button>' : ""); clearTimeout(reloj); reloj = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, deshacer ? 7000 : 4200); };
const enfocar = (sel) => { S.foco = sel; };
/** Guarda cómo estaba el proyecto antes de un cambio. Lo que se escribe seguido en un campo cuenta como uno. */
function recuerda(antes, campo) { if (antes !== JSON.stringify(S.d) && !(campo && S.ultimoCampo === campo)) { S.hist.push(antes); if (S.hist.length > 80) S.hist.shift(); } S.ultimoCampo = campo; if (S.d.nodos.length || S.d.nombre) S.tocado = true; }
const llega = (n) => { S.abierta = n.id; S.busca = ""; S.punto = null; S.mostrar = n.id; if (S.prop === "a") S.archivo = "DECISIONES.md"; };
const DO = {
  crear() { S.abridor = false; S.q = ""; S.pantalla = "crear"; S.encajar = true; if (!S.d.nombre) enfocar('[data-campo="nombre"]'); if (S.prop === "b" && (!angosto() || !S.d.nombre)) S.abierta = "proyecto"; },
  crearCon() { if (!empezado()) S.d.nombre = S.q.trim(); DO.crear(); },
  salir() { S.pantalla = S.columna ? "columna" : "inicio"; S.abierta = null; S.punto = null; if (empezado()) di("Lo que llevas sigue aquí mientras la aplicación esté abierta."); },
  alOtro() { S.pantalla = "columna"; S.abridor = false; S.abierta = null; },
  abridor() { S.abridor = !S.abridor; S.q = ""; if (S.abridor) enfocar(".opener [data-campo]"); },
  deshacer() { const x = S.hist.pop(); if (x) { S.d = JSON.parse(x); S.toast = ""; S.ultimoCampo = null; if (S.abierta && /^[nc]\d/.test(S.abierta) && !nodo(S.d, S.abierta) && !S.d.cables.some((c) => c.id === S.abierta)) S.abierta = null; } },
  tipo(t) { S.d.tipo = t; },
  combo(id) { const habia = S.d.nodos.length; ponerCombo(S.d, id); S.abierta = S.prop === "b" && (!angosto() || !S.d.nombre) ? "proyecto" : null; S.encajar = true; if (habia) di(`Cambié las partes por las de «${COMBINACIONES[id].nombre}».`, true); if (!S.d.nombre) enfocar('[data-campo="nombre"]'); },
  vacio() { Object.assign(S.d, { combo: null, vacio: true, nodos: [], cables: [], sin: [], dejar: [] }); S.abierta = null; S.encajar = true; enfocar(S.prop === "a" ? '[data-campo="busca"]' : null); },
  agregar(v, rol) { const n = agregarNombre(S.d, v, rol, S.prop === "b" && S.punto ? { junto: false, x: S.punto.x, y: S.punto.y } : { junto: S.prop === "a" }); S.d.vacio ||= !S.d.combo; if (S.punto?.desde) conectar(S.d, S.punto.desde, n.id); llega(n); if (S.prop === "a") { S.abierta = v ? null : n.id; enfocar('[data-campo="busca"]'); if (v) di(`Agregué ${v}${rol ? ` en ${esLugar(n) ? "los lugares" : nombreDe(S.d, n).toLowerCase()}` : " como parte propia"}.`, true); } },
  agregarVarios() { const l = resultados(S.busca.trim())[0].varios; let n; for (const x of l) n = agregarNombre(S.d, x.v, x.rol, { junto: S.prop === "a" }); S.d.vacio ||= !S.d.combo; S.busca = ""; S.punto = null; S.encajar = true; di(`Agregué ${lista(l.map((x) => x.v))}.`, true); if (S.prop === "a") enfocar('[data-campo="busca"]'); else { S.abierta = null; if (!S.hist.length || l.length === S.d.nodos.length) acomodar(S.d); } return n; },
  poner(id, v) { const extra = poner(S.d, id, v); if (extra) di(extra); },
  agente(id) { const n = nodo(S.d, id); n.v = []; n.porque = ""; },
  otra(id) { const el = $(`[data-campo="otra:${id}"]`), v = el?.value.trim(); if (!v) return el?.focus(); el.value = ""; if (!nodo(S.d, id).v.includes(v)) DO.poner(id, v); },
  correEn(id, l) { const { d } = S, n = nodo(d, id); if (!hayReparto(d)) for (const x of lugares(d)) conectar(d, id, x.id); const c = unidos(d, id, l); if (c) d.cables = d.cables.filter((x) => x !== c); else conectar(d, id, l); return n; },
  otraIgual(id) { const n = nodo(S.d, id); llega(agregar(S.d, { rol: n.rol, solo: false, ...junto(S.d, n) })); },
  quitar(id) { const n = nodo(S.d, id), c = S.d.cables.find((x) => x.id === id); if (c) S.d.cables = S.d.cables.filter((x) => x !== c); else if (n) { const que = n.v.length ? lista(n.v) : nombreDe(S.d, n); quitar(S.d, id); di(`Quité ${que}.${S.d.sin.includes(n.rol) ? " Queda dicho que no lleva." : ""}`, true); } S.abierta = null; },
  arreglar(id, i) { choques(S.d).find((x) => x.id === id).arreglos[i].hacer(); S.d.dejar = []; S.abierta = null; di("Listo: ya no chocan.", true); },
  dejar(id) { S.d.dejar.push(id); S.abierta = null; di("Se queda así. Va anotado en las decisiones y en el prompt.", true); },
  usarOtra() { S.d.carpeta = libre(S.d); if (S.abierta === "carpeta") S.abierta = null; },
  abrirla() { di(`Aquí se abriría ${carpeta(S.d)}, en solo lectura, como hoy.`); },
  abrir(k) { S.abierta = S.abierta === k ? null : k; S.punto = null; if (S.abierta && nodo(S.d, k)) { S.archivo = "DECISIONES.md"; S.alRenglon = true; S.mostrar = k; S.aLaVista = k; } if (S.prop === "b" && !S.abierta && ["tipo", "carpeta", "combo"].includes(k)) S.abierta = "proyecto"; },
  alaparte(id) { S.abierta = id; S.mostrar = id; },
  cerrar() { S.abierta = null; },
  ir(k) { S.pantalla = "crear"; if (k === "nombre") { if (S.prop === "b") S.abierta = "proyecto"; enfocar('[data-campo="nombre"]'); } else { S.abierta = k; S.mostrar = k; } },
  archivo(r) { S.archivo = r; }, exacto(v) { S.exacto = !!v; },
  alternar(k) { S.d.trabajo[k] = !S.d.trabajo[k]; },
  pieza(p) { const t = S.d.trabajo, o = TRABAJO.piezas[1]; t.piezas = t.piezas.includes(p) ? t.piezas.filter((x) => x !== p) : [...t.piezas, p].sort((a, b) => o.indexOf(a) - o.indexOf(b)); },
  revisar() { S.pantalla = "revisar"; S.abierta = null; S.punto = null; },
  volver() { S.pantalla = "crear"; S.encajar = true; },
  /** Lo que se escribe es lo que se mostró: se guarda tal cual. */
  aceptar() { S.hecho = archivos(S.d); S.pantalla = "creado"; S.abierta = null; di(`Creé ${carpeta(S.d)} con ${S.hecho.length} archivos.`); },
  async copiar() {
    const t = prompt(S.d); let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); try { ok = document.execCommand("copy"); } catch { /* sin permiso */ } a.remove(); }
    di(ok ? "Copié el prompt. Pégalo a tu agente." : "Aquí no hay permiso para copiar. En la aplicación, este botón lo copia."); pintar();
  },
  igual(t) { di(t); },
  cuaderno() { di("Se abriría en el Cuaderno: es .ai-orchestra/cuaderno/prompts/empezar.md."); },
};

/* ===== Campos ===== */
function escribir(campo, v) {
  const { d } = S, [que, k] = campo.split(":"), n = k && nodo(d, k), antes = JSON.stringify(d);
  if (que === "q") S.q = v; if (que === "busca") S.busca = v; if (que === "otra") return false;
  if (que === "nombre") d.nombre = v; if (que === "trata") d.trata = v; if (que === "carpeta") d.carpeta = v.trim() ? v : null; if (que === "tipo") d.tipo = v;
  if (que === "porque") n.porque = v; if (que === "desde") n.desde = v.trim(); if (que === "es") llamar(d, n, v); if (que === "v" && v.trim()) n.v = [v]; if (que === "t") d.trabajo[k] = v.trim() || TRABAJO[k][1][0];
  if (que === "cable") d.cables.find((c) => c.id === k).t = v;
  recuerda(antes, campo); return true;
}
function elegir(que, v) {
  if (que === "archivo") return DO.archivo(v);
  if (que === "unir") { const c = conectar(S.d, S.abierta, v); if (c) S.foco = `[data-campo="cable:${c.id}"]`; return; }
  S.otraDe = v === "…" ? que : null; if (v === "…") enfocar(`[data-campo="t:${que}"]`); else S.d.trabajo[que] = v;
}
