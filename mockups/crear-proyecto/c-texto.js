"use strict";
/* C. Texto: el proyecto se describe en frases. Cada palabra marcada se cambia ahí mismo, y al margen sale lo que se sabe o lo que choca. */
VISTA.c = {
  /** Una palabra que se puede cambiar. */
  w(k, t, c = "") {
    const { d } = S, malo = PARTES[k] ? chocan(d, k) : k === "carpeta" && ocupada(d), ag = PARTES[k] && (k === "minimos" ? !metas(d).some((m) => minimo(d, m)) : deAgente(d, k));
    return `<span role="button" tabindex="0" class="w ${malo ? "mal" : ""} ${ag ? "agente" : ""} ${c}" data-do="abrir" data-a="${k}" data-parte="${k}" aria-expanded="${S.abierta === k}">${ag ? I("bot") : ""}${esc(t)}</span>`;
  },
  frases() {
    const { d } = S, L = llaves(d), hay = (k) => L.includes(k) && !noLleva(d, k), w = (k, ag, otro) => this.w(k, deAgente(d, k) ? ag : otro ?? dice(d, k)), sin = ["pantalla", "servidor", "datos", "herramientas"].filter((k) => L.includes(k) && noLleva(d, k));
    const con = [hay("pantalla") && `${d.tipo === "juego" ? "Está hecho con" : "La pantalla se hace con"} ${w("pantalla", "lo que proponga el agente")}`, hay("lenguaje") && `${hay("pantalla") ? "el código" : "El código"} va en ${w("lenguaje", "el lenguaje que proponga el agente")}`].filter(Boolean).join(", y ");
    const mas = [hay("servidor") && `El servidor usa ${w("servidor", "lo que proponga el agente")}.`, hay("datos") && `Guarda sus datos en ${w("datos", "lo que proponga el agente")}.`, hay("pruebas") && `Se prueba con ${w("pruebas", "lo que proponga el agente")}.`, hay("herramientas") && `También usa ${w("herramientas", "las herramientas que proponga el agente")}.`].filter(Boolean).join(" ");
    const no = sin.length ? ` No lleva ${sin.map((k) => this.w(k, PARTES[k].agregar, "no")).join(sin.length === 2 ? " ni " : ", ")}.` : "";
    const en = [hay("sistemas") && w("sistemas", "los sistemas que proponga el agente"), hay("telefonos") && w("telefonos", "los teléfonos que proponga el agente"), hay("navegadores") && w("navegadores", "los navegadores que proponga el agente")].filter(Boolean).join(" y en ");
    const donde = `${en ? `Debe funcionar en ${en}` : "Todavía no dices en qué debe funcionar"}${hay("procesadores") ? `, con procesadores ${w("procesadores", "que proponga el agente")}` : ""}.${L.includes("minimos") ? ` Como mínimo, ${this.w("minimos", metas(d).some((m) => minimo(d, m)) ? dice(d, "minimos") : "las versiones que proponga el agente")}.` : ""}${["sistemas", "telefonos", "navegadores"].filter((k) => L.includes(k) && noLleva(d, k)).map((k) => ` ${this.w(k, `Agregar ${PARTES[k].agregar}`, "no")}`).join("")}`;
    const si = (k, a, b) => this.w(k, d.dec[k].v === "Sí" ? a : b, d.dec[k].v === "Sí" ? "" : "no");
    const trabajo = `Se lleva ${si("git", "con Git", "sin Git")} y ${si("bitacora", "con bitácora", "sin bitácora")}. Licencia: ${this.w("licencia", dice(d, "licencia").toLowerCase().replace(/mit|apache|gpl/, (x) => (x === "apache" ? "Apache" : x.toUpperCase())))}. Versiones: ${this.w("versiones", dice(d, "versiones").toLowerCase())}. Los documentos van en ${this.w("idioma", dice(d, "idioma").toLowerCase())}. Se trabaja ${si("specs", "con Spec Kit", "sin Spec Kit")} y ${si("tdd", "con TDD", "sin TDD")}. Piezas desde el inicio: ${this.w("piezas", noLleva(d, "piezas") ? "ninguna" : dice(d, "piezas"))}.`;
    return [["Con qué se hace", `${con}. ${mas}${no}`, TECNICAS], ["Dónde debe funcionar", donde, DONDE], ["Cómo se trabaja", trabajo, []]];
  },
  /** Al margen de cada párrafo. Lo que choca va junto a la primera parte que lo causa. */
  margen(ks) {
    const { d } = S, c = pendientes(d).filter((x) => ks.includes(x.partes[0]));
    if (c.length) return "";
    if (ks === TECNICAS) { const s = sabido(d), n = sinDato(d); return `${s.map(([, t, f]) => `<p class="saber">${I("book-check")}<span>${esc(t)}<small>${esc(f)}</small></span></p>`).join("")}${n.length ? `<p class="saber duda">${I("circle-help")}<span>Sin datos de ${esc(lista(n))}.<small>Lo comprueba el agente.</small></span></p>` : ""}`; }
    if (ks === DONDE) return dudas(d).map((t) => `<p class="saber duda">${I("circle-help")}<span>${esc(t)}<small>Lo comprueba el agente.</small></span></p>`).join("");
    return "";
  },
  vistas: () => (S.d.tipo && !traba(S.d) ? `<div class="glass bar">${[["volver", "Escribir", "pencil", "crear"], ["revisar", "Archivos", "file-text", "revisar"]].map(([a, n, i, p]) => `<button class="nav" data-do="${a}" aria-pressed="${S.pantalla === p}">${I(i)}${n}</button>`).join("")}</div>` : ""),
  crear() {
    const { d } = S, combo = d.combo && COMBINACIONES[d.combo], donde = carpeta(d);
    const p1 = `Es ${this.w("tipo", d.tipo ? TIPOS[d.tipo][1] : "¿qué vas a hacer?", d.tipo ? "" : "falta")}${combo ? `, con la combinación «${combo.nombre}»` : ""}. Va en ${this.w("carpeta", donde || "una carpeta con su nombre")}.`;
    return `${barraCrear({ centro: this.vistas(), accion: "Leer y crear", hacer: "revisar" })}<div class="hoja-fondo scroll" data-keep="c"><article class="hoja"><div class="parrafo"><div><input class="nombre" data-campo="nombre" value="${esc(d.nombre)}" placeholder="Nombre del proyecto" aria-label="Nombre del proyecto" autocomplete="off" spellcheck="false"><textarea class="trata" data-campo="trata" rows="1" placeholder="¿De qué trata? Una o dos frases." aria-label="De qué trata" spellcheck="false">${esc(d.trata)}</textarea><p>${p1}</p></div><div class="margen">${ocupada(d) ? editorCarpeta() : d.tipo ? `<p class="saber">${I("pencil")}<span>Toca una palabra subrayada para cambiarla.</span></p>` : ""}</div></div>
${d.tipo ? this.frases().map(([t, f, ks]) => `<div class="parrafo"><div><h2>${t}</h2><p>${f}</p></div><div class="margen">${this.margen(ks)}</div>${pendientes(d).filter((x) => ks.includes(x.partes[0])).map(bloqueChoque).join("")}</div>`).join("") : ""}</article>
${S.abierta && (PARTES[S.abierta] ? llaves(d).includes(S.abierta) || TRABAJO.includes(S.abierta) : true) ? `<section class="panel globo" role="dialog" aria-label="Cambiar"><header class="fila"><b class="grow">${PARTES[S.abierta] ? nombreDe(d, S.abierta) : S.abierta === "tipo" ? "Qué es" : "Carpeta"}</b><button class="icon-btn" data-do="cerrar" aria-label="Cerrar">${I("x")}</button></header>${editor(S.abierta, { choque: false })}</section>` : ""}</div>`;
  },
  /** El cuadro se abre bajo la palabra. */
  despues() {
    const g = $(".globo"), w = S.abierta && $(`.w[data-parte="${S.abierta}"]`), f = $(".hoja-fondo"); if (!g || !w) return;
    const a = f.getBoundingClientRect(), r = w.getClientRects()[0];
    g.style.left = `${Math.max(16, Math.min(r.left - a.left - 12, f.clientWidth - g.offsetWidth - 16))}px`; g.style.top = `${r.bottom - a.top + f.scrollTop + 8}px`;
    const sobra = r.bottom - a.top + 16 + g.offsetHeight - f.clientHeight; if (sobra > 0 && S.recien) f.scrollTop += Math.min(sobra, r.top - a.top - 84);
  },
  revisar() {
    const { d } = S, as = archivos(d);
    return `${barraCrear({ centro: this.vistas() })}<div class="corrido"><nav class="panel" aria-label="Archivos">${`<p>${plural(as.length, "archivo", "archivos")} en <code>${esc(carpeta(d))}</code></p>`}${as.map((x, i) => `<button data-do="bajar" data-a="${i}"><b>${esc(x.ruta.split("/").at(-1))}</b><small>${x.trata}</small></button>`).join("")}</nav><div class="scroll hojas" data-keep="hojas">${as.map((x, i) => `<section class="sheet" id="hoja-${i}"><div class="head"><b>${esc(x.ruta)}</b></div><div class="exact entero">${texto(x.texto)}</div></section>`).join("")}</div></div>`;
  },
  creado() {
    const { d } = S;
    return `${barraHoy(d.nombre)}<div class="hoja-fondo scroll"><article class="hoja final"><span class="tag ok">${I("check")}Creado, con ${S.hecho.length} archivos</span><h1>Ahora sigue tu agente</h1><p>${nota()}</p><div class="acts">${botonCopiar()}<button class="btn" data-do="cuaderno">${I("book-open")}Abrirlo en el Cuaderno</button><button class="btn plain" data-do="entrar">Ver el proyecto</button></div><div class="exact entero" tabindex="0" aria-label="El prompt">${texto(prompt(d))}</div></article></div>`;
  },
};
DO.bajar = (i) => { S.bajar = i; };
