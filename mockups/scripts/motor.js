"use strict";
/* Correr, detener, contestar, y los pedazos que se repiten. */
const VIEW = {}, DO = {};
Object.assign(S, { guiones: {}, corridas: {}, agentes: {}, sel: null, cara: "ficha", edita: null, revisa: null, confirma: null, delicado: null, cierra: false, cerrada: false, fuera: null, valor: "", term: {}, altoTerm: 236, chica: false });
const lista = (p = S.now) => S.guiones[p] ?? [], proy = (k) => k.split("/")[0], llave = (g, p = S.now) => `${p}/${g.id}`;
const de = (k) => lista(proy(k)).find((g) => g.id === k.split("/")[1]), nom = (g) => g.nombre || g.corto;
const donde = (k) => `${P(proy(k)).name}/${de(k).carpeta}`;
const viva = (r) => !!r && ["corre", "pide"].includes(r.estado), vivas = (p) => Object.values(S.corridas).filter((r) => viva(r) && (!p || proy(r.k) === p));
const reloj = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const falta = (g) => !g.visto || g.cambio;

/* ===== Correr ===== */
function nueva(k, plan = de(k).plan) { return { k, t: 0, estado: "corre", lineas: [], plan: [...plan], falta: plan[0][0], quien: "tú", codigo: null, vista: true }; }
/** Avanza de golpe, para llegar a una situación ya empezada. */
function adelanta(r, segundos) { for (let i = 0; i < segundos && viva(r) && r.estado !== "pide"; i++) paso(r); return r; }
function paso(r) {
  const g = de(r.k); r.t++; if (r.estado === "pide") return false;
  r.falta--; let cambia = false;
  while (r.falta <= 0 && r.plan.length) {
    const [, x] = r.plan.shift();
    if (typeof x === "string") r.lineas.push(x);
    else if (x.pide) { r.estado = "pide"; r.pide = x; cambia = true; }
    else { r.codigo = x.fin; r.estado = x.fin ? "mal" : "bien"; g.ultima = x.fin ? "Hace un momento, falló" : "Hace un momento, bien"; if (g.reporte) reporta(proy(r.k), x.fin); cambia = true; }
    r.falta = r.plan[0]?.[0] ?? Infinity; if (cambia) break;
  }
  if (!r.plan.length && g.abierto && r.t % 9 === 0) r.lineas.push(`GET /ordenes/${110 + (r.t % 13)}  200`);
  return cambia;
}
function reporta(p, mal) { const x = S.reportes[p]; if (!x) return; x.cuando.push("Ahora"); x.filas.forEach((f, i) => { f[2] += mal && !i ? "f" : "p"; }); }
/** ¿Se está viendo esa corrida? Si no, hay que avisar en otra parte. */
const seVe = (r) => proy(r.k) === S.now && VIEW[S.prop].viendo(r.k);
setInterval(() => {
  let cambia = false;
  for (const r of vivas()) if (paso(r)) { cambia = true; if (seVe(r)) S.focus = r.estado === "pide" ? '[data-foco="respuesta"]' : null; else { r.vista = false; VIEW[S.prop].avisa(r); } }
  if (cambia) return draw();
  for (const r of vivas()) { $$(`[data-reloj="${r.k}"]`, app).forEach((el) => { el.textContent = reloj(r.t); }); const s = $(`[data-salida="${r.k}"]`, app); if (s && s.childElementCount !== r.lineas.length) { const abajo = s.scrollHeight - s.scrollTop - s.clientHeight < 30; s.innerHTML = renglones(r); if (abajo) s.scrollTop = s.scrollHeight; } }
}, 1000);

const suelta = () => Object.assign(S, { edita: null, revisa: null, confirma: null, delicado: null, valor: "" });
Object.assign(DO, {
  elige(k) { suelta(); S.sel = k; S.cara = S.corridas[k] ? "salida" : "ficha"; const r = S.corridas[k]; if (r) r.vista = true; },
  corre(k) { suelta(); S.sel = k; const g = de(k); if (falta(g)) S.revisa = k; else if (g.delicado) S.delicado = k; else S.confirma = k; S.focus = g.delicado && !falta(g) ? '[data-do="cancela"]' : `[data-do="arranca"]`; VIEW[S.prop].muestra(k); },
  arranca(k) { const g = de(k), revisado = S.revisa === k; g.visto = true; g.cambio = false; suelta(); if (revisado && g.delicado) { S.delicado = k; S.focus = '[data-do="cancela"]'; return; } S.corridas[k] = nueva(k); S.cara = "salida"; S.sel = k; S.focus = `[data-do="detiene"]`; VIEW[S.prop].muestra(k); },
  detiene(k) { const r = S.corridas[k]; r.lineas.push("^C"); r.estado = "detenido"; de(k).ultima = "Hace un momento, lo detuviste"; S.valor = ""; },
  responde(k) { const r = S.corridas[k]; r.lineas.push(r.pide.texto + (r.pide.pide === "clave" ? "" : S.valor)); r.estado = "corre"; r.pide = null; S.valor = ""; S.focus = '[data-do="detiene"]'; },
  cancela() { suelta(); S.cierra = false; }, cara(c) { S.cara = c; },
  edita(k) { suelta(); S.edita = k; S.cara = "ficha"; S.focus = '[data-campo="nombre"]'; },
  guarda(k) { const g = de(k); for (const el of $$("[data-campo]", app)) g[el.dataset.campo] = el.type === "checkbox" ? el.checked : el.value.trim(); S.edita = null; say("Guardado en .ai-orchestra/, no en el script"); },
  marca(que) { const g = de(S.revisa); g[que] = !g[que]; },
  agentes() { S.agentes[S.now] = !S.agentes[S.now]; },
  copia(k) { navigator.clipboard?.writeText(textoAgente(S.corridas[k], true)).catch(() => {}); say("Copiado. Pégalo en tu agente."); },
  archivo() { say("Aquí escogerías dónde guardarlo. En este mockup no hace nada."); },
  agrega() { say("Aquí escogerías un archivo del proyecto. En este mockup no hace nada."); },
  olvida(k) { delete S.corridas[k]; if (S.sel === k) S.cara = "ficha"; },
  cierraTodo() { S.cierra = false; S.cerrada = true; },
  reabre() { salta(S.prop, "lista"); say("Nada volvió a correr solo."); },
  verPruebas() { at(S.now).section = "tests"; suelta(); },
});

/* ===== Cómo se dice cada estado: siempre con forma y palabra, no solo color ===== */
function dice(r) {
  const g = de(r.k);
  return { pide: ["warning", I("keyboard"), r.pide?.pide === "clave" ? "Pide tu contraseña" : "Parece que espera respuesta"], corre: g.abierto ? ["ok", '<i class="vivo"></i>', "Abierto"] : ["brand", I("circle-dashed", "spin"), "Corriendo"], bien: ["ok", I("circle-check-big"), "Terminó bien"], mal: ["error", '<i class="roto">×</i>', "Falló"], detenido: ["", I("square"), "Lo detuviste"] }[r.estado];
}
const tiempo = (r) => `<span class="reloj" data-reloj="${r.k}">${reloj(r.t)}</span>`;
const estadoDe = (r) => { const [tono, icon, t] = dice(r); return `<span class="estado ${tono}">${icon}${t}</span>`; };
const etiquetas = (g) => [g.delicado && `<span class="tag warning">${I("shield")}Delicado</span>`, !g.visto && '<span class="tag">Sin revisar</span>', g.cambio && `<span class="tag brand">${I("pencil-line")}Cambió</span>`].filter(Boolean).join("");
/** En la barra y en la columna: lo que sigue corriendo, esté donde esté la persona. */
const insignia = (id) => { const v = [...vivas(id), ...(S.term[id]?.corre ? [{}] : [])], pide = v.some((r) => r.estado === "pide"), mal = Object.values(S.corridas).some((r) => proy(r.k) === id && r.estado === "mal" && !r.vista); return pide ? `<span class="count warning">${I("keyboard")}</span>` : mal ? '<span class="count error">!</span>' : v.length ? `<span class="count vive"><i class="vivo"></i>${v.length}</span>` : ""; };
function signo(id) { const v = vivas(id), pide = v.find((r) => r.estado === "pide"), mal = Object.values(S.corridas).find((r) => proy(r.k) === id && r.estado === "mal" && !r.vista); return pide ? `<span class="sign warning">${I("keyboard")}${dice(pide)[2]}</span>` : mal ? `<span class="sign error">${I("x")}Falló un script</span>` : v.length ? `<span class="sign ok"><i class="vivo"></i>${plural(v.length, de(v[0].k).abierto ? "script abierto" : "script corriendo", "scripts corriendo")}</span>` : S.term[id]?.corre ? `<span class="sign ok"><i class="vivo"></i>Terminal ocupada</span>` : ""; }

/* ===== Pedazos ===== */
const btn = (hace, a, texto, icon = "", cls = "") => `<button class="btn ${cls}" data-do="${hace}" data-a="${esc(a)}">${icon ? I(icon) : ""}${texto}</button>`;
const ordenDe = (k) => `<div class="orden"><code>${esc(de(k).orden)}</code><small>${I("folder")}desde <code>${esc(donde(k))}</code></small></div>`;
function fuente(g, cambios = false) {
  const desde = g.desde ?? 1;
  return `<div class="source"><header><code>${esc(g.archivo)}</code><small>${cambios ? "Lo marcado es nuevo" : g.desde ? `desde la línea ${desde}` : plural(g.lineas.length, "línea", "líneas")}</small></header><ol>${g.lineas.map((l, i) => { const nueva = cambios && g.nuevas?.includes(i + 1); return `<li class="${nueva ? "mas" : ""} ${/^\s*#/.test(l) ? "nota" : ""}"><i>${nueva ? "+" : i + desde}</i><span>${esc(l) || " "}</span></li>`; }).join("")}</ol></div>`;
}
const renglones = (r) => r.lineas.map((l) => `<div class="${r.estado === "mal" && /error|Is the server|FAILED/.test(l) ? "mala" : ""}">${esc(l) || " "}</div>`).join("") + (r.estado === "pide" ? `<div>${esc(r.pide.texto)}<i class="cursor"></i></div>` : "");
const salida = (r) => `<div class="salida scroll" data-salida="${r.k}" data-keep="salida-${r.k}" data-fin tabindex="0" role="log" aria-label="Lo que escribe el script">${renglones(r)}</div>`;
function respuesta(r) {
  if (r.estado !== "pide") return "";
  const clave = r.pide.pide === "clave";
  return `<form class="pregunta" data-envia="${r.k}"><p><b>${clave ? "El script te pide una contraseña" : "Parece que el script espera una respuesta"}</b><small>${clave ? "Va directo al script. No se muestra ni se guarda." : "Lleva 8 segundos callado y su última línea quedó a medias."}</small></p><div><input class="field" data-valor data-foco="respuesta" ${clave ? 'type="password" autocomplete="off"' : 'type="text"'} aria-label="${esc(r.pide.texto)}" placeholder="${clave ? "Contraseña" : "Escribe s o n"}" value="${esc(S.valor)}"><button class="btn primary">Enviar</button></div></form>`;
}
const partes = (r) => { const g = de(r.k); return [["tarea", `Encuentra por qué falló este script y dime cómo corregirlo.${S.agentes[proy(r.k)] && !g.delicado ? "" : " No lo corras tú: lo corro yo."}`], ["script", `${g.orden}\nCarpeta: ${donde(r.k)}\nArchivo: ${g.archivo}\nTerminó con el código ${r.codigo}, a los ${r.t} segundos.`], ["lo-que-escribio", r.lineas.slice(-12).join("\n")]]; };
const textoAgente = (r, plano) => partes(r).map(([t, x]) => (plano ? `<${t}>\n${x}\n</${t}>` : `<b>&lt;${t}&gt;</b>\n${esc(x)}\n<b>&lt;/${t}&gt;</b>`)).join("\n\n");
const paraAgente = (r) => `<section class="give"><h3>El texto para tu agente</h3><div class="exact">${textoAgente(r)}</div><small>${textoAgente(r).includes("••") ? "Se tapó 1 dato que parece un secreto. " : ""}Dale una leída antes de copiar.</small></section>`;
/** El reporte pasa a Pruebas; lo demás que escribió, no. */
const aPruebas = (r) => (de(r.k).reporte && ["bien", "mal"].includes(r.estado) ? `<p class="nota-verde">${I("flask-conical")}<span>Su reporte ya está en Pruebas. <button class="link" data-do="verPruebas">Verlo</button></span></p>` : "");
const olvido = (r) => (viva(r) ? "" : `<small class="olvido">Esto se olvida al cerrar la ventana. <button class="link" data-do="archivo">Guardarlo en un archivo</button></small>`);
const casilla = (que, on, titulo, sub) => `<button type="button" class="casilla" role="checkbox" aria-checked="${!!on}" data-do="marca" data-a="${que}"><i>${on ? I("check") : ""}</i><span><b>${titulo}</b><small>${sub}</small></span></button>`;
const revisaMarcas = (g) => `<div class="marcas">${casilla("delicado", g.delicado, "Es delicado", "Se detiene a preguntarte con más cuidado, y un agente nunca lo corre.")}${casilla("abierto", g.abierto, "Se queda abierto", "Como un servidor: corre hasta que lo detengas.")}</div>`;
const porQue = (g) => (g.cambio ? "Cambió desde que lo revisaste. Léelo otra vez: lo marcado es lo nuevo." : "Es la primera vez en esta computadora. Léelo antes de correrlo: AI Orchestra no sabe qué hace.");

function ficha(k) {
  const g = de(k);
  return `<section><h3>Qué hace</h3>${g.que ? `<p class="why">${esc(g.que)}</p>` : `<p class="vacio">Todavía no lo has escrito.${S.fuera ? "" : ` <button class="link" data-do="edita" data-a="${k}">Escribirlo</button>`}</p>`}</section>
<section><h3>Lo que dice el archivo</h3>${g.coment ? `<p class="cita">${esc(g.coment)}</p>` : '<p class="vacio">No trae un comentario al principio.</p>'}</section>
<section><h3>Lo que se corre</h3>${ordenDe(k)}</section>
<details><summary>${I("chevron-right")}Ver el contenido</summary>${fuente(g)}</details>`;
}
function formulario(k) {
  const g = de(k), c = (id, on, t, s) => `<label class="casilla"><input type="checkbox" data-campo="${id}" ${on ? "checked" : ""}><span><b>${t}</b><small>${s}</small></span></label>`;
  return `<div class="forma"><label><b>Nombre</b><input class="field" data-campo="nombre" data-foco="nombre" value="${esc(g.nombre)}" placeholder="${esc(g.corto ?? "")}"></label><label><b>Grupo</b><input class="field" data-campo="grupo" list="grupos" value="${esc(g.grupo)}" placeholder="Escribe uno o escógelo"><datalist id="grupos">${[...new Set(lista().map((x) => x.grupo).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join("")}</datalist></label>
<label class="ancha"><b>Qué hace, en tus palabras</b><textarea class="field" rows="3" data-campo="que">${esc(g.que)}</textarea></label></div><div class="marcas">${c("delicado", g.delicado, "Es delicado", "Pregunta con más cuidado, y un agente nunca lo corre.")}${c("abierto", g.abierto, "Se queda abierto", "Corre hasta que lo detengas.")}${c("reporte", g.reporte, "Es de pruebas", "Al terminar, su reporte pasa a la sección Pruebas.")}</div><small>Se guarda en <code>.ai-orchestra/</code>. El script no se toca.</small>`;
}
function interruptor() {
  const on = !!S.agentes[S.now]; if (S.fuera) return "";
  return `<button class="agentes" role="switch" aria-checked="${on}" data-do="agentes"><span class="riel"><i></i></span><span><b>Los agentes pueden correr scripts</b><small>${on ? "Solo los que ya revisaste. Los delicados, nunca." : "Apagado: solo tú."}</small></span></button>`;
}
const avisoFuera = () => (S.fuera ? `<div class="nota-aviso">${I("monitor")}<p><b>Desde aquí no se corren</b><small>Ni los scripts ni la terminal: solo desde la ventana de AI Orchestra, en la computadora donde está el proyecto. Aquí puedes ver cuáles hay y qué hacen.</small></p></div>` : "");
const sinScripts = () => `<div class="blank">${I("file-terminal")}<h1 class="big">No encontré scripts en ${esc(P(S.now).name)}</h1><p>Busqué archivos <code>.sh</code> y lo que declaran <code>package.json</code>, <code>composer.json</code> y <code>Makefile</code>. Si alguno tiene otra forma, dime cuál es.</p>${btn("agrega", "", "Escoger un archivo", "folder-search")}</div>`;
const agrupa = (gs) => { const m = new Map(); for (const g of gs) m.set(g.grupo, [...(m.get(g.grupo) ?? []), g]); return [...m].sort((a, b) => !a[0] - !b[0]); };

/* ===== Diálogos: el delicado y cerrar la ventana ===== */
const dialogo = (titulo, cuerpo, pies) => `<div class="veil"></div><div class="ask panel" role="alertdialog" aria-modal="true" aria-label="${esc(titulo)}">${cuerpo}<div class="acts end">${pies}</div></div>`;
function alCerrar() {
  const v = vivas(), ts = termVivas(), n = v.length + ts.length, sucios = S.open.flatMap((id) => unsaved(id).map((x) => [x, P(id).name]));
  return dialogo("¿Cerrar AI Orchestra?", `<h2 class="title">¿Cerrar AI Orchestra?</h2><p>${n ? `Al cerrar ${n === 1 ? "se detiene lo que sigue corriendo" : "se detienen los que siguen corriendo"}. Nada se queda trabajando por detrás.` : "No hay nada corriendo."}</p><ul class="lost">${v.map((r) => `<li>${dice(r)[1]}<span class="grow"><b>${esc(nom(de(r.k)))}</b><small>${esc(P(proy(r.k)).name)}</small></span>${tiempo(r)}</li>`).join("")}${ts.map((id) => `<li><i class="vivo"></i><span class="grow"><b><code>${esc(T(id).corre.orden)}</code></b><small>${esc(P(id).name)}, en la terminal</small></span><span class="reloj">${reloj(T(id).corre.t)}</span></li>`).join("")}${sucios.map(([x, p]) => `<li><i class="unsaved"></i><span><b>${esc(x)}</b><small>${esc(p)}, sin guardar</small></span></li>`).join("")}</ul>`, `${btn("cancela", "", "Seguir aquí")}${btn("cierraTodo", "", n ? "Detener y cerrar" : "Cerrar", "", "primary")}`);
}

/* ===== Pruebas y Mockups, resumidas ===== */
function testsSection(id) {
  const x = S.reportes[id]; if (!x) return `<div class="sheet lone"><h2 class="title">Pruebas</h2><p>Este proyecto todavía no tiene corridas guardadas.</p></div>`;
  const g = lista(id).find((y) => y.reporte), k = g && llave(g, id), r = k && S.corridas[k], mal = x.filas.filter((f) => f[2].at(-1) === "f").length, total = x.filas.length + x.mas;
  return `<div class="pruebas sheet col"><div class="head row"><div class="grow"><h1 class="title">${mal ? `${mal} de ${total} falla` : `Las ${total} pasan`}</h1><small>Última corrida: ${x.cuando.at(-1) === "Ahora" ? "hace un momento" : "hoy, 10:20"}, <code>servicio/</code></small></div>${g && !S.fuera ? (viva(r) ? `${estadoDe(r)}${tiempo(r)}` : btn("corre", k, "Correr las pruebas", "play", "primary")) : ""}</div><div class="scroll"><div class="fila titulos"><span></span>${x.cuando.map((c) => `<small>${c}</small>`).join("")}</div>${x.filas.map(([n, f, m]) => `<div class="fila"><span><b>${n}</b><small><code>${f}</code></small></span>${[...m].map((c) => `<span class="mark ${c}" title="${c === "p" ? "Pasa" : "Falla"}">${I(c === "p" ? "check" : "x")}</span>`).join("")}</div>`).join("")}<div class="fila"><small>Y ${x.mas} más, que pasan</small></div></div></div>${VIEW[S.prop].dock(vistas([["corridas", "Corridas", "route"], ["codigo", "Código", "file-code"], ["tdd", "TDD", "list-checks"]], "corridas"), "", "reading")}`;
}
Object.assign(SECTIONS, { tests: testsSection, mockups: () => `<div class="sheet lone"><h2 class="title">Mockups</h2><p>Lo que diseñan los agentes, para verlo.</p></div>` });
