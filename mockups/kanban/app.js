"use strict";
/* Lo que la aplicación ya tiene, resumido: los proyectos abiertos y sus secciones. Lo nuevo empieza en trabajo.js. */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n, c = "") => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ===== Estado ===== */
const S = { prop: "a", sit: "aldia", variante: null, mode: "light", narrow900: false, open: [], now: null, per: {}, git: {}, gone: new Set(), loading: new Set(), extra: {}, menu: null, toast: "" };
const P = (id) => S.extra[id] ?? PROYECTOS[id];
/** Dónde se quedó cada proyecto. Al volver a su pestaña todo sigue igual. */
const at = (id) => (S.per[id] ??= { section: "project", view: "canvas", sel: null, prop: 0, saved: P(id).prompt[1], draft: P(id).prompt[1], waiting: [...P(id).proposals] });
const isDirty = (id) => id !== "new" && at(id).draft !== at(id).saved;
const unsaved = (id) => (isDirty(id) ? [`El prompt «${P(id).prompt[0]}»`] : []);
const folderOf = (id) => P(id).path.split("/").at(-2);
const repeated = (id) => S.open.some((o) => o !== id && o !== "new" && P(o).name === P(id).name);
/** Cómo se dice en voz alta o en un aviso. */
const fullName = (id) => (id === "new" ? "Abrir otro proyecto" : repeated(id) ? `${P(id).name}, de ${folderOf(id)}` : P(id).name);
/** Para poco espacio: se corta en medio, porque dos nombres largos suelen empezar igual. El corte lo mide `fitName`. */
function shortName(id) {
  const { name } = P(id);
  return repeated(id) ? `<span class="name two"><span>${esc(name)}</span><small class="cut">${esc(folderOf(id))}</small></span>` : `<span class="name cut" data-name="${esc(name)}">${esc(name)}</span>`;
}
function fitName(el) {
  const { name } = el.dataset, tail = name.length > 14 && name.includes("-") ? name.split("-").at(-1) : "";
  if (!tail || tail.length > 9) return;
  for (let k = name.length - tail.length; el.scrollWidth > el.clientWidth && k > 3; k--) el.textContent = `${name.slice(0, k).replace(/-$/, "")}…${tail}`;
}

/* ===== Lo pendiente: los mismos íconos que ya usa la barra ===== */
function pending(id) {
  if (id === "new" || S.gone.has(id) || S.loading.has(id)) return { unsaved: 0, proposals: 0, issues: 0, error: false };
  const { issues } = P(id);
  return { unsaved: unsaved(id).length, proposals: at(id).waiting.length, issues: issues.length, error: issues.some(([s]) => s === "error") };
}
const total = (ids) => ids.map(pending).reduce((a, b) => ({ unsaved: a.unsaved + b.unsaved, proposals: a.proposals + b.proposals, issues: a.issues + b.issues, error: a.error || b.error }), { unsaved: 0, proposals: 0, issues: 0, error: false });
const signs = (p, numbers = true) => `<span class="signs">${p.unsaved ? '<i class="unsaved"></i>' : ""}${p.proposals ? `<span class="sign brand">${I("inbox")}${numbers ? p.proposals : ""}</span>` : ""}${p.issues ? `<span class="sign ${p.error ? "error" : ""}">${I("triangle-alert")}${numbers ? p.issues : ""}</span>` : ""}</span>`;
const wordsOf = (p) => [p.unsaved && ["", '<i class="unsaved"></i>', "Sin guardar"], p.proposals && ["brand", I("inbox"), plural(p.proposals, "propuesta", "propuestas")], p.issues && [p.error ? "error" : "", I("triangle-alert"), plural(p.issues, "problema", "problemas")]].filter(Boolean);
const signWords = (id) => {
  if (S.gone.has(id)) return `<span class="sign error">${I("unlink")}No se encuentra</span>`;
  if (S.loading.has(id)) return `<span class="sign">${I("circle-dashed", "spin")}Leyendo</span>`;
  return wordsOf(pending(id)).map(([c, icon, text]) => `<span class="sign ${c}">${icon}${text}</span>`).join("");
};
const spoken = (id) => [fullName(id), ...(S.gone.has(id) ? ["no se encuentra"] : S.loading.has(id) ? ["leyendo"] : wordsOf(pending(id)).map(([, , t]) => t.toLowerCase()))].join(", ");

/* ===== La barra de hoy ===== */
const isNarrow = () => S.stageWidth < 1180;
const many = () => S.open.length > 1;
function topbar(id, left) {
  const p = P(id), v = at(id), narrow = isNarrow(), n = pending(id), sections = [["project", "Proyecto", "boxes"], ["notebook", "Cuaderno", "book-open"], ["architecture", "Arquitectura", "workflow"], ...(p.specs ? [["specs", "Specs", "clipboard-check"]] : []), ["tests", "Pruebas", "flask-conical"], ["mockups", "Mockups", "panels-top-left"], ["work", "Trabajo", "square-kanban"]];
  return `<header class="topbar"><div class="left">${left}</div>
<nav class="glass bar" aria-label="Secciones">${sections.map(([s, name, icon]) => `<button class="nav" data-do="section" data-a="${s}" aria-label="${name}" ${v.section === s ? 'aria-current="page"' : ""}>${I(icon)}${!narrow || v.section === s ? name : ""}${s === "work" ? insignia(id) : ""}</button>`).join("")}</nav>
<div class="glass bar">${VIEW[S.prop].boton?.(id) ?? ""}<button class="nav" data-do="same" data-a="buscar" aria-label="Buscar">${I("search")}${narrow ? "" : "Buscar"} <kbd>Ctrl K</kbd></button><button class="nav tight" data-do="menu" data-a="issues" aria-expanded="${S.menu === "issues"}" aria-label="Problemas: ${n.issues}">${I(n.issues ? "triangle-alert" : "check")}<span class="count ${n.error ? "error" : ""}">${n.issues}</span></button><button class="nav tight" data-do="section" data-a="proposals" aria-label="Propuestas: ${n.proposals}" ${v.section === "proposals" ? 'aria-current="page"' : ""}>${I("inbox")}${n.proposals ? `<span class="count brand">${n.proposals}</span>` : ""}</button>
${S.menu === "issues" ? `<div class="menu" style="top:54px;right:0;width:380px;padding:4px 14px">${p.issues.map(issueRow).join("") || '<p style="padding:10px 0">Sin problemas en las guías.</p>'}</div>` : ""}</div></header>`;
}
const issueRow = ([sev, text, why]) => `<div class="issue ${sev}">${I("triangle-alert")}<div><p>${esc(text)}</p><small>${esc(why)}</small></div></div>`;
const lockTag = () => (isNarrow() ? "" : `<span class="tag">${I("lock")}Solo lectura</span>`);
/** El botón del proyecto, con el menú que ya tiene. */
function projectButton(id, { name = true, others = false } = {}) {
  const rest = RECIENTES.filter((r) => r !== id && r !== "coro").slice(0, 6);
  return `<button class="glass bar project" data-do="menu" data-a="project" aria-expanded="${S.menu === "project"}" aria-label="Menú de ${esc(fullName(id))}">${I("folder-open")}${name ? `<b class="cut">${esc(P(id).name)}</b>` : lockTag()}${I("chevron-down")}${name ? lockTag() : ""}</button>
${S.menu === "project" ? `<div class="menu" style="top:54px;left:0;width:300px">${others ? `<h3>Abrir otro, sin cerrar este</h3>${rest.map((r) => `<button data-do="open" data-a="${r}"><span class="cut">${esc(P(r).name)}</span></button>`).join("")}<button data-do="pickFolder">${I("folder-open")}Abrir otra carpeta</button>` : `<p class="where"><b>${esc(P(id).name)}</b><small>${esc(P(id).path)}</small></p>`}<button class="last" data-do="same">${I("settings-2")}Ajustes</button><button data-do="same">${I("circle-arrow-up")}Actualizar AI Orchestra</button></div>` : ""}`;
}

/* ===== Las secciones de hoy ===== */
const TONES = { Py: "blue", Ts: "blue", Ja: "orange", Gd: "plum", Ht: "orange", d: "blue", t: "ochre", c: "gray" };
const ICONS = { g: "compass", d: "file-text", t: "database", c: "folder" };
function tile([kind, name, about], path, sel) {
  const cls = kind === "g" ? "guide" : kind === "d" ? "leaf" : kind === "c" ? "folder" : kind === "t" ? "" : "code";
  return `<button class="tile ${cls}" style="--tone:var(--${TONES[kind] ?? "gray"})" data-do="sel" data-a="${esc(path)}" aria-pressed="${sel === path}"><span class="tile-head"><span class="tile-badge">${ICONS[kind] ? I(ICONS[kind]) : kind === "Ht" ? "&lt;&gt;" : kind}</span><span class="grow"><b>${esc(name)}</b><small>${esc(about)}</small></span></span></button>`;
}
function projectSection(id) {
  const p = P(id), v = at(id), guides = p.map.flatMap(([f, list]) => list.filter(([k]) => k === "g").map(([, n]) => (f ? `${f}/${n}` : n))), found = v.sel && p.map.flatMap(([f, list]) => list.map((t) => [f ? `${f}/${t[1]}` : t[1], t])).find(([path]) => path === v.sel);
  const kinds = [["g", "compass"], ["d", "file-text"], ["t", "database"]].map(([k, icon]) => [icon, p.map.flatMap(([, l]) => l).filter(([x]) => x === k).length]).filter(([, n]) => n);
  if (v.view === "reading") return `<div class="reading sheet"><h1>${esc(guides[0] ?? "README.md")}</h1><p>${esc(p.name)}: ${esc(p.prompt[1])}</p><p>Antes de cambiar algo, lee la guía de la carpeta donde vas a trabajar.</p></div>${viewsDock(v, "")}`;
  return `<div class="tiles">${p.map.map(([folder, list]) => (folder ? `<div class="area"><header>${I("folder")}<span class="cut">${esc(folder)}</span></header>${list.map((t) => tile(t, `${folder}/${t[1]}`, v.sel)).join("")}</div>` : `<div class="roots">${list.map((t) => tile(t, t[1], v.sel)).join("")}</div>`)).join("")}</div>
<div class="glass tools" role="toolbar" aria-label="Herramientas del lienzo">${["mouse-pointer-2", "hand", "", "list-filter", "shapes", "network", "", "bot", "maximize"].map((t) => (t ? `<button class="icon-btn" data-do="same" aria-label="Herramienta" ${["mouse-pointer-2", "shapes", "network"].includes(t) ? 'aria-pressed="true"' : ""}>${I(t)}</button>` : "<i></i>")).join("")}</div>
<aside class="panel inspect col"><header>${found ? `<h2 class="title">${esc(found[1][1])}</h2><small>${esc(found[0])}</small>` : `<h2 class="title">${esc(p.name)}</h2><small>${p.files} archivos</small>`}</header><div class="scroll body" data-keep="inspect-${id}">${found ? `<p>${esc(found[1][2])}. Es lo que elegiste antes de cambiar de proyecto: sigue elegido al volver.</p><button class="btn" style="justify-self:start" data-do="sel" data-a="${esc(v.sel)}">Ver el proyecto</button>` : `<div><h3>Lo que recibe un agente aquí, en orden</h3><ol class="steps">${guides.slice(0, 1).map((g, i) => `<li><span class="number">${i + 1}</span><span><b>${esc(g)}</b><small>La de la raíz del proyecto</small></span></li>`).join("") || "<li><small>Nada: falta una guía en la raíz.</small></li>"}</ol></div><div><h3>Problemas <small>${p.issues.length}</small></h3>${p.issues.map(issueRow).join("") || "<p>Sin problemas en las guías.</p>"}</div>`}</div></aside>${viewsDock(v, `<div class="glass bar kinds">${kinds.map(([icon, n]) => `<span>${I(icon)}<small>${n}</small></span>`).join("")}</div>`)}`;
}
const vistas = (list, now) => `<nav class="glass bar" aria-label="Vista">${list.map(([id, name, icon]) => `<button class="nav" ${id === "canvas" || id === "reading" ? `data-do="view" data-a="${id}"` : 'data-do="same"'} aria-label="${name}" title="${name}" aria-pressed="${now === id}">${I(icon)}${!isNarrow() || now === id ? name : ""}</button>`).join("")}</nav>`;
const viewsDock = (v, before) => VIEW[S.prop].dock(vistas([["canvas", "Lienzo", "network"], ["tiles", "Cuadros", "shapes"], ["reading", "Lectura", "scroll-text"], ["index", "Índice", "signpost"]], v.view), before, v.view);
const status = (id) => (isDirty(id) ? '<span class="tag warning"><i class="unsaved"></i>Sin guardar</span>' : `<span class="tag">${I("check")}Guardado</span>`);
const resultOf = (id) => `&lt;tarea&gt;\n${esc(at(id).draft)}\n&lt;/tarea&gt;`;
function notebookSection(id) {
  const [title] = P(id).prompt;
  return `<div class="notebook"><aside class="panel col"><div class="head"><b>Piezas</b><small>Toca una para agregarla.</small></div><div class="scroll" style="padding:8px">${PIEZAS.map(([purpose, icon, name, about]) => `<button class="piece-row" data-purpose="${purpose}" data-do="same">${I(icon)}<span><b>${name}</b><small>${about}</small></span></button>`).join("")}</div></aside>
<main class="sheet col"><div class="head row"><h1 class="title grow">${esc(title)}</h1><span data-status>${status(id)}</span><button class="btn small" data-do="save" data-save ${isDirty(id) ? "" : "disabled"}>Guardar</button></div><div class="write"><span class="purpose" data-purpose="tarea">${I("message-square-text")}Tarea</span><textarea data-draft aria-label="Tarea" spellcheck="false">${esc(at(id).draft)}</textarea></div></main>
<aside class="panel col"><div class="head"><b>Lo que recibe el agente</b></div><div class="exact scroll" data-purpose="tarea" style="padding:14px 16px" data-result>${resultOf(id)}</div></aside></div>${VIEW[S.prop].dock(vistas([["lienzo", "Lienzo", "network"], ["documento", "Documento", "file-text"], ["bitacora", "Bitácora", "notebook-pen"]], "documento"), "", "reading")}`;
}
function architectureSection(id) {
  const { bands } = P(id);
  if (!bands) return `<div class="sheet lone"><h2 class="title">Arquitectura</h2><p>Este proyecto todavía no tiene diagrama. Lo hace un agente, por fuera, y aquí se muestra.</p></div>`;
  return `<div class="layers">${bands.map(([name, about, parts]) => `<div class="layer"><div><b>${name}</b><small>${about}</small></div>${parts.map(([icon, n, a]) => `<div class="tile"><div class="tile-head"><span class="tile-badge">${I(icon)}</span><span class="grow"><b>${n}</b><small>${a}</small></span></div></div>`).join("")}</div>`).join("")}</div>`;
}
/** Lo nuevo en Specs: cuántas de sus HU están hechas. Se cuenta con las tarjetas; la spec no se toca. */
function huDeSpec(n) { const l = (TRABAJO[S.now]?.tarjetas ?? []).filter((t) => t.enlaces.some(([k, x]) => k === "spec" && x.startsWith(`specs/${n}`))); if (!l.length) return ""; const h = l.filter((t) => t.col === TRABAJO[S.now].columnas.at(-1).id).length; return `<button class="link hudespec" data-do="huDe" data-a="specs/${n}">${I("bookmark")}${h} de ${l.length} HU hechas</button>`; }
const specsSection = () => `<div class="lanes"><div class="lane"><span></span><small>Qué se quiere</small><small>Cómo se va a hacer</small><small>En qué orden</small></div>${[["001", "Registro de bicicletas", "2 historias", "Revisado", 100], ["002", "Avisos de entrega", "3 historias", "1 duda por aclarar", 44], ["003", "Cobro en línea", "2 dudas por aclarar", "", 0]].map(([n, name, a, b, done]) => `<div class="lane"><span><small>${n}</small><b>${name}</b>${huDeSpec(n)}</span><div class="tile leaf" style="--tone:var(--blue)"><b>Spec</b><small>${a}</small></div>${b ? `<div class="tile leaf" style="--tone:var(--blue)"><b>Plan</b><small>${b}</small></div><div class="tile leaf" style="--tone:var(--blue)"><b>Tareas</b><div class="phases" style="margin-top:7px"><span style="--n:1;--p:${done}%"></span></div></div>` : '<div class="nothing">Después</div><div class="nothing">Después</div>'}</div>`).join("")}</div>`;
function proposalsSection(id) {
  const v = at(id), list = v.waiting, x = list[Math.min(v.prop, list.length - 1)];
  if (!x) return `<div class="sheet lone"><h2 class="title">Sin propuestas por revisar</h2><p>Cuando un agente proponga un cambio en ${esc(P(id).name)}, sale aquí.</p></div>`;
  const page = (name, text, cls = "") => `<div class="sheet ${cls}"><div class="head"><b>${name}</b></div><div class="exact" style="padding:14px 18px">${text ? esc(text) : '<span style="color:var(--soft)">Todavía no existe.</span>'}</div></div>`;
  return `<div class="decide-page"><aside class="panel">${list.map((y, i) => `<button data-do="proposal" data-a="${i}" ${y === x ? 'aria-current="true"' : ""}><b>${esc(y.title)}</b><small>${esc(y.who)}, ${esc(y.file)}</small></button>`).join("")}</aside><div class="pair">${page("Hoy", x.before)}${page("Propuesta", x.after, "proposed")}</div></div>
<div class="glass bar decide"><button class="btn plain" data-do="decide" data-a="no">Descartar</button><button class="btn primary" data-do="decide" data-a="si">${I("check")}Aceptar</button></div>`;
}
const SECTIONS = { project: projectSection, notebook: notebookSection, architecture: architectureSection, specs: specsSection, proposals: proposalsSection };
const inside = (id) => SECTIONS[at(id).section](id) + ({ specs: () => VIEW[S.prop].dock(vistas([["recorrido", "Recorrido", "route"], ["lista", "Lista", "list-checks"], ["lado", "Lado a lado", "layers"]], "recorrido"), "", "reading"), architecture: () => VIEW[S.prop].dock("", "", "reading"), proposals: () => VIEW[S.prop].dock("", "", "corner") }[at(id).section]?.() ?? "");

