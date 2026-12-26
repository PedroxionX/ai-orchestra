"use strict";
/* B. Isla: Git comparte la barra de las vistas. Dice una sola cosa y ofrece una sola acción. */
VIEW.b = {
  /** Lo único que conviene hacer ahora. */
  accion(g) {
    if (!conectado(g) || g.ocupado) return "";
    if (g.choques.length) return ["gestado", "Decidir"];
    if (g.falla) return isNarrow() ? "" : ["gotravez", "Probar otra vez"];
    if (g.entran.length) return ["gtraer", "Traer"];
    if (g.salen.length && g.subir !== "nunca") return ["gsubir", g.cuenta === null ? "Subir" : "Subir ya"];
    return "";
  },
  dock(vistas, antes, donde) {
    const g = G(), [tono, , frase] = estado(g), hacer = this.accion(g), callada = tono === "off", nav = vistas.replace('class="glass bar"', 'class="dentro"');
    return `<div class="views isla ${donde}">${isNarrow() ? "" : antes}<div class="glass bar">${nav}${nav ? '<i class="corte"></i>' : ""}<div class="dentro git" role="group" aria-label="Git"><button class="estado ${tono}" data-do="gestado" data-estado aria-expanded="${!!S.panel}" aria-label="${frase}" title="${frase}">${icono(g)}<span role="status">${callada ? "Git" : isNarrow() ? frase.replace(" para subir", "").replace(" por decidir", "") : frase}</span>${g.cuenta !== null && g.salen.length && !hacer?.includes("gtraer") ? `<small><span data-cuenta>${g.cuenta}</span> s</small>` : ""}</button>${hacer ? `<button class="btn small primary" data-do="${hacer[0]}">${hacer[1]}</button>` : ""}</div>${S.panel ? this.tarjeta(g) : ""}</div></div>`;
  },
  abre(g) { if (g.choques.length) { S.pagina = true; S.panel = null; return; } S.panel = g.repo !== "ok" ? "sinrepo" : !g.on && !g.estrenada ? "primera" : "cambios"; },
  tarjeta(g) {
    const caja = (titulo, dentro, atras = "") => `<section class="gpanel tarjeta" tabindex="-1" role="dialog" aria-label="${titulo}"><header>${atras}<h2 class="title grow">${titulo}</h2>${interruptor(g)}</header>${dentro}</section>`;
    const volver = `<button class="icon-btn" data-do="gpanel" data-a="cambios" aria-label="Volver">${I("arrow-left")}</button>`;
    if (S.panel === "sinrepo") return caja("Git en este proyecto", `<div class="scroll cuerpo">${sinRepo(g)}${accionesRepo}</div>`);
    if (S.panel === "primera") return caja("Al día con Git", `<div class="scroll cuerpo" data-keep="tarjeta"><p>Mantiene <code>.ai-orchestra/</code> igual en tus computadoras y en tus ramas.</p>${queVaAPasar(g)}<details class="como"><summary>${resumen(g)} <span class="link">Cambiar</span></summary>${["traer", "subir", "que"].map((k) => ajuste(g, k)).join("")}</details>${sesion}</div><footer><button class="btn plain" data-do="gcerrar">Ahora no</button><button class="btn primary" data-do="gprender">${I("power")}Prender</button></footer>`);
    if (S.panel === "config") return caja("Configurar", `<div class="scroll cuerpo" data-keep="tarjeta">${["traer", "subir", "que"].map((k) => ajuste(g, k)).join("")}${sesion}</div>`, volver);
    if (!g.on) return caja("Git está apagado", '<div class="cuerpo"><p>AI Orchestra no usa Git ni se conecta por esto. Tu carpeta sigue como estaba.</p><p>Al prenderla otra vez se revisa qué cambió mientras tanto.</p></div>');
    const grupo = (titulo, xs, boton = "") => (xs.length ? `<section><header><h3 class="grow">${titulo}</h3>${boton}</header>${lista(xs, true)}</section>` : ""), nada = !g.entran.length && !g.llegaron.length && !g.salen.length && !g.falla && !g.viejas.length;
    return caja("Al día con Git", `<div class="scroll cuerpo" data-keep="tarjeta">${avisoFalla(g)}${avisoViejas(g)}${grupo("Llegó de GitHub", g.llegaron, '<button class="btn small" data-do="gvisto">Ya lo vi</button>')}${grupo("Por traer", g.entran, `<button class="btn small" data-do="gtraer">Traer</button>`)}${grupo(g.subir === "nunca" ? "Solo aquí" : "Sin subir", g.salen, g.subir === "nunca" || g.falla ? "" : `<button class="btn small" data-do="gsubir">${g.cuenta === null ? "Subir" : "Subir ya"}</button>`)}${nada ? `<p>${g.traer === "nunca" ? "Traer está en Nunca: no se revisa GitHub." : "Tu carpeta y la de GitHub son iguales."}</p>` : ""}<p class="vacio">${sinTocar(g)}</p></div><footer>${g.traer === "nunca" ? '<span class="grow"></span>' : `<button class="btn small plain" data-do="grevisar" ${g.ocupado || g.falla === "internet" ? "disabled" : ""}>${I("refresh-cw")}Revisar</button><small class="grow">Revisado ${g.hecho}</small>`}<button class="btn small plain" data-do="gpanel" data-a="config">${I("settings-2")}Configurar</button></footer>`);
  },
  pie: () => "", sobre: () => "",
  /** Un choque se decide en grande, como una propuesta: dos hojas y una decisión. */
  pagina(id) {
    const g = G(id), c = g.choques[S.cual], otras = (cual) => c.trozos.filter((t) => t.mia).map((t) => t[cual]);
    const hoja = (cual, titulo, cuando) => `<div class="sheet"><div class="head"><b>${titulo}</b><small>${cuando}</small></div><div class="exact scroll">${version(c, cual).split("\n").map((l) => `<p class="${otras(cual).includes(l) ? "distinta" : ""}">${esc(l)}</p>`).join("")}</div></div>`;
    return `<div class="choque-pagina"><header><button class="btn small" data-do="gcerrar">${I("arrow-left")}Después</button><div class="grow"><h1 class="title">${esc(c.nombre)}</h1><small>Cambió aquí y en GitHub. Mientras decides, sigue la tuya y no se sube nada.</small></div>${g.choques.length > 1 ? `<div class="seg" role="group" aria-label="Choques">${g.choques.map((x, i) => `<button data-do="gcual" data-a="${i}" aria-pressed="${i === S.cual}">${I(CLASES[x.clase][0])}${i + 1} de ${g.choques.length}</button>`).join("")}</div>` : ""}</header>
<div class="hojas ${S.junta ? "tres" : ""}">${hoja("mia", "La tuya", c.mia)}${S.junta ? `<div class="sheet junta"><div class="head"><b>Juntas</b><small>Están las dos. Deja lo que sirva.</small></div><textarea data-junta class="exact" spellcheck="false" aria-label="Las dos versiones juntas">${esc(c.junta)}</textarea></div>` : ""}${hoja("suya", `La de ${c.quien}`, `${c.suya}, en GitHub`)}</div></div>
<div class="glass bar decide">${S.junta ? `<button class="btn plain" data-do="gjuntar">Cancelar</button><button class="btn primary" data-do="gdecide" data-a="junta">${I("check")}Dejar esta</button>` : `<button class="btn" data-do="gdecide" data-a="mia">Dejar la mía</button><button class="btn" data-do="gjuntar">${I("git-merge")}Juntarlas</button><button class="btn" data-do="gdecide" data-a="suya">Dejar la de ${c.quien}</button>`}</div>`;
  },
};
