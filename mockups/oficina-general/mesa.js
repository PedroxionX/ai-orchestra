"use strict";
/* La mesa: carpetas que se mueven y se guardan una dentro de otra, montones, y los hilos entre documentos. */
const ANCHO = { word: 118, pdf: 118, excel: 158, power: 176 }, ALTO = 162, PASO = 26, FILA = ALTO + 52, CARPETA = { w: 150, h: 122 };
const altoDe = (d) => Math.round((TIPOS[d.t].h * ANCHO[d.t]) / TIPOS[d.t].w);
function medida(id) { const k = que(id); if (k === "c") return { ...CARPETA }; const d = k === "m" ? del(id)[0] : doc(id); return { w: ANCHO[d.t] + (k === "m" ? 12 : 0), h: altoDe(d) + (k === "m" ? 10 : 0) }; }

/* Piezas: se usan igual en la mesa, en el estante y mientras se arrastran. */
const nombreHTML = (x, clase = "") => (S.nombra === x.id ? `<input class="renombra ${clase}" data-nombra data-foco="nombra" value="${esc(x.n)}" aria-label="Nombre" spellcheck="false">` : `<b class="${clase}">${esc(x.n)}</b>`);
const TONO = (c) => `--tono:var(--${c.tono ?? "gray"})`;
function carpetaHTML(c) {
  const l = docsDe(c.id).slice(0, 3), dentro = subs(c.id).length;
  return `<span class="fold" style="${TONO(c)}"><span class="atras"></span><span class="asoma">${l.map((d) => mini(d, d.t === "word" || d.t === "pdf" ? 58 : 84)).join("")}</span>${dentro ? `<span class="hija" aria-hidden="true"></span>` : ""}<span class="frente">${nombreHTML(c)}<small>${cuenta(c.id)}</small></span></span>`;
}
const montonHTML = (m, w) => { const l = del(m.id); return `<span class="pila"><i></i><i></i>${mini(l[0], w)}</span><span class="cuantos">${l.length}</span>`; };
const pieHTML = (id) => { const k = que(id), x = cosa(id); return `<span class="pie ${k === "d" ? x.t : ""}">${I(k === "m" ? "layers" : TIPOS[x.t].i)}${nombreHTML(x)}</span>`; };
const casa = (id) => !S.busca || docsDe(id).some(encuentra) || (que(id) !== "d" && cosa(id).n.toLowerCase().includes(S.busca.trim().toLowerCase()));
function nodo(id, s, { hace = "sel", clase = "", extra = "" } = {}) {
  const k = que(id), x = cosa(id), n = avisa(id), sel = S.sels.includes(id), tag = S.nombra === id && k === "c" ? "div" : "button", tipo = { d: "documento", c: "carpeta", m: "montón" }[k];
  return `<div class="nodo k-${k} ${clase} ${W.nuevos.includes(id) ? "nuevo" : ""} ${casa(id) ? "" : "fuera"} ${VISTA.cerca?.has(id) ? "cerca" : ""}" style="${s.x != null ? `left:${s.x}px;top:${s.y}px;` : ""}width:${s.w}px" data-item="${id}" data-suelta="${k}:${id}"><${tag} class="cuerpo-n" data-do="${hace}" data-a="${id}" ${hace === "sel" ? `aria-pressed="${sel}"` : ""} aria-label="${esc(x.n)}, ${tipo}">${k === "c" ? carpetaHTML(x) : k === "m" ? montonHTML(x, s.w - 12) : mini(x, s.w)}</${tag}>${k === "c" ? "" : pieHTML(id)}${hace === "sel" ? `<button class="marca ${sel && S.sels.length > 1 ? "si" : ""}" data-do="marca" data-a="${id}" aria-pressed="${sel}" title="Elegir varios" aria-label="Elegir ${esc(x.n)}">${I("check")}</button>` : ""}${n ? `<button class="globo" data-do="abrir" data-a="cot" title="Tu agente propuso cambios" aria-label="Ver los ${n} cambios que propone tu agente">${n}</button>` : ""}${extra}</div>`;
}

/* Acomodo */
let mapa;
function fluye(ids, max) { const en = {}; let x = 0, y = 0, w = 0; for (const id of ids) { const m = medida(id); if (x && x + m.w > max) { x = 0; y += FILA; } en[id] = { ...m, x, y: y + ALTO - m.h }; x += m.w + PASO; w = Math.max(w, x - PASO); } return { en, w, h: ids.length ? y + FILA : 0 }; }
const choca = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
function acomodo() {
  const cajas = [], todo = objetos(S.en), areas = todo.filter((id) => carp(id)?.abierta), sueltos = todo.filter((id) => !areas.includes(id));
  for (const id of areas) { const c = carp(id), f = fluye(objetos(id), c.ancho ?? 560), hay = f.h > 0; cajas.push({ id, area: true, f, w: Math.max(f.w + 40, hay ? 290 : 300), h: 50 + (hay ? f.h : 150) }); }
  for (const id of sueltos) { const m = medida(id); cajas.push({ id, w: m.w, h: m.h + (que(id) === "c" ? 6 : 50), m }); }
  const puestas = [], pon = (b, x, y) => { b.x = x; b.y = y; for (let i = 0, p; i < 40 && (p = puestas.find((q) => choca(b, q, 14))); i++) { const dx = p.x + p.w + 40 - b.x, dy = p.y + p.h + 28 - b.y; if (dx < dy && i < 20) b.x += dx; else b.y += dy; } puestas.push(b); };
  const con = cajas.filter((b) => cosa(b.id).pos), sin = cajas.filter((b) => !cosa(b.id).pos); con.sort((a, b) => (b.id === S.movido) - (a.id === S.movido) || cosa(a.id).pos.y - cosa(b.id).pos.y || cosa(a.id).pos.x - cosa(b.id).pos.x); for (const b of con) pon(b, cosa(b.id).pos.x, cosa(b.id).pos.y);
  const base = con.length ? Math.max(...con.map((b) => b.y + b.h)) + 40 : 0, tope = 1290, sa = sin.filter((b) => !b.area), aa = sin.filter((b) => b.area); let y = base;
  const f = fluye(sa.map((b) => b.id), S.en ? 1000 : tope); for (const b of sa) { b.x = f.en[b.id].x; b.y = f.en[b.id].y + y; puestas.push(b); } if (f.h) y += f.h + 16;
  let x = 0, alto = 0; for (const b of aa) { if (x && x + b.w > tope) { x = 0; y += alto + 40; alto = 0; } b.x = x; b.y = y; x += b.w + 40; alto = Math.max(alto, b.h); puestas.push(b); }
  const sitio = {}; for (const b of cajas) if (b.area) for (const [id, s] of Object.entries(b.f.en)) { s.x += 20; s.y += 50; sitio[id] = { ...s, x: s.x + b.x, y: s.y + b.y }; } else sitio[b.id] = { ...b.m, x: b.x, y: b.y };
  const x0 = Math.min(0, ...cajas.map((b) => b.x)), y0 = Math.min(0, ...cajas.map((b) => b.y));
  return { cajas, sitio, x0, y0, w: Math.max(300, ...cajas.map((b) => b.x + b.w)) - x0, h: Math.max(200, ...cajas.map((b) => b.y + b.h)) - y0 };
}
const libre = () => ({ w: app.clientWidth - (S.hist && !angosto() ? 356 : 0), h: app.clientHeight });
const encuadra = () => { const l = libre(), w = l.w - 48, h = l.h - 168, z = Math.min(S.en ? 1.15 : 1.05, Math.max(0.74, Math.min(w / mapa.w, h / mapa.h))); S.cam = { z, x: Math.max(24, (l.w - mapa.w * z) / 2) - mapa.x0 * z, y: 86 + Math.max(0, Math.min(60, (h - mapa.h * z) / 2)) - mapa.y0 * z }; };
/** Un lugar libre a la vista para lo que se acaba de crear. */
function hueco(w, h) { mapa = acomodo(); if (!S.cam) encuadra(); const { x, y, z } = S.cam, l = libre(), x1 = (28 - x) / z, y1 = (92 - y) / z, x2 = (l.w - 28 - x) / z - w, y2 = (l.h - 86 - y) / z - h; for (let j = y1; j <= y2; j += 20) for (let i = x1; i <= x2; i += 20) if (!mapa.cajas.some((b) => choca(b, { x: i, y: j, w, h }, 16))) return { x: Math.round(i), y: Math.round(j) }; S.cam = null; return { x: 0, y: mapa.y0 + mapa.h + 40 }; }
const visible = (id) => { const d = doc(id); return d && [id, d.m, ...ruta(d.c).map((c) => c.id)].find((x) => x && mapa.sitio[x]); };
const curva = (a, b) => { const ax = a.x + a.w / 2, bx = b.x + b.w / 2; if (Math.abs(a.y + a.h - b.y - b.h) < 90) { const s = Math.min(a.y, b.y) - 6 - Math.abs(ax - bx) * 0.03; return { d: `M${ax} ${a.y}C${ax} ${s - 14} ${bx} ${s - 14} ${bx} ${b.y}`, x: (ax + bx) / 2, y: s - 4 }; } const baja = a.y < b.y, y1 = baja ? a.y + a.h + 42 : a.y, y2 = baja ? b.y : b.y + b.h + 42, m = (y1 + y2) / 2; return { d: `M${ax} ${y1}C${ax} ${m} ${bx} ${m} ${bx} ${y2}`, x: (ax + bx) / 2, y: m }; };
function hilosDe(id) { if (!id || que(id) === "c") return []; const mios = new Set(docsDe(id).map((d) => d.id)), vistos = new Set(); return W.hilos.filter(([a, b]) => mios.has(a) || mios.has(b)).map(([a, b, q]) => [visible(a), visible(b), q]).filter(([a, b]) => a && b && a !== b && !vistos.has([a, b].sort().join()) && vistos.add([a, b].sort().join())); }

function areaHTML(b) {
  const c = carp(b.id), ids = Object.keys(b.f.en), sel = S.sels.includes(c.id), pares = parecidos(c.id);
  return `<section class="area ${sel ? "elegida" : ""} ${W.nuevos.includes(c.id) ? "nuevo" : ""}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;${TONO(c)}" data-area="${c.id}" data-item="${c.id}" data-suelta="c:${c.id}" aria-label="Carpeta ${esc(c.n)}"><header title="Arrastra para mover la carpeta">${I("grip-vertical")}${S.nombra === c.id ? nombreHTML(c) : `<button class="titulo-a cut" data-do="sel" data-a="${c.id}" aria-pressed="${sel}">${esc(c.n)}</button>`}<span class="grow"></span>${pares ? `<button class="sugiere" data-do="agrupa" data-a="${pares.join(",")}">${I("layers")}Agrupar ${pares.length}</button>` : ""}<button class="icon-btn" data-do="extiende" data-a="${c.id}" title="Cerrar la carpeta" aria-label="Cerrar la carpeta ${esc(c.n)}">${I("minus")}</button><button class="icon-btn" data-do="entrar" data-a="${c.id}" title="Entrar a la carpeta" aria-label="Entrar a ${esc(c.n)}">${I("maximize")}</button></header>${ids.length ? ids.map((id) => nodo(id, b.f.en[id])).join("") : `<p class="hueco">Está vacía. Suelta aquí documentos u otra carpeta.</p>`}</section>`;
}
function acciones() {
  const id = S.sels.length === 1 && !S.varios ? S.sels[0] : null; if (!id || !que(id) || S.pide || S.nombra || S.busca || S.monton || S.mira || S.mueve) return ""; const k = que(id), caja = mapa.cajas.find((b) => b.id === id && b.area), s = caja ?? mapa.sitio[id]; if (!s) return "";
  const b = (hace, a, icono, t, clase = "plain") => `<button class="btn small ${clase}" data-do="${hace}" data-a="${a}">${icono ? I(icono) : ""}${t}</button>`, solo = (hace, a, icono, t) => `<button class="icon-btn" data-do="${hace}" data-a="${a}" title="${t}" aria-label="${t}">${I(icono)}</button>`;
  const x = cosa(id), partes = S.menu === "color" ? Object.entries(TONOS).map(([t, n]) => `<button class="tono" style="--tono:var(--${t})" data-do="color" data-a="${id}:${t}" aria-pressed="${(x.tono ?? "gray") === t}" title="${n}" aria-label="${n}"></button>`).join("") + solo("menu", "color", "check", "Listo")
    : k === "d" ? b("abrir", id, "", "Abrir", "primary") + (id === "p-con" ? b("usar", "", "layout-template", "Usar plantilla") : "") + b("pide", id, "bot", "Pedir al agente") + solo("mira", id, "eye", "Vista previa") + solo("mover", "", "folder-input", "Mover a una carpeta") + solo("nombra", id, "pencil", "Cambiar nombre") + (x.t !== "pdf" ? solo("pdf", id, "file-output", "Guardar como PDF") : "")
    : k === "m" ? b("monton", id, "", "Abrir el montón", "primary") + b("pide", id, "bot", "Pedir para todos") + solo("mover", "", "folder-input", "Mover a una carpeta") + solo("nombra", id, "pencil", "Cambiar nombre") + solo("separa", id, "ungroup", "Separar el montón")
    : b("entrar", id, "", "Entrar", "primary") + b("extiende", id, x.abierta ? "minus" : "maximize", x.abierta ? "Cerrar" : "Extender aquí") + solo("mover", "", "folder-input", "Guardar dentro de otra carpeta") + solo("nombra", id, "pencil", "Cambiar nombre") + solo("menu", "color", "palette", "Color") + solo("pide", id, "bot", "Pedir al agente para toda la carpeta");
  const { x: cx, y: cy, z } = S.cam; return `<div class="glass acciones" data-acciones data-arriba="${cy + s.y * z}" style="left:${cx + (s.x + s.w / 2) * z}px;top:${caja ? cy + s.y * z - 46 : cy + (s.y + s.h + (k === "c" ? 8 : 44)) * z}px">${partes}</div>`;
}
function dock() {
  const n = S.sels.length; if (n > 1 || S.varios) return `<div class="dock bar glass" data-dock><b class="nombre">${n ? plural(n, "elegido", "elegidos") : "Encierra o toca lo que quieras juntar"}</b>${n ? `<button class="btn primary" data-do="agrupa" data-a="" ${n < 2 ? "disabled" : ""}>${I("layers")}Agrupar</button><button class="nav" data-do="carpeta" data-a="sels">${I("folder-plus")}En carpeta nueva</button><button class="nav" data-do="mover" data-a="">${I("folder-input")}Mover a…</button>` : ""}<button class="icon-btn" data-do="${S.varios ? "varios" : "suelta"}" aria-label="Terminar">${I("x")}</button></div>`;
  return `<div class="dock bar glass" data-dock><button class="icon-btn" data-do="zoom" data-a="-" aria-label="Alejar">${I("minus")}</button><button class="nav" data-do="zoom" data-a="0" title="Ver todo">${Math.round(S.cam.z * 100)}%</button><button class="icon-btn" data-do="zoom" data-a="+" aria-label="Acercar">${I("plus")}</button><i class="raya"></i><button class="nav" data-do="varios">${I("square-dashed-mouse-pointer")}Elegir varios</button><button class="nav" data-do="carpeta">${I("folder-plus")}Carpeta nueva</button><button class="nav" data-do="acomoda">${I("layout-grid")}Acomodar</button>${doc("p-con") ? `<button class="nav" data-do="usar">${I("layout-template")}Usar plantilla</button>` : ""}</div>`;
}
VISTA.mesa = () => {
  if (!W.docs.length && !W.carpetas.length) return `<div class="centro"><h1>Tu mesa está libre</h1><p>Empieza con una hoja, haz una carpeta, o abre una que ya tengas.</p>${VISTA.empezar()}</div>`;
  mapa = acomodo(); if (!S.cam) encuadra(); const { x, y, z } = S.cam, h = hilosDe(S.sels.length === 1 && S.sels[0]).map(([a, b, q]) => ({ ...curva(mapa.sitio[a], mapa.sitio[b]), q, a, b })), pares = S.en && parecidos(S.en); VISTA.cerca = new Set(h.flatMap((t) => [t.a, t.b]));
  const html = `<div class="lienzo ${S.varios ? "varios" : ""}" data-lienzo data-suelta="mesa"><div class="mundo" style="transform:translate(${x}px,${y}px) scale(${z})">${mapa.cajas.filter((b) => b.area).map(areaHTML).join("")}${mapa.cajas.filter((b) => !b.area).map((b) => nodo(b.id, { ...b.m, x: b.x, y: b.y })).join("")}<svg class="hilos" width="10" height="10" aria-hidden="true">${h.map((t) => `<path d="${t.d}"/>`).join("")}</svg>${h.map((t) => `<span class="rotulo" style="left:${t.x}px;top:${t.y}px">${t.q}</span>`).join("")}</div>${mapa.cajas.length ? "" : `<div class="centro nada-c"><h1>${esc(nombreDe(S.en))} está vacía</h1><p>Crea algo aquí, o arrastra documentos hasta su nombre, arriba.</p>${VISTA.empezar()}</div>`}${pares ? `<button class="btn sugiere-c" data-do="agrupa" data-a="${pares.join(",")}">${I("layers")}Estos ${pares.length} se parecen. Agruparlos</button>` : ""}${acciones()}</div>${dock()}`;
  VISTA.cerca = null; return html;
};

/* Acercar y recorrer */
function acerca(k, px, py) { const c = S.cam, z = Math.min(2.4, Math.max(0.35, c.z * k)); c.x = px - ((px - c.x) * z) / c.z; c.y = py - ((py - c.y) * z) / c.z; c.z = z; }
const mueveMundo = () => { const { x, y, z } = S.cam, m = $(".mundo"); if (m) m.style.transform = `translate(${x}px,${y}px) scale(${z})`; };
DO.zoom = (a) => { if (a === "0") S.cam = null; else acerca(a === "+" ? 1.2 : 1 / 1.2, libre().w / 2, app.clientHeight / 2); };
app.addEventListener("wheel", (e) => { if (!e.target.closest("[data-lienzo]")) return; e.preventDefault(); const r = app.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) acerca(Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top); else { S.cam.x -= e.deltaX; S.cam.y -= e.deltaY; } mueveMundo(); $("[data-acciones]")?.remove(); clearTimeout(S.quieto); S.quieto = setTimeout(() => (V ? 0 : draw()), 140); }, { passive: false });

/* Arrastrar. Lo mismo desde la mesa, el estante o un montón abierto; se suelta en carpetas, montones, documentos, la ruta de arriba o al lado. */
let V = null;
function empieza(id, x, y) {
  const el = $$(`[data-item="${id}"]`).find((e) => !e.closest(".sombra")), r = el.getBoundingClientRect(), ids = S.sels.includes(id) && S.sels.length > 1 ? [...S.sels] : [id], z = el.closest(".mundo") ? S.cam.z : 1, g = el.cloneNode(true);
  g.className += " sombra-n"; Object.assign(g.style, { left: 0, top: 0, transform: `scale(${z})`, transformOrigin: "0 0" }); const s = document.createElement("div"); s.className = "sombra"; s.inert = true; s.style.setProperty("--ox", x - r.left + "px"); s.style.setProperty("--oy", y - r.top + "px"); s.innerHTML = `<div class="sombra-c"></div><span class="dice"></span>${ids.length > 1 ? `<span class="cuantos">${ids.length}</span>` : ""}`; s.firstChild.append(g); app.append(s);
  V = { id, ids, dx: x - r.left, dy: y - r.top, s, area: que(id) === "c" && el.matches(".area"), doc: !!S.abierta }; for (const i of ids) for (const e of $$(`[data-item="${i}"]`)) if (!e.closest(".sombra")) e.classList.add("lleva"); $("[data-acciones]")?.remove(); app.classList.add("arrastrando"); lleva(x, y);
}
/** Qué pasaría si se suelta aquí. Si no aplica, se prueba con lo que lo contiene. */
function destinoDe(x, y) {
  const ids = V.ids, docs = ids.every((i) => que(i) !== "c"), mio = padre(ids[0]);
  for (let e = document.elementFromPoint(x, y)?.closest("[data-suelta]"); e; e = e.parentElement?.closest("[data-suelta]")) {
    const [k, a = ""] = e.dataset.suelta.split(":"), id = a || null; if (id && ids.includes(id)) continue;
    if (k === "lado") { if (ids.length === 1 && que(ids[0]) === "d" && ids[0] !== S.abierta) return { e, dice: "Abrir al lado", f: () => DO.lado(ids[0]) }; continue; }
    if (k === "d" || k === "m") { if (!docs || (k === "d" && S.monton)) continue; const m = k === "d" ? doc(id).m : id; if (m && ids.every((i) => doc(i)?.m === m)) continue; return { e, dice: k === "m" ? `Agregar a ${mont(id).n}` : `Agrupar con ${doc(id).n}`, f: () => agrupa(ids, id) }; }
    if (k === "c") { if (!cabe(ids, id)) return { e: null, dice: "" }; if (ids.every((i) => padre(i) === id && !doc(i)?.m)) return e.matches("[data-area]") ? { e: null, dice: "", f: (p) => entre(ids, id, p) } : { e: null, dice: "" }; return { e, dice: `${ids.some((i) => que(i) === "c") ? "Guardar dentro de" : "Pasar a"} ${nombreDe(id)}`, dentro: true, f: () => mete(ids, id) }; }
    if (k === "mesa") return { e: null, dice: ids.every((i) => padre(i) === S.en && !doc(i)?.m) ? "" : `Dejar en ${nombreDe(S.en)}`, f: (p) => { S.movido = ids[0]; mete(ids, S.en, p); fija(ids); } };
  }
  return { e: null, dice: "" };
}
/** Al mover algo a mano, lo demás se queda donde está. */
function fija(ids) { for (const b of mapa.cajas) if (!ids.includes(b.id) && que(b.id) && padre(b.id) === S.en && !cosa(b.id).pos) cosa(b.id).pos = { x: b.x, y: b.y }; }
function entre(ids, cid, p) { const orden = objetos(cid).filter((i) => !ids.includes(i) && mapa.sitio[i]), cx = p.x + (mapa.sitio[ids[0]]?.w ?? 0) / 2, cy = p.y + 60, sig = orden.find((i) => { const s = mapa.sitio[i]; return cy < s.y + s.h + 40 && cx < s.x + s.w / 2; }); const f = foto(), mueve = (l, son, antes) => { const van = l.filter(son), quedan = l.filter((x) => !van.includes(x)), i = antes ? quedan.findIndex(antes) : -1; quedan.splice(i < 0 ? quedan.length : i, 0, ...van); return quedan; };
  if (ids.every((i) => que(i) === "c")) W.carpetas = mueve(W.carpetas, (c) => ids.includes(c.id), sig && ((c) => c.id === sig)); else W.docs = mueve(W.docs, (d) => ids.includes(d.id) || ids.includes(d.m), sig && ((d) => d.id === sig || d.m === sig)); S.previa = f; }
function lleva(x, y) {
  const o = app.getBoundingClientRect(); V.s.style.transform = `translate(${x - o.left - V.dx}px,${y - o.top - V.dy}px)`; V.x = x; V.y = y; const d = destinoDe(x, y); if (V.d?.e !== d.e) { V.d?.e?.classList.remove("recibe"); d.e?.classList.add("recibe"); } V.d = d; V.s.classList.toggle("dentro", !!d.dentro); V.s.classList.toggle("junta", /^Agr/.test(d.dice)); const t = $(".dice", V.s); t.textContent = d.dice; t.hidden = !d.dice;
}
function sueltaAqui() {
  const v = V; if (!v) return; V = null; app.classList.remove("arrastrando"); v.s.remove(); S.arrastro = Date.now(); const o = app.getBoundingClientRect(), c = S.cam; const p = c && { x: Math.round((v.x - v.dx - o.left - c.x) / c.z), y: Math.round((v.y - v.dy - o.top - c.y) / c.z) }; if (v.d?.f) { v.d.f(p); if (!v.doc && v.d.dice !== "Abrir al lado" && !S.sels.some(que)) S.sels = []; } draw();
}
function cancela() { if (!V) return; V.s.remove(); V = null; app.classList.remove("arrastrando"); draw(); }
app.addEventListener("pointerdown", (e) => {
  S.demo = null; if (e.button || V || e.target.closest("input, textarea, select, .acciones, .globo, .marca, .al-lado, .sombra")) return; const it = e.target.closest("[data-item]"), li = e.target.closest("[data-lienzo]"); if (!it && !li) return;
  const x0 = e.clientX, y0 = e.clientY, c0 = S.cam && { ...S.cam }, o = app.getBoundingClientRect(), marco = li && (S.varios || e.shiftKey) && !(it && !it.matches(".area")); let movio = false, caja;
  const mover = (v) => { const dx = v.clientX - x0, dy = v.clientY - y0; if (!movio) { if (Math.hypot(dx, dy) < 5) return; movio = true; if (marco) { caja = document.createElement("div"); caja.className = "encierra"; app.append(caja); } else if (it) empieza(it.dataset.item, x0, y0); else $("[data-acciones]")?.remove(); }
    if (marco) Object.assign(caja.style, { left: Math.min(x0, v.clientX) - o.left + "px", top: Math.min(y0, v.clientY) - o.top + "px", width: Math.abs(dx) + "px", height: Math.abs(dy) + "px" }); else if (it) V && lleva(v.clientX, v.clientY); else { S.cam.x = c0.x + dx; S.cam.y = c0.y + dy; mueveMundo(); } };
  const fin = (v) => { for (const [t, f] of [["pointermove", mover], ["pointerup", fin], ["pointercancel", nada]]) removeEventListener(t, f); if (!movio) return; S.arrastro = Date.now(); if (marco) { const r = caja.getBoundingClientRect(); caja.remove(); const toca = $$(".mundo .nodo").filter((n) => { const q = $(".cuerpo-n", n).getBoundingClientRect(); return q.left < r.right && r.left < q.right && q.top < r.bottom && r.top < q.bottom; }).map((n) => n.dataset.item); S.sels = [...new Set([...(v.shiftKey || S.varios ? S.sels : []), ...toca])]; draw(); } else if (it) sueltaAqui(); else draw(); };
  const nada = () => { fin.x = 1; caja?.remove(); for (const [t, f] of [["pointermove", mover], ["pointerup", fin], ["pointercancel", nada]]) removeEventListener(t, f); cancela(); };
  addEventListener("pointermove", mover); addEventListener("pointerup", fin); addEventListener("pointercancel", nada);
});

/* Para que se vea sin tocar nada: una mano hace el movimiento de verdad, con lo mismo de arriba. */
async function demuestra(id, a) {
  const yo = (S.demo = {}), espera = (ms) => new Promise((r) => setTimeout(r, ms)), quieto = matchMedia("(prefers-reduced-motion: reduce)").matches; await document.fonts.ready; await espera(900); if (S.demo !== yo) return;
  const de = $(`.mundo [data-item="${id}"] :is(header, .cuerpo-n)`) ?? $(`.mundo [data-item="${id}"]`), al = $(`.mundo [data-suelta="${a}"]`); if (!de || !al) return; const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + Math.min(r.width / 2, 60), r.y + Math.min(r.height / 2, 50)]; }, [x0, y0] = c(de), r = al.getBoundingClientRect(), x1 = r.x + r.width * (al.matches(".area") ? 0.93 : 0.5), y1 = r.y + r.height * (al.matches(".area") ? 0.8 : 0.45);
  const o = app.getBoundingClientRect(), mano = document.createElement("div"); mano.className = "mano"; mano.innerHTML = I("mouse-pointer-2"); app.append(mano); const va = (x, y) => (mano.style.transform = `translate(${x - o.left}px,${y - o.top}px)`); va(x0, y0); await espera(500); if (S.demo !== yo) return mano.remove(); empieza(id, x0, y0);
  const t0 = performance.now(), dura = quieto ? 1 : 1700; await new Promise((ok) => { const paso = () => { if (S.demo !== yo || !V) return ok(); const k = Math.min(1, (performance.now() - t0) / dura), s = k * k * (3 - 2 * k), x = x0 + (x1 - x0) * s, y = y0 + (y1 - y0) * s; lleva(x, y); va(x, y); k < 1 ? setTimeout(paso, 16) : ok(); }; paso(); });
  if (S.demo !== yo) { mano.remove(); return cancela(); } await espera(1100); mano.remove(); if (S.demo === yo) sueltaAqui(); else cancela();
}
