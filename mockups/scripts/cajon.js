"use strict";
/* B. Cajón: no es una sección. Sale desde abajo en cualquiera, se escribe para buscar, y lo que corre se queda en una pestaña. */
{
  const filtra = () => { const t = S.busca.trim().toLowerCase(); return lista().filter((g) => !t || [g.nombre, g.corto, g.grupo, g.archivo, g.que, g.orden].join(" ").toLowerCase().includes(t)); };
  const boton = (g) => { const k = llave(g), r = S.corridas[k]; return `<button class="ficha-b ${S.sel === k ? "on" : ""}" data-do="elige" data-a="${k}" aria-pressed="${S.sel === k}"><b>${esc(nom(g))}</b><small>${r ? `<span class="chico">${estadoDe(r)}</span>` : etiquetas(g) || esc(g.archivo.split("/").at(-1))}</small></button>`; };
  const grupos = () => agrupa(filtra()).map(([n, x]) => `<section><h3>${esc(n || "Sin grupo")}</h3>${x.map(boton).join("")}</section>`).join("") || `<p class="vacio">Ninguno se llama así.</p>`;
  function todos() {
    if (!lista().length) return sinScripts();
    const k = S.sel && proy(S.sel) === S.now ? S.sel : null, g = k && de(k), r = k && S.corridas[k];
    const lado = !g ? '<div class="blank small"><p>Elige uno para ver qué hace, o escribe su nombre y pulsa Enter.</p></div>'
      : `<div class="scroll body"><div class="ladot"><h2 class="title grow">${esc(nom(g))}</h2>${etiquetas(g)}${S.fuera ? "" : `<button class="icon-btn" data-do="edita" data-a="${k}" aria-label="Cambiar nombre, grupo y lo que hace" title="Cambiar nombre, grupo y lo que hace">${I("pencil-line")}</button>`}</div>${ficha(k)}</div>${S.fuera ? "" : `<footer>${viva(r) ? btn("tab", k, "Ver lo que escribe", "terminal") : btn("corre", k, "Correr", "play", "primary")}</footer>`}`;
    return `<div class="busca"><div class="izq"><div class="barrita"><label class="find2">${I("search")}<input data-busca data-foco="busca" value="${esc(S.busca)}" placeholder="Buscar un script" aria-label="Buscar un script"><kbd>Enter</kbd></label>${interruptor()}</div><div class="scroll" data-keep="cajon">${avisoFuera()}<div class="grupos" data-grupos>${grupos()}</div></div></div><aside class="col lado">${lado}</aside></div>`;
  }
  const dos = (izq, der, pie, cls = "") => `<div class="dos-c ${cls}"><div class="col izq">${izq}</div><aside class="col lado"><div class="scroll body">${der}</div><footer>${pie}</footer></aside></div>`;
  function cuerpo() {
    const k = S.revisa ?? S.delicado ?? S.confirma ?? S.edita, g = k && de(k);
    if (S.edita) return `<div class="solo scroll body"><h2 class="title">${esc(nom(g))}</h2>${formulario(k)}</div><footer class="pie">${btn("guarda", k, "Guardar", "check", "primary")}${btn("cancela", "", "Cancelar", "", "plain")}</footer>`;
    if (S.revisa) { const [t, s] = tituloRevisa(g); return dos(`<div class="scroll grow">${fuente(g, g.cambio)}</div>`, `<div><h2 class="title">${t}</h2><p class="suave">${s}</p></div>${ordenDe(k)}${revisaMarcas(g)}`, `${btn("arranca", k, "Ya lo leí, correr", "play", "primary")}${btn("cancela", "", "Cancelar", "", "plain")}`); }
    if (S.delicado) return `<div class="franja delicada"><div class="cuidado">${I("shield")}<h2 class="title">${esc(nom(g))}</h2></div>${g.que ? `<p class="fuerte">${esc(g.que)}</p>` : ""}${ordenDe(k)}<div class="acts">${btn("cancela", "", "No correr")}${btn("arranca", k, `Sí, correr ${esc(g.orden)}`, "play", "peligro")}</div></div>`;
    if (S.confirma) return `<div class="franja"><h2 class="title">¿Correr «${esc(nom(g))}»?</h2>${ordenDe(k)}<div class="acts">${btn("arranca", k, "Correr", "play", "primary")}${btn("cancela", "", "Cancelar", "", "plain")}<small><kbd>Enter</kbd> lo corre, <kbd>Esc</kbd> regresa</small></div></div>`;
    const r = S.corridas[S.tab]; if (!r) return todos();
    const x = de(r.k), mal = r.estado === "mal";
    return dos(`${salida(r)}${respuesta(r)}`, `<div class="estatus">${estadoDe(r)}${tiempo(r)}<small>${mal ? `con el código ${r.codigo}` : x.abierto && viva(r) ? "hasta que lo detengas" : ""}</small></div>${mal ? "" : ordenDe(r.k)}${aPruebas(r)}${mal ? paraAgente(r) : !viva(r) || !x.que ? "" : `<p class="suave">${esc(x.que)}</p>`}${olvido(r)}`,
      viva(r) ? btn("detiene", r.k, "Detener", "square") : `${mal ? btn("copia", r.k, "Copiar para un agente", "copy", "primary") : ""}${btn("corre", r.k, "Otra vez", "rotate-ccw", mal ? "" : "primary")}`);
  }
  const ajeno = (r) => (proy(r.k) === S.now ? "" : `<small>${esc(P(proy(r.k)).name)}</small>`);
  const pestana = (r, abierta) => `<span class="pest ${dice(r)[0]} ${abierta ? "on" : ""}"><button data-do="tab" data-a="${r.k}" ${abierta ? 'aria-current="true"' : ""} aria-label="${esc(nom(de(r.k)))}, ${dice(r)[2].toLowerCase()}">${dice(r)[1]}<b>${esc(nom(de(r.k)))}</b>${r.estado === "pide" ? `<em>${dice(r)[2]}</em>` : viva(r) ? tiempo(r) : ""}${ajeno(r)}</button>${viva(r) ? "" : `<button class="x" data-do="olvida" data-a="${r.k}" aria-label="Quitar ${esc(nom(de(r.k)))}">${I("x")}</button>`}</span>`;
  VIEW.b = {
    dock: VIEW.a.dock,
    boton: (id) => `<button class="nav" data-do="cajon" aria-expanded="${S.cajon}" ${S.cajon ? 'aria-pressed="true"' : ""} title="Scripts, Ctrl J">${I("terminal")}Scripts${insignia(id)}</button>`,
    viendo: (k) => S.cajon && S.tab === k && !S.confirma && !S.revisa && !S.delicado && !S.edita,
    muestra(k) { S.cajon = true; S.tab = S.corridas[k] && !S.confirma && !S.revisa && !S.delicado ? k : "todos"; if (S.corridas[k]) S.corridas[k].vista = true; },
    avisa() {}, // La tira de abajo ya lo dice, en cualquier sección y proyecto.
    alto: () => (S.cajon ? "abierto" : Object.keys(S.corridas).length ? "tira" : ""),
    sobre() {
      const rs = Object.values(S.corridas); if (!S.cajon) return rs.length ? `<div class="tira" role="region" aria-label="Scripts">${rs.map((r) => pestana(r)).join("")}</div>` : "";
      const libre = !(S.revisa || S.delicado || S.confirma || S.edita);
      return `<section class="cajon col" aria-label="Scripts"><header><button class="pest todos ${libre && S.tab === "todos" ? "on" : ""}" data-do="tab" data-a="todos">${I("layout-grid")}<b>Todos</b></button><div class="pests">${rs.map((r) => pestana(r, libre && S.tab === r.k)).join("")}</div><button class="icon-btn" data-do="cajon" aria-label="Guardar el cajón" title="Guardar el cajón, Ctrl J">${I("chevron-down")}</button></header>${cuerpo()}</section>`;
    },
  };
  Object.assign(DO, {
    cajon() { S.cajon = !S.cajon; suelta(); S.toast = ""; if (S.cajon) { S.tab = "todos"; S.focus = '[data-foco="busca"]'; } },
    tab(k) { suelta(); S.cajon = true; S.tab = k; if (k !== "todos") { S.sel = k; S.corridas[k].vista = true; if (S.corridas[k].estado === "pide") S.focus = '[data-foco="respuesta"]'; } },
  });
  document.addEventListener("input", (e) => { if ("busca" in e.target.dataset) { S.busca = e.target.value; $("[data-grupos]", app).innerHTML = grupos(); } });
  document.addEventListener("keydown", (e) => {
    if (S.prop === "b" && e.ctrlKey && e.key.toLowerCase() === "j") { e.preventDefault(); DO.cajon(); draw(); }
    if (e.key === "Enter" && "busca" in e.target.dataset && !S.fuera) { const g = filtra()[0]; if (g) { e.preventDefault(); const k = llave(g); if (viva(S.corridas[k])) DO.tab(k); else DO.corre(k); draw(); } }
  });
}
