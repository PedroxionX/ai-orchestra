"use strict";
/* Lo que comparten las tres propuestas: el estado, lo que se puede hacer y las partes repetidas. */
const app = $("#app"), PROP = {}, S = { prop: "a", sit: "biblioteca", mode: "light", celda: "A1", lamina: 0 };
let W;
const doc = (id) => W.docs.find((d) => d.id === id), cli = () => doc("cli"), angosto = (n = 1100) => app.clientWidth < n;
const mundo = (vacio) => ({ docs: vacio ? [] : DOCS(), hilos: vacio ? [] : HILOS(), propuesta: !vacio, cambios: {}, filas: new Set([2, 3, 4]), mano: {}, auto: false, hechas: new Set(), nuevos: [] });
const limpia = () => Object.assign(S, { abierta: null, segunda: null, sel: null, plantilla: false, menu: null, pide: null, celda: "A1", lamina: 0, busca: "", filtro: "", carpeta: "", alto: false, presenta: false, cam: null, vista: null, sentencia: false });
const relacionados = (id) => W.hilos.flatMap(([a, b, q]) => (a === id ? [{ d: doc(b), q: "de aquí sale" }] : b === id ? [{ d: doc(a), q }] : [])).filter((x) => x.d).filter((x, i, t) => t.findIndex((y) => y.d === x.d) === i);
const pendientes = () => (W.propuesta ? CAMBIOS.filter((c) => !W.cambios[c.id]) : []);
const encuentra = (d) => { const q = S.busca.trim().toLowerCase(); return (!S.filtro || (S.filtro === "plantilla" ? d.c === "Plantillas" : d.t === S.filtro)) && (!q || (d.n + " " + d.c + " " + TIPOS[d.t].n + " " + (d.html ?? "").replace(/<[^>]+>/g, " ") + Object.values(d.celdas ?? {}).join(" ") + (d.laminas ?? []).map((l) => l.t + l.s).join(" ")).toLowerCase().includes(q)); };

/* Hacer muchos con una plantilla */
const personas = () => { const d = cli(), out = []; if (!d) return out; for (let r = 2; r <= ultimo(d); r++) if (valor(d, "A" + r) !== "") out.push({ r, cliente: valor(d, "A" + r), domicilio: valor(d, "B" + r), obra: valor(d, "C" + r), total: d.celdas["D" + r] ? pesos(valor(d, "D" + r)) : "", entrega: valor(d, "E" + r), ...W.mano[r] }); return out; };
const filaVista = () => (S.vista && personas().some((p) => p.r === S.vista) ? S.vista : [...W.filas].sort((a, b) => a - b)[0] ?? personas()[0]?.r), persona = () => personas().find((p) => p.r === filaVista()), escogidas = () => personas().filter((p) => W.filas.has(p.r));
const unico = (n) => { let x = n, i = 2; while (W.docs.some((d) => d.n === x)) x = `${n} ${i++}`; return x; };
function agrega(d, hilos = []) { const x = { id: "n" + Math.random().toString(36).slice(2, 8), dia: "Hoy", hora: "ahora", quien: "tu", hizo: "Lo creaste", ...d, n: unico(d.n) }; W.docs.unshift(x); W.nuevos.push(x.id); for (const [a, q] of hilos) W.hilos.push([a, x.id, q]); return x; }
const contrato = (p, solo) => { W.hechas.add(p.r); return agrega({ n: `Contrato ${p.cliente}`, t: "word", c: "Contratos", html: CONTRATO_DE(p), quien: solo ? "sola" : "tu", hizo: solo ? "Se hizo solo, por un renglón nuevo" : "Lo hiciste con una plantilla" }, [["p-con", "hecho con"], ["cli", "datos de"]]); };
const CONTRATO_DE = (p) => doc("p-con").html.replace(/\{\{(\w+)\}\}/g, (_, k) => esc(p[k] || "________"));
const interruptor = () => `<label class="solo-si"><input type="checkbox" data-do="auto" ${W.auto ? "checked" : ""}><span>Hacerlo solo cuando agregue un renglón a Clientes 2026</span></label>`;
const hacer = () => { const n = escogidas().length; return `<button class="btn primary" data-do="crear" ${n ? "" : "disabled"}>${n ? `Crear ${plural(n, "contrato", "contratos")}` : "Escoge a alguien"}</button>`; };

let aviso;
function di(t) { S.toast = t; clearTimeout(aviso); aviso = setTimeout(() => { S.toast = null; $(".toast")?.remove(); }, 4200); }
const DO = {
  abrir(id) { const d = doc(id); limpiaDoc(); S.abierta = id; S.plantilla = false; d.t === "excel" && (S.celda = "A1"); W.nuevos = W.nuevos.filter((x) => x !== id); if (id === "cot" && W.propuesta) S.revela = pendientes()[0].id; },
  cerrar() { limpiaDoc(); S.abierta = null; S.segunda = null; S.plantilla = false; },
  usar() { limpiaDoc(); S.abierta = "p-con"; S.plantilla = true; S.segunda = S.prop === "b" ? "cli" : null; },
  decide(a) { const [id, e] = a.split(":"); if (id === "todos") for (const c of pendientes()) W.cambios[c.id] = "si"; else W.cambios[id] = e;
    if (!pendientes().length) { const d = doc("cot"); d.html = cotizacion(); W.propuesta = false; const n = Object.values(W.cambios).filter((x) => x === "si").length; Object.assign(d, { hizo: n ? `Aceptaste ${plural(n, "cambio", "cambios")} de tu agente` : "No aceptaste los cambios", quien: "tu", hora: "ahora" }); di(n ? `${plural(n, "cambio guardado", "cambios guardados")}. Ya puedes seguir escribiendo.` : "Se quedó como estaba."); } },
  muestra(id) { revela(id); $(`[data-do="muestra"][data-a="${id}"]`)?.focus({ preventScroll: true }); return false; },
  fila(r) { r = +r; W.filas.has(r) ? W.filas.delete(r) : W.filas.add(r); if (W.filas.has(r)) S.vista = r; },
  ver(r) { S.vista = +r; if (!W.filas.has(+r)) W.filas.add(+r); },
  auto() { W.auto = !W.auto; if (W.auto) W.hechas = new Set(personas().map((p) => p.r)); di(W.auto ? "Listo. Un renglón nuevo en Clientes 2026 hace su contrato." : "Apagado. Los contratos los haces tú."); },
  crear() { const l = escogidas().map((p) => contrato(p)); limpiaDoc(); S.abierta = S.segunda = null; S.plantilla = false; S.sel = l.at(-1).id; S.carpeta = "Contratos"; S.alto = false; S.cam = null; di(`${plural(l.length, "contrato creado", "contratos creados")} en la carpeta Contratos.`); },
  nuevo(t) { S.menu = null; if (t === "carpeta") { W = mundo(); limpia(); S.sit = "biblioteca"; di("Tu carpeta quedó igual. Aquí ves lo que ya tenía."); return pintaMeta(); }
    const d = agrega({ n: "Sin título", t, c: S.carpeta && S.carpeta !== "Plantillas" ? S.carpeta : "Taller", ...(t === "word" ? { html: "<h1>Sin título</h1><p>Escribe aquí.</p>" } : t === "excel" ? { celdas: {}, anchos: {} } : { laminas: [{ f: "portada", t: "Título", s: "Escribe aquí", d: [] }] }) }); DO.abrir(d.id); },
  pdf(id) { const d = doc(id); const x = agrega({ n: d.n, t: "pdf", c: d.c === "Plantillas" ? "Taller" : d.c, html: d.t === "word" ? texto(d, false) : `<h1>${esc(d.n)}</h1>${d.t === "excel" ? calc(d, { filas: ultimo(d), cols: 5 }).replace("data-calc", "") : d.laminas.map((l) => `<h2>${esc(l.t)}</h2><p>${esc(l.s)}</p>`).join("")}`, hizo: "Lo exportaste" }, [[id, "exportado de"]]); S.menu = null; di(`${x.n}.pdf quedó en ${x.c}.`); },
  menu(m) { S.menu = S.menu === m ? null : m; },
  pide(id) { S.pide = S.pide === id ? null : id; S.menu = null; },
  async copia() { const t = encargo(); let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const r = document.createRange(), p = $(".pide pre"); if (p) { r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); ok = document.execCommand("copy"); } } di(ok ? "Copiado. Pégalo en tu agente." : "Aquí no se pudo copiar. El texto quedó seleccionado."); $(".toast")?.remove(); app.insertAdjacentHTML("beforeend", avisoHTML()); return false; },
  lamina(n) { S.lamina = +n; }, presentar() { S.presenta = true; }, salir() { S.presenta = false; },
  sigue() { const d = doc(S.abierta); if (S.lamina < d.laminas.length - 1) S.lamina++; else S.presenta = false; },
  filtro(t) { S.filtro = S.filtro === t ? "" : t; }, carpeta(c) { S.carpeta = c; },
};
const limpiaDoc = () => Object.assign(S, { menu: null, pide: null, lamina: 0, celda: "A1" });
const encargo = () => { const d = doc(S.pide); return `${($("[data-pide]")?.value ?? S.pedido ?? "").trim() || "Revisa este documento y dime qué mejorarías."}\n\nDocumento: ${d.c}/${d.n}${TIPOS[d.t].ext}\nTrabaja sobre una copia y propón los cambios. Yo los reviso antes de que se guarden.`; };
const avisoHTML = () => (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : "");

/* Partes repetidas */
const pideHTML = () => `<section class="pide panel" aria-label="Pedir a tu agente"><header><b class="grow">Pedir a tu agente</b><button class="icon-btn" data-do="pide" data-a="${S.pide}" aria-label="Cerrar">${I("x")}</button></header><textarea class="field" rows="3" data-pide placeholder="Qué quieres que haga con ${esc(doc(S.pide).n)}">${esc(S.pedido ?? "")}</textarea><small>Esto se copia. Lo pegas en el agente que uses.</small><pre class="exact">${esc(encargo())}</pre><button class="btn primary" data-do="copia">${I("copy")}Copiar</button></section>`;
const menuNuevo = (clase = "") => `<div class="menu ${clase}"><button data-do="nuevo" data-a="word">${I("file-text")}Documento de Word</button><button data-do="nuevo" data-a="excel">${I("table")}Hoja de Excel</button><button data-do="nuevo" data-a="power">${I("presentation")}Presentación de PowerPoint</button>${doc("p-con") ? `<button class="last" data-do="usar">${I("layout-template")}<span>Con la plantilla Contrato de obra<small>Uno o varios de una vez</small></span></button>` : ""}</div>`;
const empezar = () => `<div class="empezar">${["word", "excel", "power"].map((t) => `<button data-do="nuevo" data-a="${t}" class="${t}"><span class="blanca">${I("plus")}</span>${TIPOS[t].n}</button>`).join("")}</div>`;
const presenta = () => { const d = doc(S.abierta); return `<div class="presenta" role="dialog" aria-label="Presentación" data-do="sigue"><div class="ajusta" data-w="960" data-h="540" data-max="3">${lamina(d.laminas[S.lamina])}</div><button class="btn small" data-do="salir">Salir</button></div>`; };
const tarjeta = (c) => `<li class="propone ${W.cambios[c.id] ?? ""}" data-tarjeta="${c.id}"><button class="t" data-do="muestra" data-a="${c.id}" title="Verlo en el documento">${c.t}</button>${c.antes ? `<p><del>${c.antes}</del></p>` : ""}<p><ins>${c.desp}</ins></p><small>${c.por} ${doc(c.de) ? `Lo tomó de <button class="link" data-do="abrir" data-a="${c.de}">${esc(doc(c.de).n)}</button>.` : ""}</small><div class="botones">${W.cambios[c.id] ? `<small class="grow">${W.cambios[c.id] === "si" ? "Aceptado" : "Se queda como estaba"}</small><button class="btn small plain" data-do="decide" data-a="${c.id}:">Deshacer</button>` : `<button class="btn small" data-do="decide" data-a="${c.id}:si">Aceptar</button><button class="btn small plain" data-do="decide" data-a="${c.id}:no">Dejar como estaba</button>`}</div></li>`;

/* Dibujar sin perder el foco ni el lugar */
function draw() {
  falta = false;
  const lugar = $$("[data-keep]", app).map((e) => [e.dataset.keep, e.scrollTop, e.scrollLeft]), f = document.activeElement, clave = f && app.contains(f) && (f.dataset.do ? `[data-do="${f.dataset.do}"][data-a="${f.dataset.a ?? ""}"]` : f.dataset.foco ? `[data-foco="${f.dataset.foco}"]` : ""), pos = f?.selectionStart;
  document.documentElement.className = S.mode; app.dataset.prop = S.prop; app.classList.toggle("angosto", angosto());
  app.innerHTML = PROP[S.prop].pinta() + (S.pide && doc(S.pide) ? pideHTML() : "") + (S.presenta ? presenta() : "") + avisoHTML();
  ajusta(); for (const [k, t, l] of lugar) { const e = $(`[data-keep="${k}"]`, app); if (e) { e.scrollTop = t; e.scrollLeft = l; } }
  if (S.revela) { revela(S.revela); S.revela = null; } PROP[S.prop].luego?.(); marca(); const e = clave && $(clave, app); if (e) { e.focus({ preventScroll: true }); if (pos != null && e.setSelectionRange && e.type !== "checkbox") e.setSelectionRange(pos, pos); }
  S.ancho = app.clientWidth;
}
function ajusta() { for (const e of $$(".ajusta", app)) { const p = e.parentElement, c = getComputedStyle(p), w = p.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), h = p.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom); e.style.zoom = Math.max(0.3, Math.min(+e.dataset.max || 1, w / e.dataset.w, e.dataset.h ? h / e.dataset.h : 9)); } }
const revela = (id) => { const e = $(`.cuerpo [data-cambio="${id}"]`), c = e?.closest(".cuerpo"); if (c) c.scrollTop += e.getBoundingClientRect().top - c.getBoundingClientRect().top - c.clientHeight * 0.3; };
/* Si alguien está a medio clic, se dibuja hasta que suelta: si no, el clic se pierde. */
let abajo = false, falta = false; addEventListener("pointerdown", () => (abajo = true), true); for (const x of ["pointerup", "pointercancel"]) addEventListener(x, () => { abajo = false; if (falta) setTimeout(() => { if (falta) draw(); }); }, true);
const luegoDibuja = () => (abajo ? (falta = true) : draw());
const marca = () => { for (const e of $$("[data-calc] .sel")) e.classList.remove("sel"); $(`[data-calc] [data-ref="${S.celda}"]`)?.classList.add("sel"); };

/* Escribir en la hoja de cálculo */
const hoja = () => { const id = $("[data-calc]")?.closest("[data-hoja]")?.dataset.hoja ?? S.abierta; return doc(id); };
function elige(ref) { S.celda = ref; const d = hoja(); marca(); if ($("[data-nombre]")) { $("[data-nombre]").textContent = ref; $("[data-formula]").value = d.celdas[ref] ?? ""; } $(".sel")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }
function pon(ref, v) {
  const d = hoja(); if ((d.celdas[ref] ?? "") === v) return; if (v === "") delete d.celdas[ref]; else d.celdas[ref] = v; Object.assign(d, { hizo: `Cambiaste ${ref}`, quien: "tu", hora: "ahora", dia: "Hoy" });
  if (d.id === "cli" && W.auto) for (const p of personas()) if (!W.hechas.has(p.r) && p.cliente && p.domicilio && p.obra && p.total) { contrato(p, true); di(`Contrato ${p.cliente} se hizo solo. Está en Contratos.`); }
}
function escribe(td, inicial) {
  const d = hoja(), ref = td.dataset.ref; td.contentEditable = "plaintext-only"; td.classList.add("escribe"); td.textContent = inicial ?? d.celdas[ref] ?? ""; td.focus(); const s = getSelection(); s.selectAllChildren(td); s.collapseToEnd();
  let ya = false; const fin = (guarda, dx = 0, dy = 0) => { if (ya) return; ya = true; const v = td.textContent.trim(); if (guarda) pon(ref, v); S.celda = mueve(ref, dx, dy); if (abajo) return luegoDibuja(); draw(); $(".rejilla")?.focus({ preventScroll: true }); elige(S.celda); };
  td.onblur = () => fin(true); td.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); fin(true, 0, 1); } if (e.key === "Tab") { e.preventDefault(); fin(true, e.shiftKey ? -1 : 1, 0); } if (e.key === "Escape") fin(false); };
}
const mueve = (ref, dx, dy) => "ABCDEFGH"[Math.min(7, Math.max(0, "ABCDEFGH".indexOf(col(ref)) + dx))] + Math.max(1, Math.min($$("[data-calc] tbody tr").length || 26, ren(ref) + dy));
const UTIL = {
  cmd(a) { document.execCommand(a); }, bloque(a) { document.execCommand("formatBlock", false, a); },
  suma() { const d = hoja(), c = col(S.celda); let r = ren(S.celda) - 1; const fin = r; while (r >= 1 && typeof valor(d, c + r) === "number") r--; if (r < fin) pon(S.celda, `=SUM(${c}${r + 1}:${c}${fin})`); else di("Arriba de esa celda no hay números."); draw(); elige(S.celda); },
  pesos() { const d = hoja(), c = col(S.celda); d.dinero = (d.dinero ?? "").includes(c) ? d.dinero.replace(c, "") : (d.dinero ?? "") + c; draw(); },
  negrita() { const d = hoja(); d.negritas = d.negritas?.includes(S.celda) ? d.negritas.filter((x) => x !== S.celda) : [...(d.negritas ?? []), S.celda]; draw(); },
  nueva() { const d = doc(S.abierta); d.laminas.splice(S.lamina + 1, 0, { f: "lado", t: "Título", s: "Escribe aquí", d: [] }); S.lamina++; draw(); }, doble() { const d = doc(S.abierta); d.laminas.splice(S.lamina + 1, 0, structuredClone(d.laminas[S.lamina])); S.lamina++; draw(); },
  quita() { const d = doc(S.abierta); if (d.laminas.length > 1) { d.laminas.splice(S.lamina, 1); S.lamina = Math.max(0, S.lamina - 1); } else di("Es la única diapositiva."); draw(); },
};
