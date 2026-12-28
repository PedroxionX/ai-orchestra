"use strict";
/* Escribir una tarjeta con formato. En la aplicación es el editor de Markdown que ya existe, con su barra completa; aquí, uno de mentira que guarda el mismo texto. */
const enLinea = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*]+)\*/g, "<i>$1</i>").replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
function aHtml(md) {
  const out = []; let lista = null; const cierra = () => { if (lista) { out.push(`</${lista}>`); lista = null; } };
  for (const l of md.split("\n")) {
    const m = l.match(/^(?:(#{1,3}) |([-*]) |(\d+)\. |(> ))(.*)$/), k = m && (m[2] ? "ul" : m[3] ? "ol" : null);
    if (k) { if (lista !== k) { cierra(); out.push(`<${k}>`); lista = k; } out.push(`<li>${enLinea(m[5]) || "<br>"}</li>`); continue; }
    cierra(); if (!l.trim()) continue; out.push(m?.[1] ? `<h${m[1].length + 1}>${enLinea(m[5])}</h${m[1].length + 1}>` : m?.[4] ? `<blockquote>${enLinea(m[5])}</blockquote>` : `<p>${enLinea(l)}</p>`);
  }
  cierra(); return out.join("");
}
function aMd(el) {
  const t = (n) => n.nodeType === 3 ? n.data.replace(/\u00a0/g, " ") : n.nodeName === "BR" ? "" : ((x) => (!x.trim() ? x : { B: `**${x}**`, STRONG: `**${x}**`, I: `*${x}*`, EM: `*${x}*`, CODE: `\`${x}\``, A: `[${x}](${n.getAttribute("href")})` }[n.nodeName] ?? x))([...n.childNodes].map(t).join(""));
  const b = (n) => { if (n.nodeType === 3) return n.data.trim() ? [n.data] : []; if (/^[UO]L$/.test(n.nodeName)) return [[...n.children].map((li, i) => `${n.nodeName === "UL" ? "-" : `${i + 1}.`} ${t(li)}`).join("\n")]; if ([...n.children].some((x) => /^(UL|OL|P|DIV|H\d|BLOCKQUOTE)$/.test(x.nodeName))) return [...n.childNodes].flatMap(b); const x = t(n); return x.trim() ? [({ H2: "# ", H3: "## ", H4: "### ", BLOCKQUOTE: "> " }[n.nodeName] ?? "") + x] : []; };
  const sueltos = [...el.childNodes].every((n) => n.nodeType === 3 || /^(B|I|EM|STRONG|CODE|A|BR|SPAN)$/.test(n.nodeName)); return sueltos ? t(el) : [...el.childNodes].flatMap(b).join("\n\n");
}
const FORMAS = [["p", "Texto"], ["h2", "Título"], ["h3", "Subtítulo"], ["h4", "Apartado"]];
const BOTONES = [["bold", "bold", "Negrita (Ctrl+B)"], ["italic", "italic", "Cursiva (Ctrl+I)"], ["code", "code", "Código o nombre de archivo"], null, ["insertUnorderedList", "list", "Lista"], ["insertOrderedList", "list-ordered", "Lista con números"], ["blockquote", "quote", "Cita"], null, ["undo", "undo-2", "Deshacer (Ctrl+Z)"], ["redo", "redo-2", "Rehacer"]];
const HU = "**Como** quien usa esto, **quiero** qué necesita, **para** qué le sirve.";
/** `campo` es desc, de una tarjeta, u objetivo, de una épica. */
function editor(campo, valor, vacio, plantilla = false) {
  return `<div class="editor"><div class="md-bar" role="toolbar" aria-label="Formato"><select data-forma aria-label="Estilo del párrafo" ${S.exacto ? "disabled" : ""}>${FORMAS.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select>${BOTONES.map((b) => (b ? `<button type="button" data-fmt="${b[0]}" title="${b[2]}" aria-label="${b[2]}" ${S.exacto ? "disabled" : ""}>${I(b[1])}</button>` : "<i></i>")).join("")}<button type="button" class="as-text" data-do="exacto" aria-pressed="${S.exacto}" title="Con los símbolos de Markdown, tal como se guarda">Texto exacto</button></div>${S.exacto ? `<textarea class="f-desc exact" rows="3" data-foco="ed-${campo}" data-md="${campo}" aria-label="Texto exacto">${esc(valor)}</textarea>` : `<div class="rico" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${vacio}" data-foco="ed-${campo}" data-rico="${campo}" data-vacio="${vacio}">${aHtml(valor)}</div>`}${plantilla && !valor ? `<button type="button" class="link plantilla" data-do="plantilla">Empezar con «Como… quiero… para…»</button>` : ""}</div>`;
}
const ponTexto = (campo, v) => { if (campo === "desc") act().desc = v; else ep(S.epi).objetivo = v; };
Object.assign(DO, { exacto() { S.exacto = !S.exacto; S.focus = `[data-foco="ed-${S.abre ? "desc" : "objetivo"}"]`; }, plantilla() { act().desc = HU; S.focus = '[data-foco="ed-desc"]'; } });
document.addEventListener("mousedown", (e) => { if (e.target.closest?.("[data-fmt]")) e.preventDefault(); });
document.addEventListener("click", (e) => {
  if (e.target.closest?.(".rico a")) e.preventDefault(); const b = e.target.closest?.("[data-fmt]"); if (!b) return; const r = $(".rico", b.closest(".editor")), f = b.dataset.fmt; if (!r) return; if (!r.contains(document.activeElement)) r.focus();
  if (f === "code") { const x = String(getSelection()) || "código"; document.execCommand("insertHTML", false, `<code>${esc(x)}</code>&nbsp;`); } else if (f === "blockquote") document.execCommand("formatBlock", false, getSelection().anchorNode?.parentElement?.closest("blockquote") ? "p" : "blockquote"); else document.execCommand(f); ponTexto(r.dataset.rico, aMd(r)); marcaFormato();
});
document.addEventListener("change", (e) => { if ("forma" in e.target.dataset) { const r = $(".rico", e.target.closest(".editor")); r.focus(); if (S.rango) { getSelection().removeAllRanges(); getSelection().addRange(S.rango); } document.execCommand("formatBlock", false, e.target.value); ponTexto(r.dataset.rico, aMd(r)); } });
document.addEventListener("input", (e) => { const d = e.target.dataset ?? {}; if (d.rico) { ponTexto(d.rico, aMd(e.target)); $(".plantilla", e.target.parentElement)?.remove(); } if (d.md) { ponTexto(d.md, e.target.value); crece(e.target); } });
document.addEventListener("focusin", (e) => { if (e.target.matches?.(".rico")) document.execCommand("defaultParagraphSeparator", false, "p"); });
function marcaFormato() { const s = getSelection(), r = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement)?.closest(".rico"); if (!r) return; S.rango = s.getRangeAt(0).cloneRange(); const ed = r.closest(".editor"); for (const b of $$("[data-fmt]", ed)) { const f = b.dataset.fmt; if (/^(bold|italic|insert)/.test(f)) b.setAttribute("aria-pressed", document.queryCommandState(f)); } const p = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest("h2, h3, h4"); $("[data-forma]", ed).value = p?.nodeName.toLowerCase() ?? "p"; }
document.addEventListener("selectionchange", marcaFormato);

/* ===== Criterios y tareas: se corrigen en su renglón ===== */
const renglon = (k, i, cual = "start") => { S.focus = `[data-foco="it-${k}-${i}"]`; S.cursor = cual; };
document.addEventListener("input", (e) => { const d = e.target.dataset ?? {}; if (!d.item) return; const [k, i] = d.item.split("-"); act()[k][i].t = e.target.value; crece(e.target); });
document.addEventListener("paste", (e) => { const d = e.target.dataset ?? {}, k = d.item?.split("-")[0] ?? e.target.closest?.("form")?.dataset.suma, l = e.clipboardData.getData("text").split(/\r?\n/).map((x) => x.replace(/^\s*(?:[-*]|\d+\.)\s*(\[.\]\s*)?/, "").trim()).filter(Boolean); if (!["criterios", "tareas"].includes(k) || l.length < 2) return; e.preventDefault(); guarda(); const i = d.item ? +d.item.split("-")[1] + 1 : act()[k].length; act()[k].splice(i, 0, ...l.map((t) => ({ t, ok: false }))); renglon(k, i + l.length - 1, "end"); draw(); });
document.addEventListener("keydown", (e) => {
  const d = e.target.dataset ?? {}; if (!d.item || e.isComposing) return; const [k, x] = d.item.split("-"), i = +x, l = act()[k], c = e.target.selectionStart;
  if (e.key === "Enter") { e.preventDefault(); const v = e.target.value; l[i].t = v.slice(0, c).trimEnd(); l.splice(i + 1, 0, { t: v.slice(c).trimStart(), ok: false }); renglon(k, i + 1); }
  else if (e.key === "Backspace" && !e.target.value) { e.preventDefault(); l.splice(i, 1); if (l.length) renglon(k, Math.max(0, i - 1), "end"); else S.focus = `[data-foco="suma-${k}"]`; }
  else if (e.altKey && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); const j = i + (e.key === "ArrowUp" ? -1 : 1); if (!l[j]) return; l.splice(j, 0, l.splice(i, 1)[0]); renglon(k, j, "end"); } else return; draw();
});
let mango = null;
document.addEventListener("pointerdown", (e) => { const m = e.target.closest?.("[data-mango]"); if (!m || e.button) return; e.preventDefault(); const [k, i] = m.dataset.mango.split("-"); mango = { k, i: +i, li: m.closest("li") }; mango.li.classList.add("tomada"); document.body.classList.add("moviendo"); });
document.addEventListener("pointermove", (e) => { if (!mango) return; const ul = mango.li.parentElement, o = $$("li", ul).filter((x) => x !== mango.li), s = o.find((x) => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }); s ? s.before(mango.li) : ul.append(mango.li); });
document.addEventListener("pointerup", () => { if (!mango) return; const { k, i, li } = mango, j = [...li.parentElement.children].indexOf(li); mango = null; document.body.classList.remove("moviendo"); if (i !== j) { guarda(); const l = act()[k]; l.splice(j, 0, l.splice(i, 1)[0]); } draw(); });
