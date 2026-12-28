"use strict";
/* Tablero: una sección más. A la izquierda todos los scripts; a la derecha, el que elegiste, de principio a fin; hasta abajo, la terminal. */
{
  const renglon = (g) => {
    const k = llave(g), r = S.corridas[k], corre = viva(r);
    return `<div class="script ${S.sel === k ? "on" : ""}"><button class="quien" data-do="elige" data-a="${k}" aria-pressed="${S.sel === k}"><span class="grow"><b>${esc(nom(g))}</b> ${etiquetas(g)}<small>${esc(g.que || g.coment || g.archivo)}</small></span><span class="como">${r ? `${estadoDe(r)}${corre ? tiempo(r) : ""}` : `<small>${g.ultima ?? "Nunca se ha corrido"}</small>`}</span></button>${S.fuera ? "" : corre ? btn("detiene", k, "Detener", "square", "small") : btn("corre", k, "Correr", "play", "small")}</div>`;
  };
  const cabeza = (k, sub, extra = "") => `<header><div class="grow"><h2 class="title">${esc(nom(de(k)))}</h2><small>${sub}</small></div>${extra}</header>`;
  function panel() {
    const k = S.sel; if (!k) return '<div class="blank small"><p>Elige un script para ver qué hace y correrlo.</p></div>';
    const g = de(k), r = S.corridas[k], src = `<code>${esc(g.archivo)}</code>`;
    if (S.edita === k) return `${cabeza(k, src)}<div class="scroll body">${formulario(k)}</div><footer>${btn("guarda", k, "Guardar", "check", "primary")}${btn("cancela", "", "Cancelar", "", "plain")}</footer>`;
    if (S.revisa === k) { return `${cabeza(k, porQue(g))}<div class="scroll body">${ordenDe(k)}${fuente(g, g.cambio)}${revisaMarcas(g)}</div><footer>${btn("arranca", k, "Ya lo leí, correr", "play", "primary")}${btn("cancela", "", "Cancelar", "", "plain")}</footer>`; }
    const caras = r ? `<div class="seg" role="group" aria-label="Qué ver">${[["salida", "Corrida"], ["ficha", "Ficha"]].map(([c, n]) => `<button data-do="cara" data-a="${c}" aria-pressed="${S.cara === c}">${n}</button>`).join("")}</div>` : "";
    const lapiz = S.fuera ? "" : `<button class="icon-btn" data-do="edita" data-a="${k}" aria-label="Cambiar nombre, grupo y lo que hace" title="Cambiar nombre, grupo y lo que hace">${I("pencil-line")}</button>`;
    const otra = viva(r) ? btn("detiene", k, "Detener", "square") : S.fuera ? "" : btn("corre", k, r ? "Correr otra vez" : "Correr", r ? "rotate-ccw" : "play", r?.estado === "mal" ? "" : "primary");
    const pie = S.confirma === k ? `<footer class="confirma"><p>¿Correr <code>${esc(g.orden)}</code> en <code>${esc(donde(k))}</code>?</p>${btn("arranca", k, "Correr", "play", "primary")}${btn("cancela", "", "Cancelar", "", "plain")}</footer>`
      : otra ? `<footer>${r?.estado === "mal" && S.cara === "salida" ? btn("copia", k, "Copiar para un agente", "copy", "primary") : ""}${otra}</footer>` : "";
    if (r && S.cara === "salida") return `${cabeza(k, src, caras + lapiz)}<div class="scroll body corrida ${r.estado}"><div class="estatus">${estadoDe(r)}${tiempo(r)}<small>${r.estado === "mal" ? `con el código ${r.codigo}` : g.abierto && viva(r) ? "hasta que lo detengas" : ""}</small></div>${salida(r)}${respuesta(r)}${aPruebas(r)}${r.estado === "mal" ? paraAgente(r) : ""}${olvido(r)}</div>${pie}`;
    return `${cabeza(k, src, caras + lapiz)}<div class="scroll body">${etiquetas(g) ? `<div class="etiquetas">${etiquetas(g)}</div>` : ""}${ficha(k)}</div>${pie}`;
  }
  SECTIONS.scripts = (id) => {
    const gs = lista(id); if (!gs.length) return `<div class="tablero ${T().abierta && !S.fuera ? "con-term" : ""}"><div class="sheet tablero-vacio scroll">${sinScripts()}</div>${terminal()}</div>`;
    return `<div class="tablero ${T().abierta && !S.fuera ? "con-term" : ""}"><div class="sheet col"><div class="head row"><h1 class="title">Scripts</h1>${interruptor()}</div><div class="scroll grow" data-keep="tablero-${id}">${avisoFuera()}${agrupa(gs).map(([n, x]) => `<h2 class="shelf">${esc(n || "Sin grupo")}</h2>${x.map(renglon).join("")}`).join("")}${S.fuera ? "" : `<button class="link otro" data-do="agrega">¿Falta alguno? Escoger un archivo</button>`}</div></div><aside class="panel col" aria-label="El script elegido">${panel()}</aside>${terminal()}</div>`;
  };
  VIEW.a = {
    seccion: true, dock: (v, _, cls) => (v ? `<div class="views ${cls}">${v}</div>` : ""),
    viendo: (k) => at(S.now).section === "scripts" && S.sel === k && S.cara === "salida",
    muestra() { at(S.now).section = "scripts"; if (bajito()) T().abierta = false; },
    avisa(r) { say(`${nom(de(r.k))}: ${dice(r)[2].toLowerCase()}`, ["verlo", r.k]); },
    sobre() {
      const k = S.delicado; if (!k) return ""; const g = de(k);
      return dialogo("Confirmar un script delicado", `<div class="cuidado">${I("shield")}<h2 class="title">${esc(nom(g))}</h2></div>${g.que ? `<p class="fuerte">${esc(g.que)}</p>` : ""}<p>Se va a correr:</p>${ordenDe(k)}`, `${btn("cancela", "", "No correr")}${btn("arranca", k, `Sí, correr ${esc(g.orden)}`, "play", "peligro")}`);
    },
  };
  DO.verlo = (k) => { S.now = proy(k); S.toast = ""; VIEW.a.muestra(); DO.elige(k); };
}
