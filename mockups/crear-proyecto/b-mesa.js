"use strict";
/* B. Mesa: el proyecto se arma en el lienzo. Cada parte es un cuadro; al tocarlo, el panel deja ajustarlo. Lo que choca se ve en el cable. */
VISTA.b = {
  cuadro(k, valor, extra = "") {
    const { d } = S, ag = extra ? false : k === "minimos" ? !metas(d).some((m) => minimo(d, m)) : deAgente(d, k), todo = chocan(d, k), c = todo && (!extra || !todo.id.includes("/") || k === todo.partes[0] || todo.id.split("/")[1].split(",").includes(extra)), nom = nombreDe(d, k);
    if (!extra && noLleva(d, k) && k !== "piezas") return `<button class="hueco" data-do="abrir" data-a="${k}" data-parte="${k}" aria-pressed="${S.abierta === k}">${I("plus")}Agregar ${PARTES[k].agregar}</button>`;
    return `<button class="tile ${ag ? "de-agente" : ""} ${c ? "mal" : ""}" style="--tone:var(--${PARTES[k].tono})" data-do="abrir" data-a="${k}" data-parte="${k}${extra && `-${extra}`}" aria-pressed="${S.abierta === k}"><span class="tile-head"><span class="tile-badge">${I(ag ? "bot" : PARTES[k].icono)}</span><span class="grow"><small>${extra ? (k === "sistemas" ? "Sistema" : "Teléfono") : nom}</small><b>${esc(ag ? "Lo propone el agente" : valor)}</b></span></span></button>`;
  },
  banda(nombre, trata, ks) {
    const { d } = S, l = ks.filter((k) => llaves(d).includes(k) || TRABAJO.includes(k)); if (!l.length) return "";
    const uno = (k) => (["sistemas", "telefonos"].includes(k) && !deAgente(d, k) && !noLleva(d, k) ? d.dec[k].v.map((x) => this.cuadro(k, x, x)).join("") : this.cuadro(k, dice(d, k)));
    return `<section class="banda"><header><b>${nombre}</b><small>${trata}</small></header><div class="partes">${l.map(uno).join("")}</div></section>`;
  },
  panel() {
    const { d } = S, k = S.abierta;
    if (k && PARTES[k] && (llaves(d).includes(k) || TRABAJO.includes(k))) return `<aside class="panel inspect col" aria-label="${nombreDe(d, k)}"><header class="fila"><span class="grow"><h2 class="title">${nombreDe(d, k)}</h2><small>${origen(d, k)}</small></span><button class="icon-btn" data-do="cerrar" aria-label="Cerrar">${I("x")}</button></header><div class="scroll body" data-keep="b-${k}">${editor(k)}</div></aside>`;
    return `<aside class="panel inspect col" aria-label="El proyecto"><header><input class="nombre" data-campo="nombre" value="${esc(d.nombre)}" placeholder="Nombre del proyecto" aria-label="Nombre del proyecto" autocomplete="off" spellcheck="false"><textarea class="trata" data-campo="trata" rows="1" placeholder="¿De qué trata? Una o dos frases." aria-label="De qué trata" spellcheck="false">${esc(d.trata)}</textarea></header><div class="scroll body" data-keep="b-base"><div data-parte="carpeta">${editorCarpeta()}</div><div data-parte="tipo"><h4>Qué es</h4>${editorTipo()}</div></div></aside>`;
  },
  crear() {
    const { d } = S;
    return `${barraCrear({ accion: "Revisar y crear", hacer: "revisar" })}<div class="lienzo scroll" data-keep="lienzo">${d.tipo ? `<div class="bandas"><svg class="cables" aria-hidden="true"></svg>${this.banda("Dónde corre", "En qué debe funcionar", DONDE)}${this.banda("Con qué se hace", "Las partes del proyecto", ["pantalla", "lenguaje", "servidor", "datos"])}${this.banda("Cómo se cuida", "Pruebas y herramientas", ["pruebas", "herramientas"])}<div class="chicas">${this.banda("Cómo se trabaja", "Ya viene puesto", TRABAJO)}</div></div>` : `<div class="vacio suelto">${I("shapes")}<b>La mesa está vacía</b><p>Escoge a la derecha qué vas a hacer. Sus partes salen aquí.</p></div>`}</div>${this.panel()}`;
  },
  /** Los cables: grises entre partes, rojos entre lo que choca. */
  despues() {
    const caja = $(".bandas"), svg = $(".cables"); if (!svg) return;
    const o = caja.getBoundingClientRect(), z = o.width / caja.offsetWidth || 1, p = (n) => { const e = $(`.bandas [data-parte="${n}"].tile`)?.getBoundingClientRect(); return e && { x: (e.left - o.left) / z, y: (e.top - o.top) / z, w: e.width / z, h: e.height / z }; }, { d } = S;
    const c = pendientes(d), app = p("pantalla") ?? p("lenguaje"), cables = [];
    for (const m of metas(d)) { const k = d.dec.sistemas?.v?.includes?.(m) ? "sistemas" : "telefonos", q = p(`${k}-${m}`); if (q && app) cables.push([q.x + q.w / 2, q.y + q.h, app.x + app.w / 2, app.y, c.some((x) => x.partes.includes(k) && x.id.split("/")[1].split(",").includes(m)), true]); }
    const partes = ["pantalla", "lenguaje", "servidor", "datos"].map((k) => [k, p(k)]).filter(([, q]) => q);
    partes.slice(1).forEach(([k, q], i) => { const [ka, a] = partes[i]; if (Math.abs(a.y - q.y) < 4) cables.push([a.x + a.w, a.y + a.h / 2, q.x, q.y + q.h / 2, c.some((x) => x.partes.includes(ka) && x.partes.includes(k)), false]); });
    svg.innerHTML = cables.sort((a, b) => a[4] - b[4]).map(([x1, y1, x2, y2, mal, baja]) => `<path class="${mal ? "mal" : ""}" d="M${x1} ${y1}C${baja ? `${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2}` : `${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2}`} ${x2} ${y2}"/>`).join("");
  },
  revisar() {
    const { d } = S, as = archivos(d), a = as[Math.min(S.archivo, as.length - 1)], n = [...porProponer(d).map((k) => nombreDe(d, k).toLowerCase()), ...(llaves(d).includes("minimos") && (sinMinimo(d).length || !metas(d).length) ? ["versiones mínimas"] : [])];
    return `${barraCrear({ centro: `<button class="glass bar volver" data-do="volver">${I("pencil")}Seguir ajustando</button>` })}<div class="dos lista"><section class="sheet scroll" aria-label="Resumen"><div class="lead"><h1>${esc(d.nombre)}</h1><p>${esc(TIPOS[d.tipo][0])} en <code>${esc(carpeta(d))}</code></p></div><dl class="hechos">${[...TECNICAS, ...DONDE].filter((k) => llaves(d).includes(k) && !noLleva(d, k)).map((k) => `<dt>${nombreDe(d, k)}</dt><dd>${esc(dice(d, k))}</dd>`).join("")}</dl>${n.length || dudas(d).length || sinDato(d).length ? `<p class="saber duda">${I("circle-help")}<span>El agente ${[n.length ? `propone ${lista(n)}` : "", sinDato(d).length + dudas(d).length ? "comprueba lo que aquí no se sabe" : ""].filter(Boolean).join(", y ")}.</span></p>` : ""}<h3>Lo que se va a escribir</h3>${as.map((x, i) => `<button class="planned" data-do="archivo" data-a="${i}" aria-current="${x === a}">${I("file-text")}<span class="grow"><code>${esc(x.ruta)}</code><small>${x.trata}</small></span></button>`).join("")}</section>
<section class="sheet col"><div class="head"><b>${esc(a.ruta)}</b> <small>Completo, tal como se va a escribir.</small></div><div class="exact scroll entero" data-keep="r-${a.ruta}" tabindex="0" aria-label="Texto de ${a.ruta}">${texto(a.texto)}</div></section></div>`;
  },
  creado() {
    const { d } = S, raiz = S.hecho.filter((x) => !x.ruta.includes("/")), piezas = S.hecho.filter((x) => x.ruta.includes("/piezas/")).length;
    return `${barraHoy(d.nombre)}<div class="lienzo scroll nacido"><div class="nacidos">${raiz.map((x) => cuadro(x.ruta === "AGENTS.md" ? "compass" : "file-text", x.ruta, x.trata, x.ruta === "AGENTS.md" ? "guide" : "leaf")).join("")}<div class="area"><header>${I("folder")}.ai-orchestra</header>${cuadro("compass", "INDICE.md", "Dónde trabajar", "guide")}${cuadro("folder", "cuaderno", `La guía, el prompt${piezas ? ` y ${plural(piezas, "pieza", "piezas")}` : ""}`, "folder", "gray")}</div><div class="hueco quieto">${I("bot")}Aquí va el código. Lo hace tu agente.</div></div></div>
<aside class="panel inspect col ancho" aria-label="El prompt para tu agente"><header><span class="tag ok">${I("check")}Creado</span><h2 class="title">Ahora sigue tu agente</h2><p>${nota()}</p><div class="acts">${botonCopiar()}<button class="btn" data-do="cuaderno">En el Cuaderno</button></div></header><div class="exact scroll entero" tabindex="0" aria-label="El prompt">${texto(prompt(d))}</div></aside>`;
  },
};
