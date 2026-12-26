"use strict";
/* B. Mesa: un lienzo libre. Se pone lo que sea donde sea, se mueve, se une y se le da nombre. Nada tiene un lugar fijo. */
VISTA.b = {
  cuadro(n) {
    const { d } = S, t = rolDe(n), c = chocan(d, n.id), solo = propia(n) && !n.v.length;
    return `<div class="tile ${esLugar(n) ? "lugar-t" : ""} ${propia(n) ? "propia-t" : ""} ${deAgente(n) ? "de-agente" : ""} ${c ? "mal" : ""}" style="--tone:var(--${t.tono});left:${n.x}px;top:${n.y}px" role="button" tabindex="0" data-do="abrir" data-a="${n.id}" data-parte="${n.id}" data-nodo="${n.id}" aria-pressed="${S.abierta === n.id}"><span class="tile-head"><span class="tile-badge">${I(deAgente(n) ? "bot" : t.icono)}</span><span class="grow"><small>${esc(solo ? "Parte propia" : esLugar(n) ? (n.desde ? `Desde ${n.desde}` : t.nombre) : nombreDe(d, n))}</small><b>${esc(valor(n))}</b></span></span><span class="puerto" data-puerto="${n.id}" title="Arrastra para unir"></span></div>`;
  },
  uniones(n) {
    const { d } = S, l = d.cables.filter((c) => c.a === n.id || c.b === n.id), libres = d.nodos.filter((x) => x !== n && !unidos(d, n.id, x.id) && !(esLugar(n) && esLugar(x)));
    return `<div class="grupo"><h4>Unido con</h4>${l.map((c) => { const sale = c.a === n.id, o = nodo(d, sale ? c.b : c.a); return `<div class="union">${sale ? "" : `<b>${esc(enFrase(d, o).replace(/, por.*$/, ""))}</b>`}<input class="field" data-campo="cable:${c.id}" value="${esc(c.t)}" placeholder="se conecta con" aria-label="Qué hace esta unión" autocomplete="off">${sale ? `<b>${esc(enFrase(d, o).replace(/, por.*$/, ""))}</b>` : ""}<button class="icon-btn" data-do="soltar" data-a="${c.id}" aria-label="Quitar la unión">${I("x")}</button></div>`; }).join("")}${libres.length ? `<select class="field" data-elige="unir" aria-label="Unir con"><option value="">Unir con…</option>${libres.map((x) => `<option value="${x.id}">${esc(x.v.length ? valor(x) : nombreDe(d, x))}</option>`).join("")}</select>` : ""}</div>`;
  },
  panel() {
    const { d } = S, k = S.abierta, n = nodo(d, k), c = d.cables.find((x) => x.id === k), cerrar = `<button class="icon-btn" data-do="cerrar" aria-label="Cerrar">${I("x")}</button>`;
    if (n) { const ch = chocan(d, k); return `<aside class="panel inspect col" aria-label="${esc(nombreDe(d, n))}"><header class="fila"><span class="tile-badge" style="--tone:var(--${rolDe(n).tono})">${I(rolDe(n).icono)}</span><span class="grow"><h2 class="title">${esc(valor(n))}</h2><small>${esc(propia(n) ? "Parte propia" : nombreDe(d, n))}</small></span><button class="icon-btn" data-do="quitar" data-a="${k}" aria-label="Quitar" title="Quitar, Supr">${I("trash-2")}</button>${cerrar}</header><div class="scroll body" data-keep="b-${k}">${ch ? bloqueChoque(ch) : ""}${editor(n)}${this.uniones(n)}</div></aside>`; }
    if (c) return `<aside class="panel inspect col" aria-label="Unión"><header class="fila"><span class="tile-badge">${I("spline")}</span><h2 class="title grow">Unión</h2><button class="icon-btn" data-do="quitar" data-a="${k}" aria-label="Quitar" title="Quitar, Supr">${I("trash-2")}</button>${cerrar}</header><div class="scroll body"><p><b>${esc(enFrase(d, nodo(d, c.a)).replace(/,$/, ""))}</b></p>${campoLab("Qué hace", `cable:${k}`, c.t, "se conecta con")}<div class="opts">${FRASES.map((f) => opt("frase", k, f, c.t === f, f)).join("")}</div><p><b>${esc(enFrase(d, nodo(d, c.b)).replace(/,$/, ""))}</b></p><button class="btn small" data-do="voltear" data-a="${k}">Cambiar el sentido</button></div></aside>`;
    if (k && (k === "proyecto" || ["tipo", "carpeta", "combo"].includes(k))) return `<aside class="panel inspect col" aria-label="El proyecto"><header class="fila"><h2 class="title grow">El proyecto</h2>${cerrar}</header><div class="scroll body" data-keep="b-base"><div class="cabeza">${general()}</div><h3>Cómo se trabaja</h3>${trabajo()}</div></aside>`;
    return "";
  },
  crear() {
    const { d } = S, empezo = d.nodos.length || d.vacio, { x, y, z } = S.vista, p = S.punto, panel = empezo || S.abierta === "proyecto" ? this.panel() : "";
    const centro = `<button class="glass bar volver" data-do="abrir" data-a="proyecto" aria-expanded="${S.abierta === "proyecto"}">${I("settings-2")}<b class="cut">${esc(d.nombre.trim() || "Proyecto sin nombre")}</b></button>`;
    return `${barraCrear({ centro, accion: angosto() ? "Revisar" : "Revisar y crear", hacer: "revisar" })}<div class="lienzo ${panel ? "con-panel" : ""}" data-lienzo>${empezo ? `<div class="mundo" style="transform:translate(${x}px,${y}px) scale(${z})"><svg class="cables"></svg>${d.nodos.map((n) => this.cuadro(n)).join("")}<div class="letreros"></div>${p ? `<div class="aqui" style="left:${p.x}px;top:${p.y}px;transform:scale(${1 / z})">${buscador("mesa")}</div>` : ""}</div>${d.nodos.length || p ? "" : `<div class="vacio">${I("square-plus")}<b>La mesa es tuya</b><p>Doble clic donde quieras y escribe lo que sea: Svelte, Redis, una impresora. O pega una lista separada por comas.</p></div>`}` : `<div class="mesa-inicio scroll"><div><h1>¿Con qué empiezas?</h1><p>Es solo un punto de partida: después mueves, quitas y agregas lo que quieras.</p>${arranques()}</div></div>`}</div>
${empezo ? `<div class="glass bar dock ${panel ? "con-panel" : ""}"><button class="btn primary" data-do="ponerAqui">${I("plus")}Agregar</button><button class="nav" data-do="acomodar">${I("layout-grid")}${angosto() ? "" : "Acomodar"}</button><button class="icon-btn" data-do="acercar" data-a="-1" aria-label="Alejar">${I("minus")}</button><button class="nav zoom" data-do="encajar" title="Ver todo">${Math.round(z * 100)} %</button><button class="icon-btn" data-do="acercar" data-a="1" aria-label="Acercar">${I("plus")}</button></div>` : ""}${panel}`;
  },
  /** El hueco que dejan las barras y el panel. */
  hueco() { const l = $("[data-lienzo]"), w = l.clientWidth - ($(".inspect") ? $(".inspect").offsetWidth + 16 : 0); return { w, h: l.clientHeight, arriba: 80, abajo: 78 }; },
  encajar() {
    const { d } = S; if (!d.nodos.length || !$(".mundo")) return;
    const h = this.hueco(), x0 = Math.min(...d.nodos.map((n) => n.x)), y0 = Math.min(...d.nodos.map((n) => n.y)), w = Math.max(...d.nodos.map((n) => n.x)) + W - x0, a = Math.max(...d.nodos.map((n) => n.y)) + H - y0, libreH = h.h - h.arriba - h.abajo, z = Math.max(0.6, Math.min(1, (h.w - 40) / w, (libreH - 16) / a));
    S.vista = { z, x: Math.max(16, (h.w - w * z) / 2) - x0 * z, y: h.arriba + Math.max(8, (libreH - a * z) / 2) - y0 * z };
  },
  despues() {
    if (S.encajar) { S.encajar = false; this.encajar(); } this.mover(); this.cables();
    if (S.punto && !$("#app .aqui :focus")) $('.aqui [data-campo="busca"]')?.focus({ preventScroll: true });
    if (S.aLaVista) { // lo que se abre no queda debajo del panel
      const n = nodo(S.d, S.aLaVista), h = this.hueco(), v = S.vista; S.aLaVista = null; if (n) { v.x += Math.min(0, h.w - 20 - (n.x + W) * v.z - v.x); v.x += Math.max(0, 16 - n.x * v.z - v.x); this.mover(); }
    }
    if (S.punto) { // si la lista no cabe, la mesa se recorre lo justo
      const l = $("[data-lienzo]").getBoundingClientRect(), h = this.hueco(), c = $(".aqui").getBoundingClientRect(), b = ($(".aqui .hallados") ?? $(".aqui")).getBoundingClientRect(), dx = Math.min(0, l.left + h.w - 16 - c.right) || Math.max(0, l.left + 16 - c.left), dy = Math.max(l.top + h.arriba - c.top, Math.min(0, l.bottom - h.abajo - b.bottom));
      if (dx || dy < 0 || c.top < l.top + h.arriba) { S.vista.x += dx; S.vista.y += dy; this.mover(); }
    }
  },
  mover() { const { x, y, z } = S.vista, m = $(".mundo"); if (!m) return; m.style.transform = `translate(${x}px,${y}px) scale(${z})`; $(".zoom").textContent = `${Math.round(z * 100)} %`; const l = $("[data-lienzo]"); l.style.backgroundPosition = `${x}px ${y}px`; l.style.backgroundSize = `${22 * z}px ${22 * z}px`; },
  /** El camino entre dos cuadros, de la orilla más cercana a la más cercana. */
  camino(a, b) {
    const A = { x: a.x + W / 2, y: a.y + a.h / 2 }, B = { x: b.x + W / 2, y: b.y + b.h / 2 }, dx = B.x - A.x, dy = B.y - A.y, lado = Math.abs(dy) < (a.h + b.h) / 2 + 8 || (Math.abs(dx) > W + 20 && Math.abs(dx) > Math.abs(dy) * 1.8);
    const p = lado ? [A.x + Math.sign(dx) * W / 2, A.y, B.x - Math.sign(dx) * W / 2, B.y] : [A.x, A.y + Math.sign(dy) * a.h / 2, B.x, B.y - Math.sign(dy) * b.h / 2], m = lado ? (p[0] + p[2]) / 2 : (p[1] + p[3]) / 2;
    return { d: lado ? `M${p[0]} ${p[1]}C${m} ${p[1]} ${m} ${p[3]} ${p[2]} ${p[3]}` : `M${p[0]} ${p[1]}C${p[0]} ${m} ${p[2]} ${m} ${p[2]} ${p[3]}`, x: (p[0] + p[2]) / 2, y: (p[1] + p[3]) / 2, cabe: lado ? Math.abs(p[2] - p[0]) : Math.abs(p[3] - p[1]) > 26 ? 999 : 0 };
  },
  cables() {
    const { d } = S, svg = $(".cables"); if (!svg) return; const alto = {}, ch = pendientes(d);
    for (const e of $$(".tile[data-nodo]")) alto[e.dataset.nodo] = e.offsetHeight;
    const caja = (id) => ({ ...nodo(d, id), h: alto[id] }), l = d.cables.map((c) => ({ c, r: this.camino(caja(c.a), caja(c.b)), mal: ch.some((x) => x.partes[0] === c.a && x.partes.includes(c.b)), en: esLugar(nodo(d, c.b)) }));
    svg.innerHTML = l.sort((a, b) => a.mal - b.mal).map(({ c, r, mal, en }) => `<g data-do="abrir" data-a="${c.id}" class="${mal ? "mal" : ""} ${en ? "en" : ""} ${S.abierta === c.id ? "on" : ""}"><path class="toca" d="${r.d}"/><path d="${r.d}"/></g>`).join("") + '<path class="nuevo" d=""/>';
    const z = $(".letreros"); z.innerHTML = l.filter(({ c, en }) => (c.t.trim() && !en) || S.abierta === c.id).map(({ c, r }) => `<button data-do="abrir" data-a="${c.id}" data-cabe="${r.cabe}" style="left:${r.x}px;top:${r.y}px" aria-pressed="${S.abierta === c.id}">${esc(c.t.trim() || "se conecta con")}</button>`).join("");
    for (const e of $$("button", z)) if (+e.dataset.cabe < e.offsetWidth + 8 && e.ariaPressed !== "true") e.hidden = true;
  },
  revisar() { return `${barraCrear({ centro: `<button class="glass bar volver" data-do="volver">${I("pencil")}Seguir en la mesa</button>` })}<div class="uno">${visor(S.d, { titulo: "Esto se va a escribir" })}</div>`; },
  creado() {
    const { d } = S, cuadroA = (x) => cuadro(x.ruta === "AGENTS.md" ? "compass" : "file-text", x.ruta, x.trata, x.ruta === "AGENTS.md" ? "guide" : "leaf"), piezas = S.hecho.filter((x) => x.ruta.includes("/piezas/")).length;
    return `${barraHoy(d.nombre)}<div class="nacido scroll"><div class="nacidos">${S.hecho.filter((x) => !x.ruta.includes("/")).map(cuadroA).join("")}<div class="area"><header>${I("folder")}.ai-orchestra</header>${cuadro("compass", "INDICE.md", "Dónde trabajar", "guide")}${cuadro("folder", "cuaderno", `La guía, el prompt${piezas ? ` y ${plural(piezas, "pieza", "piezas")}` : ""}`, "folder", "gray")}</div><div class="hueco">${I("bot")}Aquí va el código. Lo hace tu agente.</div></div></div>
<aside class="panel inspect col ancho" aria-label="El prompt para tu agente"><header><span class="tag ok">${I("check")}Creado</span><h2 class="title">Ahora sigue tu agente</h2><p>${nota()}</p><div class="acts">${botonCopiar()}<button class="btn" data-do="cuaderno">En el Cuaderno</button></div></header><div class="exact scroll entero" tabindex="0" aria-label="El prompt">${exacto(prompt(d))}</div></aside>`;
  },
};
Object.assign(DO, {
  soltar(id) { S.d.cables = S.d.cables.filter((c) => c.id !== id); },
  frase(id, f) { S.d.cables.find((c) => c.id === id).t = f; },
  voltear(id) { const c = S.d.cables.find((x) => x.id === id); if (!esLugar(nodo(S.d, c.b))) [c.a, c.b] = [c.b, c.a]; else di("Un lugar siempre va al final: es donde corre."); },
  acomodar() { acomodar(S.d); S.encajar = true; },
  encajar() { S.encajar = true; },
  acercar(s) { const h = VISTA.b.hueco(); zoom(S.vista.z * (+s > 0 ? 1.2 : 1 / 1.2), h.w / 2, h.h / 2); },
  ponerAqui() { const h = VISTA.b.hueco(), { x, y, z } = S.vista; S.busca = ""; S.abierta = null; S.punto = { x: Math.round((h.w / 2 - x) / z - W / 2), y: Math.round((h.arriba + 40 - y) / z) }; },
});
function zoom(z, cx, cy) { const v = S.vista, n = Math.min(1.6, Math.max(0.4, z)); v.x = cx - (cx - v.x) * (n / v.z); v.y = cy - (cy - v.y) * (n / v.z); v.z = n; }

/* ===== El ratón y el teclado en la mesa ===== */
const enMesa = (e) => { const r = $("[data-lienzo]").getBoundingClientRect(), { x, y, z } = S.vista; return { x: (e.clientX - r.left - x) / z, y: (e.clientY - r.top - y) / z }; };
let tapa = false; // el clic que sigue a un arrastre no cuenta
document.addEventListener("pointerdown", (e) => {
  if (S.prop !== "b" || S.pantalla !== "crear" || e.button || !e.target.closest("[data-lienzo]") || !$(".mundo") || e.target.closest(".aqui, .letreros")) return;
  tapa = false; const puerto = e.target.closest("[data-puerto]"), t = e.target.closest("[data-nodo]"), n = t && nodo(S.d, t.dataset.nodo), antes = JSON.stringify(S.d), ini = { x: e.clientX, y: e.clientY }, v = { ...S.vista }, pos = n && { x: n.x, y: n.y }; let movio = false;
  const sobre = (ev) => document.elementsFromPoint(ev.clientX, ev.clientY).map((x) => x.closest?.("[data-nodo]")).find((x) => x && x !== t);
  const mueve = (ev) => {
    const dx = ev.clientX - ini.x, dy = ev.clientY - ini.y; if (!movio && Math.hypot(dx, dy) < 5) return; movio = true;
    if (puerto) { const p = enMesa(ev), h = t.offsetHeight; $(".cables .nuevo").setAttribute("d", `M${n.x + W / 2} ${n.y + h}L${p.x} ${p.y}`); for (const x of $$(".tile.recibe")) x.classList.remove("recibe"); sobre(ev)?.classList.add("recibe"); }
    else if (n) { n.x = Math.round((pos.x + dx / v.z) / 10) * 10; n.y = Math.round((pos.y + dy / v.z) / 10) * 10; t.style.left = `${n.x}px`; t.style.top = `${n.y}px`; t.classList.add("mueve"); VISTA.b.cables(); }
    else { S.vista = { ...v, x: v.x + dx, y: v.y + dy }; VISTA.b.mover(); }
  };
  const suelta = (ev) => {
    document.removeEventListener("pointermove", mueve); document.removeEventListener("pointerup", suelta); document.removeEventListener("pointercancel", suelta); if (!movio) return; tapa = true; setTimeout(() => { tapa = false; }, 0);
    if (puerto && ev.type === "pointerup") { const o = sobre(ev); if (o) { const b = o.dataset.nodo; if (esLugar(n) && esLugar(nodo(S.d, b))) di("Dos lugares no se unen: une cada uno con lo que corre ahí."); else { const c = conectar(S.d, n.id, b); if (c) S.abierta = c.id; } } else { const p = enMesa(ev); S.busca = ""; S.abierta = null; S.punto = { x: Math.round(p.x - W / 2), y: Math.round(p.y), desde: n.id }; } }
    recuerda(antes); pintar();
  };
  document.addEventListener("pointermove", mueve); document.addEventListener("pointerup", suelta); document.addEventListener("pointercancel", suelta);
});
document.addEventListener("click", (e) => {
  if (tapa) { tapa = false; e.stopImmediatePropagation(); return; }
  if (S.prop === "b" && S.pantalla === "crear" && $(".mundo") && e.target.closest("[data-lienzo]") && !e.target.closest("[data-do], .aqui") && (S.abierta || S.punto)) { S.abierta = null; S.punto = null; pintar(); }
}, true);
document.addEventListener("dblclick", (e) => {
  const x = document.elementFromPoint(e.clientX, e.clientY); if (S.prop !== "b" || S.pantalla !== "crear" || !$(".mundo") || !x?.closest("[data-lienzo]") || x.closest("[data-do], [data-nodo], .aqui")) return;
  const p = enMesa(e); S.busca = ""; S.abierta = null; S.punto = { x: Math.round(p.x - W / 2), y: Math.round(p.y - H / 2) }; pintar();
});
document.addEventListener("wheel", (e) => {
  if (S.prop !== "b" || !$(".mundo") || !e.target.closest?.("[data-lienzo]") || e.target.closest(".hallados")) return; e.preventDefault(); const r = $("[data-lienzo]").getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) zoom(S.vista.z * Math.exp(-e.deltaY / 400), e.clientX - r.left, e.clientY - r.top); else { S.vista.x -= e.deltaX; S.vista.y -= e.deltaY; } VISTA.b.mover();
}, { passive: false });
document.addEventListener("keydown", (e) => {
  const t = e.target.closest?.("[data-nodo]"), n = t && nodo(S.d, t.dataset.nodo), enCampo = e.target.matches?.("input, textarea, select"); if (S.prop !== "b" || S.pantalla !== "crear" || enCampo) return;
  const f = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key], borra = ["Delete", "Backspace"].includes(e.key) && (n?.id ?? (nodo(S.d, S.abierta) || S.d.cables.some((c) => c.id === S.abierta) ? S.abierta : null));
  if ((e.key === "Enter" || e.key === " ") && n) { e.preventDefault(); return t.click(); }
  if (!(f && n) && !borra) return; e.preventDefault(); const antes = JSON.stringify(S.d); if (borra) DO.quitar(borra); else { n.x += f[0]; n.y += f[1]; } recuerda(antes, borra ? null : `mueve:${n.id}`); pintar();
});
