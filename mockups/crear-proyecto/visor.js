"use strict";
/* Los archivos que se van a escribir: el árbol, y cada uno con formato o tal cual. */
const enLinea = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[((?:[^\]\\]|\\.)+)\]\(([^)\s]+)\)/g, (_, t, u) => (S.rutas.has(u) ? `<button class="link" data-do="archivo" data-a="${u}">${t}</button>` : `<span class="link">${t}</span>`));
/** Markdown con formato. Cada bloque que cambió desde la última vez se nota un momento; el renglón de la parte abierta queda marcado. */
function formato(t, viejas, enlaza = {}) {
  const l = t.replace(/\n$/, "").split("\n"), out = [], parte = Object.fromEntries(Object.entries(enlaza).map(([id, x]) => [x, id])), marcada = enlaza[S.abierta];
  const c = (x, extra = "") => { const k = [extra, viejas && x.trim() && !viejas.has(x) && "fresh", x === marcada && "marcada"].filter(Boolean).join(" "); return k ? ` class="${k}"` : ""; }, ir = (x) => (parte[x] ? ` data-do="alaparte" data-a="${parte[x]}"` : "");
  const celdas = (x) => x.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((y) => enLinea(y.trim().replace(/\\\|/g, "|")));
  for (let i = 0; i < l.length; i++) {
    const x = l[i]; if (!x.trim()) continue; let m;
    if (x === "+++") { const j = l.indexOf("+++", i + 1); out.push(`<dl class="datos-md">${l.slice(i + 1, j).filter((y) => /^\w+ = /.test(y)).slice(0, 6).map((y) => { const [k, ...v] = y.split(" = "); return `<dt>${esc(k)}</dt><dd>${esc(v.join(" = ").replace(/^"|"$/g, ""))}</dd>`; }).join("")}</dl>`); i = j; continue; }
    if ((m = x.match(/^(`{3,})(.*)$/))) { let j = i + 1; while (j < l.length && l[j] !== m[1]) j++; const dentro = l.slice(i + 1, j).join("\n"), [que, tag, ...tit] = m[2].split(" ");
      out.push(que === "pieza-propia" ? `<section class="pieza-md" data-purpose="${esc(tag)}"><b class="purpose">${esc(tit.join(" "))}</b>${formato(dentro, viejas)}</section>` : que === "pieza" ? `<section class="pieza-md"><b class="purpose">${I("puzzle")}${esc(tag)}</b><p>La pieza completa se agrega al copiar.</p></section>` : `<pre class="exact">${esc(dentro)}</pre>`); i = j; continue; }
    if ((m = x.match(/^(#{1,4}) (.*)$/))) { out.push(`<h${m[1].length + 1}${c(x)}>${enLinea(m[2])}</h${m[1].length + 1}>`); continue; }
    if (x.startsWith("|")) { let j = i; while (l[j + 1]?.startsWith("|")) j++; const filas = l.slice(i + 2, j + 1); out.push(`<table><thead><tr>${celdas(x).map((y) => `<th>${y}</th>`).join("")}</tr></thead><tbody>${filas.map((f) => `<tr${c(f, parte[f] ? "va" : "")}${ir(f)}>${celdas(f).map((y) => `<td>${y}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="9"><small>Sin renglones todavía.</small></td></tr>`}</tbody></table>`); i = j; continue; }
    if (/^(- |\d+\. )/.test(x)) { const num = /^\d/.test(x); let j = i; while (/^(- |\d+\. )/.test(l[j + 1] ?? "")) j++; out.push(`<${num ? "ol" : "ul"} class="lista-md">${l.slice(i, j + 1).map((y) => `<li${c(y, parte[y] ? "va" : "")}${ir(y)}>${enLinea(y.replace(/^(- (\[ \] )?|\d+\. )/, ""))}</li>`).join("")}</${num ? "ol" : "ul"}>`); i = j; continue; }
    out.push(`<p${c(x)}>${enLinea(x)}</p>`);
  }
  return out.join("");
}
const exacto = (t, viejas) => t.replace(/\n$/, "").split("\n").map((l) => `<p class="${/^#{1,6} |^<\/?[a-z-]+[ >]/.test(l) ? "fuerte" : ""} ${viejas && l && !viejas.has(l) ? "fresh" : ""}">${esc(l)}</p>`).join("");
/** `S.vistos` recuerda cómo estaba cada archivo en el dibujo anterior, para señalar lo que cambió. */
function visor(d, { titulo = "Lo que se va a escribir" } = {}) {
  const as = archivos(d); S.rutas = new Set(as.map((x) => x.ruta)); const a = as.find((x) => x.ruta === S.archivo) ?? as[1], antes = S.vistos, cambio = (x) => antes && antes[x.ruta] !== x.texto;
  const boton = (x, n) => `<button class="hoja-arbol" style="--n:${n}" data-do="archivo" data-a="${esc(x.ruta)}" aria-current="${x === a}" title="${esc(x.trata)}">${I(x.ruta.endsWith("empezar.md") ? "bot" : "file-text")}<span class="grow">${esc(x.ruta.split("/").at(-1))}</span>${cambio(x) ? '<i class="movio" title="Acaba de cambiar"></i>' : ""}</button>`, carp = (n, t) => `<span class="rama" style="--n:${n}">${I("folder")}${esc(t)}</span>`;
  const en = (r) => as.filter((x) => x.ruta.startsWith(r) && !x.ruta.slice(r.length).includes("/")), piezas = en(".ai-orchestra/cuaderno/piezas/");
  const html = `<section class="sheet visor" aria-label="${titulo}"><header class="fila"><span class="grow"><b>${titulo}</b><small>${plural(as.length, "archivo", "archivos")}${angosto() ? "" : ` en ${carpeta(d) ? `<code>${esc(carpeta(d))}</code>` : "la carpeta que digas"}`}</small></span><span class="seg" role="group" aria-label="Cómo se ve"><button data-do="exacto" data-a="" aria-pressed="${!S.exacto}">Con formato</button><button data-do="exacto" data-a="1" aria-pressed="${!!S.exacto}">Texto exacto</button></span></header>
<nav class="arbol scroll" data-keep="arbol" aria-label="Archivos">${carp(0, carpeta(d).split("/").at(-1) || "proyecto")}${en("").map((x) => boton(x, 1)).join("")}${carp(1, ".ai-orchestra")}${en(".ai-orchestra/").map((x) => boton(x, 2)).join("")}${carp(2, "cuaderno")}${en(".ai-orchestra/cuaderno/").map((x) => boton(x, 3)).join("")}${carp(3, "prompts")}${en(".ai-orchestra/cuaderno/prompts/").map((x) => boton(x, 4)).join("")}${piezas.length ? carp(3, "piezas") + piezas.map((x) => boton(x, 4)).join("") : ""}</nav>
<label class="cual"><select class="field" data-elige="archivo" aria-label="Archivo">${as.map((x) => `<option value="${esc(x.ruta)}" ${x === a ? "selected" : ""}>${esc(x.ruta)}</option>`).join("")}</select></label>
<article class="scroll ${S.exacto ? "exact" : "leido"}" data-keep="v-${esc(a.ruta)}" tabindex="0" aria-label="${esc(a.ruta)}">${(() => { const viejas = antes?.[a.ruta] === undefined ? null : new Set(antes[a.ruta].split("\n")); return S.exacto ? exacto(a.texto, viejas) : /\.toml$/.test(a.ruta) ? `<pre class="exact">${esc(a.texto)}</pre>` : formato(a.texto, viejas, a.enlaza); })()}</article></section>`;
  S.vistos = Object.fromEntries(as.map((x) => [x.ruta, x.texto])); return html;
}
