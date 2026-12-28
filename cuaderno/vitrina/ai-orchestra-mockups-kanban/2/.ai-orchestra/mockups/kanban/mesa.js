"use strict";
/* B. Mesa: el trabajo sobre un lienzo, como Proyecto. Cada épica es un área que se acomoda donde sea; el estado se cambia soltando la tarjeta en la barra de abajo. */
Object.assign(DO, {
  tiraE(id) { S.fe = S.fe === id ? null : id; S.bl = false; },
  etapa(c) { if (c === "backlog") S.bl = !S.bl; else { S.fs = S.fs === c ? null : c; S.bl = false; } }, hechas(id) { S.vh.has(id) ? S.vh.delete(id) : S.vh.add(id); },
  acerca(d) { S.z = Math.min(1.3, Math.max(.5, S.z + +d)); }, ordena() { S.pos = {}; S.z = 1; S.px = S.py = 0; },
});
VIEW.b = {
  dock: dockDeHoy,
  seccion() {
    const t = act(), e = S.epi && S.epi !== "*" && ep(S.epi), vacio = !W.tarjetas.length && !W.propuestas.length, bl = en("backlog").filter(pasa), orden = porAvance;
    const area = (id, titulo, tono) => {
      const l = W.tarjetas.filter((x) => (x.epica ?? "sin") === id && x.col !== "backlog"), h = l.filter((x) => x.col === hecho()), a = orden(l.filter((x) => x.col !== hecho())), ver = S.vh.has(id), hv = ver ? h : filtra() ? h.filter(pasa) : [];
      if (id === "sin" && !l.length) return "";
      return `<section class="area epi" data-area="${id}" data-drop="epi:${id}" style="--tone:var(--${tono})" aria-label="${esc(titulo)}"><header data-asa>${I(id === "sin" ? "folder" : "layers")}${id === "sin" ? `<b class="grow">${titulo}</b>` : `<button class="grow cut" data-do="abreE" data-a="${id}">${esc(titulo)}</button>`}${barraAvance(id)}${I("grip-vertical", "asa")}</header><div class="dos">${a.map((x) => tarjeta(x, { estado: true, epica: false })).join("")}${hv.map((x) => tarjeta(x, { estado: true, epica: false })).join("")}</div>${hechasBtn(id, h.length, ver)}${crea(primera(), "Agregar", id === "sin" ? "" : id)}</section>`;
    };
    /* Agrupada por estado, las áreas son las columnas y en la barra de abajo quedan las épicas: siempre está ahí lo que no se ve en las áreas. */
    const areaEstado = (c) => { const l = en(c.id), fin = c.id === hecho(), ver = !fin || S.vh.has(c.id), x = ver ? l : filtra() ? l.filter(pasa) : []; return `<section class="area epi" data-area="${c.id}" data-drop="col:${c.id}" aria-label="${esc(c.nombre)}"><header data-asa>${anillo(c.id)}<b class="grow cut">${esc(c.nombre)}</b><span class="count">${l.length}</span>${I("grip-vertical", "asa")}</header><div class="dos">${x.map((y) => tarjeta(y)).join("")}</div>${fin ? hechasBtn(c.id, l.length, ver) : crea(c.id, "Agregar")}</section>`; };
    const gr = porEpica(), tira = gr ? estados().slice(1).map((c) => { const col = columna_(c), n = en(c).length, pasada = W.extra.limites && col?.limite && n > col.limite; return `<button class="nav" data-do="etapa" data-a="${c}" data-foco="et-${c}" data-drop="col:${c}" aria-pressed="${S.fs === c}">${anillo(c)}${esc(nombreCol(c))}<span class="count ${pasada ? "warning" : ""}">${n}${W.extra.limites && col?.limite ? `/${col.limite}` : ""}</span></button>`; }).join("") : [...W.epicas, { id: "sin", titulo: "Sin épica", tono: "gray" }].map((x) => `<button class="nav" data-do="tiraE" data-a="${x.id}" data-foco="et-${x.id}" data-drop="epi:${x.id}" aria-pressed="${S.fe === x.id}" title="${esc(x.titulo)}" style="--tone:var(--${x.tono})"><i class="punto"></i><span class="cut">${esc(x.titulo)}</span></button>`).join("");
    return `<div class="mesa ${vacio ? "vacia" : ""}" data-pan aria-label="Mesa de trabajo"><div class="mundo" style="transform:translate(${S.px}px,${S.py}px) scale(${S.z})">${W.propuestas.length ? `<section class="area epi nuevas" data-area="nuevas" aria-label="Propuestas de agentes"><header data-asa>${I("bot")}<b class="grow">Te proponen</b><span class="count brand">${W.propuestas.length}</span>${I("grip-vertical", "asa")}</header><div class="dos">${W.propuestas.map(propuesta).join("")}</div></section>` : ""}${gr ? W.epicas.map((x) => area(x.id, x.titulo, x.tono)).join("") + area("sin", "Sin épica", "gray") : W.columnas.map(areaEstado).join("")}</div></div>
<div class="trabajo tb"><div class="barra glass">${agrupa()}${filtros()}<span class="grow"></span><button class="btn small" data-do="nuevaE" title="Nueva épica">${I("plus")}Épica</button><button class="btn small" data-do="modal" data-a="ajusta" data-foco="ajusta" title="Estados y opciones">${I("sliders-horizontal")}Estados</button></div>${banda()}</div>
${vacio ? `<div class="panel primera"><h2 class="title">La mesa está vacía</h2><p>Escribe qué quieres hacer y presiona Enter. Con el título basta.</p>${crea(primera(), "Mi primera tarjeta")}<p><small>Las épicas llegan después, si las necesitas: cada una es un área de la mesa.</small></p></div>` : ""}
${S.bl ? `<section class="panel col backlog pila" aria-label="Backlog" data-drop="col:backlog" data-orden><header>${anillo("backlog")}<b class="grow">Backlog</b><small>En el orden en que quieres hacerlo</small><button class="icon-btn" data-do="etapa" data-a="backlog" aria-label="Cerrar el backlog">${I("x")}</button></header><div class="scroll monton" data-keep="bl">${bl.map((x) => `<div class="enfila">${tarjeta(x)}<button class="pasa" data-do="altablero" data-a="${x.n}" aria-label="Poner ${TIPOS[x.tipo][0]} ${x.n} en la mesa" title="Poner en la mesa">${I("arrow-up")}</button></div>`).join("") || `<p class="nada">Nada por aquí.</p>`}</div>${crea("backlog")}</section>` : ""}
<nav class="glass bar dock etapas" aria-label="Vista y ${gr ? "estados" : "épicas"}">${vistasT(true)}<i class="raya"></i><span class="tirita"><button class="nav" data-do="etapa" data-a="backlog" data-foco="et-backlog" data-drop="col:backlog" aria-pressed="${S.bl}">${anillo("backlog")}Backlog<span class="count">${en("backlog").length}</span></button>${tira}</span></nav>
<div class="glass bar lupa"><button class="icon-btn" data-do="acerca" data-a="-.1" aria-label="Alejar">${I("minus")}</button><button class="icon-btn" data-do="ordena" aria-label="Acomodar todo" title="Acomodar todo">${I("maximize")}</button><button class="icon-btn" data-do="acerca" data-a=".1" aria-label="Acercar">${I("plus")}</button></div>
${t || e ? hoja(t, e, false) : ""}`;
  },
  /** Las áreas que nadie movió se acomodan solas, en la columna más corta. */
  luego() {
    const w = $(".mesa", app)?.clientWidth; if (!w) return; const ancho = 372, gap = 20, n = Math.max(1, Math.floor((w - 12) / (ancho + gap))), x0 = Math.max(16, (w - n * ancho - (n - 1) * gap) / 2), tb = $(".trabajo.tb", app), y0 = tb.offsetTop + tb.offsetHeight + 18, alto = Array(n).fill(y0);
    for (const a of $$("[data-area]", app)) { let p = S.pos[a.dataset.area]; if (!p) { const i = alto.indexOf(Math.min(...alto)); p = { x: x0 + i * (ancho + gap), y: alto[i] }; alto[i] += a.offsetHeight + gap; } a.style.left = `${p.x}px`; a.style.top = `${p.y}px`; }
  },
};
let pan = null;
document.addEventListener("pointerdown", (e) => {
  if (S.prop !== "b" || e.button || e.target.closest("[data-card], input, .hechas, .acts")) return; const asa = e.target.closest("[data-asa]"), m = e.target.closest("[data-pan]"); if (!m) return; if (asa) { const a = asa.closest("[data-area]"); pan = { a, id: a.dataset.area, x: e.clientX, y: e.clientY, l: a.offsetLeft, t: a.offsetTop }; } else if (!e.target.closest("[data-area]")) pan = { x: e.clientX, y: e.clientY, l: S.px, t: S.py };
});
document.addEventListener("pointermove", (e) => {
  if (!pan) return; const dx = e.clientX - pan.x, dy = e.clientY - pan.y; if (!pan.va && Math.hypot(dx, dy) < 5) return; pan.va = arrastro = true; document.body.classList.add("moviendo");
  if (pan.a) { S.pos[pan.id] = { x: pan.l + dx / S.z, y: Math.max(130, pan.t + dy / S.z) }; pan.a.style.left = `${S.pos[pan.id].x}px`; pan.a.style.top = `${S.pos[pan.id].y}px`; pan.a.style.zIndex = 3; }
  else { S.px = pan.l + dx; S.py = Math.min(0, pan.t + dy); $(".mundo", app).style.transform = `translate(${S.px}px,${S.py}px) scale(${S.z})`; }
});
document.addEventListener("pointerup", () => { if (pan?.va) { document.body.classList.remove("moviendo"); setTimeout(() => { arrastro = false; }, 0); /* las demás no se mueven solas al acomodar una */ if (pan.a) for (const a of $$("[data-area]", app)) S.pos[a.dataset.area] ??= { x: a.offsetLeft, y: a.offsetTop }; } pan = null; });
document.addEventListener("wheel", (e) => { if (S.prop !== "b" || !e.target.closest?.("[data-pan]")) return; e.preventDefault(); if (e.ctrlKey) S.z = Math.min(1.3, Math.max(.5, S.z - e.deltaY * .002)); else { S.px -= e.shiftKey ? e.deltaY : e.deltaX; S.py = Math.min(0, S.py - (e.shiftKey ? 0 : e.deltaY)); } $(".mundo", app).style.transform = `translate(${S.px}px,${S.py}px) scale(${S.z})`; }, { passive: false });
/* Al llegar con Tab a una tarjeta que no se ve, se mueve la mesa: así no se pierde el lugar al redibujar. */
document.addEventListener("scroll", (e) => { const m = e.target; if (!m.matches?.(".mesa") || (!m.scrollTop && !m.scrollLeft)) return; S.px -= m.scrollLeft; S.py -= m.scrollTop; m.scrollTo(0, 0); $(".mundo", m).style.transform = `translate(${S.px}px,${S.py}px) scale(${S.z})`; }, true);
