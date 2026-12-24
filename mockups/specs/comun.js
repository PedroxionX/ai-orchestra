"use strict";
/* Lo que comparten las tres vistas: leer las specs, armar el texto y las secciones que ya existen.
   Cada página define P: su nombre, sus secciones y cómo dibuja las specs. */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n, c = "") => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1).replaceAll("-", " ");
const ICON = { comando: "terminal", tarea: "message-square-text", contexto: "map", instrucciones: "list-checks", restricciones: "shield", rol: "user-round", entrega: "package", "terminado-cuando": "circle-check-big" };
const purpose = (p, extra = "") => `<span class="purpose" data-purpose="${p}">${I(ICON[p])}${upper(p)}${extra}</span>`;

/* ===== Leer los archivos ===== */
const inline = (s) => esc(s).replace(/\[NEEDS CLARIFICATION: ([^\]]+)\]/g, '<span class="doubt">Falta aclarar: $1</span>').replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/, <b>(Cuando|Entonces)<\/b>/g, ",<br><b>$1</b>");
function blocks(text) {
  const out = [], L = text.split("\n"); let top = true;
  for (let i = 0; i < L.length; i++) {
    const l = L[i], line = i + 1; let m; if (!l.trim()) continue;
    if (l.startsWith("```")) { const a = []; while (++i < L.length && !L[i].startsWith("```")) a.push(L[i]); out.push({ t: "pre", line, text: a.join("\n") }); }
    else if ((m = /^(#{1,3}) (.*)/.exec(l))) { if (m[1].length > 1) top = false; out.push({ t: `h${m[1].length}`, line, raw: l, text: m[2] }); }
    else if ((m = /^- \[([ xX])\] (?:([A-Z]+\d+) )?((?:\[[^\]]+\] )*)(.*)/.exec(l))) out.push({ t: "task", line, raw: l, done: m[1] !== " ", id: m[2] ?? "", marks: [...m[3].matchAll(/\[([^\]]+)\]/g)].map((x) => x[1]), text: m[4] });
    else if ((m = /^- \*\*([A-Z]+-\d+)\*\*: (.*)/.exec(l))) out.push({ t: "req", line, raw: l, id: m[1], text: m[2] });
    else if ((m = /^- (.*)/.exec(l))) out.push({ t: "li", line, raw: l, text: m[1] });
    else if ((m = /^(\d+)\. (.*)/.exec(l))) out.push({ t: "ol", line, raw: l, n: m[1], text: m[2] });
    else if (top && (m = /^\*\*([^*]+)\*\*: (.*)/.exec(l))) out.push({ t: "kv", line, raw: l, id: m[1], text: m[2] });
    else out.push({ t: "p", line, raw: l, text: l });
  }
  return out;
}
const IDS = ["001", "002", "003", "004", "F13"], MAIN = [["spec.md", "Spec"], ["plan.md", "Plan"], ["tasks.md", "Tareas"]];
const CONSTITUTION = ".specify/memory/constitution.md", ACTIVE = "003";
const FOLDER = Object.fromEntries(IDS.map((id) => [id, Object.keys(DOCS).find((p) => p.endsWith("/spec.md") && p.includes(`/${id}-`)).slice(0, -8)]));
const read = (path) => (S.scene === "vacio" && path === CONSTITUTION ? PLANTILLA : DOCS[path]);
const docName = (path) => MAIN.find(([f]) => path.endsWith(`/${f}`))?.[1] ?? (path === CONSTITUTION ? "Constitución" : path.replace(/^specs\/(features\/)?([^/]+-[^/]+\/)?/, ""));
/** Todo sale de los archivos. Lo que no se puede saber se queda en `null`. */
function look(id) {
  const folder = FOLDER[id], has = (f) => DOCS[`${folder}/${f}`], spec = has("spec.md"), all = Object.keys(DOCS).filter((p) => p.startsWith(`${folder}/`));
  const doubts = [...spec.matchAll(/\[NEEDS CLARIFICATION: ([^\]]+)\]/g)].map((m) => m[1]), phases = []; let next = null, total = 0, done = 0;
  for (const b of blocks(has("tasks.md") ?? "")) {
    if (b.t === "h2") phases.push({ name: b.text, total: 0, done: 0 });
    if (b.t !== "task") continue;
    const f = phases.at(-1); total++; f.total++; if (b.done) { done++; f.done++; } else next ??= { ...b, phase: phases.length };
  }
  const files = all.map((p) => DOCS[p]).join("\n"), touches = ["servicios/reservas", "servicios/tarifas", "web"].filter((d) => files.includes(`${d}/`) || files.includes(`\`${d}\``));
  const s = { id, folder, name: spec.split("\n")[0].replace(/^# Spec: /, ""), docs: all, extra: all.filter((p) => !MAIN.some(([f]) => p === `${folder}/${f}`)), doubts, plan: !!has("plan.md"), list: !!has("tasks.md"), total, done, phases: phases.filter((f) => f.total), next, touches, moved: MOVIDA[id] };
  const go = (step, why, short) => Object.assign(s, { step, why, short });
  if (!s.plan) doubts.length ? go("clarify", `La spec tiene ${plural(doubts.length, "duda marcada", "dudas marcadas")}. Conviene resolverlas antes del plan.`, `${plural(doubts.length, "duda", "dudas")} por aclarar`) : go("plan", "Hay spec y todavía no hay plan.", "Sin plan todavía");
  else if (!s.list) go("tasks", "Ya hay plan y todavía no existe tasks.md.", "Con plan, sin tareas");
  else if (!total) go(null, "tasks.md no tiene casillas: es un índice que lleva a otros archivos. Con eso no se puede saber cuánto va ni qué sigue.", "Tareas sin casillas");
  else if (done < total) go("implement", `Van ${done} de ${total} tareas. Sigue ${next.id}, en la fase ${next.phase} de ${s.phases.length}.`, `${done} de ${total} tareas`);
  else go("converge", `Las ${total} tareas están marcadas. Eso dice el archivo; este paso comprueba que el código lo cumpla.`, `${done} de ${total} tareas`);
  s.group = s.step === null ? "Sin avance claro" : s.step === "converge" ? "Terminadas" : s.plan ? "En curso" : "Recién escritas";
  return s;
}
const GROUPS = ["En curso", "Recién escritas", "Sin avance claro", "Terminadas"];
const grouped = () => GROUPS.map((g) => [g, IDS.map(look).filter((s) => s.group === g)]).filter(([, l]) => l.length);
const phases = (s) => (s.total ? `<div class="phases" role="img" aria-label="${s.done} de ${s.total} tareas">${s.phases.map((f) => `<span style="--n:${f.total};--p:${(100 * f.done) / f.total}%"></span>`).join("")}</div>` : s.list ? '<div class="phases unknown" role="img" aria-label="Avance desconocido"></div>' : "");
/** Las guías que recibe Claude Code al trabajar en esta spec. */
function guides(s) {
  const rows = [...GUIAS.raiz, ...(s?.touches ?? []).map((t) => GUIAS[t]).filter(Boolean)]; let n = 0;
  return `<ol class="guides">${rows.map(([path, why, off]) => `<li class="${off ? "off" : ""}"><span>${off ? I("eye-off") : ++n}</span><span><code>${path}</code><small>${why}</small></span></li>`).join("")}</ol>${s && !s.touches.length ? '<small>Esta spec todavía no dice qué archivos toca.</small>' : ""}`;
}

/* ===== El texto que se copia ===== */
/** El comando va primero y sin etiqueta: si no, el agente no lo reconoce. Todo lo demás lleva la suya, en la misma línea la primera. */
function parts(p) {
  const s = p.spec && look(p.spec), own = [];
  if (p.kind === "fix") {
    const path = p.path, later = MAIN.map(([f]) => f).filter((f, i) => i > MAIN.findIndex(([x]) => path?.endsWith(x)) && DOCS[`${s.folder}/${f}`]);
    own.push({ purpose: "tarea", tag: "tarea", text: `Corrige \`${path}\` según mis comentarios. Cambia solo lo que piden y deja lo demás igual.${later.length ? ` Si algo obliga a cambiar ${later.map((f) => `\`${f}\``).join(" o ")}, dímelo y no lo toques.` : ""}` });
    own.push({ purpose: "instrucciones", tag: 'instrucciones titulo="Comentarios"', text: p.notes.map((n, i) => `${i + 1}. Línea ${n.line}${n.under ? `, en «${n.under}»` : ""}:\n   > ${n.quote}\n   ${n.text}`).join("\n\n") });
  } else if (p.step) {
    const where = s ? ` Trabaja en ${s.folder}.${p.spec === ACTIVE ? "" : ` Usa SPECIFY_FEATURE_DIRECTORY=${s.folder}, porque Spec Kit tiene activa otra.`}` : p.ask?.trim() ? ` ${p.ask.trim()}` : "";
    own.push({ purpose: "comando", cmd: `/speckit-${p.step}`, text: where.trim() });
  }
  return own.concat(p.pieces.map((n) => { const x = PIEZAS.find((q) => q.name === n); return { purpose: x.purpose, tag: `${x.purpose} pieza="${n}"`, text: x.text }; }));
}
const close = (tag) => tag.split(" ")[0];
const exactText = (p) => parts(p).map((x) => (x.cmd ? x.cmd + (x.text ? ` <tarea>\n${x.text}\n</tarea>` : "") : `<${x.tag}>\n${x.text}\n</${close(x.tag)}>`)).join("\n\n") + "\n";
const exactHtml = (p) => !canCopy(p) && p.step !== "specify" ? `<div class="exact" style="color:var(--soft)">${p.kind === "fix" ? "Todavía no hay comentarios." : "Escoge un paso y aquí sale el texto."}</div>` : `<div class="exact">${parts(p).map((x) => `<div data-purpose="${x.purpose}">${x.cmd ? `<span class="cmd">${x.cmd}</span>${x.text ? ` <b>&lt;tarea&gt;</b>\n${esc(x.text)}\n<b>&lt;/tarea&gt;</b>` : ""}` : `<b>&lt;${esc(x.tag)}&gt;</b>\n${esc(x.text)}\n<b>&lt;/${close(x.tag)}&gt;</b>`}</div>`).join("\n")}</div>`;
const prepare = (spec, step, extra = {}) => ({ kind: "step", spec, step: step ?? (spec ? look(spec).step : "specify"), pieces: [], ...extra });
const notesOf = (path) => S.notes.filter((n) => n.path === path).sort((a, b) => a.line - b.line);
const fix = (spec, path) => ({ kind: "fix", spec, path, notes: notesOf(path), pieces: [] });
const nameOf = (p) => (p.kind === "fix" ? `Corregir ${docName(p.path).toLowerCase()}` : (PASOS[p.step]?.[0] ?? "Escoge el paso")) + (p.spec ? `: ${look(p.spec).name}` : "");

/* ===== Un documento. Se lee con formato; el texto exacto siempre está a un clic ===== */
function documentHtml(path, { after = () => "", mark = () => "" } = {}) {
  const text = read(path), spec = IDS.find((id) => path.startsWith(`${FOLDER[id]}/`)), can = path.endsWith(".md") && spec;
  if (S.exact || !path.endsWith(".md")) return `<div class="lines">${text.split("\n").map((l) => `<div>${esc(l) || " "}</div>`).join("")}</div>`;
  let under = "", counts = null; const list = blocks(text);
  const next = path.endsWith("/tasks.md") && spec ? look(spec).next?.line : 0;
  return `<div class="doc">${list.map((b, i) => {
    if (b.t === "pre") return `<pre>${esc(b.text)}</pre>`;
    if (/^h[23]$/.test(b.t)) { under = b.text; if (b.t === "h2") { const t = []; for (let j = i + 1; j < list.length && list[j].t !== "h2"; j++) if (list[j].t === "task") t.push(list[j]); counts = t.length ? [t.filter((x) => x.done).length, t.length] : null; } }
    const noted = notesOf(path).some((n) => n.line === b.line), writing = S.writing?.path === path && S.writing.line === b.line;
    const cls = `b ${noted ? "noted" : ""} ${b.line === next ? "now" : ""} ${S.fresh === `${path}:${b.line}` ? "fresh" : ""}`;
    const say = can ? `<button class="say" data-do="write" data-a="${path}" data-b="${b.line}" data-under="${esc(under)}" title="Comentar esta línea" aria-label="Comentar la línea ${b.line}">${I("message-square-plus")}</button>` : "";
    const inner = { h1: () => `<h1 class="${cls}">${inline(b.text)}${say}</h1>`, h2: () => `<h2 class="${cls}">${inline(b.text)}${counts ? `<small>${counts[0]} de ${counts[1]}</small>` : ""}${say}</h2>`, h3: () => `<h3 class="${cls}">${inline(b.text)}${say}</h3>`,
      kv: () => `<div class="${cls} meta-line"><b>${b.id}:</b> <span>${inline(b.text)}</span></div>`, req: () => `<div class="${cls} req"><code>${b.id}</code><span>${inline(b.text)}</span>${say}</div>`, li: () => `<div class="${cls} li"><i></i><span>${inline(b.text)}</span>${say}</div>`, ol: () => `<div class="${cls} li"><em>${b.n}.</em><span>${inline(b.text)}</span>${say}</div>`,
      task: () => `<div class="${cls} task ${b.done ? "done" : ""}"><span class="box" role="img" aria-label="${b.done ? "Hecha" : "Pendiente"}">${b.done ? I("check") : ""}</span><code>${b.id}</code><span>${inline(b.text)}${b.marks.map((m) => `<span class="tag" ${m === "P" ? 'title="Se puede hacer a la vez que otras"' : ""}>${m}</span>`).join("")}${b.line === next ? '<span class="tag brand">Sigue esta</span>' : ""}</span>${say}</div>`,
      p: () => `<p class="${cls}">${inline(b.text)}${say}</p>` }[b.t]();
    return `<div data-line="${b.line}">${mark(b)}${inner}${writing ? composer() : ""}${after(b, path)}</div>`;
  }).join("")}</div>`;
}
const composer = () => `<div class="write"><textarea class="field" rows="2" id="say" data-type="draft" placeholder="Qué hay que cambiar aquí" aria-label="Tu comentario">${esc(S.draft)}</textarea><div><button class="btn primary small" data-do="saveNote">Comentar</button><button class="btn plain small" data-do="cancelNote">Cancelar</button></div></div>`;
const noteHtml = (n) => `<div class="note">${I("message-square-text")}<span class="grow">${esc(n.text)}</span><button class="icon-btn" data-do="dropNote" data-a="${n.id}" title="Quitar" aria-label="Quitar el comentario">${I("x")}</button></div>`;
const formats = () => `<div class="seg" role="group" aria-label="Cómo verlo"><button data-do="exact" data-a="" aria-pressed="${!S.exact}">Con formato</button><button data-do="exact" data-a="1" aria-pressed="${S.exact}">Texto exacto</button></div>`;

/* ===== Piezas para agregar al texto ===== */
const pieceChips = (p) => p.pieces.map((n) => { const x = PIEZAS.find((q) => q.name === n); return `<div class="chip" data-purpose="${x.purpose}"><div class="chip-name">${I(ICON[x.purpose])}<b>${n}</b>${purpose(x.purpose).replace(/<svg.*?<\/svg>/, "")}<span class="grow"></span><button class="icon-btn" data-do="piece" data-a="${n}" aria-label="Quitar ${n}" title="Quitar">${I("x")}</button></div>${x.options ? `<div class="chip-options">${x.options.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join("")}</div>` : ""}</div>`; }).join("");
const pieceRows = (p) => PIEZAS.filter((x) => !p.pieces.includes(x.name)).map((x) => `<button class="piece-row" data-purpose="${x.purpose}" data-do="piece" data-a="${x.name}">${I("puzzle")}<span class="grow"><b>${x.name}</b><small>${x.about}</small></span><span class="tag">${I(x.own ? "folder" : "user")}${x.own ? "Del proyecto" : "Personal"}</span></button>`).join("");
const otherSteps = (p, side = "") => `<span style="position:relative"><button class="btn plain small" data-do="menu" data-a="steps" aria-expanded="${S.menu === "steps"}">Otro paso${I("chevron-down")}</button>${S.menu === "steps" ? `<div class="menu" style="top:32px;${side || "right:0"};width:330px">${Object.entries(PASOS).filter(([id]) => (p.spec ? !["constitution", "specify"].includes(id) : ["constitution", "specify"].includes(id))).map(([id, [name, about]]) => `<button data-do="step" data-a="${id}" ${id === p.step ? 'aria-current="true"' : ""}><span><b>${name}</b><small>${about}</small></span></button>`).join("")}</div>` : ""}</span>`;
const askBox = (p) => (p.kind === "step" && p.step === "specify" ? `<label><b>¿Qué quieres construir?</b><textarea class="field" rows="4" id="ask" data-type="ask" style="margin-top:6px" placeholder="Por ejemplo: que recepción vea qué cuartos faltan de limpiar">${esc(p.ask ?? "")}</textarea></label>` : "");
const emptyConstitution = () => (S.scene === "vacio" ? `<div class="tip">${I("triangle-alert")}<div><b>La constitución sigue siendo la plantilla.</b> Sin principios, el plan no tiene contra qué revisarse. <button class="link" data-do="step" data-a="constitution">Llenarla primero</button></div></div>` : "");
const canCopy = (p) => p.kind === "fix" ? p.notes.length > 0 : !!p.step && (p.step !== "specify" || !!p.ask?.trim());
const copyButton = (p) => `<button class="btn primary" data-do="copy" ${canCopy(p) ? "" : "disabled"}>${I("copy")}Copiar</button>`;

/* ===== Las secciones que ya existen. Solo se les agrega cómo llegar a las specs ===== */
const SCENES = { mirador: "mirador", vacio: "faro-boletos", sin: "recetario" };
const topbar = () => `<header class="topbar"><div><button class="glass bar" style="gap:8px;padding-left:12px" data-do="menu" data-a="projects" aria-expanded="${S.menu === "projects"}">${I("folder-open")}<b>${SCENES[S.scene]}</b>${I("chevron-down")}<span class="tag">${I("lock")}Solo lectura</span></button>${S.menu === "projects" ? `<div class="menu" style="top:54px;left:0"><h3>Otros proyectos</h3>${Object.entries(SCENES).map(([id, n]) => `<button data-do="scene" data-a="${id}" ${id === S.scene ? 'aria-current="true"' : ""}><span><b>${n}</b><small>${{ mirador: "Con cinco specs", vacio: "Spec Kit recién instalado, sin specs", sin: "No usa Spec Kit" }[id]}</small></span></button>`).join("")}<button data-do="settings" class="last">${I("settings-2")}<b>Ajustes</b></button></div>` : ""}</div>
<nav class="glass bar" aria-label="Secciones">${[["project", "Proyecto", "boxes"], ["notebook", "Cuaderno", "book-open"], ["architecture", "Arquitectura", "workflow"], ...(kit() ? [["specs", "Specs", "clipboard-check"]] : [])].map(([id, n, i]) => `<button class="nav" data-do="section" data-a="${id}" ${S.section === id ? 'aria-current="page"' : ""}>${I(i)}${n}</button>`).join("")}</nav>
<div class="glass bar"><button class="nav" data-do="same">${I("search")}Buscar <kbd>Ctrl K</kbd></button><button class="nav" style="padding:0 8px" data-do="same" aria-label="Problemas: 4">${I("triangle-alert")}<span class="count error">4</span></button><button class="nav" style="padding:0 8px" data-do="same" aria-label="Propuestas">${I("inbox")}</button></div></header>`;
const dock = (views, now) => `<nav class="glass bar dock" aria-label="Vistas">${views.map(([id, n, i]) => `<button class="nav" data-do="view" data-a="${id}" ${id === now ? 'aria-current="page"' : ""}>${I(i)}${n}</button>`).join("")}</nav>`;
const projectDock = (now) => dock([["canvas", "Lienzo", "network"], ["tiles", "Cuadros", "shapes"], ["reading", "Lectura", "scroll-text"], ["index", "Índice", "signpost"]], now);
const bookDock = (now) => dock([["canvas", "Lienzo", "network"], ["document", "Documento", "file-text"], ["log", "Bitácora", "notebook-pen"]], now);

const specsDock = () => `<nav class="glass bar dock" aria-label="Vistas de las specs">${VIEWS.map(([id, n, i]) => `<button class="nav" data-do="look" data-a="${id}" ${id === P.view ? 'aria-current="page"' : ""}>${I(i)}${n}</button>`).join("")}</nav>`;
/* ===== Ajustes: lo que hoy está en el menú del proyecto, y si se muestran las specs ===== */
const MODES = [["system", "Como el sistema"], ["light", "Claro"], ["dark", "Oscuro"]], PALETTES = [["", "Laguna", "#00726f"], ["cobalt", "Cobalto", "#2450bd"], ["plum", "Ciruela", "#86285f"], ["graphite", "Grafito", "#5b676b"]];
const settings = () => `<div class="veil" data-do="settings"></div><section class="panel settings" role="dialog" aria-modal="true" aria-label="Ajustes"><header><h2 class="title grow">Ajustes</h2><button class="icon-btn" data-do="settings" aria-label="Cerrar">${I("x")}</button></header>
<h3>Apariencia</h3><div class="set-row"><span>Modo</span><div class="seg" role="group" aria-label="Modo">${MODES.map(([id, n]) => `<button data-do="theme" data-a="${id}" aria-pressed="${S.mode === id}">${n}</button>`).join("")}</div></div><div class="set-row"><span>Paleta</span><div class="seg" role="group" aria-label="Paleta">${PALETTES.map(([id, n, c]) => `<button data-do="palette" data-a="${id}" aria-pressed="${S.palette === id}"><i style="background:${c}"></i>${n}</button>`).join("")}</div></div>
<h3>Spec Kit</h3><div class="set-row"><span><label for="kit">Mostrar las specs</label><small>Agrega la sección Specs en los proyectos que usan Spec Kit. En los demás no cambia nada.</small></span><button class="switch" id="kit" role="switch" aria-checked="${S.on}" data-do="kit"><i></i></button></div><p class="set-now">${I(S.scene === "sin" || !S.on ? "eye-off" : "clipboard-check")}${S.scene === "sin" ? `${SCENES.sin} no usa Spec Kit.` : S.on ? `${SCENES[S.scene]} usa Spec Kit: ${S.scene === "mirador" ? "cinco specs" : "todavía sin specs"}.` : "Apagado. Tus comentarios siguen guardados."}</p></section>`;
const kit = () => S.on && S.scene !== "sin";
const openSpec = (s, text = "Abrir la spec") => `<button class="btn primary" data-do="open" data-a="${s.id}">${I("clipboard-check")}${text}</button>`;
function project() {
  const on = kit(), list = on && S.scene === "mirador" ? IDS.map(look) : [], s = list.find((x) => x.id === S.pick);
  const leaf = (x, y, w, name, about, cls = "", icon = "file-text") => `<div class="at" style="left:${x}px;top:${y}px;width:${w}px"><div class="tile ${cls}"><div class="tile-head"><span class="tile-badge">${I(icon)}</span><span class="grow"><b>${name}</b><small>${about}</small></span></div></div></div>`;
  return `<div class="map"><svg><path d="M330 135 H300"/><path d="M200 156 C200 220 190 230 190 262"/></svg>
${leaf(110, 112, 190, "AGENTS.md", "Raíz del proyecto", "guide", "compass")}${leaf(330, 112, 190, "CLAUDE.md", "Raíz del proyecto", "guide", "compass")}${leaf(110, 270, 190, "docs", "6 archivos", "folder", "folder")}${leaf(330, 270, 190, "servicios", "12 archivos", "folder", "folder")}${leaf(110, 356, 190, "web", "4 archivos", "folder", "folder")}${S.scene !== "sin" ? leaf(330, 356, 190, ".specify", "14 archivos", "folder", "folder") : ""}
${!on && S.scene !== "sin" ? leaf(560, 112, 190, "specs", S.scene === "mirador" ? "24 archivos" : "vacía", "folder", "folder") : ""}${on ? `<div class="area" style="left:560px;top:104px;width:430px;height:${list.length ? 408 : 104}px"><header>${I("folder")}specs <small>${list.length ? "24 archivos" : "vacía"}</small></header>${list.length ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px 14px;padding:12px 14px">${list.map((x) => `<button class="tile folder" data-do="pick" data-a="${x.id}" aria-pressed="${S.pick === x.id}"><span class="tile-head"><span class="tile-badge">${I("clipboard-check")}</span><span class="grow"><b>${x.folder.split("/").at(-1)}</b><small>${x.short}</small></span></span></button>`).join("")}</div>` : '<small style="padding:4px 14px;display:block">Todavía no hay ninguna spec.</small>'}</div>` : ""}</div>
<aside class="panel inspect col"><header>${s ? `<h2 class="title">${s.folder.split("/").at(-1)}</h2><small>${s.docs.length} archivos en ${s.folder.split("/").slice(0, -1).join("/")}</small>` : `<h2 class="title">${SCENES[S.scene]}</h2><small>${S.scene === "mirador" ? 53 : 31} archivos</small>`}</header><div class="scroll body">
${s ? `<div><b>Es una spec: ${esc(s.name)}</b><p style="margin:2px 0 9px">${s.why}</p>${phases(s)}</div><div>${openSpec(s)}</div><div><b>Lo que recibe un agente aquí, en orden</b><div style="margin-top:6px">${guides(s)}</div></div>`
  : `<div><b>Lo que recibe un agente aquí, en orden</b><div style="margin-top:6px">${guides(null)}</div></div>${list.length ? `<div><b>Specs</b><p>${plural(list.filter((x) => x.group === "En curso").length, "va", "van")} en curso. ${plural(list.filter((x) => x.doubts.length).length, "tiene", "tienen")} dudas por aclarar.</p><button class="btn" style="margin-top:8px" data-do="specs">${I("clipboard-check")}Ver las specs</button></div>` : on ? `<div><b>Usa Spec Kit y todavía no tiene specs</b><button class="btn" style="margin-top:8px" data-do="specs">${I("clipboard-check")}Escribir la primera</button></div>` : ""}`}</div></aside>${projectDock("canvas")}`;
}
function architecture() {
  const list = kit() ? IDS.map(look) : [], part = { reservas: ["Reservas", "servicios/reservas"], web: ["Web", "web"], tarifas: ["Tarifas", "servicios/tarifas"] }[S.part], hits = part ? list.filter((s) => s.touches.includes(part[1])) : [];
  if (S.scene !== "mirador") return `<div class="sheet" style="position:absolute;inset:96px auto auto 50%;transform:translateX(-50%);width:min(620px,90%);padding:20px 22px"><h2 class="title">Arquitectura</h2><p>Este proyecto todavía no tiene diagrama. Lo hace un agente, por fuera, y aquí se muestra.</p></div>`;
  const box = (id, badge, name, about) => { const n = list.filter((s) => s.touches.includes({ reservas: "servicios/reservas", web: "web", tarifas: "servicios/tarifas" }[id])).length; return `<button class="tile" data-do="part" data-a="${id}" aria-pressed="${S.part === id}"><span class="tile-head"><span class="tile-badge">${badge}</span><span class="grow"><b>${name}</b><small>${about}${n ? ` · ${plural(n, "spec", "specs")}` : ""}</small></span></span></button>`; };
  const still = (icon, name, about) => `<div class="tile"><div class="tile-head"><span class="tile-badge">${I(icon)}</span><span class="grow"><b>${name}</b><small>${about}</small></span></div></div>`;
  return `<div class="bands"><div class="band"><div><b>Quién lo usa</b><small>Recepción todo el día; huéspedes desde su teléfono.</small></div>${still("monitor", "Recepción", "Navegador")}${still("user-round", "Huéspedes", "Web o teléfono")}</div><div class="band"><div><b>Pantalla</b><small>Una sola aplicación para ambos.</small></div><span></span>${box("web", "Ts", "Web", "React")}</div><div class="band"><div><b>Servicios</b><small>Reservas manda.</small></div>${box("tarifas", "Py", "Tarifas", "Python")}${box("reservas", "Ja", "Reservas", "Java")}</div><div class="band"><div><b>Datos</b><small>Cada servicio tiene su base.</small></div>${still("database", "Datos de reservas", "PostgreSQL")}<span></span></div></div>
<aside class="panel inspect col" style="width:390px"><header><h2 class="title">${part ? part[0] : "Arquitectura y tecnología"}</h2><small>${part ? part[1] : (kit() ? "Toca una parte para ver qué specs la cambian" : "Hecho por Claude Code")}</small></header><div class="scroll body">${part && !kit() ? "<p>Java, Python y React, comprobados contra sus archivos.</p>" : part ? `<div><b>${hits.length ? "Specs que la cambian" : "Ninguna spec la cambia"}</b><div style="margin-top:6px;display:grid;gap:8px">${hits.map((s) => `<button class="tile" data-do="open" data-a="${s.id}"><b>${esc(s.name)}</b><small style="margin:2px 0 7px">${s.id} · ${s.short}</small>${phases(s)}</button>`).join("")}</div><small style="display:block;margin-top:8px">Sale de las rutas que nombran su plan y sus tareas.</small></div>` : `<div class="tag ok" style="justify-self:start">${I("check")}Comprobado el 22 de diciembre</div>`}</div></aside>`;
}
/** El Cuaderno de hoy, con un prompt que viene de una spec. */
function notebook() {
  const p = S.prompt; if (S.log) return logbook();
  const from = p && look(p.spec ?? "002");
  return `<div class="book"><aside class="panel col"><div style="padding:12px;border-bottom:1px solid var(--line)"><b>Piezas</b><small style="display:block">Toca una para agregarla.</small></div><div class="scroll" style="padding:8px">${pieceRows(p ?? { pieces: [] }).replaceAll('data-do="piece"', p ? 'data-do="piece"' : 'data-do="same"')}</div></aside>
<main class="sheet scroll" data-keep="book" style="padding:18px 22px 24px">${p ? `<h1 class="title">${esc(nameOf(p))}</h1><p style="color:var(--soft);margin:3px 0 14px">Borrador. Viene de <button class="link" data-do="back">${esc(from.name)}</button>. ${p.kind === "fix" ? "Tus comentarios ya están aquí." : ""}</p><div class="chips">${promptBody(p)}</div>` : `<h1 class="title">Rediseñar la pantalla de disponibilidad</h1><p style="color:var(--soft);margin:3px 0 14px">Prompt del proyecto, guardado</p>${purpose("tarea")}<p style="font-size:14.5px;margin-top:3px">Rediseña la pantalla de disponibilidad para que recepción vea de un vistazo qué habitaciones quedan libres esta semana.</p>${kit() && S.scene === "mirador" ? `<div class="tile" style="margin-top:22px"><b>Este proyecto tiene specs de Spec Kit</b><small style="margin:2px 0 8px">Desde una spec se prepara el siguiente paso y llega aquí como prompt.</small><button class="btn small" data-do="specs">${I("clipboard-check")}Ver las specs</button></div>` : ""}`}</main>
<aside class="panel col"><div style="padding:14px 16px;border-bottom:1px solid var(--line)"><b>Lo que recibe el agente</b></div>${p ? `<div class="scroll grow" data-keep="res" style="padding:12px 16px">${exactHtml(p)}</div><footer style="padding:12px 16px;border-top:1px solid var(--line);display:flex;gap:8px;flex-wrap:wrap">${copyButton(p)}<button class="btn plain" data-do="same">${I("bookmark")}Marcar como usado</button></footer>` : `<div style="padding:12px 16px" class="exact"><b data-purpose="tarea">&lt;tarea&gt;</b>\nRediseña la pantalla de disponibilidad…\n<b>&lt;/tarea&gt;</b></div>`}</aside></div>${bookDock("canvas")}`;
}
/** Lo que se arma: el comando o los comentarios, y las piezas. */
const promptBody = (p) => (p.kind === "fix" ? `<div>${purpose("tarea")}<p style="font-size:14.5px;margin-top:3px">${inline(parts(p)[0].text)}</p></div><div class="chip" data-purpose="instrucciones" data-spot="notes"><div class="chip-name">${I("list-checks")}<b>Comentarios</b><span class="purpose">Instrucciones</span></div>${p.notes.map((n, i) => `<div data-wire="to-${n.id}" style="padding:8px 0 2px;display:grid;grid-template-columns:20px minmax(0,1fr) auto;${i ? "border-top:1px solid var(--edge);margin-top:7px" : ""}"><span>${i + 1}.</span><span><small class="cut" style="display:block">Línea ${n.line}: ${esc(n.quote.replace(/^[-#\d. ]+/, "").replaceAll("**", ""))}</small>${esc(n.text)}</span><button class="icon-btn" data-do="dropNote" data-a="${n.id}" title="Quitar" aria-label="Quitar el comentario ${i + 1}">${I("x")}</button></div>`).join("")}</div>`
  : `<div class="chip" data-purpose="comando"><div class="chip-name">${I("terminal")}<b>${p.step ? `/speckit-${p.step}` : "Sin paso"}</b><span class="purpose">Comando de Spec Kit</span></div><p>${p.spec ? `Trabaja en <code>${look(p.spec).folder}</code>` : PASOS[p.step][1]}</p></div>`) + pieceChips(p);
const logbook = () => `<div class="sheet" style="position:absolute;inset:80px auto auto 50%;transform:translateX(-50%);width:min(900px,92%)"><div style="padding:18px 20px 12px"><h1 class="title">Bitácora</h1><p style="color:var(--soft)">Lo que se pidió y lo que se hizo.</p></div>${LOG.map(([d, what, did, id]) => `<div style="padding:12px 20px;border-top:1px solid var(--line);display:grid;grid-template-columns:110px minmax(0,1fr) auto;gap:14px"><small>${d}</small><span><b>${what}</b><small style="display:block">${did}</small></span>${id && kit() && S.scene === "mirador" ? `<button class="btn small" data-do="open" data-a="${id}">${I("clipboard-check")}Spec ${id}</button>` : ""}</div>`).join("")}</div>${bookDock("log")}`;
const LOG = [["hoy", "Seguir con las tareas: Apartado por teléfono", "Terminó T011. Dos commits.", "002"], ["18 de diciembre", "Hacer el plan: Lista de espera", "Escribió plan.md y research.md.", "004"], ["28 de noviembre", "Consulta de disponibilidad, última fase", "Recepción la probó un turno completo.", "001"]];

/* ===== Estado y movimiento ===== */
const S = { scene: "mirador", section: "project", view: "canvas", spec: null, doc: null, exact: false, notes: [], writing: null, draft: "", prep: null, prompt: null, menu: null, pick: "002", part: "reservas", log: false, fresh: "", toast: "", on: true, mode: "light", palette: "", settings: false, marked: 0 };
let P, seq = 0, timer;
const current = () => (S.section === "notebook" && !P.isSpecs() ? S.prompt : S.prep);
const DO = {
  scene(id) { Object.assign(S, { scene: id, menu: null, spec: null, doc: null, prep: null, prompt: null, writing: null, pick: id === "mirador" ? "002" : null, log: false }); if (!kit()) { if (S.section === "specs") S.section = "project"; } else P.show(null); },
  section(id) { S.log = false; S.view = "canvas"; S.section = id; if (id === "specs") P.show(S.spec); },
  view(id) { S.log = id === "log"; if (!["canvas", "log"].includes(id)) say("Igual que hoy: no cambia."); },
  specs() { P.show(null); }, open(id) { S.log = false; P.show(id); }, back() { P.show(S.prompt?.spec ?? "002", S.prompt?.path); },
  doc(path) { S.doc = path; S.writing = null; S.menu = null; P.onDoc?.(path); }, pick(id) { S.pick = S.pick === id ? null : id; }, part(id) { S.part = S.part === id ? null : id; },
  exact(on) { S.exact = !!on; S.writing = null; }, menu(id) { S.menu = S.menu === id ? null : id; }, same() { say("Igual que hoy: no cambia."); },
  step(id) { S.menu = null; if (P.board && S.doc) { P.show(null); DO.fresh?.(); } S.prep = { ...(S.prep ?? prepare(null)), kind: "step", step: id }; },
  piece(name) { const p = current(); if (p) p.pieces = p.pieces.includes(name) ? p.pieces.filter((n) => n !== name) : [...p.pieces, name]; },
  write(path, line, el) { S.writing = { path, line: +line, under: el.dataset.under }; S.draft = ""; S.focus = "#say"; },
  cancelNote() { S.writing = null; },
  saveNote() { const { path, line, under } = S.writing; if (!S.draft.trim()) { S.focus = "#say"; return; } S.notes.push({ id: `n${++seq}`, path, line, under: read(path).split("\n")[line - 1].startsWith("#") ? "" : under, quote: read(path).split("\n")[line - 1], text: S.draft.trim() }); S.writing = null; S.draft = ""; P.onNotes?.(path); },
  dropNote(id) { const n = S.notes.find((x) => x.id === id); S.notes = S.notes.filter((x) => x !== n); if (S.prompt?.notes) S.prompt.notes = S.prompt.notes.filter((x) => x !== n); P.onNotes?.(n.path); },
  toNotebook() { S.prompt = S.prep; S.section = "notebook"; S.view = "canvas"; S.log = false; },
  fix(path) { S.prompt = fix(S.spec, path); S.section = "notebook"; S.view = "canvas"; S.log = false; },
  async copy() { const text = exactText(current()); try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select(); const done = document.execCommand("copy"); t.remove(); if (!done) return say("En este mockup no se pudo copiar. En la aplicación, aquí queda copiado."); } say("Copiado. Pégalo en tu agente, en este proyecto."); },
  look(view) { if (view !== P.view) location.href = `${VIEWS.find(([id]) => id === view)[3]}#${pack()}`; },
  mode() { S.mode = document.documentElement.classList.contains("dark") ? "light" : "dark"; paint(); }, theme(id) { S.mode = id; paint(); }, palette(id) { S.palette = id; paint(); },
  settings() { S.menu = null; S.settings = !S.settings; S.focus = S.settings ? ".settings .icon-btn" : null; },
  kit() { S.on = !S.on; Object.assign(S, { menu: null, writing: null, prompt: null }); if (!S.on && S.section === "specs") { S.section = "project"; S.pick = null; } say(S.on ? "La sección Specs aparece arriba." : "Specs apagadas. Se prenden otra vez en Ajustes."); },
  /** Lo que pasaría si el agente marca una tarea en el archivo mientras la pantalla está abierta. */
  agent() { const s = look("002"); if (S.scene !== "mirador" || !s.next) return say("No quedan tareas por marcar."); const path = `${s.folder}/tasks.md`, L = DOCS[path].split("\n"); L[s.next.line - 1] = L[s.next.line - 1].replace("[ ]", "[x]"); DOCS[path] = L.join("\n"); MOVIDA["002"] = "hace un momento"; S.marked++; S.fresh = `${path}:${s.next.line}`; const t = S.fresh; setTimeout(() => { if (S.fresh === t) S.fresh = ""; }, 2400); if (S.prep?.spec === "002" && S.prep.kind === "step" && S.prep.step === s.step) S.prep.step = look("002").step; },
};
function say(text) { S.toast = text; clearTimeout(timer); timer = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, 2600); }
function draw() {
  const app = $("#app"), keep = Object.fromEntries($$("[data-keep]", app).map((e) => [e.dataset.keep, e.scrollTop])), was = document.activeElement?.closest?.("[data-do]"), key = was && [was.dataset.do, was.dataset.a ?? "", was.dataset.b ?? ""];
  app.innerHTML = topbar() + (P.isSpecs() ? P.draw() : S.section === "notebook" ? notebook() : S.section === "architecture" ? architecture() : project()) + (S.settings ? settings() : "") + (S.toast ? `<div class="toast" role="status">${S.toast}</div>` : "");
  for (const e of $$("[data-keep]", app)) e.scrollTop = keep[e.dataset.keep] ?? 0;
  if (S.focus) { const f = $(S.focus, app); f?.focus({ preventScroll: true }); f?.scrollIntoView({ block: "center" }); S.focus = null; } else if (key) $$("[data-do]", app).find((e) => e.dataset.do === key[0] && (e.dataset.a ?? "") === key[1] && (e.dataset.b ?? "") === key[2])?.focus({ preventScroll: true });
  P.after?.(); meta();
}
const VIEWS = [["recorrido", "Recorrido", "route", "index.html"], ["lista", "Lista", "layers", "lista.html"], ["lado", "Lado a lado", "book-open", "lado-a-lado.html"]];
/** Lo que se lleva de una vista a otra. En la aplicación es la misma pantalla y no hace falta. */
const pack = () => encodeURIComponent(JSON.stringify({ scene: S.scene, spec: S.spec, doc: S.doc, notes: S.notes, seq, marked: S.marked, mode: S.mode, palette: S.palette, on: S.on }));
function paint() { const c = document.documentElement.classList; c.remove(...PALETTES.map(([id]) => id).filter(Boolean)); if (S.palette) c.add(S.palette); const dark = S.mode === "dark" || (S.mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches); c.toggle("dark", dark); c.toggle("light", !dark); }
const JUMPS = { lista: "La lista de specs", spec: "Una spec a medias", dudas: "Una recién escrita, con dudas", sincasillas: "Una con tareas sin casillas", terminada: "Una terminada", comentar: "Comentar una línea", prompt: "El comentario, como prompt", paso: "El siguiente paso, con una pieza", constitucion: "La constitución", proyecto: "Desde Proyecto", cuaderno: "Desde el Cuaderno", arquitectura: "Desde Arquitectura", vacio: "Con Spec Kit y sin specs", sin: "Sin Spec Kit", ajustes: "Ajustes", apagado: "Con las specs apagadas" };
function jump(id) {
  Object.assign(S, { section: "project", view: "canvas", exact: false, notes: [], writing: null, menu: null, prompt: null, log: false, toast: "", on: true, settings: false }); DO.scene(["vacio", "sin"].includes(id) ? id : "mirador"); const spec = `${FOLDER["002"]}/spec.md`;
  const note = (n, text) => { const L = DOCS[spec].split("\n"), line = L.findIndex((l) => l.includes(n)) + 1; S.writing = { path: spec, line, under: n.startsWith("RF") ? "Requisitos funcionales" : "Historia 2 - El apartado vence solo (Prioridad: P2)" }; S.draft = text; DO.saveNote(); };
  if (id === "sin") S.section = "project"; if (id === "ajustes") S.settings = true; if (id === "apagado") { P.show(null); DO.kit(); } if (id === "lista") P.show(null); if (id === "spec") P.show("002", `${FOLDER["002"]}/tasks.md`); if (id === "dudas") P.show("003"); if (id === "sincasillas") P.show("F13", `${FOLDER.F13}/tasks.md`); if (id === "terminada") P.show("001"); if (id === "constitucion") P.show(null, CONSTITUTION);
  if (id === "comentar" || id === "prompt") { P.show("002", spec); note("RF-004", "Que sean 4. Las familias grandes ocupan más cuartos."); note("nadie lo confirma", "Avisar a recepción una hora antes de que venza."); S.focus = `[data-line="${S.notes[1].line}"] .b`; if (id === "prompt" && !P.book) DO.fix(spec); }
  if (id === "paso") { P.show("002"); P.onStep?.(); S.prep.pieces = ["limites"]; } if (id === "cuaderno") S.section = "notebook"; if (id === "arquitectura") S.section = "architecture"; if (id === "proyecto") S.section = "project";
}
function meta() {
  const dark = document.documentElement.classList.contains("dark");
  $("#meta").innerHTML = `<b>Specs de Spec Kit, con tres vistas y un interruptor en Ajustes</b><select id="jump" aria-label="Ir a una parte del mockup"><option value="">Ir directo a…</option>${Object.entries(JUMPS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>${S.scene === "sin" ? "<p>Este proyecto no usa Spec Kit: se ve igual que hoy.</p>" : ""}<div class="set"><button data-do="agent" title="Como si tu agente marcara una tarea en tasks.md">${I("bot")}El agente marca una tarea</button><button data-do="mode">${dark ? "Ver en claro" : "Ver en oscuro"}</button></div>`;
}
function start(page) {
  P = page; document.title = `Specs, ${P.name}`;
  document.addEventListener("click", (e) => { const b = e.target.closest?.("[data-do]"); if (!b) { if (S.menu && !e.target.closest(".menu")) { S.menu = null; draw(); } return; } const r = DO[b.dataset.do](b.dataset.a, b.dataset.b, b); draw(); r?.then?.(draw); });
  document.addEventListener("input", (e) => { const t = e.target.dataset?.type; if (t === "draft") S.draft = e.target.value; if (t === "ask") { S.prep.ask = e.target.value; const x = $(".exact"); if (x) x.outerHTML = exactHtml(S.prep); $$('[data-do="copy"]').forEach((b) => (b.disabled = !canCopy(S.prep))); } });
  document.addEventListener("change", (e) => { if (e.target.id === "jump" && e.target.value) { jump(e.target.value); draw(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && (S.menu || S.writing || S.settings)) { S.menu = null; S.writing = null; S.settings = false; draw(); } if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.id === "say") { DO.saveNote(); draw(); } });
  let from = {}; try { from = JSON.parse(decodeURIComponent(location.hash.slice(1))); } catch { /* se abrió directo */ }
  Object.assign(S, { mode: from.mode ?? "light", palette: from.palette ?? "", on: from.on ?? true, scene: from.scene ?? "mirador", notes: from.notes ?? [] }); seq = from.seq ?? 0; for (let i = 0; i < (from.marked ?? 0); i++) DO.agent(); S.fresh = ""; paint(); P.show(from.spec ?? null, from.doc ?? undefined); draw();
}
