"use strict";
/* A. Mesa: tus documentos están sobre un lienzo y un hilo dice cuál salió de cuál. */
(() => {
  const ANCHO = { word: 118, pdf: 118, excel: 158, power: 176 }, ALTO = 152, PASO = 26;
  const AREAS = { Plantillas: { x: 0, fila: 0, w: 494 }, Clientes: { x: 584, fila: 0, w: 640 }, Contratos: { x: 0, fila: 1, w: 494 }, Taller: { x: 544, fila: 1, w: 946 } };
  const alto = (d) => Math.round(TIPOS[d.t].h * ANCHO[d.t] / TIPOS[d.t].w);
  function acomodo() {
    const areas = {}, sitio = {}, filas = [0, 0];
    for (const c of CARPETAS) { const a = AREAS[c]; let x = 20, y = 48, n = 1; for (const d of W.docs.filter((d) => d.c === c && !d.pos)) { const w = ANCHO[d.t]; if (x > 20 && x + w > a.w - 14) { x = 20; y += ALTO + 74; n++; } sitio[d.id] = { x: a.x + x, y: y + ALTO - alto(d), w, h: alto(d) }; x += w + PASO; } areas[c] = { ...a, h: 48 + n * (ALTO + 74) }; filas[a.fila] = Math.max(filas[a.fila], areas[c].h); }
    for (const c of CARPETAS) { const a = areas[c]; a.y = a.fila ? filas[0] + 54 : 0; a.h = filas[a.fila]; for (const d of W.docs) if (d.c === c && !d.pos) sitio[d.id].y += a.y; }
    for (const d of W.docs) if (d.pos) sitio[d.id] = { ...d.pos, w: ANCHO[d.t], h: alto(d) };
    return { areas, sitio, h: filas[0] + 54 + filas[1], w: 1490 };
  }
  let mapa;
  const encuadra = () => { const w = app.clientWidth - 48, h = app.clientHeight - 172, z = Math.min(1.25, Math.max(0.8, Math.min(w / mapa.w, h / mapa.h))); S.cam = { z, x: Math.max(24, (app.clientWidth - mapa.w * z) / 2), y: 84 + Math.max(0, (h - mapa.h * z) / 2) }; };
  const curva = (a, b) => { const ax = a.x + a.w / 2, bx = b.x + b.w / 2, junto = Math.abs(a.y + a.h - b.y - b.h) < 90;
    if (junto) { const s = Math.min(a.y, b.y) - 6 - Math.abs(ax - bx) * 0.03; return { d: `M${ax} ${a.y}C${ax} ${s - 14} ${bx} ${s - 14} ${bx} ${b.y}`, x: (ax + bx) / 2, y: s - 4 }; }
    const baja = a.y < b.y, y1 = baja ? a.y + a.h + 42 : a.y, y2 = baja ? b.y : b.y + b.h + 42, m = (y1 + y2) / 2; return { d: `M${ax} ${y1}C${ax} ${m} ${bx} ${m} ${bx} ${y2}`, x: (ax + bx) / 2, y: m }; };
  const nodo = (d) => { const s = mapa.sitio[d.id], pend = d.id === "cot" && W.propuesta, cerca = S.sel && (S.sel === d.id || relacionados(S.sel).some((r) => r.d === d));
    return `<div class="nodo ${W.nuevos.includes(d.id) ? "nuevo" : ""} ${S.busca && !encuentra(d) ? "fuera" : ""}" style="left:${s.x}px;top:${s.y}px;width:${s.w}px" data-nodo="${d.id}"><button data-do="sel" data-a="${d.id}" aria-pressed="${S.sel === d.id}" class="${cerca ? "cerca" : ""}" aria-label="${esc(d.n)}, ${TIPOS[d.t].n}">${mini(d, s.w)}</button><span class="pie">${I(TIPOS[d.t].i)}<b>${esc(d.n)}</b></span>${pend ? `<button class="globo" data-do="abrir" data-a="cot" title="Tu agente propuso cambios" aria-label="Ver los ${pendientes().length} cambios que propone tu agente">${pendientes().length}</button>` : ""}</div>`; };
  function lienzo() {
    mapa = acomodo(); if (!S.cam) encuadra(); const { x, y, z } = S.cam, sel = S.sel && doc(S.sel), hilos = sel ? W.hilos.filter(([a, b]) => (a === sel.id || b === sel.id) && doc(a) && doc(b)).map(([a, b, q]) => ({ ...curva(mapa.sitio[a], mapa.sitio[b]), q })) : [];
    const s = sel && mapa.sitio[sel.id];
    return `<div class="lienzo" data-lienzo><div class="mundo" style="transform:translate(${x}px,${y}px) scale(${z})">${CARPETAS.map((c) => { const a = mapa.areas[c], vacia = !W.docs.some((d) => d.c === c && !d.pos); return `<section class="area" style="left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px" data-area="${c}"><header>${I("folder")}${c}</header>${vacia ? `<p class="hueco">${c === "Contratos" ? "Aquí quedan los contratos que hagas con la plantilla." : "Suelta aquí un documento."}</p>` : ""}</section>`; }).join("")}
<svg class="hilos" width="${mapa.w}" height="${mapa.h}" aria-hidden="true">${hilos.map((h) => `<path d="${h.d}"/>`).join("")}</svg>${W.docs.map(nodo).join("")}${hilos.map((h) => `<span class="rotulo" style="left:${h.x}px;top:${h.y}px">${h.q}</span>`).join("")}</div>
${sel && !S.pide ? `<div class="glass acciones" data-acciones style="left:${x + (s.x + s.w / 2) * z}px;top:${y + (s.y + s.h + 44) * z}px"><button class="btn primary small" data-do="abrir" data-a="${sel.id}">Abrir</button>${sel.id === "p-con" ? `<button class="btn small plain" data-do="usar">${I("layout-template")}Usar plantilla</button>` : ""}<button class="btn small plain" data-do="pide" data-a="${sel.id}">${I("bot")}Pedir al agente</button>${sel.t !== "pdf" ? `<button class="btn small plain" data-do="pdf" data-a="${sel.id}">${I("file-output")}PDF</button>` : ""}</div>` : ""}</div>`;
  }
  const arriba = (izq, der) => `<div class="topbar"><div class="bar glass">${izq}</div><span></span><div class="bar glass">${der}</div></div>`;
  const nuevoBtn = () => `<button class="btn primary" data-do="menu" data-a="nuevo" aria-expanded="${S.menu === "nuevo"}">${I("plus")}Nuevo</button>${S.menu === "nuevo" ? menuNuevo("der") : ""}`;
  function biblioteca() {
    if (!W.docs.length) return arriba(`<b class="nombre">Mi mesa</b>`, `<button class="btn" data-do="nuevo" data-a="carpeta">${I("folder-open")}Abrir una carpeta</button>`) + `<div class="centro"><h1>Tu mesa está libre</h1><p>Empieza con una hoja, o abre una carpeta que ya tengas.</p>${empezar()}</div>`;
    const hay = W.docs.filter(encuentra).length;
    return lienzo() + arriba(`<b class="nombre">Taller Encino</b><label class="busca">${I("search")}<input data-busca data-foco="busca" value="${esc(S.busca)}" placeholder="Buscar en todo" aria-label="Buscar en todos los documentos"></label>${S.busca ? `<small class="hay">${hay ? plural(hay, "documento", "documentos") : "Nada con eso"}</small>` : ""}`, nuevoBtn())
      + `<div class="dock bar glass"><button class="icon-btn" data-do="zoom" data-a="-" aria-label="Alejar">${I("minus")}</button><button class="nav" data-do="zoom" data-a="0" title="Ver toda la mesa">${Math.round(S.cam.z * 100)}%</button><button class="icon-btn" data-do="zoom" data-a="+" aria-label="Acercar">${I("plus")}</button><i class="raya"></i><button class="nav" data-do="acomoda">${I("layout-grid")}Acomodar</button><button class="nav" data-do="usar">${I("layout-template")}Usar plantilla</button></div>`;
  }
  const volver = () => `<button class="nav" data-do="cerrar">${I("arrow-left")}Mesa</button>`;
  function abierto() {
    const d = doc(S.abierta), rel = relacionados(d.id).slice(0, 4), revisa = d.id === "cot" && W.propuesta, lados = !angosto() && rel.length;
    return `<div class="puesto ${revisa ? "con-panel" : ""} ${lados ? "con-lados" : ""} ${d.t}" data-hoja="${d.id}">${lados ? `<nav class="vecinos" aria-label="Relacionados">${rel.map((r) => `<button data-do="abrir" data-a="${r.d.id}"><small>${r.q}</small>${mini(r.d, r.d.t === "word" || r.d.t === "pdf" ? 84 : 124)}<span>${esc(r.d.n)}</span></button>`).join("")}</nav><svg class="hilos fijos" data-hilos aria-hidden="true"></svg>` : ""}${cuerpo(d, { max: 1.1 })}
${revisa ? `<aside class="panel cambios col" aria-label="Lo que propone tu agente"><header><b class="title">Tu agente propone ${plural(CAMBIOS.length, "cambio", "cambios")}</b><small>El documento sigue igual hasta que aceptes.</small></header><ol class="scroll" data-keep="cambios">${CAMBIOS.map(tarjeta).join("")}</ol><footer><button class="btn primary" data-do="decide" data-a="todos">Aceptar ${pendientes().length === CAMBIOS.length ? "todo" : "lo que falta"}</button></footer></aside>` : ""}</div>`
      + arriba(`${volver()}<i class="raya"></i>${insignia(d)}<b class="nombre cut">${esc(d.n)}</b>`, `${angosto() && rel.length ? `<button class="nav" data-do="menu" data-a="rel">${I("link")}Relacionados</button>${S.menu === "rel" ? `<div class="menu der">${rel.map((r) => `<button data-do="abrir" data-a="${r.d.id}">${I(TIPOS[r.d.t].i)}<span>${esc(r.d.n)}<small>${r.q}</small></span></button>`).join("")}</div>` : ""}` : ""}${d.id === "p-con" ? `<button class="btn primary small" data-do="usar">${I("layout-template")}Usar plantilla</button>` : ""}<button class="nav" data-do="pide" data-a="${d.id}">${I("bot")}Pedir al agente</button>${d.t !== "pdf" ? `<button class="nav" data-do="pdf" data-a="${d.id}">${I("file-output")}PDF</button>` : ""}`)
      + (herramientas(d) ? `<div class="dock bar glass utiles">${herramientas(d)}</div>` : "");
  }
  /** La plantilla se usa dibujada: la lista, la hoja y lo que va a salir, unidos. */
  function linea() {
    const p = persona(), es = escogidas();
    return `<div class="linea"><section class="panel lista col" data-nudo="1" aria-label="Clientes 2026"><header>${insignia(cli())}<b class="title">Clientes 2026</b><small>Cada renglón es un contrato.</small></header><ul class="scroll" data-keep="gente">${personas().map((x) => `<li class="${p?.r === x.r ? "vista" : ""}"><input type="checkbox" data-do="fila" data-a="${x.r}" ${W.filas.has(x.r) ? "checked" : ""} aria-label="Incluir a ${esc(x.cliente)}"><button data-do="ver" data-a="${x.r}"><b>${esc(x.cliente)}</b><small>${esc(x.obra)}</small></button></li>`).join("")}</ul><footer><button class="link" data-do="abrir" data-a="cli">Abrir la hoja</button></footer></section>
<section class="molde" data-nudo="2" aria-label="Contrato de obra">${cuerpo(doc("p-con"), { f: p, max: 0.86 })}</section>
<section class="salen col" data-nudo="3" aria-label="Lo que va a salir"><b>${es.length ? `Salen ${plural(es.length, "contrato", "contratos")}` : "Todavía no sale ninguno"}</b><div class="scroll" data-keep="salen">${es.map((x) => `<button data-do="ver" data-a="${x.r}" aria-pressed="${p?.r === x.r}">${mini(doc("p-con"), 104, { f: x })}<small>${esc(x.cliente)}</small></button>`).join("")}</div></section><svg class="hilos fijos" data-hilos aria-hidden="true"></svg></div>`
      + arriba(`${volver()}<i class="raya"></i>${insignia(doc("p-con"))}<b class="nombre cut">Contrato de obra</b>`, `<button class="nav" data-do="abrir" data-a="p-con">Cambiar la plantilla</button>`) + `<div class="dock bar glass">${interruptor()}${hacer()}</div>`;
  }
  Object.assign(DO, {
    sel(id) { S.sel = S.sel === id ? null : id; }, acomoda() { for (const d of W.docs) delete d.pos; S.cam = null; },
    zoom(a) { if (a === "0") return void (S.cam = null); acerca(a === "+" ? 1.2 : 1 / 1.2, app.clientWidth / 2, app.clientHeight / 2); },
  });
  function acerca(k, px, py) { const c = S.cam, z = Math.min(2.4, Math.max(0.4, c.z * k)); c.x = px - ((px - c.x) * z) / c.z; c.y = py - ((py - c.y) * z) / c.z; c.z = z; }
  const mueveMundo = () => { const { x, y, z } = S.cam, m = $(".mundo"); if (m) m.style.transform = `translate(${x}px,${y}px) scale(${z})`; };
  app.addEventListener("wheel", (e) => { if (S.prop !== "a" || !e.target.closest("[data-lienzo]")) return; e.preventDefault(); const r = app.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) acerca(Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top); else { S.cam.x -= e.deltaX; S.cam.y -= e.deltaY; } mueveMundo(); $("[data-acciones]")?.remove(); clearTimeout(S.quieto); S.quieto = setTimeout(draw, 140); }, { passive: false });
  app.addEventListener("pointerdown", (e) => {
    if (S.prop !== "a" || e.button || !e.target.closest("[data-lienzo]") || e.target.closest(".acciones, .globo")) return;
    const n = e.target.closest("[data-nodo]"), x0 = e.clientX, y0 = e.clientY, c0 = { ...S.cam }, s0 = n && mapa.sitio[n.dataset.nodo]; let movio = false;
    const mover = (v) => { const dx = v.clientX - x0, dy = v.clientY - y0; if (!movio && Math.hypot(dx, dy) < 5) return; if (!movio) { movio = true; $("[data-acciones]")?.remove(); n?.classList.add("lleva"); } if (n) { n.style.left = s0.x + dx / S.cam.z + "px"; n.style.top = s0.y + dy / S.cam.z + "px"; } else { S.cam.x = c0.x + dx; S.cam.y = c0.y + dy; mueveMundo(); } };
    const suelta = (v) => { removeEventListener("pointermove", mover); removeEventListener("pointerup", suelta); if (!movio) return; S.arrastro = Date.now(); if (n) { const d = doc(n.dataset.nodo), x = s0.x + (v.clientX - x0) / S.cam.z, y = s0.y + (v.clientY - y0) / S.cam.z, cx = x + s0.w / 2, cy = y + s0.h / 2, en = CARPETAS.find((c) => { const a = mapa.areas[c]; return cx > a.x && cx < a.x + a.w && cy > a.y && cy < a.y + a.h; }); if (en && en !== d.c) { d.c = en; delete d.pos; di(`${d.n} ahora está en ${en}.`); } else d.pos = { x, y }; } draw(); };
    addEventListener("pointermove", mover); addEventListener("pointerup", suelta);
  });
  function tiende() {
    const svg = $("[data-hilos]"); if (!svg) return; const o = svg.getBoundingClientRect(), caja = (e) => { const r = e.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; }, une = (a, b, ya, yb) => { const x1 = a.x + a.w, x2 = b.x, m = (x1 + x2) / 2; return `<path d="M${x1} ${ya}C${m} ${ya} ${m} ${yb} ${x2} ${yb}"/><circle cx="${x1}" cy="${ya}" r="3.5"/><circle cx="${x2}" cy="${yb}" r="3.5"/>`; };
    const h = $(".puesto > .cuerpo :is(.pagina, .rejilla, .tira)"); let t = "";
    if (h) { const b = caja(h); $$(".vecinos .mini").forEach((e, i) => { const a = caja(e); t += une(a, b, a.y + a.h / 2, Math.max(b.y + 30, 40) + i * 26 + 60); }); }
    else { const [a, b, c] = [caja($('[data-nudo="1"]')), caja($(".molde .pagina")), caja($('[data-nudo="3"]'))], y = Math.max(b.y, 0) + 190; t = une(a, b, y, y) + (escogidas().length ? une(b, c, y, y) : ""); }
    svg.innerHTML = t;
  }
  PROP.a = { n: "Mesa", pinta: () => (S.abierta ? (S.plantilla ? linea() : abierto()) : biblioteca()), luego: tiende };
})();
