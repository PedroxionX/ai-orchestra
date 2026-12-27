"use strict";
/* The situations, the drawing and what is outside of the application. */
const PROPS = { a: ["A. Plano", "La red dibujada. Un panel al lado, el tiempo abajo, y los cambios se hacen sobre el dibujo."], b: ["B. Carriles", "Un renglón por equipo. El tiempo corre a la derecha y todo se abre dentro de su renglón."] };
const SITUATIONS = {
  empezar: { name: "1. Empezar una red", variants: { inicio: "Desde el inicio", medias: "A medias" }, look: { inicio: "Toca «Red», ponle nombre y empieza. A la izquierda están los proyectos de software que ya tenías.", medias: { a: "Toca lo que tienes para ponerlo en el plano. «Listo» la guarda.", b: "Escribe o cambia un renglón: a la derecha se ve qué se entendió." } } },
  red: { name: "2. La red completa", variants: { permisos: "Con permisos", anotada: "Solo lo anotado" }, look: { permisos: { a: "Toca un equipo, cambia «Uso» por «Cables» o regresa en el tiempo abajo.", b: "Toca un equipo para abrirlo, o una fecha para ver qué cambió. Las líneas unen a quien da un servicio con quien lo usa." }, anotada: "Así empieza siempre: nada se ha comprobado y no se conecta a nada." } },
  equipo: { name: "3. Un equipo", look: "Qué hace hoy, qué hizo antes y qué proyectos dependen de él. Lo anotado y lo comprobado van aparte, cada uno con su fecha." },
  cambio: { name: "4. Anotar un cambio", variants: { empezar: "Por anotar", escrito: "Ya escrito" }, look: { empezar: "frambuesa sigue anotada como DNS, pero ya guarda repositorios. Toca «Anotar el cambio».", escrito: { a: "Arrastra otro servicio a un equipo, o cambia las respuestas: el plano se mueve contigo.", b: "Cambia cualquier parte subrayada: la columna nueva se mueve contigo." } } },
  permiso: { name: "5. Cuánto puede hacer", variants: { minimo: "Mínimo", subir: "Permitir", varios: "Con permisos" }, look: { minimo: { a: "Todo empieza en «Mostrar». Sube un equipo con su botón.", b: "Todo empieza en «Mostrar». Toca otro círculo del renglón para subirlo." }, subir: "Antes de permitir se lee qué cambia. Nada corre todavía.", varios: "Lo permitido se ve siempre abajo. Quita uno o quita todo." } },
  accion: { name: "6. Reiniciar un servicio", variants: { bien: "Sale bien", falla: "Falla", corta: "Se corta", agente: "De un agente" }, look: { bien: "Lee qué va a hacer y acéptalo. Nada corre antes.", falla: "Acéptalo: el servicio no vuelve y se ve lo que contestó el equipo.", corta: "Acéptalo: la conexión se pierde a la mitad y no se sabe qué pasó.", agente: "Un agente la propuso. Se revisa igual, y corre solo si la aceptas." } },
  silencio: { name: "7. Un equipo que no responde", variants: { no: "Sigue igual", vuelve: "Vuelve" }, look: { no: "Toca «Comprobar otra vez»: sigue sin responder.", vuelve: "Toca «Comprobar otra vez»: esta vez sí responde." } },
};
const okCheck = (id, at, n) => ({ ok: true, at, last: at, tries: 0, services: Object.fromEntries(doing(id, TODAY, n).filter((x) => SERVICES[x.s].port).map((x) => [x.s, true])) });
function jump(prop, sit, variant) {
  const s = SITUATIONS[sit], v = s.variants ? (s.variants[variant] ? variant : Object.keys(s.variants)[0]) : null, soft = Object.keys(PROJECTS), casa = sit === "cambio" ? HOME_BEFORE() : HOME();
  Object.assign(S, { prop, sit, variant: v, turn: (S.turn ?? 0) + 1, clock: 19 * 60 + 30, nets: { casa }, open: ["casa", ...soft], now: "casa", sel: null, at: null, layer: "uses", level: {}, allowed: {}, checks: {}, checking: new Set(), down: new Set(), broken: new Set(), draft: null, perm: null, permOpen: false, act: null, ending: "ok", log: [], change: null, menu: null, building: false, writing: false, adding: null, lines: "", start: { open: false, name: "casa-jacaranda" }, pan: null, toast: "" });
  const grant = () => { S.level = { frambuesa: 2, tecolote: 1, router: 1, albatros: 1 }; S.allowed = { frambuesa: ["git"] }; for (const [id, at] of [["frambuesa", "hoy, 19:28"], ["tecolote", "hoy, 19:28"], ["albatros", "ayer, 21:40"]]) S.checks[id] = okCheck(id, at, casa); };
  if (["equipo", "accion"].includes(sit) || (sit === "red" && v === "permisos") || (sit === "permiso" && v !== "minimo")) grant();
  if (sit === "empezar") { S.nets = {}; S.open = soft; S.now = "new"; if (v === "medias") { VIEW[prop].begin(); if (prop === "a") { for (const x of [{ id: "router", kind: "router", s: "dns" }, { id: "frambuesa", kind: "board", model: "Raspberry Pi 4", s: "git" }, { id: "albatros", kind: "vps" }]) addMachine(S.nets.nueva, x); } else S.lines = EXAMPLE_LINES; S.focus = null; } }
  if (sit === "equipo") S.sel = "frambuesa";
  if (sit === "cambio" && v === "escrito") { DO.draft("frambuesa"); Object.assign(S.draft, { stops: ["dns"], starts: [{ s: "git", users: ["colibri"] }], heirs: { dns: "router" }, when: "date", date: "2026-11-14", why: "Los repositorios estaban solo en colibri" }); }
  if (sit === "permiso") { if (prop === "a") S.permOpen = true; if (v === "subir") { S.level = { frambuesa: 1, tecolote: 1 }; S.allowed = {}; delete S.checks.albatros; DO.level("frambuesa", 2); if (prop === "b") S.sel = "frambuesa"; } }
  if (sit === "accion") { DO.act("frambuesa", "git"); S.ending = { falla: "fail", corta: "cut" }[v] ?? "ok"; if (v === "agente") S.act.by = "Claude Code"; }
  if (sit === "silencio") { grant(); S.checks.frambuesa = { ok: false, at: "hoy, 19:28", last: "ayer, 21:40", tries: 1 }; S.checks.router = okCheck("router", "hoy, 19:28", casa); if (v === "no") S.down.add("frambuesa"); S.sel = "frambuesa"; }
  clearTimeout(toastTimer); S.toast = ""; S.scrollTo = S.sel; scrolls = {}; draw();
}

/* ===== Drawing ===== */
const app = $("#app"); let scrolls = {};
const same = (el) => (el.id ? `#${CSS.escape(el.id)}` : el.dataset.do ? `[data-do="${el.dataset.do}"][data-a="${CSS.escape(el.dataset.a ?? "")}"]${el.dataset.b ? `[data-b="${CSS.escape(el.dataset.b)}"]` : ""}, [data-do="${el.dataset.do}"]:not([data-a])` : el.dataset.change ? `[data-change="${el.dataset.change}"]` : null);
function draw() {
  const had = document.activeElement?.closest("#app") ? same(document.activeElement) : null; for (const el of $$("[data-keep]", app)) scrolls[el.dataset.keep] = el.scrollTop; const opened = $$("details", app).map((d) => d.open);
  document.documentElement.className = S.mode; $("#frame").classList.toggle("box900", S.box900); meta();
  S.appWidth = app.clientWidth; S.stageWidth = S.appWidth - (isRail() ? 64 : 240); S.stageHeight = app.clientHeight; app.dataset.prop = S.prop;
  const id = S.now, body = id === "new" ? home() : `${topbar(id)}${isNet(id) ? VIEW[S.prop].page() : software(id)}`;
  app.innerHTML = `${column()}<main class="stage ${isNarrow() ? "narrow" : ""} ${isRail() ? "railed" : ""}" id="stage" aria-label="${esc(id === "new" ? "Abrir otro proyecto" : nameOf(id))}">${body}</main>${S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : ""}`;
  $$("details", app).forEach((d, i) => { d.open = !!opened[i]; }); for (const el of $$("[data-keep]", app)) el.scrollTop = scrolls[el.dataset.keep] ?? 0;
  // In the table, what was just opened is brought into sight.
  const key = S.prop === "b" && isNet(id) ? `${S.sel}${S.act?.phase ?? ""}${S.perm?.to ?? ""}` : null; if (key !== S.shown) { S.shown = key; const lane = S.sel && $(`#lane-${CSS.escape(S.sel)}`, app), box = $(".lanes", app); if (lane && box && !S.draft) { const head = $(".lane-head", box).offsetHeight, top = lane.offsetTop - head, end = lane.offsetTop + lane.offsetHeight; if (top < box.scrollTop || lane.offsetHeight > box.clientHeight - head) box.scrollTop = top; else if (end > box.scrollTop + box.clientHeight) box.scrollTop = Math.min(top, end - box.clientHeight); } }
  const to = [S.focus, had].filter(Boolean).map((s) => $(s, app)).find(Boolean); S.focus = null; to?.focus({ preventScroll: true });
}

/* ===== Outside of the application ===== */
function meta() {
  const s = SITUATIONS[S.sit], b = (g, a, name, on) => `<button data-meta="${g}" data-a="${a}" aria-pressed="${on}">${name}</button>`, look = s.variants ? s.look[S.variant] : s.look, keys = Object.keys(SITUATIONS), i = keys.indexOf(S.sit);
  $("#meta").innerHTML = `<div class="row"><div class="set">${Object.entries(PROPS).map(([id, [n]]) => b("prop", id, n, S.prop === id)).join("")}</div><div class="set"><button data-meta="step" data-a="-1" aria-label="Situación anterior" ${i ? "" : "disabled"}>${I("arrow-left")}</button><select data-meta="sit" aria-label="Situación">${keys.map((id) => `<option value="${id}" ${id === S.sit ? "selected" : ""}>${SITUATIONS[id].name}</option>`).join("")}</select><button data-meta="step" data-a="1" aria-label="Situación siguiente" ${i < keys.length - 1 ? "" : "disabled"}>${I("arrow-right")}</button></div>${s.variants ? `<div class="set variants">${Object.entries(s.variants).map(([id, n]) => b("var", id, n, S.variant === id)).join("")}</div>` : ""}<div class="set end">${b("box", "", "900 × 600", S.box900)}${b("mode", "", S.mode === "dark" ? "Oscuro" : "Claro", S.mode === "dark")}</div></div><p>${innerWidth < 1180 ? "" : `<b>${PROPS[S.prop][1]}</b> `}${typeof look === "string" ? look : look[S.prop]}</p>`;
}
const metaGo = (g, a) => { const keys = Object.keys(SITUATIONS); if (g === "prop") jump(a, S.sit, S.variant); if (g === "sit") jump(S.prop, a); if (g === "step") jump(S.prop, keys[keys.indexOf(S.sit) + +a]); if (g === "var") jump(S.prop, S.sit, a); if (g === "mode") { S.mode = S.mode === "dark" ? "light" : "dark"; draw(); } if (g === "box") { S.box900 = !S.box900; S.pan = null; draw(); } $(`[data-meta="${g}"]${g === "sit" ? "" : `[data-a="${a}"]`}`)?.focus({ preventScroll: true }); };
$("#meta").addEventListener("click", (e) => { const el = e.target.closest("button[data-meta]"); if (el) metaGo(el.dataset.meta, el.dataset.a); });
$("#meta").addEventListener("change", (e) => metaGo("sit", e.target.value));
document.addEventListener("click", (e) => {
  if (DRAG.moved || e.target.closest("#meta, summary")) return; const el = e.target.closest("[data-do]");
  if (el) { DO[el.dataset.do](el.dataset.a || undefined, el.dataset.b); return draw(); }
  if (S.menu && !e.target.closest(".menu")) { S.menu = null; draw(); }
});
document.addEventListener("input", (e) => { const f = e.target.dataset.set; if (!f) return; SET[f](e.target.value); if (f === "why") { const l = $("[data-lines]", app); if (l) l.textContent = draftLines().join("\n"); } });
document.addEventListener("change", (e) => { const f = e.target.dataset.change; if (!f) return; if (f === "when") S.draft.when = e.target.value; else SET[f](e.target.value); draw(); });
document.addEventListener("submit", (e) => {
  e.preventDefault(); const f = e.target.dataset.form; if (f === "begin") VIEW[S.prop].begin();
  if (f === "add") { if (!S.adding.id.trim()) { S.focus = "#aname"; say("Ponle un nombre."); } else { const id = addMachine(net(), { ...S.adding, id: slug(S.adding.id), addr: S.adding.addr.trim() || null }); S.adding = null; S.focus = `[data-machine="${CSS.escape(id)}"]`; } } draw();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.target.closest?.("#meta")) return;
  if (S.menu) S.menu = null; else if (S.perm) S.perm = null; else if (S.permOpen) S.permOpen = false; else if (S.act) DO.noAct(); else if (S.adding) S.adding = null; else if (S.draft) S.draft = null; else if (S.change) S.change = null; else if (S.sel) DO.unsel(); else return; draw();
});
new ResizeObserver(() => { if (app.clientWidth !== S.appWidth || app.clientHeight !== S.stageHeight) draw(); }).observe(app);
// #b/accion/falla/oscuro opens straight on a proposal, a situation, a variant and a mode.
const [prop, sit, vari, mode] = location.hash.slice(1).split("/");
if (mode === "oscuro" || (!mode && matchMedia("(prefers-color-scheme: dark)").matches)) S.mode = "dark";
jump(PROPS[prop] ? prop : "a", SITUATIONS[sit] ? sit : "empezar", vari);
