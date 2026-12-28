"use strict";
/* Lo nuevo, igual en las tres propuestas: las tarjetas, lo que se puede hacer con ellas y lo que se lee al abrir una. Cada propuesta decide dónde va cada cosa. */
const VIEW = {}, DO = {};
function dockDeHoy(v, _, cls) { return v ? `<div class="views ${cls}">${v}</div>` : ""; }
const TIPOS = { hu: ["HU", "bookmark", "Historia de usuario"], tarea: ["Tarea", "square-check", "Tarea suelta"], falla: ["Falla", "bug", "Falla"] };
const PRIOS = { alta: ["Alta", "chevrons-up"], media: ["Media", "equal"], baja: ["Baja", "chevrons-down"] };
const LIGAS = { prompt: ["Prompt", "message-square-text", "notebook"], spec: ["Spec", "clipboard-check", "specs"], mockup: ["Mockup", "panels-top-left", "same"], tdd: ["TDD", "flask-conical", "same"], commit: ["Commit", "git-commit-horizontal", "same"] };
let W;
const clon = (x) => JSON.parse(JSON.stringify(x));
function llena(vacio = false) {
  W = { sigue: vacio ? 1 : 48, sigueE: vacio ? 1 : 6, columnas: clon(COLUMNAS), revisar: "revisar", epicas: vacio ? [] : clon(EPICAS), propuestas: vacio ? [] : clon(PROPUESTAS_AGENTE), extra: { sprints: false, puntos: false, limites: false, avance: false }, sprint: null,
    tarjetas: vacio ? [] : TARJETAS.map(([n, tipo, titulo, epica, col, prio, tags, x]) => clon({ n, tipo, titulo, epica, col, prio, tags, desc: "", criterios: [], tareas: [], enlaces: [], bloqueo: null, por: null, pts: null, ...x })) };
}
const tj = (n) => W.tarjetas.find((t) => t.n === +n), ep = (id) => W.epicas.find((e) => e.id === id), columna_ = (id) => W.columnas.find((c) => c.id === id);
const en = (col) => W.tarjetas.filter((t) => t.col === col), nombreCol = (id) => (id === "backlog" ? "Backlog" : columna_(id)?.nombre);
/** La última columna es siempre la de lo terminado; la otra, hasta donde llega un agente, se escoge. */
const hecho = () => W.columnas.at(-1).id, primera = () => W.columnas[0].id, estados = () => ["backlog", ...W.columnas.map((c) => c.id)];
const papel = (id) => (id === hecho() ? "hecho" : id === W.revisar ? "revisar" : null);
const llano = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/* ===== Buscar y filtrar ===== */
const filtra = () => S.q.trim() || S.fe || S.ft || S.fs;
const pasa = (t) => (!S.q.trim() || llano(`${t.titulo} ${TIPOS[t.tipo][0]} ${t.n} ${t.tags.join(" ")} ${ep(t.epica)?.titulo ?? ""} ${t.enlaces.map((x) => x[1]).join(" ")}`).includes(llano(S.q.trim()))) && (!S.fe || (S.fe === "sin" ? !t.epica : t.epica === S.fe)) && (!S.ft || t.tags.includes(S.ft)) && (!S.fs || (S.fs === "bloqueada" ? !!t.bloqueo : t.col === S.fs));
const etiquetas = () => [...new Set(W.tarjetas.flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b));
const op = (v, n, now) => `<option value="${esc(v)}" ${v === (now ?? "") ? "selected" : ""}>${esc(n)}</option>`;
const buscador = () => `<label class="busca">${I("search")}<input data-foco="q" data-q value="${esc(S.q)}" placeholder="Buscar" aria-label="Buscar una tarjeta" autocomplete="off"></label>`;
const selEpica = () => `<select class="filtro ${S.fe ? "on" : ""}" data-foco="fe" data-set="fe" aria-label="Filtrar por épica">${op("", "Todas las épicas", S.fe)}${W.epicas.map((e) => op(e.id, e.titulo, S.fe)).join("")}${op("sin", "Sin épica", S.fe)}</select>`;
const selTag = () => `<select class="filtro ${S.ft ? "on" : ""}" data-foco="ft" data-set="ft" aria-label="Filtrar por etiqueta">${op("", "Etiquetas", S.ft)}${etiquetas().map((x) => op(x, x, S.ft)).join("")}</select>`;
const selEstado = () => `<select class="filtro ${S.fs ? "on" : ""}" data-foco="fs" data-set="fs" aria-label="Filtrar por estado">${op("", "Todos los estados", S.fs)}${estados().map((c) => op(c, nombreCol(c), S.fs)).join("")}${op("bloqueada", "Bloqueadas", S.fs)}</select>`;
const cuantas = () => (filtra() ? `<span class="cuantas" role="status">${W.tarjetas.filter(pasa).length} de ${W.tarjetas.length}</span><button class="btn plain small" data-do="limpia" aria-label="Quitar filtros" title="Quitar filtros">${I("x")}Quitar filtros</button>` : "");
/** Dos preguntas distintas: cómo se ven las tarjetas (la vista, abajo) y qué las junta (esto). Cada vista recuerda la suya. */
const porEpica = () => S.grupo[S.prop] === "epica";
const agrupa = () => `<span class="agrupa" role="group" aria-label="Agrupar por"><small>Agrupar por</small><span class="seg">${[["estado", "Estado"], ["epica", "Épica"]].map(([k, n]) => `<button data-do="agrupa" data-a="${k}" data-foco="g-${k}" aria-pressed="${S.grupo[S.prop] === k}">${n}</button>`).join("")}</span></span>`;
const VISTAS = [["a", "Columnas", "square-kanban"], ["b", "Mesa", "shapes"], ["c", "Lista", "rows-3"]];
const vistasT = (chica = false) => VISTAS.map(([k, n, i]) => `<button class="nav" data-do="vista" data-a="${k}" data-foco="v-${k}" aria-label="${n}" title="${n}" aria-current="${S.prop === k ? "page" : "false"}">${I(i)}${!chica || S.prop === k ? n : ""}</button>`).join("");
const dockT = () => `<nav class="glass bar dock" aria-label="Vista">${vistasT()}</nav>`;
const filtros = (epica = true) => `${buscador()}${epica ? selEpica() : ""}${selTag()}${selEstado()}${cuantas()}`;

/* ===== Señales ===== */
/** Un círculo que se llena según qué tan lejos va: sirve con cualquier columna. */
function anillo(col) {
  if (col === "backlog") return `<svg class="anillo" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke-dasharray="2.2 2.5"/></svg>`;
  const i = W.columnas.findIndex((c) => c.id === col), p = i / (W.columnas.length - 1), a = p * 2 * Math.PI - Math.PI / 2;
  if (p === 1) return `<svg class="anillo hecho" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="m5 8.2 2.1 2.1L11 6.2"/></svg>`;
  return `<svg class="anillo ${papel(col) ?? ""}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/>${p ? `<path class="lleno" d="M8 8V4.2A3.8 3.8 0 ${p > .5 ? 1 : 0} 1 ${(8 + 3.8 * Math.cos(a)).toFixed(2)} ${(8 + 3.8 * Math.sin(a)).toFixed(2)}Z"/>` : ""}</svg>`;
}
const tipo = (t, nombre = true) => `<span class="tipo ${t.tipo}" title="${TIPOS[t.tipo][2]}">${I(TIPOS[t.tipo][1])}${nombre ? `${TIPOS[t.tipo][0]} ` : ""}${t.n}</span>`;
const deEpica = (id) => { const e = ep(id); return e ? `<span class="deepica" style="--tone:var(--${e.tono})"><i></i><span class="cut">${esc(e.titulo)}</span></span>` : ""; };
const prio = (t, nombre = false) => (t.prio ? `<span class="prio ${t.prio}" title="Prioridad ${PRIOS[t.prio][0].toLowerCase()}">${I(PRIOS[t.prio][1])}${nombre ? PRIOS[t.prio][0] : ""}</span>` : "");
const cuentaCr = (t) => (t.criterios.length ? `<span class="mini" title="Criterios cumplidos">${I("list-checks")}${t.criterios.filter((c) => c.ok).length}/${t.criterios.length}</span>` : "");
const puntos = (t) => (W.extra.puntos && t.pts ? `<span class="pts" title="${plural(t.pts, "punto", "puntos")}">${t.pts}</span>` : "");
const deAgente = (t) => t.por && t.por[0] !== "Tú";
const detenida = (t) => (t.bloqueo !== null ? `<span class="alto">${I("octagon-alert")}<span>${esc(t.bloqueo || "Bloqueada, sin razón escrita")}</span></span>` : "");
const suma = (l) => l.reduce((a, t) => a + (t.pts ?? 0), 0);
/** La tarjeta chica. Se arrastra de donde sea; Enter la abre. */
const tarjeta = (t, { estado = false, epica = true } = {}) => `<div class="tj ${t.tipo} ${S.abre === t.n ? "abierta" : ""} ${S.nueva === t.n ? "fresh" : ""} ${filtra() && !pasa(t) ? "lejos" : ""}" data-card="${t.n}" data-do="abre" data-a="${t.n}"><div class="tj-top">${tipo(t)}<span class="grow"></span>${prio(t)}${puntos(t)}</div><button class="tj-b" data-foco="t${t.n}" aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown">${esc(t.titulo)}</button>${detenida(t)}${papel(t.col) === "revisar" && t.por ? `<span class="dejo">${I(deAgente(t) ? "bot" : "user")}${esc(t.por[0])}, ${t.por[1]}</span>` : ""}<div class="tj-pie">${estado ? `<span class="estado">${anillo(t.col)}${esc(nombreCol(t.col))}</span>` : ""}${epica ? deEpica(t.epica) : ""}<span class="grow"></span>${cuentaCr(t)}</div></div>`;
const propuesta = (p) => `<div class="tj prop ${p.tipo}"><div class="tj-top">${tipo(p)}<span class="grow"></span><span class="dejo">${I("bot")}${esc(p.quien)}</span></div><b class="tj-b">${esc(p.titulo)}</b><p>${esc(p.motivo)}</p><div class="tj-pie">${deEpica(p.epica)}</div><div class="acts"><button class="btn primary small" data-do="acepta" data-a="${p.n}">${I("check")}Aceptar</button><button class="btn small" data-do="descarta" data-a="${p.n}">No</button></div></div>`;
const crea = (col, texto = "Agregar una tarjeta", epica = "") => `<form class="crea" data-crea="${col}" data-epica="${epica}">${I("plus")}<input data-foco="crea-${col}-${epica}" placeholder="${texto}" aria-label="${texto} en ${nombreCol(col)}" autocomplete="off"></form>`;
const barraAvance = (id) => { const l = W.tarjetas.filter((t) => t.epica === id), h = l.filter((t) => t.col === hecho()).length; return W.extra.avance && l.length ? `<span class="avance"><i style="--p:${Math.round((h / l.length) * 100)}%"></i><small>${h} de ${l.length}</small></span>` : ""; };

/* ===== Una tarjeta abierta, por partes ===== */
const F = {
  cabeza: (t) => `<div class="f-top">${tipo(t)}<select class="filtro" data-foco="f-tipo" data-campo="tipo" aria-label="Tipo">${Object.entries(TIPOS).map(([k, v]) => op(k, v[2], t.tipo)).join("")}</select><span class="grow"></span></div><textarea class="f-titulo" rows="1" data-foco="f-titulo" data-texto="titulo" aria-label="Título">${esc(t.titulo)}</textarea>`,
  mover: (t) => `<div class="f-mover" role="group" aria-label="Estado">${estados().map((c) => `<button data-do="lleva" data-a="${c}" data-foco="m-${c}" aria-pressed="${t.col === c}">${anillo(c)}${esc(nombreCol(c))}</button>`).join("")}</div>`,
  aviso: (t) => (papel(t.col) === "revisar" ? `<div class="f-aviso">${I(deAgente(t) ? "bot" : "eye")}<div class="grow"><b>${deAgente(t) ? `${esc(t.por[0])} la dejó aquí ${t.por[1]}` : "Lista para que la revises"}</b><small>${pendientes(t)}</small></div><button class="btn primary small" data-do="lleva" data-a="${hecho()}">${I("check")}Pasar a ${esc(nombreCol(hecho()))}</button></div>` : "") + (t.bloqueo !== null ? `<div class="f-aviso mal">${I("octagon-alert")}<label class="grow"><b>Bloqueada</b><input class="llano" data-foco="f-bloqueo" data-texto="bloqueo" value="${esc(t.bloqueo)}" placeholder="Por qué" aria-label="Por qué está bloqueada"></label><button class="btn small" data-do="bloquea">Quitar</button></div>` : ""),
  datos: (t) => `<div class="f-datos"><label>Épica<select class="field" data-foco="f-epica" data-campo="epica">${op("", "Ninguna", t.epica)}${W.epicas.map((e) => op(e.id, e.titulo, t.epica)).join("")}</select></label><label>Prioridad<select class="field" data-foco="f-prio" data-campo="prio">${op("", "Sin marcar", t.prio)}${Object.entries(PRIOS).map(([k, v]) => op(k, v[0], t.prio)).join("")}</select></label>${W.extra.puntos ? `<label>Puntos<input class="field" type="number" min="0" data-foco="f-pts" data-texto="pts" value="${t.pts ?? ""}"></label>` : ""}<div class="f-tags"><span>Etiquetas</span><div>${t.tags.map((x) => `<span class="tag">${esc(x)}<button data-do="quitaTag" data-a="${esc(x)}" aria-label="Quitar ${esc(x)}">${I("x")}</button></span>`).join("")}<form data-suma="tags"><input class="llano" data-foco="f-tag" list="tags" placeholder="Agregar" aria-label="Agregar una etiqueta" autocomplete="off"></form><datalist id="tags">${etiquetas().map((x) => `<option value="${esc(x)}">`).join("")}</datalist></div></div></div>`,
  desc: (t) => `<section><h3>De qué trata</h3>${editor("desc", t.desc, "Escribe de qué trata", t.tipo === "hu")}</section>`,
  lista: (t, k, titulo, agrega, vacio) => `<section><h3>${titulo}${t[k].length ? ` <small>${t[k].filter((c) => c.ok).length} de ${t[k].length}</small>` : ""}</h3><ul class="f-lista">${t[k].map((c, i) => `<li><button role="checkbox" aria-checked="${c.ok}" data-do="marca" data-a="${k}-${i}" data-foco="${k}-${i}" aria-label="${esc(c.t)}">${c.ok ? I("check") : ""}</button><textarea class="f-item" rows="1" data-foco="it-${k}-${i}" data-item="${k}-${i}" aria-label="${titulo}, ${i + 1}">${esc(c.t)}</textarea><span class="mango" data-mango="${k}-${i}" title="Arrastra para ordenar, o Alt y flechas">${I("grip-vertical")}</span><button class="x" data-do="borra" data-a="${k}-${i}" aria-label="Quitar: ${esc(c.t)}">${I("x")}</button></li>`).join("")}</ul><form class="crea" data-suma="${k}">${I("plus")}<input data-foco="suma-${k}" placeholder="${t[k].length ? agrega : vacio}" aria-label="${agrega}" autocomplete="off"></form></section>`,
  criterios: (t) => F.lista(t, "criterios", "Criterios de aceptación", "Agregar un criterio", "¿Cómo se sabe que está lista?"),
  tareas: (t) => (t.tipo === "tarea" ? "" : F.lista(t, "tareas", "Tareas", "Agregar una tarea", "Dividir en tareas")),
  enlaces: (t) => `<section><h3>Enlaces</h3><ul class="f-ligas">${t.enlaces.map(([k, x], i) => `<li><button data-do="${k === "spec" ? "section" : "same"}" data-a="specs">${I(LIGAS[k][1])}<span class="grow"><small>${LIGAS[k][0]}${k === "spec" && ESPECS[x] ? `: ${ESPECS[x][0]} de ${ESPECS[x][1]} tareas` : ""}</small>${k === "commit" ? `<code>${esc(x)}</code>` : esc(x)}</span></button><button class="x" data-do="borraLiga" data-a="${i}" aria-label="Quitar enlace a ${esc(x)}">${I("x")}</button></li>`).join("")}</ul><div class="f-ligar">${Object.entries(LIGAS).filter(([k]) => !t.enlaces.some(([x]) => x === k)).map(([k, v]) => `<button data-do="liga" data-a="${k}">${I("plus")}${v[0]}</button>`).join("")}</div></section>`,
  pie: (t) => `<div class="f-pie"><button class="btn primary" data-do="prompt" data-a="${t.n}" data-foco="prompt">${I("copy")}Copiar como prompt</button><span class="grow"></span>${t.bloqueo === null ? `<button class="btn plain" data-do="bloquea">${I("octagon-alert")}Bloquear</button>` : ""}<button class="icon-btn" data-do="quita" data-a="${t.n}" aria-label="Quitar la tarjeta" title="Quitar">${I("trash-2")}</button></div>`,
};
const pendientes = (t) => { const f = t.criterios.filter((c) => !c.ok).length; return f ? `${plural(f, "criterio sin marcar", "criterios sin marcar")}` : t.criterios.length ? "Todos los criterios marcados" : "Sin criterios escritos"; };
const cierraBtn = (amplia = true) => `${amplia ? `<button class="icon-btn f-amplia" data-do="amplia" data-foco="amplia" aria-label="${S.ancha ? "Regresar al lado" : "Ver en grande"}" title="${S.ancha ? "Regresar al lado" : "Ver en grande"}">${I(S.ancha ? "minimize-2" : "maximize-2")}</button>` : ""}<button class="icon-btn f-cierra" data-do="cierra" aria-label="Cerrar">${I("x")}</button>`;

const porAvance = (l) => [...l].sort((a, b) => W.columnas.findIndex((c) => c.id === b.col) - W.columnas.findIndex((c) => c.id === a.col));
const hechasBtn = (id, n, ver) => (n ? `<button class="hechas" data-do="hechas" data-a="${id}" data-foco="h-${id}" aria-expanded="${ver}">${anillo(hecho())}${plural(n, "hecha", "hechas")}${I(ver ? "chevron-up" : "chevron-down")}</button>` : "");
/** Una épica abierta: su objetivo y sus tarjetas, por estado. */
function fichaEpica(e) {
  const l = W.tarjetas.filter((t) => t.epica === e.id);
  return `<div class="f-top" style="--tone:var(--${e.tono})"><span class="tipo epica">${I("layers")}Épica ${e.n}</span><span class="grow"></span></div><textarea class="f-titulo" rows="1" data-foco="e-titulo" data-epi="titulo" aria-label="Nombre de la épica">${esc(e.titulo)}</textarea>${barraAvance(e.id)}<section><h3>Para qué</h3>${editor("objetivo", e.objetivo, "Escribe para qué es")}</section>
${[...W.columnas].reverse().map((c) => c.id).concat("backlog").sort((a, b) => (a === hecho()) - (b === hecho())).map((c) => { const x = l.filter((t) => t.col === c); return x.length ? `<section><h3 class="conanillo">${anillo(c)}${esc(nombreCol(c))} <small>${x.length}</small></h3><ul class="e-lista">${x.map((t) => `<li><button data-do="abre" data-a="${t.n}" data-foco="e${t.n}">${tipo(t)}<span class="grow">${esc(t.titulo)}</span>${t.bloqueo !== null ? `<span class="alto solo" title="Bloqueada">${I("octagon-alert")}</span>` : ""}${prio(t)}</button></li>`).join("")}</ul></section>` : ""; }).join("")}<section>${crea("backlog", "Agregar una HU a esta épica", e.id)}</section>`;
}

const listaEpicas = () => `<h2 class="title">Épicas</h2><ul class="e-lista">${W.epicas.map((e) => `<li><button data-do="abreE" data-a="${e.id}"><span class="tipo epica" style="--tone:var(--${e.tono})">${I("layers")}${e.n}</span><span class="grow">${esc(e.titulo)}${barraAvance(e.id)}</span><small>${W.tarjetas.filter((t) => t.epica === e.id).length}</small></button></li>`).join("") || "<li><p>Todavía no hay. Una épica junta varias HU del mismo tema.</p></li>"}</ul><button class="btn small" data-do="nuevaE">${I("plus")}Nueva épica</button>`;
/** La ficha en grande: en la Mesa siempre; en las otras dos, al ampliarla. */
const hoja = (t, e, amplia) => `<div class="velo" data-do="${amplia ? "amplia" : "cierra"}"></div><article class="panel hoja" aria-label="${t ? "Tarjeta" : "Épica"}">${cierraBtn(amplia)}${t ? `<div class="scroll hoja-dos" data-keep="ficha-${t.n}"><div>${F.cabeza(t)}${F.aviso(t)}${F.desc(t)}${F.criterios(t)}${F.tareas(t)}</div><div>${F.mover(t)}${F.datos(t)}${F.enlaces(t)}</div></div>${F.pie(t)}` : `<div class="scroll" data-keep="ficha-${e.id}">${fichaEpica(e)}</div>`}</article>`;
/* ===== Sprint ===== */
function banda() {
  if (!W.extra.sprints) return "";
  if (!W.sprint) return `<form class="banda" data-sprint>${I("flag")}<input class="field" name="nombre" data-foco="sprint" placeholder="Nombre del sprint" aria-label="Nombre del sprint"><input class="field grow" name="objetivo" placeholder="Qué quieres lograr" aria-label="Objetivo del sprint"><button class="btn primary small">Empezar</button></form>`;
  const l = W.tarjetas.filter((t) => t.col !== "backlog"), h = l.filter((t) => t.col === hecho() && t.sprint !== "antes");
  const total = l.filter((t) => t.sprint !== "antes"), pts = W.extra.puntos;
  return `<div class="banda">${I("flag")}<p class="grow"><b>${esc(W.sprint.nombre)}</b> <span>${esc(W.sprint.objetivo)}</span></p><span class="mini">${W.sprint.fin ? `Hasta el ${W.sprint.fin}` : ""}</span><span class="mini"><b>${pts ? `${suma(h)} de ${suma(total)} puntos` : `${h.length} de ${total.length}`}</b></span><button class="btn small" data-do="modal" data-a="sprint">Terminar</button></div>`;
}

/* ===== Lo que se abre encima ===== */
const ENLACE_TXT = { prompt: "Prompt", spec: "Spec", mockup: "Mockup aprobado", tdd: "TDD", commit: "Commit" };
function textoPrompt(t) {
  const e = ep(t.epica), falta = t.tareas.filter((x) => !x.ok);
  return [`<tarea tarjeta="${t.n}">\n${t.titulo}${t.desc ? `\n\n${t.desc}` : ""}\n</tarea>`,
    e && `<contexto titulo="Épica: ${e.titulo}">\n${e.objetivo || "Sin objetivo escrito."}\n</contexto>`,
    t.bloqueo !== null && `<contexto titulo="Está bloqueada">\n${t.bloqueo || "No se anotó por qué."}\n</contexto>`,
    falta.length && `<instrucciones titulo="Tareas que faltan">\n${falta.map((x) => `- ${x.t}`).join("\n")}\n</instrucciones>`,
    t.enlaces.length && `<contexto titulo="Lee antes">\n${t.enlaces.map(([k, x]) => `- ${ENLACE_TXT[k]}: ${x}`).join("\n")}\n</contexto>`,
    t.criterios.length && `<terminado-cuando>\n${t.criterios.map((x) => `- ${x.t}`).join("\n")}\n</terminado-cuando>`,
    `<al-terminar>\nDeja la tarjeta ${t.n} en «${nombreCol(W.revisar)}» con \`ai-orchestra work ${t.n} --to "${nombreCol(W.revisar)}"\`. A «${nombreCol(hecho())}» la paso yo.\n</al-terminar>`].filter(Boolean).join("\n\n");
}
const tinta = (s) => esc(s).replace(/(&lt;\/?[a-z-]+(?: [a-z]+=&quot;.*?&quot;)?&gt;)/g, "<b>$1</b>");
const EXTRAS = [["sprints", "Sprints", "Un periodo con su objetivo. Apagado, el trabajo es un flujo continuo."], ["puntos", "Puntos", "Qué tan grande es cada tarjeta."], ["limites", "Límite por estado", "Avisa si se juntan de más. No impide mover."], ["avance", "Avance por épica", "Cuántas van hechas."]];
const MODAL = {
  prompt() { const t = tj(S.modalA); return `<h2 class="title">Copiar ${TIPOS[t.tipo][0]} ${t.n} como prompt</h2><p>Esto recibe tu agente. Copiarlo no mueve la tarjeta.</p><div class="exact scroll texto" data-purpose="contexto" tabindex="0" data-keep="prompt">${tinta(textoPrompt(t))}</div><div class="acts end"><button class="btn plain" data-do="cierraModal">Cerrar</button><button class="btn" data-do="same">${I("book-open")}Abrir en el Cuaderno</button><button class="btn primary" data-do="copia" data-foco="copia">${I("copy")}Copiar</button></div>`; },
  ajusta() {
    return `<h2 class="title">Estados</h2><p>Son las columnas cuando agrupas por estado. Cámbiales el nombre, el orden o agrega otros. Dos papeles siempre tienen lugar: hasta dónde llega un agente y qué es lo terminado.</p><ol class="cols-ed">${W.columnas.map((c, i) => { const p = papel(c.id), ult = i === W.columnas.length - 1; return `<li>${anillo(c.id)}<input class="field" data-foco="cn-${c.id}" data-colnombre="${c.id}" value="${esc(c.nombre)}" aria-label="Nombre de la columna ${i + 1}">${W.extra.limites && !ult ? `<input class="field lim" type="number" min="1" data-foco="cl-${c.id}" data-collimite="${c.id}" value="${c.limite ?? ""}" placeholder="Sin límite" aria-label="Límite de ${esc(c.nombre)}">` : ""}<span class="papel">${p === "hecho" ? `${I("user")}Terminado: solo tú` : p === "revisar" ? `${I("bot")}Hasta aquí llega un agente` : `<button class="link" data-do="papel" data-a="${c.id}">Que un agente llegue hasta aquí</button>`}</span><button class="icon-btn" data-do="subeCol" data-a="${c.id}" data-foco="cs-${c.id}" aria-label="Antes" ${i === 0 || ult ? "disabled" : ""}>${I("arrow-up")}</button><button class="icon-btn" data-do="bajaCol" data-a="${c.id}" data-foco="cb-${c.id}" aria-label="Después" ${i >= W.columnas.length - 2 ? "disabled" : ""}>${I("arrow-down")}</button><button class="icon-btn" data-do="quitaCol" data-a="${c.id}" aria-label="Quitar ${esc(c.nombre)}" ${p ? `disabled title="Tiene un papel: dáselo antes a otra"` : `title="Quitar: sus tarjetas pasan a la de antes"`}>${I("x")}</button></li>`; }).join("")}</ol><form class="crea" data-nuevacol>${I("plus")}<input data-foco="nuevacol" placeholder="Agregar un estado" aria-label="Agregar un estado" autocomplete="off"></form>
<h2 class="title sep">Opcional</h2><ul class="extras">${EXTRAS.map(([k, n, d]) => `<li><span class="grow"><b id="x-${k}">${n}</b><small>${d}</small></span><button class="switch" role="switch" aria-checked="${W.extra[k]}" aria-labelledby="x-${k}" data-do="extra" data-a="${k}" data-foco="x-${k}"><i></i></button></li>`).join("")}</ul><div class="acts end"><button class="btn primary" data-do="cierraModal">Listo</button></div>`;
  },
  sprint() { const f = W.tarjetas.filter((t) => !["backlog", hecho()].includes(t.col)).length; return `<h2 class="title">Terminar ${esc(W.sprint.nombre)}</h2><p>${f ? `Quedan ${plural(f, "tarjeta", "tarjetas")} sin terminar. ¿Dónde siguen?` : "Todo quedó terminado."}</p><div class="acts end"><button class="btn plain" data-do="cierraModal">Cancelar</button>${f ? `<button class="btn" data-do="finSprint" data-a="backlog">Regresarlas al backlog</button><button class="btn primary" data-do="finSprint" data-a="sigue">Dejarlas en el tablero</button>` : `<button class="btn primary" data-do="finSprint" data-a="sigue">Terminar</button>`}</div>`; },
};
const modal = () => (S.modal ? `<div class="veil" data-do="cierraModal"></div><div class="panel ask modal-${S.modal}" role="dialog" aria-modal="true" aria-label="${{ prompt: "Copiar como prompt", ajusta: "Estados y opciones", sprint: "Terminar el sprint" }[S.modal]}">${MODAL[S.modal]()}</div>` : "");

/* ===== Lo que se puede hacer ===== */
let antes = null;
const guarda = () => { antes = clon(W); };
function mueve(n, col, ante = null, quien = "Tú") {
  const t = tj(n); if (!t) return; const de = t.col; guarda();
  W.tarjetas.splice(W.tarjetas.indexOf(t), 1);
  const i = ante === "fin" ? -1 : ante ? W.tarjetas.findIndex((x) => x.n === +ante) : col === hecho() || papel(col) === "revisar" ? W.tarjetas.findIndex((x) => x.col === col) : -1;
  W.tarjetas.splice(i < 0 ? W.tarjetas.length : i, 0, t); t.col = col;
  if (de !== col) { t.por = [quien, "ahora"]; const f = t.criterios.filter((c) => !c.ok).length; say(`${TIPOS[t.tipo][0]} ${t.n} pasó a «${nombreCol(col)}»${col === hecho() && f ? `, con ${plural(f, "criterio sin marcar", "criterios sin marcar")}` : ""}.`, ["deshace", ""]); }
  S.nueva = n = t.n;
}
function agrega(col, titulo, epica = "") {
  guarda(); const t = { n: W.sigue++, tipo: "hu", titulo, epica: epica || null, col, prio: null, tags: [], desc: "", criterios: [], tareas: [], enlaces: [], bloqueo: null, por: null, pts: null };
  const m = titulo.match(/^(falla|tarea|hu)\s*:\s*(.+)/i); if (m) { t.tipo = m[1].toLowerCase(); t.titulo = m[2]; }
  if (S.fe && S.fe !== "sin" && !epica) t.epica = S.fe; W.tarjetas.push(t); S.nueva = t.n; return t;
}
function ponEpica(n, id) { const t = tj(n), e = id === "sin" ? null : id; if (t.epica === e) return; guarda(); t.epica = e; say(`${TIPOS[t.tipo][0]} ${t.n} ahora es de «${e ? ep(e).titulo : "Sin épica"}».`, ["deshace", ""]); }
const act = () => tj(S.abre);
const EJEMPLO = { prompt: "avisar-bicicleta-lista", spec: "specs/002-avisos-de-entrega", mockup: "Aviso en el teléfono, versión 2", tdd: "Cambio 10", commit: "9c2e7ab Último commit" };
Object.assign(DO, {
  vista(v) { S.prop = v; S.bl = false; if (v === "b") S.ancha = false; if (v !== "a" && S.epi === "*") S.epi = null; }, agrupa(k) { S.grupo[S.prop] = k; S.pos = {}; S.px = S.py = 0; }, amplia() { S.ancha = !S.ancha; },
  huDe(x) { at(S.now).section = "work"; limpiaVista(); S.prop = "a"; S.q = x; },
  abre(n) { if (arrastro) return; S.abre = +n; S.epi = null; S.bl = false; }, abreE(id) { S.epi = id; S.abre = null; S.bl = false; },
  cierra() { const n = S.abre; S.abre = S.epi = null; S.focus = n ? `[data-foco="t${n}"]` : null; },
  lleva(c) { mueve(S.abre, c); }, limpia() { S.q = ""; S.fe = S.ft = S.fs = null; S.focus = '[data-foco="q"]'; },
  marca(a) { const [k, i] = a.split("-"); act()[k][i].ok = !act()[k][i].ok; }, borra(a) { const [k, i] = a.split("-"); guarda(); act()[k].splice(i, 1); S.focus = `[data-foco="suma-${k}"]`; },
  quitaTag(x) { act().tags = act().tags.filter((y) => y !== x); S.focus = '[data-foco="f-tag"]'; },
  liga(k) { act().enlaces.push([k, EJEMPLO[k]]); say("Aquí se escoge de una lista. En el mockup se puso uno de ejemplo."); }, borraLiga(i) { act().enlaces.splice(i, 1); },
  bloquea() { const t = act(); t.bloqueo = t.bloqueo === null ? "" : null; if (t.bloqueo !== null) S.focus = '[data-foco="f-bloqueo"]'; },
  quita(n) { guarda(); const t = tj(n); W.tarjetas = W.tarjetas.filter((x) => x !== t); S.abre = null; say(`Se quitó ${TIPOS[t.tipo][0]} ${t.n}. Lo que enlazaba no cambió.`, ["deshace", ""]); },
  deshace() { if (antes) { W = antes; antes = null; S.toast = ""; if (S.abre && !act()) S.abre = null; if (S.epi && !ep(S.epi)) S.epi = null; } },
  acepta(n) { guarda(); const p = W.propuestas.find((x) => x.n === +n); W.propuestas = W.propuestas.filter((x) => x !== p); const { quien, motivo, ...r } = p; W.tarjetas.unshift({ desc: motivo, tareas: [], enlaces: [], bloqueo: null, por: null, pts: null, ...clon(r), col: "backlog" }); S.nueva = p.n; say(`Aceptada. ${TIPOS[p.tipo][0]} ${p.n} está en el backlog.`, ["deshace", ""]); },
  descarta(n) { guarda(); W.propuestas = W.propuestas.filter((x) => x.n !== +n); say("Descartada.", ["deshace", ""]); },
  modal(m) { S.modal = m; }, prompt(n) { S.modal = "prompt"; S.modalA = +n; S.focus = '[data-foco="copia"]'; }, cierraModal() { S.modal = null; },
  copia() { const ta = document.createElement("textarea"); ta.value = textoPrompt(tj(S.modalA)); document.body.append(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch {} ta.remove(); S.modal = null; say(ok ? "Copiado. La tarjeta sigue donde estaba." : "En este mockup no se pudo copiar, pero así se vería."); },
  papel(id) { guarda(); W.revisar = id; }, extra(k) { W.extra[k] = !W.extra[k]; },
  subeCol(id) { const i = W.columnas.findIndex((c) => c.id === id); W.columnas.splice(i - 1, 0, W.columnas.splice(i, 1)[0]); }, bajaCol(id) { const i = W.columnas.findIndex((c) => c.id === id); W.columnas.splice(i + 1, 0, W.columnas.splice(i, 1)[0]); },
  quitaCol(id) { guarda(); const i = W.columnas.findIndex((c) => c.id === id), a = i ? W.columnas[i - 1].id : W.columnas[1].id, l = en(id), n = nombreCol(id); l.forEach((t) => { t.col = a; }); W.columnas.splice(i, 1); say(`Se quitó «${n}»${l.length ? `. ${plural(l.length, "tarjeta pasó", "tarjetas pasaron")} a «${nombreCol(a)}»` : ""}.`, ["deshace", ""]); },
  finSprint(a) { guarda(); const n = W.sprint.nombre; W.tarjetas.forEach((t) => { if (t.col === hecho()) t.sprint = "antes"; else if (a === "backlog") t.col = "backlog"; }); W.sprint = null; S.modal = null; say(`Terminó ${n}.`, ["deshace", ""]); },
  nuevaE() { const e = { id: `e${W.sigueE}`, n: W.sigueE++, titulo: "Épica nueva", tono: ["blue", "plum", "orange", "green", "ochre", "red"][W.epicas.length % 6], objetivo: "" }; W.epicas.push(e); DO.abreE(e.id); S.focus = '[data-foco="e-titulo"]'; S.elige = true; },
  fuera(a) { S.fe = S.fe === a ? null : a; }, bl() { S.bl = !S.bl; },
  agente() { const t = W.tarjetas.find((x) => W.columnas.findIndex((c) => c.id === x.col) === W.columnas.findIndex((c) => c.id === W.revisar) - 1 && x.bloqueo === null); if (!t) return say("No hay ninguna justo antes de donde llega un agente."); mueve(t.n, W.revisar, null, "Claude Code"); },
});

/* ===== Arrastrar, igual con ratón, lápiz o dedo ===== */
let toma = null, arrastro = false;
const suelta_ = () => { toma?.sombra?.remove(); $(".aqui")?.remove(); $$(".sobre").forEach((e) => e.classList.remove("sobre")); $(".tomada")?.classList.remove("tomada"); document.body.classList.remove("moviendo"); toma = null; };
document.addEventListener("pointerdown", (e) => {
  arrastro = false; const c = e.target.closest?.("[data-card]"); if (!c || e.button || e.target.closest("input, textarea, select") || (e.pointerType === "touch" && !c.closest(".mesa"))) return;
  toma = { c, n: c.dataset.card, x: e.clientX, y: e.clientY };
});
document.addEventListener("pointermove", (e) => {
  if (!toma) return;
  if (!toma.sombra) {
    if (Math.hypot(e.clientX - toma.x, e.clientY - toma.y) < 6) return;
    const r = toma.c.getBoundingClientRect(); toma.dx = toma.x - r.left; toma.dy = Math.min(toma.y - r.top, 40); toma.sombra = toma.c.cloneNode(true); toma.sombra.removeAttribute("data-card"); toma.sombra.classList.add("sombra"); toma.sombra.style.width = `${Math.min(r.width, 320)}px`; if (r.width > 320) toma.dx = Math.min(toma.dx, 160);
    app.append(toma.sombra); toma.c.classList.add("tomada"); document.body.classList.add("moviendo"); getSelection()?.removeAllRanges(); arrastro = true;
  }
  const a = app.getBoundingClientRect(); toma.sombra.style.transform = `translate(${e.clientX - a.left - toma.dx}px, ${e.clientY - a.top - toma.dy}px) rotate(1.5deg)`;
  const z = document.elementFromPoint(e.clientX, e.clientY), d = z?.closest("[data-drop]"); $$(".sobre").forEach((x) => x !== d && x.classList.remove("sobre")); $(".aqui")?.remove(); toma.d = d; toma.ante = null; if (!d) return; d.classList.add("sobre");
  if ("orden" in d.dataset) { const otras = $$("[data-card]", d).filter((x) => x !== toma.c), s = otras.find((x) => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }), l = document.createElement("div"); l.className = "aqui"; toma.ante = s?.dataset.card ?? null; s ? s.before(l) : otras.length ? otras.at(-1).after(l) : (d.querySelector("[data-fin]") ?? d).append(l); }
  const v = d.closest(".scroll") ?? $(".scroll", d); if (v) { const r = v.getBoundingClientRect(); if (e.clientY < r.top + 36) v.scrollTop -= 12; if (e.clientY > r.bottom - 36) v.scrollTop += 12; } const h = $(".tablero", app); if (h) { const r = h.getBoundingClientRect(); if (e.clientX > r.right - 40) h.scrollLeft += 14; if (e.clientX < r.left + 40) h.scrollLeft -= 14; }
});
document.addEventListener("pointerup", () => {
  if (!toma?.sombra) return void (toma = null); const { n, d, ante } = toma; suelta_(); setTimeout(() => { arrastro = false; }, 0); if (!d) return draw();
  const [que, id] = d.dataset.drop.split(":"), t = tj(n);
  if (que === "epi" && S.prop === "a") return void (ponEpica(n, id), t.col === "backlog" && mueve(n, primera()), S.nueva = t.n, S.focus = `[data-foco="t${n}"]`, draw());
  if (que === "col") mueve(n, id, "orden" in d.dataset ? ante ?? "fin" : null); else { guarda(); const e = id === "sin" ? null : id; if (t.epica !== e) { t.epica = e; say(`${TIPOS[t.tipo][0]} ${t.n} ahora es de «${e ? ep(e).titulo : "Sin épica"}».`, ["deshace", ""]); } if (t.col === "backlog" && S.prop === "b") mueve(n, primera()); }
  S.nueva = t.n; S.focus = `[data-foco="t${n}"]`; draw();
});
document.addEventListener("pointercancel", suelta_);
/** Shift y flechas: a los lados cambia de columna; arriba y abajo, de lugar. */
function conTeclas(e, n) {
  if (S.prop === "a" && porEpica() && tj(n).col !== "backlog" && /Left|Right/.test(e.key)) { const g = [...W.epicas.map((x) => x.id), "sin"], i = g.indexOf(tj(n).epica ?? "sin") + (e.key === "ArrowLeft" ? -1 : 1); if (!g[i]) return false; ponEpica(n, g[i]); S.focus = `[data-foco="t${n}"]`; return true; }
  const t = tj(n), l = estados(), i = l.indexOf(t.col), hermanas = en(t.col).filter(pasa), j = hermanas.indexOf(t);
  if (e.key === "ArrowRight" && l[i + 1]) mueve(n, l[i + 1]); else if (e.key === "ArrowLeft" && l[i - 1]) mueve(n, l[i - 1]);
  else if (e.key === "ArrowUp" && j > 0) mueve(n, t.col, hermanas[j - 1].n); else if (e.key === "ArrowDown" && j < hermanas.length - 1) mueve(n, t.col, hermanas[j + 2]?.n ?? "fin"); else return false;
  S.focus = `[data-foco="t${n}"]`; return true;
}
