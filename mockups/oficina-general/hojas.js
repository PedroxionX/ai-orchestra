"use strict";
/* Los documentos: cómo se dibujan, en chico y para escribir. En la aplicación esto lo hace LibreOffice. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n) => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const TIPOS = { word: { n: "Word", ext: ".docx", i: "file-text", w: 816, h: 1056 }, excel: { n: "Excel", ext: ".xlsx", i: "table", w: 760, h: 500 }, power: { n: "PowerPoint", ext: ".pptx", i: "presentation", w: 960, h: 540 }, pdf: { n: "PDF", ext: ".pdf", i: "file-check", w: 816, h: 1056 } };
const pesos = (n) => "$" + Number(n).toLocaleString("es-MX", { maximumFractionDigits: 0 });

/* Hoja de cálculo: suma, resta, multiplica, divide y SUM. */
const col = (r) => r.match(/^[A-Z]+/)[0], ren = (r) => +r.match(/\d+$/)[0];
function rango(a, b) { const out = []; for (let c = col(a).charCodeAt(0); c <= col(b).charCodeAt(0); c++) for (let r = ren(a); r <= ren(b); r++) out.push(String.fromCharCode(c) + r); return out; }
function valor(d, ref, visto = []) {
  const crudo = d.celdas[ref] ?? ""; if (!crudo.startsWith("=")) return crudo !== "" && !isNaN(crudo.replace(/[$,]/g, "")) ? +crudo.replace(/[$,]/g, "") : crudo;
  if (visto.includes(ref)) return "#CICLO"; const n = (r) => { const v = valor(d, r, [...visto, ref]); return typeof v === "number" ? v : 0; };
  const t = crudo.slice(1).toUpperCase().replace(/SUMA?\(([A-Z]\d+):([A-Z]\d+)\)/g, (_, a, b) => `(${rango(a, b).reduce((s, r) => s + n(r), 0)})`).replace(/[A-Z]\d+/g, (r) => `(${n(r)})`).replace(/\s/g, "");
  let i = 0; const uno = () => { if (t[i] === "-") { i++; return -uno(); } if (t[i] === "(") { i++; const v = suma(); if (t[i++] !== ")") throw 0; return v; } const m = t.slice(i).match(/^\d+(\.\d+)?/); if (!m) throw 0; i += m[0].length; return +m[0]; };
  const por = () => { let v = uno(); while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * uno() : v / uno(); return v; }, suma = () => { let v = por(); while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + por() : v - por(); return v; };
  try { const v = suma(); return i < t.length ? "#ERROR" : v; } catch { return "#ERROR"; }
}
const muestra = (d, ref) => { const v = valor(d, ref); return typeof v !== "number" ? v : (d.dinero ?? "").includes(col(ref)) ? pesos(v).replace("$-", "-$") : v.toLocaleString("es-MX"); };
const ultimo = (d) => Math.max(1, ...Object.keys(d.celdas).filter((k) => d.celdas[k] !== "").map(ren));
function calc(d, { filas = 18, cols = 7, escoge } = {}) {
  const cs = "ABCDEFGHIJ".slice(0, cols).split("");
  return `<table class="calc" ${escoge ? "" : 'data-calc'}><thead><tr><th></th>${cs.map((c) => `<th style="width:${d.anchos?.[c] ?? 96}px">${c}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: filas }, (_, i) => { const r = i + 1, lleva = escoge && r > 1 && valor(d, "A" + r) !== "";
    return `<tr class="${r === 1 ? "cabeza" : ""} ${d.celdas["A" + r] === "Total" ? "total" : ""} ${lleva && W.filas.has(r) ? "va" : ""} ${lleva && filaVista() === r ? "vista" : ""}" ${lleva ? `data-do="ver" data-a="${r}"` : ""}><th>${lleva ? `<input type="checkbox" data-do="fila" data-a="${r}" ${W.filas.has(r) ? "checked" : ""} aria-label="Incluir a ${esc(valor(d, "A" + r))}">` : r}</th>${cs.map((c) => { const ref = c + r, v = valor(d, ref); return `<td data-ref="${ref}" class="${typeof v === "number" ? "num" : ""} ${typeof v === "number" && v < 0 ? "menos" : ""} ${d.negritas?.includes(ref) ? "negrita" : ""}">${esc(muestra(d, ref))}</td>`; }).join("")}</tr>`; }).join("")}</tbody></table>`;
}

/* Documento de texto, con campos si es una plantilla y con cambios si el agente propuso algunos. */
function cotizacion() {
  const d = doc("cot"); if (!W.propuesta) return d.html ?? COT((id, a) => a);
  return COT((id, a, b) => { const e = W.cambios[id]; if (e) return e === "si" ? b : a; const bloque = b.startsWith("<p>"); return `<span class="cambio ${bloque ? "bloque" : ""}" data-cambio="${id}">${a ? `<del>${a}</del> ` : ""}<ins>${bloque ? b.replace(/<\/?p>/g, "") : b}</ins></span>`; });
}
const conCampos = (html, f, escribe) => html.replace(/\{\{(\w+)\}\}/g, (_, k) => { const v = f?.[k]; return f === false ? esc(CAMPOS[k]) : `<span data-k="${k}" class="campo ${f && !v ? "falta" : ""}" ${escribe ? `contenteditable="plaintext-only" data-campo="${k}" title="${CAMPOS[k]}"` : ""}>${esc(v || CAMPOS[k])}</span>`; });
const texto = (d, f) => (d.id === "cot" ? cotizacion() : conCampos(d.html ?? "", f));
const pagina = (html, extra = "") => `<article class="pagina" ${extra}>${html}</article>`;
const lamina = (l, extra = "") => `<div class="lamina ${l.f}" ${extra}><h2 ${extra ? 'data-lam="t" contenteditable="plaintext-only"' : ""}>${esc(l.t)}</h2>${l.f === "tres" ? `<div class="trio">${l.d.map((x, i) => `<figure>${DIBUJO[x]}<figcaption>${esc(l.p[i])}</figcaption></figure>`).join("")}</div>` : `<p ${extra ? 'data-lam="s" contenteditable="plaintext-only"' : ""}>${esc(l.s)}</p>${l.d?.length ? DIBUJO[l.d[0]] : ""}`}</div>`;

/** El documento de verdad, en chico. `w` es el ancho en pantalla. */
function mini(d, w, { f, alto } = {}) {
  const t = TIPOS[d.t], z = w / t.w, h = Math.round(alto ?? t.h * z);
  const dentro = d.t === "excel" ? calc(d, { filas: 13, cols: 4 }).replace("data-calc", "") : d.t === "power" ? lamina(d.laminas[0]) : pagina(texto(d, f));
  return `<span class="mini ${d.t}" style="width:${w}px;height:${h}px" aria-hidden="true"><span inert style="width:${t.w}px;transform:scale(${z.toFixed(4)})">${dentro}</span></span>`;
}
const insignia = (d) => `<span class="insignia ${d.t}">${I(TIPOS[d.t].i)}${TIPOS[d.t].n}</span>`;

/** El documento para trabajar en él. `plano` quita la tira de diapositivas. */
function cuerpo(d, { f, max = 1 } = {}) {
  if (d.t === "excel") return `<div class="cuerpo excel"><div class="formula"><b data-nombre>${S.celda}</b><input data-formula aria-label="Contenido de la celda" spellcheck="false" value="${esc(d.celdas[S.celda] ?? "")}"></div><div class="rejilla scroll" data-keep="x-${d.id}" tabindex="0" aria-label="${esc(d.n)}">${calc(d, { filas: Math.max(26, ultimo(d) + 8), cols: 8 })}</div></div>`;
  if (d.t === "power") { const n = Math.min(S.lamina, d.laminas.length - 1); return `<div class="cuerpo power"><div class="tira scroll" data-keep="t-${d.id}" role="group" aria-label="Diapositivas">${d.laminas.map((l, i) => `<button data-do="lamina" data-a="${i}" aria-current="${i === n}" aria-label="Diapositiva ${i + 1}: ${esc(l.t)}"><small>${i + 1}</small>${mini({ t: "power", laminas: [l] }, 128)}</button>`).join("")}</div><div class="foro"><div class="ajusta" data-w="960" data-h="540" data-max="${max}">${lamina(d.laminas[n], `data-doc="${d.id}" data-n="${n}"`)}</div></div></div>`; }
  const revisa = d.id === "cot" && W.propuesta, lee = d.t === "pdf" || revisa;
  return `<div class="cuerpo word scroll" data-keep="w-${d.id}"><div class="ajusta" data-w="816" data-max="${max}">${pagina(f ? conCampos(d.html, f, true) : texto(d), f || lee ? (d.t === "pdf" ? 'tabindex="0" aria-label="PDF, solo lectura"' : "") : `contenteditable="true" spellcheck="false" data-doc="${d.id}" aria-label="${esc(d.n)}"`)}</div></div>`;
}
/** Solo las herramientas que sirven para ese documento. */
function herramientas(d) {
  const b = (que, a, icono, nombre, letra) => `<button class="icon-btn ${letra ? "letra" : ""}" data-util="${que}" data-a="${a}" title="${nombre}" aria-label="${nombre}">${letra ?? I(icono)}</button>`, raya = '<i class="raya"></i>';
  if (d.t === "word") return d.id === "cot" && W.propuesta ? "" : b("bloque", "h1", "", "Título", "Título") + b("bloque", "h2", "", "Subtítulo", "Subtítulo") + b("bloque", "p", "", "Texto normal", "Texto") + raya + b("cmd", "bold", "bold", "Negrita") + b("cmd", "italic", "italic", "Cursiva") + b("cmd", "underline", "underline", "Subrayado") + raya + b("cmd", "insertUnorderedList", "list", "Lista") + b("cmd", "justifyLeft", "align-left", "A la izquierda") + b("cmd", "justifyCenter", "align-center", "Al centro") + raya + b("cmd", "undo", "undo-2", "Deshacer") + b("cmd", "redo", "redo-2", "Rehacer");
  if (d.t === "excel") return b("suma", "", "sigma", "Sumar lo de arriba") + b("pesos", "", "dollar-sign", "Ver la columna en pesos") + b("negrita", "", "bold", "Negrita");
  if (d.t === "power") return b("nueva", "", "plus", "Agregar diapositiva") + b("doble", "", "copy", "Duplicar diapositiva") + b("quita", "", "trash-2", "Quitar diapositiva") + raya + `<button class="btn small plain" data-do="presentar">${I("play")}Presentar</button>`;
  return `<small class="solo">El PDF se lee, no se edita.</small>`;
}
