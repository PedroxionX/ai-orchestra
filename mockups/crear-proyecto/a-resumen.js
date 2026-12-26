"use strict";
/* A. Resumen: la ficha del proyecto a la izquierda, con todo a la mano; a la derecha, los archivos como van quedando. Una sola pantalla. */
VISTA.a = {
  ficha(n) {
    const { d } = S, on = S.abierta === n.id, c = chocan(d, n.id), t = rolDe(n), en = enParte(d, n), nom = nombreDe(d, n), solo = propia(n) && !n.v.length;
    const cara = `<span class="tile-badge">${I(deAgente(n) ? "bot" : t.icono)}</span><span class="grow"><small>${esc(solo ? "Parte propia" : nom)}</small><b>${esc(valor(n))}</b>${en.length ? `<span class="en">En ${esc(lista(en.map((l) => l.v[0])))}</span>` : ""}${!on && buena(n) ? `<span class="porque">${esc(buena(n))}</span>` : ""}</span>`;
    if (!on) return `<button class="ficha ${deAgente(n) ? "de-agente" : ""} ${c ? "mal" : ""}" style="--tone:var(--${t.tono})" data-do="abrir" data-a="${n.id}" data-parte="${n.id}" aria-expanded="false">${cara}</button>`;
    return `<section class="ficha abierta" style="--tone:var(--${t.tono})" data-parte="${n.id}"><header><button class="cara" data-do="abrir" data-a="${n.id}" aria-expanded="true">${cara}</button>${n.rol === "pantalla" || n.rol === "servidor" ? `<button class="btn small plain" data-do="otraIgual" data-a="${n.id}">${I("plus")}Otra igual</button>` : ""}<button class="icon-btn" data-do="quitar" data-a="${n.id}" aria-label="Quitar ${esc(nom)}" title="Quitar">${I("trash-2")}</button><button class="icon-btn" data-do="cerrar" aria-label="Cerrar">${I("x")}</button></header>${editor(n)}</section>`;
  },
  lugar(l) {
    const { d } = S, c = chocan(d, l.id), p = pideDe(d, l);
    return `<li class="lugar ${c ? "mal" : ""}" data-parte="${l.id}">${I(rolDe(l).icono)}<b>${esc(l.v[0])}</b>${l.rol === "navegador" ? "" : `<label>desde<input data-campo="desde:${l.id}" value="${esc(l.desde)}" placeholder="${p ? p[1] : "…"}" aria-label="${esc(l.v[0])}, desde qué versión" title="${p ? `${esc(p[0])} pide ${p[1]} o más` : "Vacío: la propone el agente"}" autocomplete="off"></label>`}<button class="icon-btn" data-do="quitar" data-a="${l.id}" aria-label="Quitar ${esc(l.v[0])}">${I("x")}</button></li>`;
  },
  crear() {
    const { d } = S, empezo = d.nodos.length || d.vacio, hay = new Set(d.nodos.map((n) => n.rol)), ch = pendientes(d), clase = SUGIERE[d.tipo]?.lugares ?? "sistema";
    const faltan = ["pantalla", "servidor", "lenguaje", "datos", "pruebas", "herramientas", "procesadores"].filter((r) => !hay.has(r)), mas = CATALOGO[clase].filter((v) => !lugares(d).some((l) => l.v[0] === v));
    const chip = (v, r, t, no) => `<button class="opt mas ${no ? "no" : ""}" data-do="agregar" data-a="${v}" data-b="${r}">${no ? "" : I("plus")}${t}</button>`;
    return `${barraCrear()}<div class="dos ${empezo ? "" : "empieza"}"><section class="sheet scroll ficha-p" data-keep="a-izq" aria-label="Tu proyecto"><div class="cabeza">${general()}</div>
${empezo ? `<div class="pega">${buscador("a")}</div>${ch.length ? `<div class="bloque">${ch.map(bloqueChoque).join("")}</div>` : ""}
<div class="bloque"><h3>Con qué se hace</h3>${partes(d).length ? `<div class="fichas">${enOrden(d).map((n) => this.ficha(n)).join("")}</div>` : `<p class="nada">Nada todavía. Lo que no pongas lo propone tu agente.</p>`}<div class="opts">${faltan.map((r) => chip("", r, d.sin.includes(r) ? `No lleva ${ROLES[r].nombre.toLowerCase()}` : ROLES[r].nombre, d.sin.includes(r))).join("")}</div></div>
<div class="bloque"><h3>Dónde debe funcionar</h3>${lugares(d).length ? `<ul class="lugares">${lugares(d).map((l) => this.lugar(l)).join("")}</ul>` : ""}<div class="opts">${mas.map((v) => chip(v, clase, v)).join("")}</div></div>
<div class="bloque"><h3>Cómo se trabaja</h3>${trabajo()}</div>` : `<div class="bloque"><h3>¿Con qué empiezas?</h3>${arranques()}<p class="nada">Todo se puede cambiar después.</p></div>`}</section>${visor(d)}</div>`;
  },
  creado() {
    const { d } = S;
    return `${barraHoy(d.nombre)}<div class="dos"><section class="sheet scroll listo"><span class="tag ok">${I("check")}Creado</span><h1>${esc(d.nombre)} ya existe</h1><p>En <code>${esc(carpeta(d))}</code>. Tiene sus documentos; todavía no tiene código.</p><h3>Ahora sigue tu agente</h3><p>${nota()}</p><div class="acts">${botonCopiar()}<button class="btn" data-do="cuaderno">${I("book-open")}Abrirlo en el Cuaderno</button></div><h3>Lo que se escribió</h3><ul class="escritos">${S.hecho.map((x) => `<li>${I("check")}<span><code>${esc(x.ruta)}</code><small>${x.trata}</small></span></li>`).join("")}</ul></section>
<section class="sheet col"><div class="head"><b>El prompt para tu agente</b> <small>Se copia exactamente así.</small></div><div class="exact scroll entero" tabindex="0" aria-label="El prompt">${exacto(prompt(d))}</div></section></div>`;
  },
};
