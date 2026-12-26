"use strict";
/* La columna de proyectos, el dibujo y las situaciones. */
let avisoTimer;
const say = (t) => { S.toast = t; clearTimeout(avisoTimer); avisoTimer = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, 4200); };
const angosta = () => S.appWidth < 1180;
/** Lo de Git también se ve en la columna, para saberlo sin entrar al proyecto. */
function signoGit(id) { const g = G(id); if (!conectado(g) || g.ocupado) return ""; const [tono, icon, frase] = estado(g); return ["error", "warning"].includes(tono) || g.entran.length ? `<span class="sign ${tono}">${I(icon)}${frase}</span>` : ""; }
function columna() {
  const rail = angosta(), ini = (n) => { const w = n.split("-").filter((x) => !["de", "la"].includes(x)); return (w[0][0] + (w.length > 1 ? w.at(-1)[0] : w[0][1])).toUpperCase(); };
  return `<div id="nav" class="column ${rail ? "rail" : "wide"}"><div class="inner"><div role="tablist" aria-orientation="vertical" aria-label="Proyectos abiertos">${S.open.map((id) => { const git = signoGit(id), dice = signWords(id) + git; return `<div class="entry ${S.now === id ? "on" : ""}" role="presentation" data-tab="${id}"><button role="tab" aria-selected="${S.now === id}" data-do="go" data-a="${id}" aria-label="${esc(P(id).name)}">${rail ? `<span class="letters">${ini(P(id).name)}</span>${git ? `<span class="warn ${git.match(/sign (\w+)/)[1]}">${git.match(/<svg.*?<\/svg>/)[0]}</span>` : ""}` : `<b>${esc(P(id).name)}</b><small>${dice || "Sin pendientes"}</small>`}</button></div>`; }).join("")}</div><button class="add" data-do="same" aria-label="Abrir otro proyecto">${I("plus")}${rail ? "" : "Abrir otro"}</button><span class="grow"></span><div class="foot">${rail ? "" : `<button class="add" data-do="same">${I("settings-2")}Ajustes</button>`}</div></div></div>`;
}
Object.assign(DO, {
  go(id) { S.now = id; S.menu = S.panel = S.ver = null; S.pagina = false; },
  section(s) { at(S.now).section = s; S.menu = null; S.panel = null; S.pagina = false; },
  view(v) { at(S.now).view = v; }, menu(m) { S.menu = S.menu === m ? null : m; },
  sel(p) { const v = at(S.now); v.sel = v.sel === p ? null : p; }, proposal(i) { at(S.now).prop = +i; },
  decide(how) { const v = at(S.now); v.waiting.splice(Math.min(v.prop, v.waiting.length - 1), 1); v.prop = 0; say(how === "si" ? "Aceptada" : "Descartada"); },
  /** Guardar un prompt es lo que lo deja sin subir. */
  save() {
    const v = at(S.now), g = G(), antes = v.saved, [nombre] = P(S.now).prompt; v.saved = v.draft; S.focus = "[data-draft]";
    if (!conectado(g)) return; g.salen = g.salen.filter((x) => x.nombre !== nombre);
    g.salen.unshift({ id: "tuyo", clase: "prompt", nombre, archivo: `prompts/${nombre.toLowerCase().split(" ")[0]}.md`, quien: "Tú", cuando: "ahora mismo", que: "Cambió", lineas: [["-", antes], ["+", v.saved]] }); g.cuenta = null; programa(g);
  },
  same() { S.menu = null; say("Igual que hoy. En este mockup no hace nada."); },
});

/* ===== Cada situación, lista para verse ===== */
function salta(prop, sit, variante) {
  vuelta++; const s = SITUACIONES[sit], v = s.variantes ? (s.variantes[variante] ? variante : Object.keys(s.variantes)[0]) : null;
  Object.assign(S, { prop, sit, variante: v, open: [...VARIOS], now: "taller", per: {}, menu: null, panel: null, pagina: false, ver: null, cual: 0, junta: false, toast: "" });
  const dos = () => [cosa("avisos"), cosa("ruedas")], tres = () => [cosa("horario"), cosa("tono"), cosa("indice")];
  S.git = {
    taller: nuevo({ aldia: {}, primera: { on: false, estrenada: false, viejas: ["main", "cobro-en-linea"] }, llego: v === "auto" ? { llegaron: tres(), hecho: "hace un momento" } : { traer: "boton", entran: tres() },
      subir: { salen: dos(), subir: v }, choque: { choques: [choque("avisos"), choque("indice")] }, falla: { falla: v, salen: dos(), hecho: "hace 25 min" }, sinrepo: { repo: v, on: false, estrenada: false, viejas: ["main"] }, apagada: { on: false } }[sit]),
    mirador: nuevo({ traer: "boton", entran: [cosa("indice")] }), faro: nuevo({ on: false }), espiga: nuevo({ repo: "no", on: false, estrenada: false }),
  };
  programa(G("taller")); if (["subir", "choque"].includes(sit)) at("taller").section = "notebook";
  if (sit === "primera") S.panel = "primera"; else if (["llego", "falla", "sinrepo", "choque"].includes(sit)) VIEW[prop].abre(G());
  draw();
}

/* ===== Dibujar ===== */
const app = $("#app"), scrolls = {};
function draw() {
  const had = document.activeElement?.closest("#app") ? document.activeElement : null, key = had?.dataset.do ? `[data-do="${had.dataset.do}"][data-a="${CSS.escape(had.dataset.a ?? "")}"], [data-do="${had.dataset.do}"]:not([data-a])` : null;
  for (const el of $$("[data-keep]", app)) scrolls[el.dataset.keep] = el.scrollTop;
  const abiertos = $$("details", app).map((d) => d.open);
  document.documentElement.className = S.mode; app.classList.toggle("w900", S.narrow900); $("#frame").classList.toggle("w900", S.narrow900);
  S.appWidth = app.clientWidth; S.stageWidth = S.appWidth - (angosta() ? 64 : 240); app.dataset.prop = S.prop;
  const id = S.now, V = VIEW[S.prop], nuevoPanel = S.panel !== S.panelAntes; S.panelAntes = S.panel;
  app.innerHTML = `${columna()}<main class="stage ${isNarrow() ? "narrow" : ""}" id="stage" aria-label="${esc(P(id).name)}"><div class="under">${topbar(id, angosta() ? projectButton(id) : "")}${S.pagina && G(id).choques.length ? V.pagina(id) : inside(id)}</div>${V.sobre(id)}${V.pie(id)}</main>${S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : ""}`;
  if (nuevoPanel) $(".gpanel", app)?.classList.add("entra"); else $$("details", app).forEach((d, i) => { d.open = !!abiertos[i]; });
  for (const el of $$("[data-keep]", app)) el.scrollTop = scrolls[el.dataset.keep] ?? 0;
  meta(); const to = [S.focus, key].filter(Boolean).map((s) => $(s, app)).find(Boolean); S.focus = null; to?.focus({ preventScroll: true });
}
setInterval(() => { for (const id of S.open) { const g = G(id); if (g.cuenta === null || g.ocupado) continue; if (g.cuenta > 1) { g.cuenta--; if (id === S.now) $$("[data-cuenta]", app).forEach((el) => { el.textContent = g.cuenta; }); } else { HACER.subir(id); draw(); } } }, 1000);

/* ===== Lo de afuera ===== */
function meta() {
  const b = (group, id, name, on) => `<button data-meta="${group}" data-a="${id}" aria-pressed="${on}">${name}</button>`, s = SITUACIONES[S.sit], mira = typeof s.mira === "string" ? s.mira : s.mira[S.variante ?? S.prop];
  $("#meta").innerHTML = `<div class="row"><span class="label">Mockup</span><div class="set">${Object.entries(PROPUESTAS).map(([id, [n]]) => b("prop", id, n, S.prop === id)).join("")}</div><p>${PROPUESTAS[S.prop][1]}</p><div class="set end">${b("width", "full", "Ancho completo", !S.narrow900)}${b("width", "900", "900", S.narrow900)}</div><div class="set">${b("mode", "light", "Claro", S.mode === "light")}${b("mode", "dark", "Oscuro", S.mode === "dark")}</div></div>
<div class="row"><span class="label">Situación</span><div class="set">${Object.entries(SITUACIONES).map(([id, x]) => b("sit", id, x.nombre, S.sit === id)).join("")}</div></div>
<div class="row"><span class="label"></span>${s.variantes ? `<div class="set variantes">${Object.entries(s.variantes).map(([id, n]) => b("var", id, n, S.variante === id)).join("")}</div>` : ""}<p>${mira}</p><div class="set"><button data-meta="rama" data-a="">Cambiar de rama por fuera (${esc(G().rama)})</button></div></div>`;
}
$("#meta").addEventListener("click", (e) => {
  const el = e.target.closest("[data-meta]"); if (!el) return; const { meta: group, a } = el.dataset;
  if (group === "prop") salta(a, S.sit, S.variante); if (group === "sit") salta(S.prop, a); if (group === "var") salta(S.prop, S.sit, a);
  if (group === "mode") { S.mode = a; draw(); } if (group === "width") { S.narrow900 = a === "900"; draw(); }
  if (group === "rama") { const g = G(); g.rama = g.rama === "main" ? "cobro-en-linea" : "main"; say(!g.on ? `Pasaste a ${g.rama} en la terminal. Apagada, la carpeta es la que traiga cada rama.` : g.viejas.includes(g.rama) ? `Pasaste a ${g.rama} en la terminal. Esa rama todavía lleva su copia.` : `Pasaste a ${g.rama} en la terminal. Tus prompts siguen igual.`); draw(); }
  $(`[data-meta="${group}"][data-a="${a}"]`)?.focus({ preventScroll: true });
});
document.addEventListener("click", (e) => {
  if (e.target.closest("#meta, summary")) return; const el = e.target.closest("[data-do]");
  if (el) { DO[el.dataset.do](el.dataset.a); return draw(); }
  if ((S.panel || S.menu) && !e.target.closest(".gpanel, .menu")) { S.panel = S.menu = null; draw(); }
});
document.addEventListener("input", (e) => {
  if ("junta" in e.target.dataset) G().choques[S.cual].junta = e.target.value;
  if ("draft" in e.target.dataset) { at(S.now).draft = e.target.value; $("[data-result]", app).innerHTML = resultOf(S.now); $("[data-status]", app).innerHTML = status(S.now); $("[data-save]", app).disabled = !isDirty(S.now); }
});
document.addEventListener("keydown", (e) => {
  if (e.target.closest?.("#meta")) return;
  if (e.key === "Escape" && (S.panel || S.menu || S.pagina)) { S.menu = null; if (S.junta) S.junta = false; else DO.gcerrar(); draw(); return; }
  const grupo = e.target.closest?.("fieldset, .dos"), paso = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (grupo && paso) { const all = $$('[role="radio"]', grupo); e.preventDefault(); all.at((all.indexOf(e.target) + paso) % all.length).focus(); }
});
new ResizeObserver(() => { if (app.clientWidth !== S.appWidth) draw(); }).observe(app);
// Con #a/llego/oscuro/boton abre directo en un mockup, una situación, un modo y una variante.
const [prop, sit, mode, vari] = location.hash.slice(1).split("/");
if (mode === "oscuro" || (!mode && matchMedia("(prefers-color-scheme: dark)").matches)) S.mode = "dark";
salta(PROPUESTAS[prop] ? prop : "a", SITUACIONES[sit] ? sit : "aldia", vari);
