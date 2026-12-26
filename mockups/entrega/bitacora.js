"use strict";
/* Bitácora: la que ya existe. Lo nuevo es el estado de cada entrega, la respuesta por condición y el botón para revisarla. */
const DAY = (d) => ({ "2026-12-25": "Hoy", "2026-12-24": "Ayer" })[d] ?? d;
const cell = (s) => s.replace(/\n+/g, " ").replaceAll("|", "\\|").trim();
const rowsNow = () => [...FILAS, ...(S.used ? [{ n: 16, date: HOY, asked: `[Corregir: ${ENTREGAS[14].title}](…)`, done: "", commit: "", notes: "Corrige la fila 14.", fresh: true }] : [])];
const DONE = ` Confirmada el ${HOY}.`;
/** La fila tal como está en el archivo. En verde, lo que se agregaría. */
function rawRow(n, adding) { const r = FILAS.find((x) => x.n === n); return `| ${r.n} | ${r.date} | ${esc(cell(r.asked))} | ${esc(cell(r.done))} | ${esc(r.commit)} | ${esc(cell(r.notes))}${adding || S.confirmed[n] ? (adding ? `<ins>${DONE}</ins>` : DONE) : ""} |`; }
const plainAsk = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
function entries() {
  const l = rowsNow().reverse().filter((r) => fold([r.n, r.asked, r.done, r.commit, r.notes].join(" ")).includes(fold(S.q.trim())));
  if (!l.length) return `<p class="rest">Ninguna fila dice «${esc(S.q)}».</p>`;
  return [...new Set(l.map((r) => r.date))].map((d) => `<h2 class="day">${DAY(d)}</h2>${l.filter((r) => r.date === d).map((r) => {
    const st = r.fresh ? ["", "Recién usado"] : r.state ? ["ok", "Confirmada"] : stateOf(r.n), silent = r.review && !r.done;
    return `<button class="entry" data-do="row" data-a="${r.n}" aria-current="${r.n === S.n}"><span class="n">${r.n}</span><b class="${r.done ? "" : "missing"}">${r.done ? tick(r.done) : silent ? "El agente no lo contestó" : "El agente todavía no la completa"}</b>${r.commit ? `<span class="tag mono">${r.commit.replaceAll("`", "")}</span>` : "<span></span>"}<small>${esc(plainAsk(r.asked))}</small>${st ? `<span class="tag ${st[0]}">${st[1]}</span>` : "<span></span>"}</button>`;
  }).join("")}`).join("");
}
function fila() {
  const r = rowsNow().find((x) => x.n === S.n), e = r.review && ENTREGAS[r.n], block = (t, html) => (html ? `<div><h3>${t}</h3>${html}</div>` : "");
  const head = (sub) => `<header><div class="grow"><h2 class="title">Fila ${r.n}</h2><small>${sub}</small></div></header>`;
  if (!e) return `${head(DAY(r.date))}<div class="scroll body" id="side">${block("Qué pidió", `<p>${esc(plainAsk(r.asked))}</p>`)}${block("Qué se hizo", r.done && `<p>${tick(r.done)}</p>`)}${block("Commit", r.commit && `<p>${tick(r.commit)}</p>`)}${block("Notas", r.notes && `<p>${tick(r.notes)}</p>`)}${r.fresh ? '<p class="why">Cuando el agente complete la fila, aquí podrás revisar la entrega.</p>' : r.state ? "" : '<p class="why">No salió de un prompt del Cuaderno, así que no hay con qué compararla.</p>'}</div><footer><button class="btn" data-do="same" data-a="Editar la fila queda igual que hoy.">${I("pencil")}Editar</button></footer>`;
  const open = `<button class="btn plain" data-do="same" data-a="Abrir el prompt queda igual que hoy.">${I("file-text")}Abrir el prompt</button>`;
  if (!e.answered) return `${head(`Hoy. Usaste el prompt a las ${e.used}`)}<div class="scroll body" id="side">${block("Qué pidió", `<p>${esc(e.title)}</p>`)}<div class="proof silent"><span class="by">${I("circle-dashed")}El agente no lo contestó</span><p>Faltan qué se hizo, el commit y su respuesta a ${ORDEN[r.n].length} condiciones. No tienes que llenarlo tú: cópiale el texto para que lo haga.</p></div></div><footer><button class="btn primary" data-do="copy">${I("copy")}Copiar para pedírselo</button><button class="btn" data-do="view" data-a="entrega">${I("git-compare")}Revisar la entrega</button></footer>`;
  const conds = `<ol class="conds">${answers(r.n).map((i) => { const [, yes, how] = /^(Cumplida|No cumplida)\. (.*)$/s.exec(i.proof.text); return `<li>${sign(i.ok, "said")}<div><p>${tick(i.ask)}</p><small><b>${yes}.</b> ${tick(how)}</small></div></li>`; }).join("")}</ol>`;
  return `${head(`Hoy. El agente la completó a las ${e.answered}`)}<div class="scroll body" id="side">${block("Qué pidió", `<p>${esc(e.title)}</p>`)}${block("Qué se hizo", `<p>${tick(e.did)}</p>`)}${block("Commit", `<p><code>${e.commit}</code></p>`)}${block("Cómo contestó cada condición", conds)}${block("Sin probar", `<p>${e.untested || "Nada, según el agente."}</p>`)}${S.confirmed[r.n] ? block("Confirmada", `<p>Por ti, hoy a las ${AHORA}</p>`) : ""}<button class="link" data-do="raw" aria-expanded="${S.raw}">${S.raw ? "Ocultar la fila exacta" : "Ver la fila como está en BITACORA.md"}</button>${S.raw ? `<div class="row-text">${rawRow(r.n)}</div>` : ""}</div><footer><button class="btn primary" data-do="view" data-a="entrega">${I("git-compare")}Revisar la entrega</button>${open}</footer>`;
}
const Bitacora = () => `<div class="time log"><section class="sheet"><div class="scroll grid" id="main"><header class="over-top"><h1 class="title">Bitácora</h1><small>Lo que has ido construyendo, tal como está en <code>BITACORA.md</code>. Lo más nuevo va arriba.</small><label class="find">${I("search")}<input id="q" placeholder="Buscar por palabra, número o commit" aria-label="Buscar en la bitácora" value="${esc(S.q)}"></label></header>${entries()}</div></section><aside class="panel col" aria-label="Fila">${fila()}</aside></div>`;
