"use strict";
/* La terminal, hasta abajo de Scripts. Es de la persona: lo que escribe corre tal cual, y los agentes no entran.
   Aquí el shell es de mentira y entiende pocas órdenes. Hay una por proyecto y sigue viva al cambiar de sección. */
const TERMINAL = "kitty"; // La de afuera, la que cada quien escoge en Ajustes.
const bajito = () => app.clientHeight < 640;
const T = (id = S.now) => (S.term[id] ??= { abierta: false, cwd: "", lineas: [], valor: "", hist: [], pos: 0, corre: null });
const aqui = (id = S.now) => `${P(id).name}${T(id).cwd ? `/${T(id).cwd}` : ""}`;
const pide$ = (id = S.now) => `ana ${aqui(id)} $ `;
const termVivas = () => S.open.filter((id) => S.term[id]?.corre);

/** Lo que hay en una carpeta, según el mapa del proyecto y sus scripts. */
function hay(id, cwd) {
  const rutas = [...P(id).map.flatMap(([f, l]) => l.map(([k, n]) => (f ? `${f}/` : "") + n + (k === "c" ? "/" : ""))), ...lista(id).map((g) => g.archivo)], pre = cwd ? `${cwd}/` : "";
  return [...new Set(rutas.filter((r) => r.startsWith(pre)).map((r) => r.slice(pre.length)).filter(Boolean).map((r) => (r.includes("/") ? `${r.split("/")[0]}/` : r)))].sort();
}
function ejecuta(id, orden) {
  const t = T(id), di = (...l) => t.lineas.push(...l); di(pide$(id) + orden); t.valor = ""; if (!orden.trim()) return;
  t.hist.push(orden); t.pos = t.hist.length; const [c, ...a] = orden.trim().split(/\s+/), x = a[0] ?? "";
  const ruta = (r) => { const p = r.startsWith("~") ? [] : t.cwd.split("/").filter(Boolean); for (const s of r.replace(/^~\/?/, "").split("/")) { if (s === "..") p.pop(); else if (s && s !== ".") p.push(s); } return p.join("/"); };
  const g = lista(id).find((y) => (c.startsWith("./") ? y.archivo === ruta(c) : y.orden === orden.trim() && y.carpeta === (t.cwd ? `${t.cwd}/` : "")));
  if (c === "clear") t.lineas = [];
  else if (c === "pwd") di(`/home/ana/ejemplos/${aqui(id)}`);
  else if (c === "ls") di(hay(id, x ? ruta(x) : t.cwd).join("  ") || `ls: no se puede acceder a '${x}'`);
  else if (c === "cd") { const r = x ? ruta(x) : ""; if (!r || hay(id, r).length) t.cwd = r; else di(`cd: ${x}: No existe el archivo o el directorio`); }
  else if (c === "echo") di(a.join(" "));
  else if (c === "cat") { const y = lista(id).find((z) => z.archivo === ruta(x) && !z.desde); di(...(y ? y.lineas : [`cat: ${x}: No existe el archivo o el directorio`])); }
  else if (c === "git" && x === "status") di("En la rama main", "nada para hacer commit, el árbol de trabajo está limpio");
  else if (g) t.corre = { orden: orden.trim(), abierto: g.abierto, t: 0, plan: g.plan.filter(([, y]) => typeof y === "string"), falta: g.plan[0][0] };
  else di("Este mockup entiende ls, cd, pwd, cat, echo, clear, git status y los scripts, como ./run.sh");
}
function corta(id) { const t = T(id); if (t.corre) { t.lineas.push("^C"); t.corre = null; } else { t.lineas.push(`${pide$(id)}${t.valor}^C`); t.valor = ""; } }
function pasoTerm(id) {
  const t = T(id), c = t.corre; c.t++; c.falta--;
  while (c.falta <= 0 && c.plan.length) { t.lineas.push(c.plan.shift()[1]); c.falta = c.plan[0]?.[0] ?? 1; if (c.falta > 0) break; }
  if (!c.plan.length && !c.abierto && c.falta <= 0) { t.corre = null; return true; }
  return false;
}
const lineasTerm = (id) => T(id).lineas.map((l) => { const m = l.match(/^(ana \S+ \$ )(.*)$/); return `<div>${m ? `<span class="quien-t">${esc(m[1])}</span>${esc(m[2])}` : esc(l) || " "}</div>`; }).join("");
setInterval(() => {
  let cambia = false; for (const id of termVivas()) if (pasoTerm(id)) cambia = true;
  if (cambia) return draw();
  const t = S.term[S.now], el = $("[data-termlog]", app); if (!t?.corre || !el) return;
  $("[data-termreloj]", app).textContent = reloj(t.corre.t); const caja = el.parentElement, abajo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 30; el.innerHTML = lineasTerm(S.now); if (abajo) caja.scrollTop = caja.scrollHeight;
}, 1000);

function terminal() {
  if (S.fuera) return "";
  const id = S.now, t = T(), c = t.corre;
  return `<section class="terminal panel col ${t.abierta ? "abierta" : ""}" ${t.abierta ? `style="height:${S.altoTerm}px"` : ""} aria-label="Terminal">${t.abierta ? `<div class="estira" role="separator" aria-orientation="horizontal" aria-label="Alto de la terminal" aria-valuenow="${S.altoTerm}" tabindex="0" data-foco="estira" title="Arrastra para cambiar el alto"></div>` : ""}
<header><button class="abre-t" data-do="terminal" aria-expanded="${t.abierta}">${I("terminal")}<b>Terminal</b><code>${esc(aqui())}/</code></button>${c ? `<span class="estado ok"><i class="vivo"></i><code>${esc(c.orden)}</code></span><span class="reloj" data-termreloj>${reloj(c.t)}</span><button class="btn small" data-do="cortaTerm" title="Lo mismo que Ctrl C">${I("square")}Detener</button>` : ""}<span class="grow"></span>${t.abierta ? `<button class="btn small plain" data-do="afuera" title="Abre esta carpeta en ${TERMINAL}, en su propia ventana. Cuál usar se escoge en Ajustes.">${I("corner-down-right")}Abrir en ${TERMINAL}</button>` : ""}<button class="icon-btn" data-do="terminal" data-a="flecha" aria-label="${t.abierta ? "Guardar" : "Abrir"} la terminal">${I(t.abierta ? "chevron-down" : "chevron-up")}</button></header>
${t.abierta ? `<div class="pantalla scroll" data-keep="term-${id}" data-fin><div data-termlog role="log" aria-label="Lo que dice la terminal">${lineasTerm(id)}</div><div class="linea">${c ? "" : `<span class="quien-t">${esc(pide$())}</span>`}<input data-term data-foco="terminal" value="${esc(t.valor)}" aria-label="Escribe una orden" autocomplete="off" autocapitalize="off" spellcheck="false"></div></div><footer><small>Lo que escribes aquí corre sin preguntar. Solo tú la usas: los agentes no entran, ni con su permiso prendido.</small></footer>` : ""}</section>`;
}
Object.assign(DO, {
  terminal() { const t = T(); t.abierta = !t.abierta; if (t.abierta) S.focus = '[data-foco="terminal"]'; },
  cortaTerm() { corta(S.now); S.focus = '[data-foco="terminal"]'; },
  afuera() { say(`Aquí se abriría ${TERMINAL} en ${aqui()}/. En este mockup no hace nada.`); },
});
document.addEventListener("input", (e) => { if ("term" in e.target.dataset) T().valor = e.target.value; });
document.addEventListener("click", (e) => { if (e.target.closest(".pantalla") && !String(getSelection())) $("[data-term]", app)?.focus({ preventScroll: true }); });
document.addEventListener("keydown", (e) => {
  const mide = (d) => { S.altoTerm = Math.min(topeTerm(), Math.max(130, S.altoTerm + d)); };
  if (e.target.matches?.(".estira") && ["ArrowUp", "ArrowDown"].includes(e.key)) { e.preventDefault(); mide(e.key === "ArrowUp" ? 24 : -24); return draw(); }
  if (!e.target.dataset || !("term" in e.target.dataset)) return; const t = T();
  if (e.key === "Enter") { e.preventDefault(); if (t.corre) { t.lineas.push(t.valor); t.valor = ""; } else ejecuta(S.now, t.valor); draw(); }
  else if (e.ctrlKey && e.key.toLowerCase() === "c" && !String(getSelection())) { e.preventDefault(); corta(S.now); draw(); }
  else if (["ArrowUp", "ArrowDown"].includes(e.key) && t.hist.length) { e.preventDefault(); t.pos = Math.max(0, Math.min(t.hist.length, t.pos + (e.key === "ArrowUp" ? -1 : 1))); t.valor = e.target.value = t.hist[t.pos] ?? ""; }
});
const topeTerm = () => Math.max(130, ($(".tablero", app)?.clientHeight ?? 600) - 250);
document.addEventListener("pointerdown", (e) => {
  if (!e.target.matches?.(".estira")) return; e.preventDefault(); const y = e.clientY, h = S.altoTerm, caja = e.target.parentElement;
  const mueve = (m) => { S.altoTerm = Math.round(Math.min(topeTerm(), Math.max(130, h + y - m.clientY))); caja.style.height = `${S.altoTerm}px`; }, suelta1 = () => { removeEventListener("pointermove", mueve); removeEventListener("pointerup", suelta1); };
  addEventListener("pointermove", mueve); addEventListener("pointerup", suelta1);
});
