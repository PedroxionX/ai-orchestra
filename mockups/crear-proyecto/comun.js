"use strict";
/* Lo que comparten las tres propuestas: el estado, por dónde se entra, el editor de una decisión y lo que se puede hacer. */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n, c = "") => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const S = { prop: "a", sit: "inicio", mode: "light", chico: false, d: nuevo(), pantalla: "inicio", columna: false, abridor: false, abierta: null, archivo: 0, q: "", toast: "" };
const angosto = () => S.ancho < 1100;
const VISTA = {};

/* ===== El editor de una decisión: el mismo en las tres, cambia dónde se abre ===== */
const opcion = (k, v, on, nota = "") => `<button class="opt" data-do="poner" data-a="${k}" data-b="${esc(v)}" aria-pressed="${on}">${on ? I("check") : ""}${esc(v)}${nota ? `<small>${esc(nota)}</small>` : ""}</button>`;
function editorTipo() {
  const { d } = S, combos = Object.entries(COMBINACIONES).filter(([, c]) => !d.tipo || c.tipo === d.tipo);
  return `<div class="editor"><div class="opts" role="group" aria-label="Qué es">${Object.entries(TIPOS).map(([id, [n, , icon]]) => `<button class="opt" data-do="tipo" data-a="${id}" aria-pressed="${d.tipo === id}">${I(icon)}${n}</button>`).join("")}</div>
${combos.length ? `<h4>Empieza con una combinación ya hecha</h4><div class="combos">${combos.map(([id, c]) => `<button class="combo" data-do="combo" data-a="${id}" aria-pressed="${d.combo === id}"><b>${c.nombre}</b><small>${c.trata}</small></button>`).join("")}${d.tipo ? `<button class="combo agente" data-do="tipo" data-a="${d.tipo}" aria-pressed="${!d.combo}"><b>${I("bot")}No sé: que lo proponga el agente</b><small>Escoges después solo lo que quieras.</small></button>` : ""}</div>` : ""}</div>`;
}
function editorCarpeta() {
  const { d } = S, n = ocupada(d), donde = carpeta(d);
  return `<div class="editor"><label class="lab">Se crea en<input class="field mono" data-campo="carpeta" value="${esc(donde)}" placeholder="~/proyectos/…" spellcheck="false" autocomplete="off"></label>
${n ? `<div class="choque" role="alert"><b>${I("triangle-alert")}Esa carpeta ya existe y tiene ${plural(n, "archivo", "archivos")}</b><p>No se toca nada de lo que hay ahí. Puedes abrirla, o crear el proyecto en otra.</p><div class="acts"><button class="btn small" data-do="usarOtra">Usar ${esc(libre(d).split("/").at(-1))}</button><button class="btn small" data-do="abrirla">${I("folder-open")}Abrir la que ya existe</button></div></div>` : donde ? `<p class="saber">${I("folder-check")}<span>${n === 0 ? "Ya existe y está vacía: se usa esa." : "No existe todavía. Se crea cuando aceptes."}</span></p>` : `<p class="saber">${I("folder-plus")}<span>Sale del nombre.</span></p>`}</div>`;
}
const bloqueChoque = (c) => `<div class="choque" role="alert"><b>${I("triangle-alert")}${esc(c.titulo)}</b><p>${esc(c.porque)}</p><small>Fuente: ${esc(c.fuente)}.</small><div class="arreglos"><span>Qué puedes cambiar</span>${c.arreglos.map((a, i) => `<button class="arreglo" data-do="arreglar" data-a="${esc(c.id)}" data-b="${i}"><b>${esc(a.texto)}</b><small>${esc(a.detalle)}</small></button>`).join("")}<button class="arreglo" data-do="dejar" data-a="${esc(c.id)}"><b>Dejarlo así</b><small>Queda anotado, y el agente busca si hay una forma.</small></button></div></div>`;
/** Lo que se sabe de lo escogido, y de cuándo es. Lo que no, se dice. */
function saber(k) {
  const { d } = S; if (![...TECNICAS].includes(k) || deAgente(d, k) || noLleva(d, k)) return "";
  const t = [d.dec[k].v].flat(), con = t.filter((x) => TECNOLOGIAS[x]?.dato), sin = t.filter((x) => !TECNOLOGIAS[x]?.dato);
  return con.map((x) => `<p class="saber">${I("book-check")}<span>${esc(TECNOLOGIAS[x].dato[0])}<small>${esc(fuente(x))}</small></span></p>${TECNOLOGIAS[x].duda && metas(d).includes(TECNOLOGIAS[x].duda[0]) ? `<p class="saber duda">${I("circle-help")}<span>${esc(TECNOLOGIAS[x].duda[1])}<small>Lo comprueba el agente antes de construir.</small></span></p>` : ""}`).join("") + (sin.length ? `<p class="saber duda">${I("circle-help")}<span>Sin datos de ${esc(lista(sin))}.<small>Lo comprueba el agente en la documentación oficial.</small></span></p>` : "");
}
function editor(k, { choque = true } = {}) {
  const { d } = S;
  if (k === "tipo") return editorTipo(); if (k === "carpeta") return editorCarpeta();
  const c = choque && chocan(d, k), arriba = c ? bloqueChoque(c) : "";
  if (k === "minimos") return `<div class="editor">${arriba}${metas(d).length ? `<p>Lo que dejes vacío lo propone el agente.</p><div class="minimos">${metas(d).map((m) => { const pide = usadas(d).find((t) => TECNOLOGIAS[t]?.minimos?.[m]); return `<label class="lab">${m}, desde<input class="field" data-campo="min:${m}" value="${esc(minimo(d, m))}" placeholder="Que lo proponga" autocomplete="off"><small>${pide ? `${esc(pide)} pide ${TECNOLOGIAS[pide].minimos[m]}` : "Sin dato"}</small></label>`; }).join("")}</div>` : "<p>Primero escoge en qué debe funcionar.</p>"}</div>`;
  const { v } = d.dec[k], varias = PARTES[k].varias, on = (x) => !deAgente(d, k) && (varias ? Array.isArray(v) && v.includes(x) : v === x), cerrada = ["Sí,No", "No,Sí", "Español,Inglés"].includes(opcionesDe(d, k).join()), libreTexto = !cerrada && k !== "piezas";
  return `<div class="editor">${arriba}<div class="opts" role="group" aria-label="${nombreDe(d, k)}">${opcionesDe(d, k).map((x) => opcion(k, x, on(x), avisoDe(d, k, x))).join("")}${opcional(d, k) ? `<button class="opt" data-do="sin" data-a="${k}" aria-pressed="${noLleva(d, k)}">${noLleva(d, k) ? I("check") : ""}${PARTES[k].sin}</button>` : ""}${TRABAJO.includes(k) ? "" : `<button class="opt agente" data-do="agente" data-a="${k}" aria-pressed="${deAgente(d, k)}">${I("bot")}Que lo proponga el agente</button>`}</div>
${libreTexto ? `<div class="otra"><input class="field" data-campo="otra:${k}" placeholder="Otra que no está en la lista" aria-label="Otra que no está en la lista" autocomplete="off"><button class="btn small" data-do="otra" data-a="${k}">Usar</button></div>` : ""}
${k === "piezas" ? "<p>Vienen con la aplicación. Se copian al proyecto nuevo.</p>" : ""}${saber(k)}
${deAgente(d, k) || cerrada ? "" : `<label class="lab">Por qué, si quieres anotarlo<input class="field" data-campo="razon:${k}" value="${esc(d.razon[k] ?? "")}" placeholder="${esc(razon(d, k))}" autocomplete="off"></label>`}</div>`;
}

/* ===== Lo que ya existe en la aplicación, resumido ===== */
const RECIENTES = [["Central de reservas Mirador", "~/proyectos/central-reservas-mirador", "2 problemas"], ["Faro de niebla", "~/proyectos/faro-de-niebla", ""], ["Taller Ronda", "~/proyectos/taller-ronda", ""]];
const empezado = () => S.d.nombre.trim() || S.d.tipo;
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

/* ===== La barra de crear: salir a la izquierda, crear a la derecha. No hay más pasos escondidos. ===== */
function barraCrear({ centro = "", accion = "Crear proyecto", hacer = "aceptar" } = {}) {
  const t = traba(S.d), n = porProponer(S.d).length + (llaves(S.d).includes("minimos") && sinMinimo(S.d).length ? 1 : 0);
  return `<header class="topbar crear-barra"><div class="glass bar"><button class="nav" data-do="salir">${I("arrow-left")}Salir</button>${angosto() ? "" : '<span class="tag">Todavía no se escribe nada</span>'}</div><div>${centro}</div>
<div class="glass bar">${t ? `<span class="estado ${t.mal ? "mal" : ""}" role="status">${I(t.mal ? "triangle-alert" : "circle-dashed")}${t.texto}</span><button class="btn ${t.mal ? "" : "primary"}" data-do="ir" data-a="${t.ir}">${t.boton}</button>` : `${angosto() || !n ? "" : `<span class="estado">${I("bot")}El agente propone ${n}</span>`}<button class="btn primary" data-do="${hacer}">${accion}</button>`}</div></header>`;
}
/** Un texto completo, línea por línea. Lo que acaba de cambiar se nota un momento. */
const texto = (t, antes) => { const viejas = antes === undefined ? null : new Set(antes.split("\n")); return t.replace(/\n$/, "").split("\n").map((l) => `<p class="${/^#{1,6} |^<\/?[a-z-]+[ >]/.test(l) ? "fuerte" : ""} ${viejas && l && !viejas.has(l) ? "fresh" : ""}">${esc(l)}</p>`).join(""); };
const botonCopiar = (c = "") => `<button class="btn primary ${c}" data-do="copiar">${I("copy")}Copiar el prompt</button>`;
const nota = () => `La aplicación no ejecuta a tu agente ni instala nada. Ábrelo en <code>${esc(carpeta(S.d))}</code> y pégalo.`;

/* ===== Lo que se puede hacer ===== */
let reloj;
const di = (t) => { S.toast = t; clearTimeout(reloj); reloj = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, 4200); };
const enfocar = (sel) => { S.foco = sel; };
const DO = {
  crear() { S.abridor = false; S.q = ""; S.pantalla = "crear"; if (!S.d.tipo) S.abierta = "tipo"; if (!S.d.nombre) enfocar('[data-campo="nombre"]'); },
  crearCon() { if (!empezado()) S.d.nombre = S.q.trim(); DO.crear(); },
  salir() { S.pantalla = S.columna ? "columna" : "inicio"; S.abierta = null; if (empezado()) di("Lo que llevas sigue aquí mientras la aplicación esté abierta."); },
  alOtro() { S.pantalla = "columna"; S.abridor = false; S.abierta = null; },
  abridor() { S.abridor = !S.abridor; S.q = ""; if (S.abridor) enfocar(".opener [data-campo]"); },
  tipo(t) { ponerTipo(S.d, t); },
  combo(id) { ponerCombo(S.d, id); if (S.prop !== "b") S.abierta = null; },
  poner(k, v) { const extra = poner(S.d, k, v); if (extra) di(extra); },
  sin(k) { S.d.dec[k] = { v: "", de: "yo" }; },
  agente(k) { S.d.dec[k] = { v: null, de: "agente" }; delete S.d.razon[k]; },
  otra(k) { const el = $(`[data-campo="otra:${k}"]`), v = el?.value.trim(); if (!v) return el?.focus(); el.value = ""; const hoy = S.d.dec[k].v; if (!(Array.isArray(hoy) && hoy.includes(v))) DO.poner(k, v); },
  arreglar(id, i) { const c = choques(S.d).find((x) => x.id === id); c.arreglos[i].hacer(); S.d.dejar = []; di("Listo: ya no chocan."); if (S.prop !== "b") S.abierta = null; },
  dejar(id) { S.d.dejar.push(id); di("Se queda así. Va anotado en las decisiones y en el prompt."); if (S.prop !== "b") S.abierta = null; },
  usarOtra() { S.d.carpeta = libre(S.d); if (S.prop !== "b") S.abierta = null; },
  abrirla() { di(`Aquí se abriría ${carpeta(S.d)}, en solo lectura, como hoy.`); },
  abrir(k) { S.abierta = S.abierta === k ? null : k; },
  cerrar() { S.abierta = null; },
  ir(k) { S.pantalla = "crear"; if (k === "nombre") { S.abierta = null; enfocar('[data-campo="nombre"]'); } else { S.abierta = k; S.mostrar = k; } },
  archivo(i) { S.archivo = +i; },
  revisar() { S.pantalla = "revisar"; S.archivo = 1; S.abierta = null; },
  volver() { S.pantalla = "crear"; },
  /** Lo que se escribe es lo que se mostró: se guarda tal cual. */
  aceptar() { S.hecho = archivos(S.d); S.pantalla = "creado"; S.abierta = null; di(`Creé ${carpeta(S.d)} con ${S.hecho.length} archivos.`); },
  async copiar() {
    const t = prompt(S.d); let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); try { ok = document.execCommand("copy"); } catch { /* sin permiso */ } a.remove(); }
    di(ok ? "Copié el prompt. Pégalo a tu agente." : "Aquí no hay permiso para copiar. En la aplicación, este botón lo copia."); draw();
  },
  igual(t) { di(t); },
};
DO.entrar = () => di("Sigues dentro del proyecto, como hoy: Proyecto, Cuaderno y Arquitectura.");
DO.cuaderno = () => di("Se abriría en el Cuaderno: es .ai-orchestra/cuaderno/prompts/empezar.md.");

/* ===== Campos ===== */
function escribir(campo, v) {
  const { d } = S, [que, k] = campo.split(":");
  if (que === "nombre") d.nombre = v; if (que === "trata") d.trata = v; if (que === "q") S.q = v;
  if (que === "carpeta") d.carpeta = v.trim() ? v : null; if (que === "razon") d.razon[k] = v; if (que === "min") ponerMinimo(d, k, v);
  return que !== "otra";
}
