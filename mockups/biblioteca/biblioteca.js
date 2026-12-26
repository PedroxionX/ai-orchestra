"use strict";
/* La biblioteca: los estantes y, al abrir un mockup, su página, sus versiones en una línea de tiempo y tus comentarios. */
const $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n) => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const S = { view: "mockups", dark: false, toast: "", undo: null };
const FRESH = () => ({ filter: "all", q: "", open: "", v: 1, compare: false, split: 50, pointing: false, pin: null, tab: "notes", asking: false, why: "", all: MOCKUPS(), props: PROPUESTAS(), at: "llegada", opt: 0, whole: false, unfolded: [], editing: null });
const one = (id = S.open) => S.all.find((m) => m.id === id), last = (m) => m.versions.length;

/* ===== Los estantes ===== */
const dots = (m) => `<span class="dots" aria-hidden="true">${m.versions.map((_, i) => `<i class="${i + 1 === last(m) ? "on" : ""}"></i>`).join("")}${m.state === "waiting" ? '<i class="soon"></i>' : ""}</span>`;
const said = (m) => (m.state === "waiting" ? `Esperando la versión ${last(m) + 1}` : m.state === "discarded" ? `«${m.why || "Sin decir por qué"}»` : `Versión ${last(m)}, ${m.versions.at(-1).when}`);
const card = (m) => `<li class="card ${m.state}"><div class="thumb" data-thumb="${m.id}">${pagina(m.id, last(m))}</div><div class="name"><b>${esc(m.title)}</b>${last(m) > 1 || m.state === "waiting" ? dots(m) : ""}<small>${esc(said(m))}</small></div><button class="open" data-do="open" data-a="${m.id}" aria-label="Abrir ${esc(m.title)}, ${esc(said(m))}"></button></li>`;
function wall() {
  const hit = S.all.filter((m) => fold([m.title, m.why, ...m.versions.flatMap((v) => v.notes.map((n) => n.text))].join(" ")).includes(fold(S.q.trim())));
  const count = (st) => S.all.filter((m) => m.state === st).length;
  const shelves = Object.entries(ESTADOS).filter(([st]) => S.filter === "all" || S.filter === st).map(([st, name]) => { const l = hit.filter((m) => m.state === st); return l.length ? `<section class="shelf ${st}"><h2>${name}<small>${l.length}</small></h2><ul>${l.map(card).join("")}</ul></section>` : ""; }).join("");
  return `<div class="tools"><div class="seg" role="group" aria-label="Qué mockups ver">${[["all", "Todos"], ...Object.entries(ESTADOS)].map(([st, name]) => `<button data-do="filter" data-a="${st}" aria-pressed="${S.filter === st}">${name}${st !== "all" && count(st) ? `<small>${count(st)}</small>` : ""}</button>`).join("")}</div><label class="find">${I("search")}<input id="q" placeholder="Buscar por nombre o comentario" aria-label="Buscar un mockup" value="${esc(S.q)}"></label></div>
  <div class="wall scroll" id="wall">${shelves || `<p class="nothing">${S.q.trim() ? `Ninguno coincide con «${esc(S.q.trim())}».` : "Aquí no hay ninguno."}</p>`}</div>`;
}

/* ===== Lo que se le copia al agente ===== */
const place = (n) => (n.at ? ` en «${n.at}»` : "");
function forAgent(m) {
  const n = last(m), notes = m.versions.at(-1).notes;
  if (m.state === "approved") return `Aprobé el mockup «${m.title}», versión ${m.approved}. Está en \`${m.folder}\`.\n\nConstrúyelo igual, con el estilo y las partes que ya tiene el proyecto. Si algo no se puede hacer así, dímelo antes de cambiarlo.`;
  return `Corrige el mockup «${m.title}». Parte de la versión ${n}, que está en \`${m.folder}\`. No empieces otro: lo que no menciono se queda igual.\n\nQué corregir:\n${notes.length ? notes.map((x, i) => `${i + 1}. ${x.text}${x.at ? ` (Lo señalé${place(x)}.)` : ""}`).join("\n") : "(Tus comentarios salen aquí.)"}\n\nAl terminar, entrégalo como versión ${n + 1} y di qué hiciste con cada punto:\n\nai-orchestra mockup ${m.folder} --corrects ${n}`;
}

/* ===== Un mockup abierto ===== */
const pins = (list, v) => list.map((n, i) => (n.x === undefined ? "" : `<button class="pin" style="left:${n.x}%;top:${n.y}%" data-do="lit" data-a="${i}" aria-label="Comentario ${i + 1} de la versión ${v}: ${esc(n.text)}">${i + 1}</button>`)).join("");
function stage(m) {
  const v = S.v, prev = S.compare && v > 1;
  return `<div class="stage ${S.pointing ? "pointing" : ""}" id="stage"><div class="fit" id="fit">${pagina(m.id, v)}${prev ? `<div class="before" style="clip-path:inset(0 ${100 - S.split}% 0 0)">${pagina(m.id, v - 1)}</div>` : ""}
    ${prev ? `<span class="which left">Versión ${v - 1}</span><span class="which right">Versión ${v}</span><i class="cut-line" style="left:${S.split}%"></i><input type="range" id="split" min="0" max="100" value="${S.split}" aria-label="Cuánto se ve de la versión ${v - 1}">` : pins(m.versions[v - 1].notes, v)}
    ${S.pin ? `<span class="pin new" style="left:${S.pin.x}%;top:${S.pin.y}%">${m.versions[v - 1].notes.length + 1}</span>` : ""}</div>
    ${S.pointing ? '<p class="hint">Toca el lugar que quieres comentar <button data-do="point">Cancelar</button></p>' : ""}</div>`;
}
function line(m) {
  const n = last(m), stops = m.versions.map((x, i) => `${i ? `<li class="link-line"><span>${some(m.versions[i - 1].notes.length, "comentario")}</span></li>` : ""}<li><button class="stop" data-v="${i + 1}" data-do="ver" data-a="${i + 1}" aria-current="${S.v === i + 1}"><span class="mini">${pagina(m.id, i + 1)}</span><b>Versión ${i + 1}${m.state === "approved" && m.approved === i + 1 ? I("check") : ""}</b><small>${x.when}</small></button></li>`);
  if (m.state === "waiting") stops.push(`<li class="link-line soon"><span>${some(m.versions.at(-1).notes.length, "comentario")}</span></li><li><div class="stop soon"><span class="mini">${I("clock")}</span><b>Versión ${n + 1}</b><small>La hace tu agente</small></div></li>`);
  return `<section class="line" aria-label="Versiones"><button class="icon-btn" data-do="step" data-a="-1" aria-label="Versión anterior" ${S.v === 1 ? "disabled" : ""}>${I("chevron-left")}</button><ol class="track" id="track">${stops.join("")}</ol><button class="icon-btn" data-do="step" data-a="1" aria-label="Versión siguiente" ${S.v === n ? "disabled" : ""}>${I("chevron-right")}</button>
    <button class="btn compare" data-do="compare" aria-pressed="${S.compare && S.v > 1}" ${S.v === 1 ? "disabled" : ""}>${I("columns-2")}<span>Comparar con la anterior</span></button></section>`;
}
const note = (n, i, own, open) => `<li id="n${i}"><span class="num">${i + 1}</span><div><p>${esc(n.text)}</p>${n.at ? `<small>${I("map-pin")}En «${esc(n.at)}»</small>` : ""}${n.did ? `<p class="did">${I("check")}${esc(n.did)}</p>` : ""}${own && open ? `<button class="link" data-do="erase" data-a="${i}">Borrar</button>` : ""}</div></li>`;
function side(m) {
  const n = last(m), old = S.v < n, mine = m.versions[S.v - 1].notes, open = m.state === "pending" && !old, before = !old && S.v > 1 ? m.versions[S.v - 2].notes : [];
  const text = S.tab === "text" && !old && m.state !== "discarded";
  const answered = before.length ? `<details class="asked" open><summary>Lo que pediste antes, y qué hizo tu agente${I("chevron-down")}</summary><ul class="notes">${before.map((x, i) => note(x, i)).join("")}</ul></details>` : "";
  const list = `<h2>${old ? `Lo que pediste en la versión ${S.v}` : "Tus comentarios"}</h2>${mine.length ? `<ul class="notes">${mine.map((x, i) => note(x, i, true, open)).join("")}</ul>` : `<p class="soft">${open ? "Escribe qué cambiarías. Con eso se arma el prompt para tu agente." : "No le hiciste ninguno."}</p>`}`;
  const write = open ? `<div class="write"><textarea class="field" id="draft" rows="3" aria-label="Escribir un comentario" placeholder="Qué cambiarías">${esc(m.draft)}</textarea><div><button class="btn small ${S.pin ? "on" : ""}" data-do="point">${I("map-pin")}${S.pin ? `En «${esc(S.pin.at)}»` : "Señalar un punto"}</button><button class="btn small" data-do="note" ${m.draft.trim() ? "" : "disabled"}>Agregar</button></div></div>` : "";
  const foot = old ? `<p>Estás viendo una versión anterior.</p><button class="btn" data-do="ver" data-a="${n}">Ir a la versión ${n}</button>`
    : m.state === "discarded" ? `<p>Lo descartaste: «${esc(m.why || "sin decir por qué")}»</p><button class="btn" data-do="back">${I("rotate-ccw")}Recuperar</button>`
    : m.state === "approved" ? `<p>Aprobaste la versión ${m.approved}.</p><button class="btn primary" data-do="copy">${I("copy")}Copiar prompt para construirlo</button>`
    : m.state === "waiting" ? `<p>Pega el prompt en tu agente. Su versión ${n + 1} llega aquí sola.</p><button class="btn" data-do="copy">${I("copy")}Copiar otra vez</button>`
    : `<button class="btn primary" data-do="copy" ${mine.length ? "" : "disabled"}>${I("copy")}Copiar prompt de corrección</button>`;
  return `<aside class="side" aria-label="Comentarios"><div class="seg" role="group" aria-label="Qué ver" ${old || m.state === "discarded" ? "hidden" : ""}><button data-do="tab" data-a="notes" aria-pressed="${!text}">Comentarios</button><button data-do="tab" data-a="text" aria-pressed="${text}">Prompt</button></div><div class="scroll" id="side">${text ? `<pre class="exact">${esc(forAgent(m))}</pre>` : answered + list + write}</div><footer>${foot}</footer></aside>`;
}
const ask = () => `<div class="ask panel" role="dialog" aria-label="Descartar"><label for="why"><b>¿Por qué no?</b> <small>Opcional</small></label><textarea class="field" id="why" rows="3" placeholder="En tus palabras">${esc(S.why)}</textarea><div><button class="btn plain" data-do="ask">Cancelar</button><button class="btn primary" data-do="discard">Descartar</button></div></div>`;
function full(m) {
  const live = m.state === "pending" || m.state === "waiting";
  return `<div class="full"><header><button class="btn plain" data-do="close">${I("arrow-left")}Mockups</button><div><b class="cut">${esc(m.title)}</b></div><div>${live ? `<span class="spot"><button class="btn plain" data-do="ask" aria-expanded="${S.asking}">Descartar</button>${S.asking ? ask() : ""}</span><button class="btn" data-do="approve">${I("check")}Aprobar la versión ${S.v}</button>` : m.state === "approved" ? '<button class="btn plain" data-do="back">Volver a revisar</button>' : ""}</div></header><div class="mid">${stage(m)}${side(m)}</div>${line(m)}</div>`;
}

/* ===== La barra ===== */
const topbar = () => { const n = S.all.filter((m) => m.state === "pending").length, p = S.props.length; return `<header class="topbar"><div class="glass bar project">${I("folder-open")}<b>hotel-mirador</b>${I("chevron-down")}</div><nav class="glass bar" aria-label="Secciones">${[["Proyecto", "boxes"], ["Cuaderno", "book-open"], ["Arquitectura", "workflow"], ["Specs", "clipboard-check"], ["Pruebas", "flask-conical"]].map(([x, i]) => `<button class="nav" title="${x}" aria-label="${x}" data-do="same" data-a="${x} queda igual que hoy.">${I(i)}<span>${x}</span></button>`).join("")}<button class="nav" data-do="view" data-a="mockups" ${S.view === "mockups" ? 'aria-current="page"' : ""}>${I("panels-top-left")}Mockups${n ? `<span class="count brand">${n}</span>` : ""}</button></nav><div class="glass bar"><button class="nav tight" aria-label="Buscar" data-do="same" data-a="Buscar queda igual que hoy.">${I("search")}</button><button class="nav" data-do="view" data-a="proposals" title="Propuestas de texto de tus agentes" ${S.view === "proposals" ? 'aria-current="page"' : ""}>${I("inbox")}Propuestas${p ? `<span class="count brand">${p}</span>` : ""}</button></div></header>`; };
