"use strict";
/* Lo que comparten las dos vistas: ayudas, estado y las barras que ya existen. */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n, c = "") => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const tick = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const S = { view: "entrega", scene: "problemas", n: 14, dark: false, marks: {}, notes: {}, extra: "", copied: false, used: false, confirmed: {}, drawer: "", pick: false, raw: false, q: "", toast: "" };

/** De dónde sale cada renglón: la pieza del prompt, con su ícono, nombre y color de siempre. */
const FROM = { limites: ["limites", "shield", "restricciones"], "terminado-cuando": ["terminado-cuando", "circle-check-big", "terminado-cuando"], pruebas: ["Pruebas del proyecto", "flask-conical", ""], nota: ["Nota del agente", "notebook-pen", ""] };
const origin = (f) => { const [name, icon, purpose] = FROM[f]; return `<span class="purpose" ${purpose ? `data-purpose="${purpose}"` : ""}>${I(icon)}${name}</span>`; };

/** Lleno: lo comprobó la aplicación. Hueco: lo dice el agente. Punteado: no se sabe. */
const sign = (ok, kind) => { const sure = kind === "fact" ? "" : "old", who = kind === "fact" ? "comprobado" : "lo dice el agente"; return ok === null || kind === "silent" ? '<span class="mark none" role="img" aria-label="No se sabe"></span>' : `<span class="mark ${ok ? "p" : "f"} ${sure}" role="img" aria-label="${ok ? "Bien" : "Mal"}, ${who}">${I(ok ? "check" : "x")}</span>`; };

/** En qué va cada fila. Se calcula con lo que se sabe, no se guarda aparte. */
function stateOf(n) {
  const e = ENTREGAS[n]; if (!e) return null;
  if (S.confirmed[n]) return ["ok", "Confirmada"];
  if (!e.answered) return ["warning", "Sin contestar"];
  const bad = e.items.filter((i) => i.group === "bad").length;
  return bad ? ["error", `${bad} por corregir`] : ["brand", "Por confirmar"];
}

const SECTIONS = [["Proyecto", "boxes"], ["Cuaderno", "book-open"], ["Arquitectura", "workflow"], ["Pruebas", "flask-conical"], ["Entregas", "package"]];
const same = (what) => `data-do="same" data-a="${what} queda igual que hoy."`;
const waiting = () => Object.keys(ENTREGAS).filter((n) => !S.confirmed[n]).length;
const topbar = () => { const now = S.view === "entrega" ? "Entregas" : "Cuaderno", go = { Entregas: "entrega", Cuaderno: "bitacora" }; return `<header class="topbar"><div><button class="glass bar project" ${same("El menú del proyecto")}>${I("folder-open")}<b>central-reservas-mirador</b>${I("chevron-down")}</button></div>
<nav class="glass bar" aria-label="Secciones">${SECTIONS.map(([s, icon]) => `<button class="nav" aria-label="${s}" ${go[s] ? `data-do="view" data-a="${go[s]}"` : same(s)} ${s === now ? 'aria-current="page"' : ""}>${I(icon)}<span>${s}</span>${s === "Entregas" && s !== now && waiting() ? `<em class="count">${waiting()}</em>` : ""}</button>`).join("")}</nav>
<div class="glass bar"><button class="nav tight" ${same("Buscar")} aria-label="Buscar">${I("search")}<kbd>Ctrl K</kbd></button><button class="nav tight" ${same("Problemas")} aria-label="Problemas">${I("check")}<span class="count">0</span></button><button class="nav tight" ${same("Propuestas")} aria-label="Propuestas">${I("inbox")}</button></div></header>`; };
const dock = () => `<div class="dock"><nav class="glass bar" aria-label="Vista">${[["Lienzo", "network"], ["Documento", "file-text"]].map(([n, i]) => `<button class="nav" ${same(n)}>${I(i)}${n}</button>`).join("")}<button class="nav" aria-current="page" data-do="view" data-a="bitacora">${I("notebook-pen")}Bitácora</button></nav></div>`;
