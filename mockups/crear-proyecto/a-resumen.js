"use strict";
/* A. Resumen: se empieza por el final. A la izquierda lo decidido, a la derecha cada archivo como va a quedar. Una sola pantalla. */
VISTA.a = {
  fila(k, etiqueta, valor, quien, icono) {
    const { d } = S, on = S.abierta === k, c = PARTES[k] && chocan(d, k), malo = c || (k === "carpeta" && ocupada(d)), primera = c && c.partes[0] === k;
    return `<li class="renglon ${on ? "on" : ""} ${malo ? "mal" : ""} ${quien === "El agente" ? "agente" : ""}" data-parte="${k}"><button class="cabeza" data-do="abrir" data-a="${k}" aria-expanded="${on}">${I(icono)}<span class="que">${etiqueta}</span><b>${esc(valor)}</b>${malo ? `<span class="tag error">${I("triangle-alert")}${c ? "Choca" : "Ocupada"}</span>` : `<small>${quien}</small>`}${I("chevron-down", "gira")}</button>${on ? editor(k, { choque: false }) : ""}${primera ? bloqueChoque(c) : ""}</li>`;
  },
  grupo(nombre, ks) { const { d } = S, l = ks.filter((k) => llaves(d).includes(k)); return l.length ? `<h3>${nombre}</h3><ul>${l.map((k) => this.fila(k, nombreDe(d, k), dice(d, k), { "De la combinación": "Combinación", "Lo propone el agente": "El agente" }[origen(d, k)] ?? origen(d, k), PARTES[k].icono)).join("")}</ul>` : ""; },
  crear() {
    const { d } = S, listo = d.tipo, combo = d.combo && COMBINACIONES[d.combo], as = listo ? archivos(d) : [], a = as[Math.min(S.archivo, as.length - 1)], donde = carpeta(d);
    const trabajo = `${d.dec.git.v === "Sí" ? "Git" : "Sin Git"}, ${dice(d, "idioma").toLowerCase()}, ${d.dec.bitacora.v === "Sí" ? "con bitácora" : "sin bitácora"}`, abiertoTrabajo = TRABAJO.includes(S.abierta) || S.abierta === "trabajo";
    const html = `${barraCrear()}<div class="dos"><section class="sheet scroll" data-keep="a-izq" aria-label="Lo que decides"><div class="basico"><input class="nombre" data-campo="nombre" value="${esc(d.nombre)}" placeholder="Nombre del proyecto" aria-label="Nombre del proyecto" autocomplete="off" spellcheck="false"><textarea class="trata" data-campo="trata" rows="1" placeholder="¿De qué trata? Una o dos frases." aria-label="De qué trata" spellcheck="false">${esc(d.trata)}</textarea></div>
<ul>${this.fila("tipo", "Qué es", d.tipo ? TIPOS[d.tipo][0] : "Escoge uno", combo ? "Combinación" : d.tipo ? "Sin combinación" : "", d.tipo ? TIPOS[d.tipo][2] : "shapes")}${this.fila("carpeta", "Carpeta", donde || "Sale del nombre", d.carpeta === null ? "Del nombre" : "Tuyo", "folder")}</ul>
${listo ? `${this.grupo("Con qué se hace", TECNICAS)}${this.grupo("Dónde debe funcionar", DONDE)}${abiertoTrabajo ? this.grupo("Cómo se trabaja", TRABAJO) : `<h3>Cómo se trabaja</h3><ul><li class="renglon"><button class="cabeza" data-do="abrir" data-a="trabajo" aria-expanded="false">${I("list-checks")}<span class="que">Lo de siempre</span><b>${trabajo}</b><small>${plural(TRABAJO.length, "decisión", "decisiones")}</small>${I("chevron-down", "gira")}</button></li></ul>`}` : ""}</section>
<section class="sheet col" aria-label="Lo que se va a escribir">${listo ? `<div class="head"><b>Lo que se va a escribir</b> <small>${plural(as.length, "archivo", "archivos")} en ${esc(donde || "tu carpeta")}. Cambian con lo que decides.</small></div>${this.pestanas(as, a)}<div class="exact scroll entero" data-keep="a-${a.ruta}" tabindex="0" aria-label="Texto de ${a.ruta}">${texto(a.texto, this.antes?.ruta === a.ruta ? this.antes.texto : undefined)}</div>` : `<div class="vacio">${I("file-text")}<b>Aquí vas a ver cada archivo completo</b><p>Escoge qué es. Con una combinación ya hecha, basta con ponerle nombre.</p></div>`}</section></div>`;
    this.antes = a; return html;
  },
  pestanas: (as, a) => `<div class="archivos" role="group" aria-label="Archivos">${as.map((x, i) => `<button data-do="archivo" data-a="${i}" aria-pressed="${x === a}" title="${esc(x.ruta)}">${esc(x.ruta.split("/").at(-1))}</button>`).join("")}</div>`,
  creado() {
    const { d } = S;
    return `${barraHoy(d.nombre)}<div class="dos"><section class="sheet scroll listo"><span class="tag ok">${I("check")}Creado</span><h1>${esc(d.nombre)} ya existe</h1><p>En <code>${esc(carpeta(d))}</code>. Tiene sus documentos; todavía no tiene código.</p><h3>Ahora sigue tu agente</h3><p>${nota()}</p><div class="acts">${botonCopiar()}<button class="btn" data-do="cuaderno">${I("book-open")}Abrirlo en el Cuaderno</button></div><h3>Lo que se escribió</h3><ul class="escritos">${S.hecho.map((x) => `<li>${I("check")}<span><code>${esc(x.ruta)}</code><small>${x.trata}</small></span></li>`).join("")}</ul></section>
<section class="sheet col"><div class="head"><b>El prompt para tu agente</b> <small>Se copia exactamente así.</small></div><div class="exact scroll entero" tabindex="0" aria-label="El prompt">${texto(prompt(d))}</div></section></div>`;
  },
};
