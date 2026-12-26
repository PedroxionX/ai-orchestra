"use strict";
/* El estado, el árbol de carpetas y todo lo que se puede hacer. Lo dibuja mesa.js, trabajo.js y lados.js. */
const app = $("#app"), S = { sit: "mesa", mode: "light", celda: "A1", lamina: 0, sels: [], hist: false };
let W;
const doc = (id) => W.docs.find((d) => d.id === id), carp = (id) => W.carpetas.find((c) => c.id === id), mont = (id) => W.montones.find((m) => m.id === id);
const que = (id) => (doc(id) ? "d" : carp(id) ? "c" : mont(id) ? "m" : null), cosa = (id) => doc(id) ?? carp(id) ?? mont(id);
const cli = () => doc("cli"), angosto = (n = 1100) => app.clientWidth < n;
const mundo = (vacio) => ({ docs: vacio ? [] : DOCS(), carpetas: vacio ? [] : CARPETAS(), montones: vacio ? [] : MONTONES(), hilos: vacio ? [] : HILOS(), hist: vacio ? [] : HIST(), propuesta: !vacio, cambios: {}, filas: new Set([2, 3, 4]), mano: {}, auto: false, hechas: new Set(), nuevos: [], destino: "Contratos" });
const limpia = () => Object.assign(S, { en: null, repisa: null, abierta: null, segunda: null, sels: [], varios: false, plantilla: false, menu: null, pide: null, monton: null, mira: null, mueve: null, nombra: null, celda: "A1", lamina: 0, busca: "", presenta: false, cam: null, vista: null, histEncima: false, alcance: "todo", rel: false, previa: null, toast: null, pedido: "" });

/* El árbol */
const ruta = (cid) => { const out = []; for (let c = carp(cid); c; c = carp(c.en)) out.unshift(c); return out; };
const lugar = (cid) => [RAIZ, ...ruta(cid).map((c) => c.n)].join(" / "), nombreDe = (cid) => carp(cid)?.n ?? RAIZ;
const dentroDe = (cid, otro) => ruta(cid).some((c) => c.id === otro), subs = (cid) => W.carpetas.filter((c) => c.en === cid), del = (mid) => W.docs.filter((d) => d.m === mid);
const padre = (id) => ({ d: () => doc(id).c, c: () => carp(id).en, m: () => del(id)[0]?.c ?? null })[que(id)]();
const docsDe = (id) => ({ d: () => [doc(id)], m: () => del(id), c: () => W.docs.filter((d) => dentroDe(d.c, id)) })[que(id)]();
/** Lo que se ve al abrir una carpeta: carpetas, montones y documentos sueltos. */
const objetos = (cid) => { const vistos = new Set(); return [...subs(cid).map((c) => c.id), ...W.docs.filter((d) => d.c === cid).map((d) => d.m ?? d.id).filter((x) => !vistos.has(x) && vistos.add(x))]; };
const cuenta = (cid) => { const n = subs(cid).length, d = W.docs.filter((x) => x.c === cid).length; return [n && plural(n, "carpeta", "carpetas"), d && plural(d, "documento", "documentos")].filter(Boolean).join(", ") || "Vacía"; };
const pendientes = () => (W.propuesta && doc("cot") ? CAMBIOS.filter((c) => !W.cambios[c.id]) : []), avisa = (id) => (W.propuesta && docsDe(id).some((d) => d.id === "cot") ? pendientes().length : 0);
const relacionados = (id) => W.hilos.flatMap(([a, b, q]) => (a === id ? [{ d: doc(b), q: "de aquí sale" }] : b === id ? [{ d: doc(a), q }] : [])).filter((x) => x.d).filter((x, i, t) => t.findIndex((y) => y.d === x.d) === i);
const encuentra = (d) => { const q = S.busca.trim().toLowerCase(); return !q || (d.n + " " + lugar(d.c) + " " + (mont(d.m)?.n ?? "") + " " + TIPOS[d.t].n + " " + (d.html ?? "").replace(/<[^>]+>/g, " ") + Object.values(d.celdas ?? {}).join(" ") + (d.laminas ?? []).map((l) => l.t + l.s).join(" ")).toLowerCase().includes(q); };
/** Tres o más hechos con la misma plantilla y todavía sueltos: se ofrece juntarlos, nunca se hace solo. */
const parecidos = (cid) => { const g = {}; for (const d of W.docs) if (d.c === cid && !d.m && d.de) (g[d.de] ??= []).push(d.id); return Object.values(g).find((l) => l.length > 2); };

/* Historial */
const HIST = () => { const de = DOCS().filter((d) => !d.viejo).map((d) => ({ dia: d.dia, hora: d.hora, quien: d.quien, n: d.n, id: d.id, hizo: d.hizo }));
  const mas = [{ dia: "Ayer", hora: "17:05", quien: "tu", n: "Medidas", id: "medidas", hizo: "Guardaste esta carpeta en Familia Robles" }, { dia: "Ayer", hora: "11:20", quien: "tu", n: "Ideas para enero", id: "ide", hizo: "Lo escribiste" }, { dia: "Esta semana", hora: "martes", quien: "agente", n: "Recibos de diciembre", id: "m-rec", hizo: "Tu agente llenó 4 recibos y los aceptaste" }, { dia: "Esta semana", hora: "lunes", quien: "tu", n: "Feria de marzo", id: "feria", hizo: "Creaste la carpeta" }];
  return ["Hoy", "Ayer", "Esta semana", "Este mes"].flatMap((x) => [...de, ...mas].filter((h) => h.dia === x).sort((a, b) => (/:/.test(a.hora + b.hora) ? b.hora.padStart(5, "0").localeCompare(a.hora.padStart(5, "0")) : 0))); };
function apunta(id, hizo, quien = "tu") { const n = cosa(id)?.n ?? "", h = W.hist[0]; if (h && h.id === id && h.hizo === hizo && h.hora === "ahora") return; W.hist.unshift({ dia: "Hoy", hora: "ahora", quien, n, id, hizo, nuevo: true }); const d = doc(id); if (d) Object.assign(d, { hizo, quien, hora: "ahora", dia: "Hoy" }); }

/* Ordenar: cada movimiento se puede deshacer. */
const foto = () => ({ carpetas: structuredClone(W.carpetas), montones: structuredClone(W.montones), sitio: W.docs.map((d) => [d.id, d.c, d.m, d.pos && { ...d.pos }]) });
function regresa(f) { W.carpetas = f.carpetas; W.montones = f.montones; const orden = f.sitio.map((x) => x[0]); for (const [id, c, m, pos] of f.sitio) { const d = doc(id); if (d) Object.assign(d, { c, m, pos }); } for (const d of W.docs) if (d.c && !carp(d.c)) d.c = null; W.docs.sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id)); if (S.en && !carp(S.en)) S.en = null; if (S.repisa && !carp(S.repisa)) S.repisa = null; S.sels = S.sels.filter(que); S.monton = null; }
function ordena(id, hizo, aviso, f) { S.previa = f; apunta(id, hizo); di(aviso, true); }
/** Un montón de uno ya no es montón. */
const barre = () => { for (const m of [...W.montones]) { const l = del(m.id); if (l.length < 2) { for (const d of l) { d.m = undefined; d.pos ??= m.pos; } W.montones = W.montones.filter((x) => x !== m); S.sels = S.sels.filter((x) => x !== m.id); if (S.monton === m.id) S.monton = null; } } };
const cabe = (ids, cid) => ids.every((id) => que(id) !== "c" || !dentroDe(cid, id));
function pone(id, cid, pos) { const k = que(id), x = cosa(id), otra = padre(id) !== cid; if (k === "c") { x.en = cid; if (otra) x.abierta = false; } if (k === "m") for (const d of del(id)) d.c = cid; if (k === "d") { x.c = cid; x.m = undefined; } if (pos) x.pos = pos; else if (otra) x.pos = undefined; }
const cuales = (ids) => (ids.length === 1 ? cosa(ids[0]).n : plural(ids.length, "cosa", "cosas"));
function mete(ids, cid, pos) {
  if (!cabe(ids, cid)) return di("Una carpeta no cabe dentro de sí misma."); const f = foto(), otra = ids.some((id) => padre(id) !== cid || doc(id)?.m), n = cuales(ids);
  ids.forEach((id, i) => pone(id, cid, pos && { x: pos.x + i * 36, y: pos.y + i * 36 })); barre();
  if (otra) ordena(ids[0], ids.length === 1 ? (que(ids[0]) === "c" ? `Guardaste esta carpeta en ${nombreDe(cid)}` : `Lo pasaste a ${nombreDe(cid)}`) : `Pasaste ${plural(ids.length, "cosa", "cosas")} a ${nombreDe(cid)}`, `${n} ${ids.length === 1 ? "quedó" : "quedaron"} en ${nombreDe(cid)}.`, f);
}
function comun(docs) { const de = docs[0].de; if (de && docs.every((d) => d.de === de)) return { "p-con": "Contratos de obra", "p-cot": "Cotizaciones", "p-rec": "Recibos" }[de] ?? "Montón"; const p = docs.map((d) => d.n.split(" ")); let i = 0; while (p.every((x) => x[i] && x[i] === p[0][i])) i++; return i ? p[0].slice(0, i).join(" ") : "Montón nuevo"; }
function agrupa(ids, con) {
  const f = foto(), base = con ?? ids[0]; let m = que(base) === "m" ? mont(base) : mont(doc(base).m); const cid = padre(base), l = [...new Set([...(con ? [con] : []), ...ids].flatMap(docsDe))];
  if (!m) { m = { id: "m" + Math.random().toString(36).slice(2, 8), n: unico(comun(l), W.montones), pos: cosa(base).pos }; W.montones.push(m); }
  for (const d of l) Object.assign(d, { m: m.id, c: cid, pos: undefined }); const primero = W.docs.indexOf(del(m.id)[0]); W.docs = [...W.docs.slice(0, primero).filter((d) => d.m !== m.id), ...del(m.id), ...W.docs.slice(primero).filter((d) => d.m !== m.id)];
  barre(); S.sels = [m.id]; S.varios = false; ordena(m.id, `Agrupaste ${plural(l.length, "documento", "documentos")}`, `${m.n}: ${plural(del(m.id).length, "documento", "documentos")} en un montón.`, f); return m;
}

/* Hacer muchos con una plantilla */
const personas = () => { const d = cli(), out = []; if (!d) return out; for (let r = 2; r <= ultimo(d); r++) if (valor(d, "A" + r) !== "") out.push({ r, cliente: valor(d, "A" + r), domicilio: valor(d, "B" + r), obra: valor(d, "C" + r), total: d.celdas["D" + r] ? pesos(valor(d, "D" + r)) : "", entrega: valor(d, "E" + r), ...W.mano[r] }); return out; };
const filaVista = () => (S.vista && personas().some((p) => p.r === S.vista) ? S.vista : [...W.filas].sort((a, b) => a - b)[0] ?? personas()[0]?.r), persona = () => personas().find((p) => p.r === filaVista()), escogidas = () => personas().filter((p) => W.filas.has(p.r));
const unico = (n, en = W.docs) => { let x = n, i = 2; while (en.some((d) => d.n === x)) x = `${n} ${i++}`; return x; };
function agrega(d, hilos = [], quien = "tu", hizo = "Lo creaste") { const x = { id: "n" + Math.random().toString(36).slice(2, 8), ...d, n: unico(d.n) }; if (x.c && !carp(x.c)) x.c = null; W.docs.unshift(x); W.nuevos.push(x.id); for (const [a, q] of hilos) W.hilos.push([a, x.id, q]); apunta(x.id, hizo, quien); return x; }
/** Dónde queda cada contrato: todos en una carpeta, o cada uno en la de su cliente. */
function destino(p) { if (W.destino !== "cliente") return carp(W.destino) ? W.destino : null; const c = W.carpetas.find((x) => x.n === p.cliente); if (c) return c.id; const x = { id: "c" + Math.random().toString(36).slice(2, 8), n: p.cliente, en: carp("Clientes") ? "Clientes" : null, tono: "blue" }; W.carpetas.push(x); W.nuevos.push(x.id); return x.id; }
const contrato = (p, solo) => { W.hechas.add(p.r); return agrega({ n: `Contrato ${p.cliente}`, t: "word", de: "p-con", c: destino(p), datos: { cliente: p.cliente, obra: p.obra, total: p.total, entrega: p.entrega }, html: doc("p-con").html.replace(/\{\{(\w+)\}\}/g, (_, k) => esc(p[k] || "________")) }, [["p-con", "hecho con"], ["cli", "datos de"]], solo ? "sola" : "tu", solo ? "Se hizo solo, por un renglón nuevo" : "Lo hiciste con una plantilla"); };

let aviso;
function di(t, deshacer) { S.toast = { t, deshacer }; clearTimeout(aviso); aviso = setTimeout(() => { S.toast = null; $(".toast")?.remove(); }, deshacer ? 7000 : 4200); }
const contexto = () => (S.abierta ? S.repisa : S.en), limpiaDoc = () => Object.assign(S, { menu: null, pide: null, monton: null, mira: null, mueve: null, nombra: null, lamina: 0, celda: "A1", varios: false, histEncima: false });
const DO = {
  sel(id) { S.menu = S.pide = null; if (S.junta || S.varios) S.sels = S.sels.includes(id) ? S.sels.filter((x) => x !== id) : [...S.sels, id]; else S.sels = S.sels.length === 1 && S.sels[0] === id ? [] : [id]; },
  marca(id) { S.menu = null; S.sels = S.sels.includes(id) ? S.sels.filter((x) => x !== id) : [...S.sels, id]; },
  suelta() { S.sels = []; S.menu = null; }, varios() { S.varios = !S.varios; if (!S.varios) S.sels = []; },
  /** Abrir vale para todo: un documento se edita, una carpeta se recorre, un montón se extiende. */
  abrir(id) { const k = que(id); if (k === "c") return S.abierta ? DO.repisa(id) : DO.entrar(id); if (k === "m") return DO.monton(id); const de = S.abierta; limpiaDoc(); if (!de || doc(id).c !== S.repisa) S.repisa = doc(id).c; S.abierta = id; S.plantilla = false; S.sels = [id]; S.busca = ""; if (S.segunda === id) S.segunda = null; W.nuevos = W.nuevos.filter((x) => x !== id); if (id === "cot" && W.propuesta) S.revela = pendientes()[0].id; if (S.alcance === "doc" && !S.hist) S.alcance = "todo"; },
  entrar(id) { const de = S.abierta; limpiaDoc(); S.abierta = S.segunda = null; S.plantilla = false; S.busca = ""; S.en = id || null; S.cam = null; S.sels = de && padre(de) === S.en ? [doc(de).m ?? de] : []; if (S.alcance === "doc") S.alcance = "todo"; },
  cerrar() { DO.entrar(S.repisa); }, repisa(id) { S.repisa = id || null; S.rel = false; S.menu = null; }, rel(a) { S.rel = a === "si"; },
  extiende(id) { const c = carp(id); c.abierta = !c.abierta; S.menu = null; }, color(a) { const [id, t] = a.split(":"); carp(id).tono = t; },
  monton(id) { limpiaDoc(); S.monton = id; }, cierra() { S.monton = S.mira = S.mueve = null; },
  saca(id) { const m = doc(id).m; mete([id], doc(id).c); if (mont(m)) S.monton = m; }, separa(id) { const f = foto(), l = del(id), m = mont(id); for (const d of l) { d.m = undefined; d.pos = undefined; } W.montones = W.montones.filter((x) => x !== m); S.monton = null; S.sels = []; S.previa = f; apunta(l[0].id, `Separaste el montón ${m.n}`); di(`${m.n} ya no es un montón. Los ${l.length} documentos siguen en ${nombreDe(l[0].c)}.`, true); },
  agrupa(a) { const ids = a ? a.split(",") : S.sels; if (ids.some((x) => que(x) === "c")) return di("En un montón van documentos. Para carpetas, usa una carpeta nueva."); agrupa(ids); },
  carpeta(a) { const f = foto(), ids = a === "sels" ? [...S.sels] : [], en = ids.length ? padre(ids[0]) : contexto(); const c = { id: "c" + Math.random().toString(36).slice(2, 8), n: unico("Carpeta nueva", subs(en)), en, tono: carp(en)?.tono ?? "gray" }; S.busca = ""; S.menu = null; if (en === S.en && !S.abierta) c.pos = hueco(150, 122); W.carpetas.push(c); W.nuevos.push(c.id); for (const id of ids) pone(id, c.id); barre(); ordena(c.id, ids.length ? `Creaste la carpeta con ${plural(ids.length, "cosa", "cosas")}` : "Creaste la carpeta", ids.length ? `${plural(ids.length, "cosa", "cosas")} en una carpeta nueva. Ponle nombre.` : "Carpeta nueva. Ponle nombre.", f); S.sels = [c.id]; S.varios = false; DO.nombra(c.id); },
  nombra(id) { S.nombra = id; S.antesNombre = cosa(id).n; S.enfoca = true; S.menu = null; }, mover(a) { S.mueve = S.mueve === a ? null : a || S.sels.join(","); S.menu = null; },
  alli(cid) { const a = S.mueve; S.mueve = null; cid ||= null; if (a === "destino") return void (W.destino = cid); const ids = a.split(","); mete(ids, cid); S.sels = []; }, porCliente() { W.destino = "cliente"; S.mueve = null; },
  deshace() { if (!S.previa) return; regresa(S.previa); S.previa = null; S.toast = null; di("Quedó como estaba."); },
  acomoda() { const f = foto(); for (const x of [...subs(S.en), ...W.montones, ...W.docs]) if (padre(x.id) === S.en) x.pos = undefined; S.cam = null; S.previa = f; di("Mesa acomodada.", true); },
  mira(id) { S.mira = S.mira ? null : id; S.menu = null; }, pasa(n) { const l = fila(S.mira), i = l.indexOf(S.mira); S.mira = l[(i + +n + l.length) % l.length]; if (!S.monton && !S.abierta) S.sels = [S.mira]; },
  hist() { if (S.abierta === "cot" && W.propuesta && !S.plantilla) { S.histEncima = !S.histEncima; S.hist = S.histEncima; } else S.hist = !S.hist; S.cam = null; S.pide = null; }, alcance(a) { S.alcance = a; },
  estante() { S.estante = !conEstante(); }, lado(id) { S.segunda = id; S.plantilla = false; S.mira = null; }, quitalado() { S.segunda = null; }, cambia() { [S.abierta, S.segunda] = [S.segunda, S.abierta]; S.celda = "A1"; S.lamina = 0; },
  usar() { limpiaDoc(); S.abierta = "p-con"; S.segunda = null; S.repisa = doc("p-con").c; S.plantilla = true; S.busca = ""; }, para(r) { if (r) W.filas = new Set(r.split(",").map(Number)); S.vista = null; DO.usar(); },
  decide(a) { const [id, e] = a.split(":"); if (id === "todos") for (const c of pendientes()) W.cambios[c.id] = "si"; else W.cambios[id] = e;
    if (!pendientes().length) { doc("cot").html = cotizacion(); W.propuesta = false; const n = Object.values(W.cambios).filter((x) => x === "si").length; apunta("cot", n ? `Aceptaste ${plural(n, "cambio", "cambios")} de tu agente` : "No aceptaste los cambios de tu agente"); di(n ? `${plural(n, "cambio guardado", "cambios guardados")}. Ya puedes seguir escribiendo.` : "Se quedó como estaba."); } },
  muestra(id) { revela(id); return false; }, fila(r) { r = +r; W.filas.has(r) ? W.filas.delete(r) : W.filas.add(r); if (W.filas.has(r)) S.vista = r; }, ver(r) { S.vista = +r; W.filas.add(+r); },
  auto() { W.auto = !W.auto; if (W.auto) W.hechas = new Set(personas().map((p) => p.r)); di(W.auto ? "Listo. Un renglón nuevo en Clientes 2026 hace su contrato." : "Apagado. Los contratos los haces tú."); },
  crear() { const l = escogidas().map((p) => contrato(p)), junto = W.destino !== "cliente", a = (c) => { const f = carp(c); if (f && (f.en || !f.abierta)) DO.entrar(c); }; DO.entrar(null); if (junto && l.length > 1) { const m = agrupa(l.map((d) => d.id)); S.previa = null; W.nuevos.push(m.id); a(W.destino); S.sels = [m.id]; di(`${plural(l.length, "contrato creado", "contratos creados")} en ${nombreDe(W.destino)}, en un montón.`); } else { if (junto) a(l[0].c); else if (carp("Clientes") && !carp("Clientes").abierta) a("Clientes"); di(junto ? `${l[0].n} quedó en ${nombreDe(l[0].c)}.` : `${plural(l.length, "contrato", "contratos")}, cada uno en la carpeta de su cliente.`); S.sels = []; } },
  nuevo(t, n) { S.menu = null; if (t === "carpeta-lista") { W = mundo(); limpia(); S.sit = "mesa"; di("Tu carpeta quedó igual. Aquí ves lo que ya tenía."); return pintaMeta(); }
    const c = contexto(), pos = !S.abierta && c === S.en ? hueco(130, 200) : undefined, d = agrega({ n: n ?? "Sin título", t, c, pos, ...(t === "word" ? { html: `<h1>${esc(n ?? "Sin título")}</h1><p>Escribe aquí.</p>` } : t === "excel" ? { celdas: {}, anchos: {} } : { laminas: [{ f: "portada", t: n ?? "Título", s: "Escribe aquí", d: [] }] }) }); DO.abrir(d.id); },
  titulo(t) { const q = S.busca.trim(), n = q[0].toUpperCase() + q.slice(1); if (t === "carpeta") { DO.carpeta(); W.carpetas.at(-1).n = n; S.nombra = null; di(`Carpeta ${n} creada.`, true); } else DO.nuevo(t, unico(n)); }, borra() { S.busca = ""; },
  pdf(id) { const d = doc(id), x = agrega({ n: d.n, t: "pdf", c: d.c, html: d.t === "word" ? texto(d, false) : `<h1>${esc(d.n)}</h1>${d.t === "excel" ? calc(d, { filas: ultimo(d), cols: 5 }).replace("data-calc", "") : d.laminas.map((l) => `<h2>${esc(l.t)}</h2><p>${esc(l.s)}</p>`).join("")}` }, [[id, "exportado de"]], "tu", `Lo exportaste desde ${TIPOS[d.t].n}`); S.menu = null; di(`${x.n}.pdf quedó en ${nombreDe(x.c)}.`); },
  menu(m) { S.menu = S.menu === m ? null : m; S.mueve = null; }, pide(id) { S.pide = S.pide === id ? null : id; S.menu = S.monton = S.mueve = null; S.pedido = ""; },
  async copia() { const t = encargo(); let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const r = document.createRange(), p = $(".pide pre"); if (p) { r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); ok = document.execCommand("copy"); } } di(ok ? "Copiado. Pégalo en tu agente." : "Aquí no se pudo copiar. El texto quedó seleccionado."); $(".toast")?.remove(); app.insertAdjacentHTML("beforeend", avisoHTML()); return false; },
  lamina(n) { S.lamina = +n; }, presentar() { S.presenta = true; }, salir() { S.presenta = false; }, sigue() { const d = doc(S.abierta); if (S.lamina < d.laminas.length - 1) S.lamina++; else S.presenta = false; },
};
const fila = (id) => { const d = doc(id); return d.m ? del(d.m).map((x) => x.id) : W.docs.filter((x) => x.c === d.c && !x.m).map((x) => x.id); };
const conEstante = () => S.estante ?? app.clientHeight > 640;
const encargo = () => { const l = docsDe(S.pide), varios = que(S.pide) !== "d"; return `${($("[data-pide]")?.value ?? S.pedido ?? "").trim() || (varios ? "Revisa estos documentos y dime qué mejorarías." : "Revisa este documento y dime qué mejorarías.")}\n\n${varios ? "Documentos" : "Documento"}:\n${l.map((d) => `- ${ruta(d.c).map((c) => c.n + "/").join("")}${d.n}${TIPOS[d.t].ext}`).join("\n")}\n\nTrabaja sobre una copia y propón los cambios. Yo los reviso antes de que se guarden.`; };
const avisoHTML = () => (S.toast ? `<div class="toast" role="status"><span>${esc(S.toast.t)}</span>${S.toast.deshacer && S.previa ? `<button data-do="deshace">Deshacer</button>` : ""}</div>` : "");

/* Dibujar sin perder el foco ni el lugar */
function draw() {
  falta = false; const guardado = $$("[data-keep]", app).map((e) => [e.dataset.keep, e.scrollTop, e.scrollLeft]), f = document.activeElement, clave = f && app.contains(f) && (f.dataset.foco ? `[data-foco="${f.dataset.foco}"]` : f.dataset.do ? `[data-do="${f.dataset.do}"][data-a="${f.dataset.a ?? ""}"]` : ""), pos = f?.selectionStart;
  document.documentElement.className = S.mode; app.classList.toggle("angosto", angosto()); app.classList.toggle("con-hist", S.hist);
  app.innerHTML = (S.abierta ? (S.plantilla ? VISTA.linea() : VISTA.trabajo()) : VISTA.mesa()) + VISTA.arriba() + VISTA.encima() + avisoHTML();
  ajusta(); for (const [k, t, l] of guardado) { const e = $(`[data-keep="${k}"]`, app); if (e) { e.scrollTop = t; e.scrollLeft = l; } }
  if (S.revela) { revela(S.revela); S.revela = null; } VISTA.luego(); marca(); const e = clave && $(clave, app); if (e) { e.focus({ preventScroll: true }); if (pos != null && e.setSelectionRange && e.type !== "checkbox") e.setSelectionRange(pos, pos); }
  if (S.enfoca) { S.enfoca = false; const n = $("[data-nombra]"); n?.focus({ preventScroll: true }); n?.select(); } S.ancho = app.clientWidth;
}
const VISTA = {};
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
  const d = hoja(); if ((d.celdas[ref] ?? "") === v) return; if (v === "") delete d.celdas[ref]; else d.celdas[ref] = v; apunta(d.id, `Cambiaste la celda ${ref}`);
  if (d.id === "cli" && W.auto) for (const p of personas()) if (!W.hechas.has(p.r) && p.cliente && p.domicilio && p.obra && p.total) { contrato(p, true); di(`Contrato ${p.cliente} se hizo solo. Está en ${nombreDe(W.docs[0].c)}.`); }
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
