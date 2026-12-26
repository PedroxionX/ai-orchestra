"use strict";
/* La Vitrina que ya existe, con un apartado más: Descartados. Los mockups son de este proyecto, vistos en imagen; en la aplicación abren de verdad. */
const $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n) => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const START = () => [
  { id: "pestanas", title: "Varios proyectos abiertos", about: "Tres formas de tener varios proyectos en la misma ventana.", when: "hoy, 12:10", state: "pending", folder: "mockups/pestanas", notes: [], links: [] },
  { id: "pruebas", title: "Pruebas y TDD", when: "hoy, 13:05", state: "reviewed", folder: "mockups/pruebas", notes: [], links: [] },
  { id: "specs", title: "Seguir las specs de Spec Kit", when: "ayer", state: "reviewed", folder: "mockups/specs", notes: [], links: [] },
  { id: "entrega-2", title: "Revisar la entrega", version: "Segunda versión", when: "hoy, 16:47", state: "discarded", folder: "mockups/entrega", notes: [{ text: "Es un flujo muy complejo. En general no me gustó nada.", when: "hoy, 16:50" }], links: [["file-text", "El prompt que lo pidió", ""], ["notebook-pen", "Bitácora, fila 55", ""], ["history", "Ver la primera versión", "entrega-1"]] },
  { id: "entrega-1", title: "Revisar la entrega", version: "Primera versión", when: "hoy, 16:08", state: "discarded", folder: "mockups/entrega", notes: [], links: [["file-text", "El prompt que lo pidió", ""], ["notebook-pen", "Bitácora, fila 53", ""], ["history", "Ver la segunda versión", "entrega-2"]] },
];
const ESCENAS = { descartados: ["Los descartados", { tab: "discarded" }], descartar: ["Descartar uno", { open: "pestanas", asking: true }], ver: ["Ver uno descartado", { tab: "discarded", open: "entrega-2" }], vacio: ["Uno sin comentarios", { tab: "discarded", open: "entrega-1" }] };
const S = { scene: "descartados", tab: "mockups", dark: false, all: START(), open: "", asking: false, why: "", draft: "", q: "", toast: "", undo: null };
const one = (id) => S.all.find((m) => m.id === id), fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const about = (m) => [m.version, m.when].filter(Boolean).join(", ");
const SHELVES = [["pending", "Por revisar"], ["reviewed", "Revisados"], ["discarded", "Descartados"]];

const card = (m) => `<li class="card"><div class="thumb"><img src="img/${m.id}.webp" alt=""></div><div class="name"><b>${esc(m.title)}</b><small>${esc(about(m))}</small>${m.state === "discarded" ? (m.notes.length ? `<p class="why">«${esc(m.notes[0].text)}»${m.notes.length > 1 ? ` <small>y ${m.notes.length - 1} más</small>` : ""}</p>` : '<p class="why none">Sin comentarios</p>') : m.state === "pending" ? `<p>${esc(m.about)}</p>` : ""}</div><button class="open" data-do="open" data-a="${m.id}" aria-label="Abrir ${esc(m.title)}${m.version ? `, ${m.version.toLowerCase()}` : ""}"></button></li>`;
const tab = (id, name, st) => { const n = S.all.filter((m) => m.state === st).length; return `<button data-do="tab" data-a="${id}" aria-pressed="${S.tab === id}">${name}${n ? `<span class="count ${id}">${n}</span>` : ""}</button>`; };
const NONE = '<div class="nothing"><b>No has descartado ninguno</b><p>Al abrir un mockup, «Descartar» lo trae aquí con tu razón.</p></div>';
function wall() {
  const off = S.tab === "discarded";
  const hit = S.all.filter((m) => fold([m.title, m.about, m.version, ...m.notes.map((n) => n.text)].join(" ")).includes(fold(S.q.trim())));
  return `<div class="tools"><div class="seg"><button aria-pressed="false" data-do="same" data-a="Textos queda igual que hoy.">Textos</button>${tab("mockups", "Mockups", "pending")}${tab("discarded", "Descartados", "discarded")}</div><label class="find">${I("search")}<input id="q" placeholder="${off ? "Buscar por nombre o por la razón" : "Buscar un mockup"}" aria-label="Buscar un mockup" value="${esc(S.q)}"></label></div>
<div class="wall scroll" id="wall">${SHELVES.filter(([st]) => (st === "discarded") === off).map(([st, name]) => { const l = hit.filter((m) => m.state === st); return l.length ? `<section class="shelf ${st}">${off ? "" : `<h2>${name}<small>${l.length}</small></h2>`}<ul>${l.map(card).join("")}</ul></section>` : ""; }).join("") || (S.q.trim() ? `<p class="nothing">Ninguno coincide con «${esc(S.q)}».</p>` : off ? NONE : '<p class="nothing">No hay mockups por ver.</p>')}</div>`;
}
const ask = () => `<div class="ask panel" role="dialog" aria-label="Descartar"><label for="why"><b>¿Por qué no?</b> <small>Opcional</small></label><textarea class="field" id="why" rows="3" placeholder="Qué no te gustó, en tus palabras">${esc(S.why)}</textarea><div><button class="btn plain" data-do="ask">Cancelar</button><button class="btn primary" data-do="discard">Descartar</button></div></div>`;
const side = (m) => `<aside class="side" aria-label="Por qué no"><div class="scroll" id="side"><h2>Por qué no</h2>${m.notes.length ? `<ul class="notes">${m.notes.map((n, i) => `<li><p>${esc(n.text)}</p><small>${n.when}<button class="link" data-do="erase" data-a="${i}">Borrar</button></small></li>`).join("")}</ul>` : '<p class="soft">Todavía no has dicho por qué. Sirve para que el siguiente no repita lo mismo.</p>'}
<div class="write"><textarea class="field" id="draft" rows="2" aria-label="Agregar un comentario" placeholder="Agregar un comentario">${esc(S.draft)}</textarea><button class="btn small" data-do="note" ${S.draft.trim() ? "" : "disabled"}>Agregar</button></div>
${m.links.length ? `<h2>Relacionado</h2><ul class="links">${m.links.map(([icon, text, to]) => `<li><button data-do="${to ? "open" : "same"}" data-a="${to || `Se abriría: ${text}.`}">${I(icon)}${text}</button></li>`).join("")}</ul>` : ""}</div><footer><button class="btn" data-do="copy">${I("copy")}Copiar para tu agente</button></footer></aside>`;
function full(m) {
  const off = m.state === "discarded";
  const acts = off ? `<button class="btn" data-do="back">${I("rotate-ccw")}Recuperar</button>` : `<span class="spot"><button class="btn" data-do="ask" aria-expanded="${S.asking}">Descartar</button>${S.asking ? ask() : ""}</span>${m.state === "pending" ? `<button class="btn primary" data-do="ok">${I("check")}Ya lo revisé</button>` : ""}`;
  return `<div class="full"><header><button class="btn plain" data-do="close">${I("arrow-left")}${S.tab === "discarded" ? "Descartados" : "Mockups"}</button><div><b class="cut">${esc(m.title)}</b><small class="cut">${esc(about(m))}</small></div><div>${acts}</div></header><div class="stage"><div class="page"><img src="img/${m.id}.webp" alt="El mockup «${esc(m.title)}», en imagen"></div>${off ? side(m) : ""}</div></div>`;
}
const topbar = () => `<header class="topbar"><div class="glass bar project">${I("folder-open")}<b>ai-orchestra</b>${I("chevron-down")}</div><nav class="glass bar">${[["Proyecto", "boxes"], ["Cuaderno", "book-open"], ["Arquitectura", "workflow"], ["Specs", "clipboard-check"], ["Pruebas", "flask-conical"]].map(([n, i]) => `<button class="nav" aria-label="${n}" data-do="same" data-a="${n} queda igual que hoy.">${I(i)}<span>${n}</span></button>`).join("")}</nav><div class="glass bar"><button class="nav tight" aria-label="Buscar" data-do="same" data-a="Buscar queda igual que hoy.">${I("search")}</button><button class="nav" aria-current="page" data-do="close">${I("inbox")}Propuestas</button></div></header>`;
function draw() {
  const y = ["#wall", "#side"].map((q) => [q, $(q)?.scrollTop ?? 0]), f = document.activeElement, id = f?.id, at = f?.selectionStart;
  document.documentElement.className = S.dark ? "dark" : "light";
  $("#meta").innerHTML = `<div class="set">${Object.entries(ESCENAS).map(([k, [n]]) => `<button data-do="scene" data-a="${k}" aria-pressed="${S.scene === k}">${n}</button>`).join("")}</div><div class="set"><button data-do="dark" data-a="" aria-pressed="${!S.dark}">Claro</button><button data-do="dark" data-a="1" aria-pressed="${S.dark}">Oscuro</button></div>`;
  $("#app").innerHTML = (S.open ? full(one(S.open)) : topbar() + wall()) + (S.toast ? `<p class="toast" role="status">${esc(S.toast)}${S.undo ? '<button data-do="undo">Deshacer</button>' : ""}</p>` : "");
  y.forEach(([q, v]) => { if ($(q)) $(q).scrollTop = v; });
  if (id && $(`#${id}`)) { $(`#${id}`).focus({ preventScroll: true }); if (at != null) $(`#${id}`).setSelectionRange(at, at); }
}
let timer = 0;
const say = (text, undo = null) => { S.toast = text; S.undo = undo; clearTimeout(timer); timer = setTimeout(() => { S.toast = ""; S.undo = null; draw(); }, 6000); };
const move = (m, state) => { const before = m.state, n = m.notes.length; m.state = state; return () => { m.state = before; m.notes.length = Math.min(m.notes.length, n); }; };
const forAgent = (m) => `Antes de proponer otro mockup de «${m.title}», ten en cuenta que este se descartó. Estaba en \`${m.folder}\`.\n\n${m.notes.length ? `Por qué no:\n${m.notes.map((n) => `- ${n.text}`).join("\n")}\n\nNo repitas lo que no funcionó.` : "No dije por qué. Pregúntame antes de hacer otro."}`;
const DO = {
  tab: (a) => { S.tab = a; S.q = ""; },
  scene: (a) => { Object.assign(S, { scene: a, tab: "mockups", all: START(), open: "", asking: false, why: "", draft: "", q: "", toast: "", undo: null }, ESCENAS[a][1]); }, dark: (a) => { S.dark = !!a; }, same: (a) => say(a),
  open: (a) => { Object.assign(S, { open: a, asking: false, why: "", draft: "" }); }, close: () => { S.open = ""; S.asking = false; }, ask: () => { S.asking = !S.asking; if (S.asking) setTimeout(() => $("#why")?.focus()); },
  discard: () => { const m = one(S.open), undo = move(m, "discarded"); if (S.why.trim()) m.notes.push({ text: S.why.trim(), when: "ahora" }); Object.assign(S, { open: "", asking: false, why: "" }); say("Pasó a Descartados.", undo); },
  ok: () => { const undo = move(one(S.open), "reviewed"); S.open = ""; say("Pasó a Revisados.", undo); }, back: () => { const undo = move(one(S.open), "pending"); S.open = ""; say("Volvió a Por revisar.", undo); }, undo: () => { S.undo(); S.toast = ""; S.undo = null; },
  note: () => { one(S.open).notes.push({ text: S.draft.trim(), when: "ahora" }); S.draft = ""; }, erase: (a) => { const l = one(S.open).notes, [n] = l.splice(+a, 1); say("Se borró el comentario.", () => l.splice(+a, 0, n)); },
  copy: () => { const t = forAgent(one(S.open)); Promise.resolve().then(() => navigator.clipboard.writeText(t)).then(() => say("Copiado, con tus comentarios."), () => say("Aquí no se pudo copiar. En la aplicación, sí.")).then(draw); },
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b) { DO[b.dataset.do](b.dataset.a); draw(); } });
document.addEventListener("input", (e) => { const k = { q: "q", why: "why", draft: "draft" }[e.target.id]; if (k) { S[k] = e.target.value; draw(); } });
document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (S.asking) S.asking = false; else if (S.open) S.open = ""; else return; draw(); });
const [scene, mode] = location.hash.slice(1).split("/"); S.dark = mode ? mode === "oscuro" : matchMedia("(prefers-color-scheme: dark)").matches; DO.scene(ESCENAS[scene] ? scene : "descartados"); draw();
