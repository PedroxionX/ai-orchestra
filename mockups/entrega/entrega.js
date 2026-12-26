"use strict";
/* Entregas: a la izquierda, lo que la aplicación comprobó en el proyecto; a la derecha, la nota del agente; abajo, lo que sigue. */
const item = (id) => ENTREGAS[S.n].items.find((i) => i.id === id);
const number = (id) => marked().findIndex((i) => i.id === id) + 1;
/** El lápiz agrega algo a la corrección. Ya agregado, muestra su número, el mismo que lleva en el texto. */
const pen = (id) => { const k = number(id), i = item(id); return `<button class="pen" data-do="mark" data-a="${esc(id)}" aria-pressed="${k > 0}" title="${k ? "Quitar de la corrección" : "Agregar a la corrección"}" aria-label="${k ? "Quitar de la corrección" : "Agregar a la corrección"}: ${esc(i.short)}">${k || I("pencil")}</button>`; };

/* ===== El mapa: carpetas, lo que cambió en ellas y las que no se debían tocar ===== */
const WHO = { commit: "En su commit", unknown: "Fuera de su commit: pudo ser el agente o tú", you: "Lo guardaste tú desde aquí", nocommit: "Pudo ser el agente o tú" };
function tile(path, fenced) {
  const e = ENTREGAS[S.n], f = e.files.find((x) => x.path === path), id = f.bad ? "cobros" : `f:${path}`;
  return `<div class="piece ${fenced ? "bad" : ""} ${["unknown", "nocommit"].includes(f.who) ? "doubt" : ""}" style="--tone:var(--${f.tone})"><button class="tile-head" data-do="see" data-a="${esc(id)}" aria-pressed="${S.drawer === id}"><span class="tile-badge">${f.lang}</span><span class="grow"><b>${esc(path.split("/").at(-1))}</b><small>${f.fresh ? "Nuevo. " : ""}${fenced ? "Cambió, y está en su commit" : WHO[f.who]}</small></span></button>${pen(id)}</div>`;
}
const zone = ([name, fence, files]) => `<section class="zone ${fence ? "fence" : ""} ${fence && files.length ? "broken" : ""} ${files.length > 1 ? "wide" : ""}" aria-label="${name}"><header>${I(fence ? "lock" : "folder")}<b><code>${name}</code></b>${fence ? `<span>No tocar</span>` : ""}</header>${files.length ? `<div class="tiles">${files.map((p) => tile(p, fence)).join("")}</div>` : `<p class="calm">${I("check")}Nada cambió aquí</p>`}</section>`;
/** Primero la cerca rota, luego las que nadie tocó y al final lo demás. */
const rank = ([, fence, files]) => (fence ? (files.length ? 0 : 1) : 2 + (files.length > 1));
function map(e) {
  const vague = item("menu");
  return `<div class="zones">${[...e.zones].sort((a, b) => rank(a) - rank(b)).map(zone).join("")}</div>${vague ? `<div class="vague"><span class="grow">${I("eye-off")}<span><b>«No toques el menú» no se puede ubicar aquí.</b> No es una ruta, así que los archivos no alcanzan para saberlo.</span></span>${pen("menu")}</div>` : ""}`;
}

/* ===== Las pruebas: cómo salían antes y cómo salen ahora ===== */
const dot = (x) => (x === "none" ? '<span class="mark none" role="img" aria-label="No existía"></span>' : `<span class="mark ${x}" role="img" aria-label="${x === "p" ? "Pasó" : "Falló"}">${I(x === "p" ? "check" : "x")}</span>`);
function tests(e) {
  const r = e.runs; if (r.none) return `<div class="vague"><span class="grow">${I("eye-off")}<span><b>No se sabe cómo salieron las de <code>${r.folder}</code>.</b> ${r.none}</span></span></div>`;
  return `<div class="runs"><div class="times"><small>Antes, ${r.before}</small><small>Después, ${r.after}</small></div>${r.list.map(([id, name, a, b]) => `<div class="run">${dot(a)}<i class="${b}"></i>${dot(b)}${id ? `<button class="name" data-do="see" data-a="${id}" aria-pressed="${S.drawer === id}"><b>${esc(name)}</b><small>Pasaba y ahora falla</small></button>${pen(id)}` : `<span class="name"><b>${esc(name)}</b><small>Nueva, y pasa</small></span>`}</div>`).join("")}<p>${r.rest}</p></div>`;
}

/* ===== La nota del agente ===== */
function letter(e, n) {
  if (!e.answered) return `<div class="letter empty"><p class="lead-in">Dejó vacía la fila ${n} de la bitácora. No tienes que llenarla tú.</p><ol>${ORDEN[n].map((id) => `<li><span class="mark none" role="img" aria-label="No se sabe"></span><div><b>${esc(item(id).ask)}</b><p class="mute">El agente no lo contestó</p></div></li>`).join("")}</ol><div class="ask-it"><button class="btn primary" data-do="copy">${I("copy")}Copiar para pedírselo</button><button class="btn plain" data-do="see" data-a="prompt">Ver el texto</button></div></div>`;
  return `<div class="letter"><p class="lead-in">«${tick(e.did)}»</p><ol>${answers(n).sort((a, b) => a.ok - b.ok).map((i) => { const [, yes, how] = /^(Cumplida|No cumplida)\. (.*)$/s.exec(i.proof.text); return `<li class="${i.ok ? "" : "no"}">${sign(i.ok, "said")}<div><b>${esc(i.ask)}</b><p><em>${yes}.</em> «${tick(how)}»</p></div>${pen(i.id)}</li>`; }).join("")}<li>${`<span class="mark none" role="img" aria-label="Sin probar"></span>`}<div><b>Sin probar</b><p>${e.untested ? `«${esc(e.untested)}»` : "«Nada.»"}</p></div>${e.untested ? pen("falta") : ""}</li></ol></div>`;
}

/* ===== El encabezado y la barra de abajo ===== */
function verdict(e, n) {
  const bad = e.items.filter((i) => i.group === "bad").length;
  if (S.confirmed[n]) return "Entrega confirmada";
  if (!e.answered) return "El agente no ha contestado";
  return bad ? plural(bad, "cosa no quedó como la pediste", "cosas no quedaron como las pediste") : "Nada contradice lo que pediste";
}
const picker = () => (S.pick ? `<div class="menu">${Object.keys(ENTREGAS).sort((a, b) => b - a).map((n) => `<button data-do="go" data-a="${n}" ${+n === S.n ? 'aria-current="true"' : ""}><span class="grow"><b>${esc(ENTREGAS[n].title)}</b><small>Fila ${n}, hoy a las ${ENTREGAS[n].used}</small></span><span class="tag ${stateOf(+n)[0]}">${stateOf(+n)[1]}</span></button>`).join("")}</div>` : "");
function actions(e, n) {
  const k = hasFixes(n);
  if (!e.answered) return k ? `<span class="hint">Lleva ${plural(k, "corrección", "correcciones")}</span><button class="btn" data-do="see" data-a="prompt">Ver el texto</button><button class="btn primary" data-do="copy">${I("copy")}Copiar para pedírselo</button>` : "";
  if (k) return `<b class="hint">Corrección</b><span class="tray">${marked(n).map((i, j) => `<button data-do="see" data-a="${esc(i.id)}" aria-label="${j + 1}: ${esc(i.short)}"><i>${j + 1}</i><span class="cut">${esc(i.short)}</span></button>`).join("")}${S.extra.trim() ? `<button data-do="see" data-a="prompt" aria-label="${k}: lo que escribiste"><i>${k}</i><span class="cut">Lo que escribiste</span></button>` : ""}</span><button class="btn" data-do="see" data-a="prompt">Ver el prompt</button><button class="btn primary" data-do="copy">${I("copy")}Copiar</button>`;
  if (S.confirmed[n]) return `<span class="hint fine">${I("circle-check-big")}Confirmada hoy a las ${AHORA}</span><button class="btn" data-do="view" data-a="bitacora">Ver en la Bitácora</button>`;
  return `<span class="hint">¿Algo no quedó? Tócale el lápiz ${I("pencil")}</span><button class="btn primary" data-do="see" data-a="confirm">${I("check")}Confirmar la entrega</button>`;
}

/* ===== Lo que se abre encima: el texto, la confirmación o el detalle de una cosa ===== */
const NUEVA = () => `| 16 | ${HOY} | [Corregir: ${ENTREGAS[S.n].title}](.ai-orchestra/cuaderno/prompts/corregir-${ENTREGAS[S.n].file}.md) |  |  | Corrige la fila ${S.n}. |`;
const shell = (title, sub, body, foot) => `<aside class="drawer panel col" aria-label="${esc(title)}"><header><div class="grow"><h2 class="title">${esc(title)}</h2><small>${sub}</small></div><button class="icon-btn" data-do="close" aria-label="Cerrar">${I("x")}</button></header><div class="scroll body" id="side">${body}</div>${foot ? `<footer>${foot}</footer>` : ""}</aside>`;
function drawer(e, n) {
  const d = S.drawer, k = hasFixes(n); if (!d) return "";
  if (d === "confirm") return shell("Confirmar la entrega", `Se anota en la fila ${n} de <code>BITACORA.md</code>`, `<p class="why">${e.items.some((i) => i.group === "bad") ? "Lo que no quedó como lo pediste se queda como está. " : ""}Solo se agrega lo que está en verde:</p><div class="row-text">${rawRow(n, true)}</div>`, `<button class="btn primary" data-do="confirm">${I("check")}Confirmar</button><button class="btn plain" data-do="close">Cancelar</button>`);
  if (d === "prompt") {
    if (e.answered && !k) return shell("Prompt de corrección", "Todavía no lleva nada", '<p class="why">Toca el lápiz de lo que no quedó, o escríbelo aquí.</p>' + other(), "");
    const after = S.used ? `<div class="after done" role="status"><b>${I("bookmark-check")}Anotado en la fila 16</b><p>Cuando el agente la complete, su entrega sale aquí.</p></div>` : S.copied && e.answered ? `<div class="after" role="status"><b>¿Ya lo pegaste en tu agente?</b><p>Márcalo como usado para poder revisar la corrección. Se agrega esta fila en <code>BITACORA.md</code>:</p><div class="row-text">${esc(NUEVA())}</div><button class="btn small" data-do="use">${I("bookmark-check")}Marcar como usado</button></div>` : "";
    return shell(e.answered ? "Prompt de corrección" : "Pídele que conteste", e.answered ? `Lleva ${plural(k, "cosa", "cosas")}` : "El agente completa la fila, no tú", `${after}${exact()}${other()}`, `<button class="btn primary" data-do="copy">${I("copy")}Copiar para tu agente</button><button class="btn plain" data-do="same" data-a="Se abriría en el Cuaderno, para ajustarlo.">${I("book-open")}Abrir en el Cuaderno</button>`);
  }
  const i = item(d), f = i.file, on = number(d) > 0, p = i.proof;
  const about = f ? { commit: `Está en <code>${e.commit}</code>, el commit que anotó el agente.`, unknown: `Cambió entre las ${e.used} y las ${e.answered}, pero no está en el commit que anotó el agente. No se sabe quién lo cambió: pudo ser el agente o tú.`, you: `Lo guardaste tú desde AI Orchestra, a las ${f.at}.`, nocommit: "El agente no ha anotado su commit. No se sabe quién lo cambió: pudo ser el agente o tú." }[f.who] : tick(p.text ?? "");
  const more = p.diff ? `<div class="source"><header><code>${esc(p.diff.path)}</code></header><ol>${p.diff.lines.map(([s, l]) => `<li class="${s === "+" ? "plus" : "less"}"><i>${s}</i><span>${esc(l)}</span></li>`).join("")}</ol></div>` : p.said ? `<div><h3>Esto dijo la herramienta</h3><pre class="err">${esc(p.said)}</pre><small><code>${esc(p.where)}</code></small></div>` : "";
  return shell(i.short, f ? `<code>${esc(f.path)}</code>` : p.kind === "said" ? "Lo dice el agente" : p.kind === "cannot" ? "No se puede comprobar" : "Lo comprobó AI Orchestra", `${f ? "" : `<div><h3>${i.from === "pruebas" ? "Lo que siempre se revisa" : "Lo que pediste"}</h3><p>${i.from === "pruebas" ? "Lo que ya pasaba sigue pasando." : i.from === "nota" ? "Que dijera qué quedó sin probar." : `«${tick(i.ask)}»`}</p></div>`}<div><h3>Lo que se sabe</h3><p>${p.kind === "said" ? `«${about}»` : about}</p></div>${more}<label class="more"><h3>Lo que viste tú</h3><textarea class="field" rows="3" id="note" data-note="${esc(d)}" placeholder="Opcional. Va en el texto con tus palabras">${esc(S.notes[d] ?? "")}</textarea></label>`, `<button class="btn ${on ? "" : "primary"}" data-do="mark" data-a="${esc(d)}">${I(on ? "x" : "pencil")}${on ? "Quitar de la corrección" : "Agregar a la corrección"}</button>`);
}
const other = () => `<label class="more"><b>¿Viste algo más?</b><textarea class="field" id="extra" rows="2" placeholder="Escríbelo en tus palabras y se agrega al texto">${esc(S.extra)}</textarea></label>`;

function Entrega() {
  const n = S.n, e = ENTREGAS[n], bar = S.drawer === "prompt" || S.drawer === "confirm" ? "" : actions(e, n);
  return `<div class="stage scroll" id="main"><header class="head"><div class="grow"><h1>${verdict(e, n)}</h1><div class="pick"><button data-do="pick" aria-expanded="${S.pick}"><b>${esc(e.title)}</b>${I("chevron-down")}</button>${picker()}</div></div><div class="when"><small>Lo usaste hoy a las ${e.used}. ${e.answered ? `Contestó a las ${e.answered}.` : `El último archivo cambió a las ${e.last}: puede que siga trabajando.`}</small><span><button class="link" data-do="same" data-a="Se abriría el texto exacto que copiaste.">Ver lo que pediste</button><button class="link" data-do="view" data-a="bitacora">Fila ${n} de la Bitácora</button></span></div></header>
<div class="halves"><section class="facts" aria-label="Lo que comprobó AI Orchestra"><h2>${I("search")}Lo que comprobó AI Orchestra</h2><h3>${plural(e.files.length, "archivo cambió", "archivos cambiaron")}</h3>${map(e)}<h3>Pruebas de <code>${e.runs.folder}</code></h3>${tests(e)}</section>
<section class="says" aria-label="Lo que dice el agente"><h2>${I("message-square-text")}Lo que dice el agente</h2>${letter(e, n)}</section></div></div>${drawer(e, n)}${bar ? `<div class="dock ${S.drawer ? "aside" : ""}"><div class="glass bar act" role="group" aria-label="Qué sigue">${bar}</div></div>` : ""}`;
}
