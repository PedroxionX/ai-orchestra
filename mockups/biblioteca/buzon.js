"use strict";
/* Propuestas: una hoja con solo lo que cambia, y la decisión siempre en el mismo lugar. */
const prop = () => S.props.find((p) => p.id === S.at) ?? S.props[0];
const sums = (o) => [o.lines.filter(([k]) => k === "+").length, o.lines.filter(([k]) => k === "-").length];
const LINE = ([k, t]) => `<p class="ln ${{ "+": "add", "-": "del", "=": "" }[k]}${/^#/.test(t) ? " head" : ""}">${k === "=" ? "" : `<span class="sr">${k === "+" ? "Se agrega: " : "Se quita: "}</span>`}${esc(t.replace(/^#+ /, "")) || "&nbsp;"}</p>`;
/** Lo que sigue igual se dobla, menos el renglón de junto. */
function changes(o) {
  let out = "", i = 0;
  while (i < o.lines.length) {
    let j = i; while (j < o.lines.length && o.lines[j][0] === "=") j++;
    if (j === i) { out += LINE(o.lines[i++]); continue; }
    const from = i ? i + 1 : i, to = j < o.lines.length ? j - 1 : j, id = `${S.opt}-${i}`;
    if (S.whole || S.unfolded.includes(id) || to - from < 2) out += o.lines.slice(i, j).map(LINE).join("");
    else out += o.lines.slice(i, from).map(LINE).join("") + `<button class="fold" data-do="unfold" data-a="${id}">${some(to - from, "línea igual", "líneas iguales")}</button>` + o.lines.slice(to, j).map(LINE).join("");
    i = j;
  }
  return out;
}
function tray() {
  const p = prop();
  if (!p) return '<div class="nothing big"><b>No hay nada por decidir</b><p>Cuando un agente quiera cambiar un prompt, una pieza o el índice, su versión llega aquí.</p></div>';
  const o = p.options[Math.min(S.opt, p.options.length - 1)], [add, del] = sums(o), edit = S.editing !== null;
  return `<div class="tray2"><nav class="panel" aria-label="Por decidir"><h1>Por decidir</h1><ul>${S.props.map((x) => `<li><button data-do="pick" data-a="${x.id}" aria-current="${x === p}">${I(x.icon)}<span><b>${esc(x.title)}</b><small>${x.kind}, ${x.options[0].when}</small>${x.options.length > 1 ? `<small class="more">${x.options.length} versiones para escoger</small>` : ""}${x.stale ? `<small class="warn">Tu archivo cambió</small>` : ""}</span></button></li>`).join("")}</ul></nav>
  <article class="sheet"><header><div class="grow"><h2>${esc(p.title)}</h2><small>${p.kind}${p.options[0].uses ? `. ${p.options[0].uses}` : ""}</small></div>${edit ? '<button class="btn plain" data-do="stop">Cancelar</button><button class="btn primary" data-do="save">Guardar corrección</button>' : `<button class="btn plain no" data-do="reject">Rechazar</button><button class="btn" data-do="edit">${I("pencil")}Editar</button><button class="btn primary" data-do="accept" ${p.stale ? "disabled" : ""}>${I("check")}Aceptar</button>`}</header>
  ${p.options.length > 1 ? `<div class="pickone"><div class="seg" role="group" aria-label="Cuál ver">${p.options.map((x, i) => `<button data-do="opt" data-a="${i}" aria-pressed="${x === o}">${esc(x.who)}, ${x.when.split(", ")[1]}</button>`).join("")}</div><small>Son para el mismo prompt. Al aceptar una, la otra se rechaza.</small></div>` : ""}
  ${p.stale ? `<div class="stale">${I("triangle-alert")}<p><b>Cambiaste este archivo después de la propuesta.</b> No se tocó. Con «Editar» la ajustas a lo que hay ahora.</p></div>` : ""}
  <div class="whyrow"><p>${esc(o.why)}</p><small>${esc(o.who)}, ${o.when}</small></div>
  <div class="howrow"><span class="plus">${some(add, "línea nueva", "líneas nuevas")}</span>${del ? `<span class="less">${some(del, "línea menos", "líneas menos")}</span>` : ""}<div class="seg" role="group" aria-label="Cómo verlo"><button data-do="whole" data-a="" aria-pressed="${!S.whole}">Solo lo que cambia</button><button data-do="whole" data-a="1" aria-pressed="${S.whole}">Completo</button></div></div>
  <div class="scroll text" id="text">${edit ? `<textarea class="field" id="edit" aria-label="Tu corrección" rows="16">${esc(S.editing)}</textarea>` : changes(o)}</div></article></div>`;
}
