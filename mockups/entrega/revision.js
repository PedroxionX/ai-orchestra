"use strict";
/* Entrega: a la izquierda, lo que pediste junto a lo que se sabe de eso; a la derecha, lo que sigue. */
const BY = { fact: ["search", "Comprobado"], said: ["message-square-text", "Lo dice el agente"], cannot: ["eye-off", "No se puede comprobar"], silent: ["circle-dashed", "El agente no lo contestó"] };
function proofBox(i) {
  const p = i.proof, [icon, by] = BY[p.kind], open = S.open.has(i.id);
  const more = p.diff ? `<div class="source"><header><code>${esc(p.diff.path)}</code></header><ol>${p.diff.lines.map(([s, l]) => `<li class="${s === "+" ? "plus" : "less"}"><i>${s}</i><span>${esc(l)}</span></li>`).join("")}</ol></div>` : p.said ? `<pre class="said">${esc(p.said)}</pre><small><code>${esc(p.where)}</code></small>` : "";
  return `<div class="proof ${p.kind} ${i.ok === false ? "bad" : ""}"><span class="by">${I(icon)}${by}</span>${p.text ? `<p>${tick(p.kind === "said" ? `«${p.text}»` : p.text)}</p>` : ""}${more ? `<button class="link" data-do="open" data-a="${i.id}" aria-expanded="${open}">${open ? "Ocultar" : p.open}</button>${open ? more : ""}` : ""}</div>`;
}
function row(i) {
  const on = !!S.marks[i.id], can = i.group !== "silent";
  return `<article class="pair"><span class="lead-mark">${sign(i.ok, i.proof.kind)}</span><div class="ask">${origin(i.from)}<p>${i.from === "nota" || i.from === "pruebas" ? tick(i.ask) : `«${tick(i.ask)}»`}</p></div>${proofBox(i)}${can ? `<button class="fix" data-do="mark" data-a="${i.id}" aria-pressed="${on}" aria-label="Corregir: ${esc(i.ask)}">${I(on ? "square-check" : "square")}Corregir</button>` : "<span></span>"}
${on && i.group !== "bad" ? `<div class="seen"><textarea class="field" rows="1" id="note-${i.id}" data-note="${i.id}" aria-label="Qué viste" placeholder="Qué viste. Si lo dejas vacío, el agente lo revisa otra vez">${esc(S.notes[i.id] ?? "")}</textarea></div>` : ""}</article>`;
}
const WHO = { commit: (e) => `En su commit, <code>${e.commit}</code>`, unknown: () => "Fuera de su commit. Pudo ser el agente o tú", you: (e, f) => `Lo guardaste tú desde aquí, a las ${f.at}`, nocommit: () => "Sin commit anotado. Pudo ser el agente o tú" };
const files = (e) => `<h2 class="shelf">Archivos que cambiaron <span class="count">${e.files.length}</span><small>${e.answered ? `De las ${e.used}, cuando usaste el prompt, a las ${e.answered}, cuando el agente contestó` : `Desde las ${e.used}, cuando usaste el prompt`}</small></h2><ul class="files">${e.files.map((f) => `<li><span class="lang" style="--tone:var(--${f.tone})">${f.lang}</span><code class="grow">${esc(f.path)}</code>${f.fresh ? '<span class="tag">Nuevo</span>' : ""}${f.bad ? '<span class="tag error">No se debía tocar</span>' : ""}<small class="${f.who === "commit" ? "" : f.who === "you" ? "" : "doubt"}">${WHO[f.who](e, f)}</small></li>`).join("")}</ul>`;
const GROUPS = [["bad", "No quedó como lo pediste", ""], ["silent", "Falta que el agente lo conteste", ""], ["look", "Te toca mirarlo", "Lo dice el agente, o no se puede saber con los archivos"], ["good", "Bien, y comprobado", ""]];
function verdict(e, n) {
  const bad = e.items.filter((i) => i.group === "bad").length;
  if (S.confirmed[n]) return ["Entrega confirmada", `Quedó anotado en la fila ${n} de tu bitácora.`];
  if (!e.answered) return ["El agente no ha contestado", `Lo usaste hoy a las ${e.used}. El último archivo cambió a las ${e.last}: puede que siga trabajando.`];
  const facts = e.items.filter((i) => i.proof.kind === "fact").length, saids = e.items.filter((i) => i.proof.kind === "said").length;
  return [bad ? plural(bad, "cosa no quedó como la pediste", "cosas no quedaron como las pediste") : "Nada contradice lo que pediste", bad ? `Lo usaste hoy a las ${e.used} y el agente contestó a las ${e.answered}.` : `${facts} cosas las comprobó AI Orchestra y ${saids} las dice el agente.`];
}

/* ===== A la derecha: corregir, confirmar o pedir la respuesta ===== */
const NUEVA = () => `| 16 | ${HOY} | [Corregir: ${ENTREGAS[S.n].title}](.ai-orchestra/cuaderno/prompts/corregir-${ENTREGAS[S.n].file}.md) |  |  | Corrige la fila ${S.n}. |`;
const extra = () => `<label class="more other"><b>¿Viste algo más que no quedó?</b><textarea class="field" id="extra" rows="1" placeholder="Escríbelo en tus palabras y se agrega al texto">${esc(S.extra)}</textarea></label>`;
const copyFoot = () => `<footer><button class="btn primary" data-do="copy">${I("copy")}Copiar para tu agente</button><button class="btn plain" data-do="same" data-a="Se abriría en el Cuaderno, para ajustarlo.">${I("book-open")}Abrir en el Cuaderno</button></footer>`;
function side() {
  const n = S.n, e = ENTREGAS[n], k = hasFixes(n);
  if (!e.answered) return `<header><div class="grow"><h2 class="title">Pídele que conteste</h2><small>${k ? "También lleva lo que marcaste" : "Él completa la fila, no tú"}</small></div></header><div class="scroll body" id="side">${exact()}</div>${copyFoot()}`;
  if (k) {
    const after = S.used ? `<div class="after done" role="status"><b>${I("bookmark-check")}Anotado en la fila 16</b><p>Cuando el agente la complete, aquí podrás revisar la corrección.</p></div>`
      : S.copied ? `<div class="after" role="status"><b>${I("check")}¿Ya lo pegaste en tu agente?</b><p>Márcalo como usado para poder revisar la corrección. Se agrega esta fila en <code>BITACORA.md</code>:</p><div class="row-text">${esc(NUEVA())}</div><button class="btn primary small" data-do="use">Marcar como usado</button></div>` : "";
    return `<header><div class="grow"><h2 class="title">Prompt de corrección</h2><small>Lleva ${plural(k, "cosa marcada", "cosas marcadas")}</small></div></header><div class="scroll body" id="side">${after}${exact()}</div>${copyFoot()}`;
  }
  if (S.confirmed[n]) return `<div class="blank small">${I("circle-check-big")}<h2 class="title">Confirmada hoy a las ${AHORA}</h2><p>Si después ves algo mal, marca «Corregir» y se arma el prompt.</p><button class="btn" data-do="view" data-a="bitacora">${I("notebook-pen")}Ver en la Bitácora</button></div>`;
  const left = e.items.some((i) => i.group === "bad");
  return `<header><div class="grow"><h2 class="title">¿Quedó bien?</h2><small>No has marcado nada para corregir</small></div></header><div class="scroll body" id="side"><p class="why">${left ? "Si confirmas así, lo que no quedó como lo pediste se queda como está." : "Mira lo que dice el agente. Si algo no quedó, marca «Corregir» en su renglón y aquí se arma el prompt."}</p><div class="more"><b>Así queda la fila ${n} en BITACORA.md</b><div class="row-text">${rawRow(n, true)}</div></div></div><footer><button class="btn primary" data-do="confirm">${I("check")}Confirmar la entrega</button></footer>`;
}
function Entrega() {
  const n = S.n, e = ENTREGAS[n], [title, sub] = verdict(e, n);
  return `<div class="time"><section class="sheet"><div class="scroll grid" id="main"><header class="over-top"><button class="link back" data-do="log">${I("arrow-left")}Bitácora, fila ${n}</button><h1 class="big">${title}</h1><p class="of"><b>${esc(e.title)}</b><button class="link" data-do="same" data-a="Se abriría el texto exacto que copiaste.">Ver lo que pediste</button></p><small>${sub}</small>${e.did ? `<div class="proof said whole"><span class="by">${I("message-square-text")}Qué dice el agente que hizo</span><p>«${tick(e.did)}»</p></div>` : ""}</header>
${GROUPS.map(([g, name, about]) => { const l = e.items.filter((i) => i.group === g); return l.length ? `<h2 class="shelf">${name} <span class="count ${g === "bad" ? "error" : g === "silent" ? "warning" : ""}">${l.length}</span>${about ? `<small>${about}</small>` : ""}</h2>${l.map(row).join("")}` : ""; }).join("")}${extra()}${files(e)}<p class="rest">Solo se compara lo que el prompt pide en <b>limites</b> y <b>terminado-cuando</b>. Lo demás, léelo tú.</p></div></section><aside class="panel col" aria-label="Qué sigue">${side()}</aside></div>`;
}
