"use strict";
/* Las tres propuestas: dónde van los proyectos abiertos, cómo se abre otro y cómo se pregunta antes de cerrar. */
const closeButton = (id) => `<button class="x" tabindex="-1" data-do="close" data-a="${id}" aria-label="Cerrar ${esc(fullName(id))}">${I("x")}</button>`;
const tabAttrs = (id) => `role="tab" aria-selected="${S.now === id}" tabindex="${S.now === id ? 0 : -1}" aria-controls="stage" data-do="go" data-a="${id}" aria-label="${esc(spoken(id))}"`;
const lead = (id) => (S.gone.has(id) ? I("unlink", "bad") : S.loading.has(id) ? I("circle-dashed", "spin") : pending(id).unsaved ? '<i class="unsaved"></i>' : "");
const tip = (id) => `<span class="tip" aria-hidden="true"><b>${esc(P(id).name)}</b><code>${esc(P(id).path)}</code>${signWords(id) ? `<span class="words">${signWords(id)}</span>` : ""}</span>`;
/** Lo que va debajo: el proyecto en el que estás. */
function stage(left, over = "") {
  const id = S.now, body = id === null || id === "new" ? startSection() : S.gone.has(id) ? `<header class="topbar"><div class="left">${left}</div></header>${goneSection(id)}` : S.loading.has(id) ? loadingSection(id) : topbar(id, left) + inside(id);
  return `<main class="stage ${isNarrow() ? "narrow" : ""}" id="stage" ${many() && S.prop !== "c" ? 'role="tabpanel"' : ""} aria-label="${esc(id ? fullName(id) : "Escoger proyecto")}"><div class="under" ${over ? "inert" : ""}>${body}</div>${over}</main>`;
}

const VIEW = {
  /* ===== A. Fila ===== */
  a: {
    stageWidth: () => S.appWidth,
    /** Cuántas caben sin que el nombre deje de leerse. La elegida siempre se ve. */
    fit() {
      const min = 136, room = S.appWidth - 66, n = S.open.length;
      if (n * min <= room) return { shown: S.open, hidden: [], width: Math.min(224, Math.floor(room / n)) };
      const k = Math.max(1, Math.floor((room - 148) / min)), shown = S.open.slice(0, k);
      if (!shown.includes(S.now)) shown[k - 1] = S.now;
      return { shown, hidden: S.open.filter((id) => !shown.includes(id)), width: Math.floor((room - 148) / k) };
    },
    nav() {
      if (!many() || S.web) return '<div id="nav"></div>';
      const { shown, hidden, width } = this.fit();
      return `<div id="nav" class="strip"><div role="tablist" aria-label="Proyectos abiertos">${shown.map((id, i) => `<div class="tab ${S.now === id ? "on" : ""} ${S.gone.has(id) ? "gone" : ""} ${(i + 1) * width > S.appWidth - 180 ? "end" : ""}" role="presentation" data-tab="${id}" style="width:${width}px"><button ${tabAttrs(id)}>${id === "new" ? '<span class="name">Abrir otro</span>' : lead(id) + shortName(id) + (S.now === id ? "" : signs({ ...pending(id), unsaved: 0 }, width > 160))}</button>${closeButton(id)}${id === "new" ? "" : tip(id)}</div>`).join("")}</div>
<button class="icon-btn" data-do="new" aria-label="Abrir otro proyecto en una pestaña" title="Abrir otro (Ctrl T)">${I("plus")}</button>
${hidden.length ? `<div class="more"><button data-do="menu" data-a="more" aria-expanded="${S.menu === "more"}" aria-label="Ver los ${S.open.length} proyectos abiertos">${hidden.length} más${signs(total(hidden), false)}${I("chevron-down")}</button>${S.menu === "more" ? `<div class="menu" style="top:36px;right:0;width:390px"><h3>Los ${S.open.length} que tienes abiertos</h3><div class="scroll">${S.open.map((id) => (id === "new" ? "" : `<div class="line"><button data-do="go" data-a="${id}" ${S.now === id ? 'aria-current="true"' : ""}><span class="grow"><b>${esc(P(id).name)}</b><small>${repeated(id) ? `De ${esc(folderOf(id))}. ` : ""}${signWords(id)}</small></span></button>${closeButton(id)}</div>`)).join("")}</div></div>` : ""}</div>` : ""}</div>`;
    },
    // Con pestañas, el nombre ya está arriba: el botón se queda con lo demás.
    draw() { return this.nav() + stage(S.now && S.now !== "new" ? projectButton(S.now, { name: !many() || S.web, others: !many() || S.web }) : "") + (S.ask ? askDialog(S.ask) : ""); },
    open() { if (S.open.length) { if (!S.open.includes("new")) S.open.push("new"); S.now = "new"; } S.focus = "[data-q]"; },
    ask(id) { S.from = S.now === id ? null : S.now; S.now = id; at(id).section = "notebook"; S.ask = id; },
  },

  /* ===== B. Columna ===== */
  b: {
    wide: () => S.wideColumn ?? S.appWidth >= 1180,
    stageWidth() { return S.appWidth - (many() ? (this.wide() && S.appWidth >= 1180 ? 240 : 64) : 0); },
    /** Dos letras, de la primera y la última palabra: los nombres largos suelen empezar igual. */
    initials(id) {
      const words = (repeated(id) ? `${folderOf(id)}-${P(id).name}` : P(id).name).split("-").filter((w) => !["de", "la", "el", "y", "para", "en"].includes(w));
      return words.length > 1 ? words[0][0].toUpperCase() + words.at(-1)[0].toUpperCase() : words[0][0].toUpperCase() + words[0][1];
    },
    nav() {
      if (!many()) return `<div id="nav">${S.opener ? this.opener() : ""}</div>`;
      const wide = this.wide(), over = wide && S.appWidth < 1180;
      return `<div id="nav" class="column ${wide ? "wide" : "rail"} ${over ? "over" : ""}"><div class="inner"><div role="tablist" aria-orientation="vertical" aria-label="Proyectos abiertos" class="${wide ? "scroll" : ""}" data-keep="column">${S.open.map((id) => { const p = pending(id); return `<div class="entry ${S.now === id ? "on" : ""} ${S.gone.has(id) ? "gone" : ""}" role="presentation" data-tab="${id}"><button ${tabAttrs(id)}>${wide ? `<b>${esc(P(id).name)}</b><small>${repeated(id) ? `<span>De ${esc(folderOf(id))}</span>` : ""}${signWords(id) || (repeated(id) ? "" : "Al día")}</small>` : `<span class="letters">${S.gone.has(id) ? I("unlink") : S.loading.has(id) ? I("circle-dashed", "spin") : this.initials(id)}</span>${p.unsaved ? '<i class="unsaved"></i>' : ""}${p.proposals ? `<span class="count brand">${p.proposals}</span>` : ""}${p.issues ? `<span class="warn ${p.error ? "error" : ""}">${I("triangle-alert")}</span>` : ""}`}</button>${wide ? closeButton(id) : tip(id)}</div>`; }).join("")}</div>
<button class="add" data-do="new" aria-expanded="${S.opener}" aria-label="Abrir otro proyecto">${I("plus")}${wide ? "Abrir otro" : ""}</button><span class="grow"></span><div class="foot">${wide ? `<button class="add" data-do="same">${I("settings-2")}Ajustes</button>` : ""}<button class="icon-btn" data-do="fold" aria-label="${wide ? "Angostar la columna" : "Ver los nombres"}" title="${wide ? "Angostar la columna" : "Ver los nombres"}">${I(wide ? "panel-left-close" : "panel-left-open")}</button></div></div>${S.opener ? this.opener() : ""}${S.ask ? `<section class="menu beside" role="alertdialog" aria-label="Algo sin guardar" data-beside="${S.ask}"><h2 class="title">${esc(fullName(S.ask))} tiene algo sin guardar</h2>${question(S.ask)}<div class="acts"><button class="btn small primary" data-do="stay" data-first>No cerrarlo</button><button class="btn small" data-do="see" data-a="${S.ask}">Ir a verlo</button><button class="btn small plain danger" data-do="lose" data-a="${S.ask}">Cerrar sin guardar</button></div></section>` : ""}</div>`;
    },
    opener: () => `<section class="menu beside opener" role="dialog" aria-label="Abrir otro proyecto" data-beside="+"><h2 class="title">Abrir otro proyecto</h2>${field("Busca o escribe una ruta")}<div class="scroll" data-results data-keep="opener">${recentRows(toOpen())}</div></section>`,
    draw() { return this.nav() + stage(S.now === null ? "" : many() && this.wide() && S.appWidth >= 1180 ? "" : projectButton(S.now, { others: !many() })); },
    open() { if (S.open.length) S.opener = true; S.focus = "[data-q]"; },
    ask(id) { S.opener = false; S.ask = id; },
  },

  /* ===== C. Panorama ===== */
  c: {
    stageWidth: () => S.appWidth,
    nav: () => '<div id="nav"></div>',
    button() {
      const others = S.open.filter((id) => id !== S.now), n = S.open.length;
      return `<button class="glass bar project" data-do="panorama" aria-label="${esc(P(S.now).name)}. Ver ${n > 1 ? `los ${n} proyectos abiertos` : "este y otros proyectos"}">${I("folder-open")}<b class="cut">${esc(P(S.now).name)}</b>${I("chevron-down")}${n > 1 ? `<span class="tag">${I("layout-grid")}${n} abiertos</span>${signs(total(others), !isNarrow())}` : lockTag()}</button>`;
    },
    where(id) { const v = at(id); return { project: v.sel ? `Viendo ${v.sel}` : "En el lienzo", notebook: `En el prompt «${P(id).prompt[0]}»`, architecture: "En Arquitectura", specs: "En Specs", proposals: "Revisando propuestas" }[v.section]; },
    card(id) {
      const gone = S.gone.has(id), asks = S.ask === id;
      if (asks) return `<li class="card asks" role="alertdialog" aria-label="Algo sin guardar" data-tab="${id}"><b>${esc(fullName(id))}</b>${question(id)}<div class="acts"><button class="btn small primary" data-do="stay" data-first>No cerrarlo</button><button class="btn small" data-do="see" data-a="${id}">Ir a verlo</button><button class="btn small plain danger" data-do="lose" data-a="${id}">Cerrar sin guardar</button></div></li>`;
      if (gone) return `<li class="card gone" data-tab="${id}"><span class="tag error">${I("unlink")}No se encuentra</span><b>${esc(P(id).name)}</b><small><code>${esc(P(id).path)}</code></small><p role="status">${goneText(id)}</p>${goneActions(id, "small")}${closeButton(id)}</li>`;
      return `<li class="card ${S.now === id ? "on" : ""}" data-tab="${id}"><div class="mini" aria-hidden="true" inert><div class="shot">${S.loading.has(id) ? "" : `<div class="under">${inside(id)}</div>`}</div></div><button class="enter" data-do="go" data-a="${id}" aria-label="${esc(spoken(id))}"><b>${esc(P(id).name)}</b><small>${repeated(id) ? `De ${esc(folderOf(id))}. ` : ""}${esc(this.where(id))}</small><span class="words">${signWords(id) || `<span class="sign">Al día</span>`}</span></button>${closeButton(id)}</li>`;
    },
    lists() {
      const mine = S.open.filter(matches), rest = RECIENTES.filter((id) => !S.open.includes(id) && matches(id));
      return isPath() ? recentRows([]) : `${mine.length ? `<h2>Abiertos <small>${S.open.length}</small></h2><ul class="cards">${mine.map((id) => this.card(id)).join("")}</ul>` : ""}${rest.length ? `<h2>Recientes</h2>${recentRows(rest)}` : mine.length ? "" : recentRows([])}`;
    },
    panorama() {
      return `<section class="pano scroll" data-keep="pano" aria-label="Panorama de proyectos"><div class="in"><header><div>${S.now ? `<button class="btn" data-do="back">${I("arrow-left")}<span class="cut">Volver a ${esc(P(S.now).name)}</span><kbd>Esc</kbd></button>` : ""}</div>${field()}<button class="btn plain" data-do="same">${I("settings-2")}Ajustes</button></header><div data-results>${this.lists()}</div></div></section>`;
    },
    draw() { const over = S.opener && S.open.length ? this.panorama() : ""; return this.nav() + (S.now === null && over ? `<main class="stage" id="stage">${over}</main>` : stage(S.now ? this.button() : "", over)); },
    open() { S.opener = S.open.length > 0; S.focus = "[data-q]"; },
    ask(id) { S.opener = true; S.ask = id; },
  },
};

/* ===== Lo que se puede hacer ===== */
let run = 0, toastTimer;
const V = () => VIEW[S.prop];
const say = (text) => { S.toast = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, 3600); };
const toTab = () => { S.focus = S.prop === "c" ? (S.opener ? `.card [data-a="${S.now}"]` : ".project") : `[role="tab"][data-a="${S.now}"]`; };
const clearPopups = () => Object.assign(S, { menu: null, opener: false, ask: null, askAll: false, q: "", looked: "" });
/** Leer una carpeta tarda un poco: mientras, su pestaña lo dice. */
function load(id, ms = 520) { S.loading.add(id); const mine = run; setTimeout(() => { if (mine !== run) return; S.loading.delete(id); draw(); }, ms); }
const DO = {
  go(id) { S.from = null; clearPopups(); S.now = id; if (S.appWidth < 1180) S.wideColumn = null; toTab(); },
  /** El mismo proyecto nunca queda abierto dos veces: se va al que ya está. */
  open(id) {
    if (!S.open.includes(id)) { if (S.now === "new") S.open[S.open.indexOf("new")] = id; else S.open.push(id); if (id === "coro") S.gone.add(id); else load(id); }
    DO.go(id);
  },
  pickFolder() { say("Como si hubieras escogido ~/proyectos/huerto-escolar"); DO.open("huerto"); },
  openPath() {
    const path = S.q.trim().replace(/\/+$/, ""), known = Object.keys(PROYECTOS).find((id) => P(id).path === path), id = known ?? `ruta:${path}`;
    if (!known) S.extra[id] = { ...PROYECTOS.riego, name: path.split("/").at(-1) || path, path };
    DO.open(id);
  },
  new() { clearPopups(); V().open(); },
  close(id) { S.menu = null; if (unsaved(id).length) { V().ask(id); S.focus = "[data-first]"; } else DO.drop(id); },
  drop(id) {
    const i = S.open.indexOf(id); S.open.splice(i, 1); delete S.per[id]; S.ask = null;
    if (S.open.length === 1 && S.open[0] === "new") S.open = [];
    if (S.now === id || !S.open.includes(S.now)) { S.now = S.open[i] ?? S.open.at(-1) ?? null; if (S.prop === "c" && S.now) S.opener = true; }
    if (S.now === null) { S.opener = false; S.focus = "[data-q]"; } else toTab();
  },
  /** Si la pregunta te sacó de donde estabas, te regresa. */
  lose(id) { DO.drop(id); if (S.from && S.open.includes(S.from)) { S.now = S.from; toTab(); } S.from = null; },
  stay() { S.ask = null; S.askAll = false; toTab(); },
  see(id) { DO.go(id); at(id).section = "notebook"; S.focus = "[data-draft]"; },
  menu(which) { S.menu = S.menu === which ? null : which; S.opener = false; },
  panorama() { clearPopups(); S.opener = true; toTab(); },
  back() { clearPopups(); toTab(); },
  fold() { S.wideColumn = !VIEW.b.wide(); },
  section(s) { Object.assign(at(S.now), { section: s }); S.menu = null; },
  view(v) { at(S.now).view = v; },
  sel(path) { const v = at(S.now); v.sel = v.sel === path ? null : path; },
  save() { const v = at(S.now); v.saved = v.draft; S.focus = "[data-draft]"; },
  proposal(i) { at(S.now).prop = +i; },
  decide(how) { const v = at(S.now); v.waiting.splice(Math.min(v.prop, v.waiting.length - 1), 1); v.prop = 0; say(how === "si" ? "Aceptada" : "Descartada"); },
  whereIs(id) { S.extra[id] = { ...P(id), path: `~/proyectos/${P(id).name}` }; S.gone.delete(id); say(`Como si hubieras escogido ${P(id).path}`); load(id); },
  lookAgain(id) { S.looked = id; },
  quit() { S.closed = true; },
  reopen() { restore(S.open.filter((id) => id !== "new"), S.now === "new" ? null : S.now); },
  same(what) { S.menu = null; say(what === "buscar" ? "Igual que hoy: busca dentro del proyecto en el que estás." : "Igual que hoy. En este mockup no hace nada."); },
};
/** Al volver a abrir la aplicación: las mismas pestañas, y cada una se lee por su cuenta. */
function restore(open, now) {
  run++; reset(open, now ?? open[0] ?? null); S.closed = false; S.opener = S.prop === "c" && open.length > 1;
  open.filter((id) => !P(id)).forEach((id) => S.open.splice(S.open.indexOf(id), 1));
  [S.now, ...S.open.filter((id) => id !== S.now)].filter(Boolean).forEach((id, i) => load(id, 450 + i * 420));
}
const cycle = (d) => { const i = S.open.indexOf(S.now), id = S.open.at((i + d) % S.open.length); if (id && id !== S.now) DO.go(id); };

/* ===== Cada situación, lista para verse ===== */
function jump(prop, sit) {
  run++; S.prop = prop; S.sit = sit; S.closed = false; S.narrow900 = sit === "muchos";
  reset({ uno: ["taller"], muchos: MUCHOS, falta: ["taller", "mirador", "coro", "espiga"] }[sit] ?? VARIOS);
  const dirty = (id) => { const v = at(id); v.draft = v.saved + P(id).typed; v.section = "notebook"; };
  if (sit !== "volver") for (const id of ["faro", "sur"]) if (S.open.includes(id)) dirty(id);
  if (S.open.includes("mirador")) at("mirador").section = "architecture";
  measure();
  if (sit === "abrir") V().open();
  if (sit === "cerrar") V().ask("faro");
  if (sit === "salir") { const v = at("espiga"); v.draft += " Con el nombre de quien recoge."; v.section = "notebook"; S.askAll = true; }
  if (sit === "falta") { S.gone.add("coro"); S.now = "coro"; if (prop === "c") { S.now = "taller"; S.opener = true; } }
  if (sit === "volver") restore(VARIOS, "mirador");
  if (sit === "web") S.web = true;
  if (sit === "muchos" && prop === "c") S.opener = true;
  if (!["abrir", "cerrar"].includes(sit)) S.focus = null; else if (sit === "cerrar") S.focus = "[data-first]";
  draw();
}
function browser() {
  if (!S.web) return "";
  const title = (id) => { if (id === "new") return "Abrir otro"; const p = pending(id); return `${p.unsaved ? "● " : ""}${p.proposals ? `(${p.proposals}) ` : ""}${fullName(id)}`; };
  const tabs = S.prop === "a" ? S.open.map((id) => `<div class="btab ${S.now === id ? "on" : ""}" data-tab="${id}"><button data-do="go" data-a="${id}"><span class="cut">${esc(title(id))}</span></button><button data-do="close" data-a="${id}" aria-label="Cerrar ${esc(fullName(id))}">${I("x")}</button></div>`).join("") : `<div class="btab on"><button><span class="cut">${esc(S.now ? title(S.now) : "AI Orchestra")}</span></button></div>`;
  return `<div class="browser" aria-label="Navegador"><div class="btabs">${tabs}<button class="bplus" ${S.prop === "a" ? 'data-do="new"' : 'data-do="otherTab"'} aria-label="Pestaña nueva del navegador">${I("plus")}</button></div><div class="burl">${I("arrow-left")}${I("arrow-right")}<span>localhost:4180</span></div></div>`;
}
DO.otherTab = () => say("Es una pestaña del navegador: puedes tener varias, como hoy.");

/* ===== Dibujar ===== */
const app = $("#app"), scrolls = {};
const measure = () => { S.appWidth = app.clientWidth; S.stageWidth = V().stageWidth(); };
function place() {
  for (const el of $$("[data-beside]", app)) {
    const id = el.dataset.beside, by = id === "+" ? $("[data-do=new]", app) : $(`[data-tab="${id}"]`, app), top = by?.offsetParent ? by.getBoundingClientRect().top - app.getBoundingClientRect().top : 70;
    el.style.top = `${Math.max(12, Math.min(top - 8, app.clientHeight - el.offsetHeight - 12))}px`;
  }
  $$("[data-name]", app).forEach(fitName);
  for (const el of $$(".mini", app)) el.style.setProperty("--k", el.clientWidth / 1180);
}
function draw() {
  const had = document.activeElement?.closest("#app, #browser") ? document.activeElement : null, key = had?.dataset.do ? `[data-do="${had.dataset.do}"][data-a="${CSS.escape(had.dataset.a ?? "")}"]` : had && "q" in had.dataset ? "[data-q]" : null;
  for (const el of $$("[data-keep]", app)) scrolls[el.dataset.keep] = el.scrollTop;
  document.documentElement.className = S.mode;
  app.classList.toggle("w900", S.narrow900); $("#frame").classList.toggle("w900", S.narrow900); $("#browser").innerHTML = browser();
  measure(); app.dataset.prop = S.prop;
  app.innerHTML = S.closed ? `<div class="closed"><p>AI Orchestra está cerrada.</p><button class="btn primary" data-do="reopen">Volver a abrirla</button></div>` : V().draw() + (S.askAll ? askAllDialog() : "") + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : "");
  if ($(".ask", app)) for (const el of $$("#nav, #stage", app)) el.inert = true;
  for (const el of $$("[data-keep]", app)) el.scrollTop = scrolls[el.dataset.keep] ?? 0;
  place(); meta();
  if (S.askAll) S.focus = "[data-first]";
  const to = [S.focus, key].filter(Boolean).flatMap((s) => [...$$(s, app), ...$$(s, $("#browser"))]).find((el) => !el.closest("[inert]")); S.focus = null;
  to?.focus({ preventScroll: true });
}

/* ===== Lo de afuera ===== */
function meta() {
  const b = (group, id, name, on) => `<button data-meta="${group}" data-a="${id}" aria-pressed="${on}">${name}</button>`;
  $("#meta").innerHTML = `<div class="row"><span class="label">Mockup</span><div class="set">${Object.entries(PROPUESTAS).map(([id, [n]]) => b("prop", id, n, S.prop === id)).join("")}</div><p>${PROPUESTAS[S.prop][1]}</p><div class="set end">${b("width", "full", "Ancho completo", !S.narrow900)}${b("width", "900", "900", S.narrow900)}</div><div class="set">${b("mode", "light", "Claro", S.mode === "light")}${b("mode", "dark", "Oscuro", S.mode === "dark")}</div></div>
<div class="row"><span class="label">Situación</span><div class="set">${Object.entries(SITUACIONES).map(([id, [n]]) => b("sit", id, n, S.sit === id)).join("")}</div></div><p class="hint">${SITUACIONES[S.sit][1][S.prop]}</p>`;
}
$("#meta").addEventListener("click", (e) => {
  const el = e.target.closest("[data-meta]"); if (!el) return; const { meta: group, a } = el.dataset;
  if (group === "prop") jump(a, S.sit); if (group === "sit") jump(S.prop, a);
  if (group === "mode") { S.mode = a; draw(); } if (group === "width") { S.narrow900 = a === "900"; S.wideColumn = null; draw(); }
  if (!document.activeElement?.closest("#app")) $(`[data-meta="${group}"][data-a="${a}"]`)?.focus({ preventScroll: true });
});
document.addEventListener("click", (e) => {
  if (e.target.closest("#meta")) return;
  const el = e.target.closest("[data-do]");
  if (el) { DO[el.dataset.do](el.dataset.a); return draw(); }
  if ((S.menu || (S.opener && S.prop === "b")) && !e.target.closest(".menu")) { S.menu = null; S.opener = false; S.q = ""; draw(); }
});
document.addEventListener("mousedown", (e) => { if (e.button === 1 && e.target.closest("[data-tab]")) e.preventDefault(); });
document.addEventListener("auxclick", (e) => { const el = e.button === 1 && e.target.closest("[data-tab]"); if (el && !S.ask) { DO.close(el.dataset.tab); draw(); } });
document.addEventListener("input", (e) => {
  if ("q" in e.target.dataset) { S.q = e.target.value; $("[data-results]", app).innerHTML = S.prop === "c" && S.open.length ? VIEW.c.lists() : recentRows(toOpen()); place(); }
  if ("draft" in e.target.dataset) {
    const was = isDirty(S.now); at(S.now).draft = e.target.value; $("[data-result]", app).innerHTML = resultOf(S.now); if (was === isDirty(S.now)) return;
    $("[data-status]", app).innerHTML = status(S.now); $("[data-save]", app).disabled = !isDirty(S.now); $("#nav", app).outerHTML = V().nav(); place(); $("#browser").innerHTML = browser();
  }
});
document.addEventListener("keydown", (e) => {
  if (S.closed || e.target.closest?.("#meta")) return;
  const mod = e.ctrlKey || e.metaKey, blocked = S.askAll || (S.ask && S.prop === "a"), take = (fn) => { e.preventDefault(); fn(); draw(); };
  if (e.key === "Escape") { if (S.ask || S.askAll) return take(DO.stay); if (S.menu) return take(() => { S.menu = null; }); if (S.opener && S.now) return take(DO.back); if (S.prop === "b" && S.wideColumn && S.appWidth < 1180) return take(DO.fold); return; }
  if (blocked) { if (e.key === "Tab") { const f = $$(".ask button", app), i = f.indexOf(document.activeElement); e.preventDefault(); f.at((i + (e.shiftKey ? -1 : 1)) % f.length).focus(); } return; }
  if (mod && e.key === "Tab" && many()) return take(() => cycle(e.shiftKey ? -1 : 1));
  if (mod && e.key.toLowerCase() === "t") return take(DO.new);
  if (mod && e.key.toLowerCase() === "w" && S.now) return take(() => DO.close(S.now));
  if (mod && /^[1-9]$/.test(e.key)) return take(() => { const id = e.key === "9" ? S.open.at(-1) : S.open[e.key - 1]; if (id) DO.go(id); });
  if (e.key === "Enter" && "q" in (e.target.dataset ?? {})) return take(() => { const first = toOpen().find((id) => id !== "coro"); if (isPath()) DO.openPath(); else if (first) DO.open(first); });
  const inTabs = e.target.closest?.('[role="tablist"]'), inCards = e.target.closest?.(".cards");
  if (inTabs) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) return take(() => cycle(step)); if (e.key === "Home") return take(() => DO.go(S.open[0])); if (e.key === "End") return take(() => DO.go(S.open.at(-1)));
    if (e.key === "Delete") return take(() => DO.close(e.target.closest("[data-tab]").dataset.tab));
  }
  if (inCards || ("q" in (e.target.dataset ?? {}) && e.key === "ArrowDown" && S.prop === "c")) {
    const all = $$(".card > .enter, .card .btn.primary", app), i = all.indexOf(e.target), cols = all.filter((x) => x.closest(".card").offsetTop === all[0]?.closest(".card").offsetTop).length;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: i < 0 ? 1 : cols, ArrowUp: -cols }[e.key];
    if (step) { e.preventDefault(); (all[i + step] ?? (e.key === "ArrowUp" ? $("[data-q]", app) : null))?.focus(); return; }
    if (e.key === "Delete" && inCards) return take(() => DO.close(e.target.closest("[data-tab]").dataset.tab));
  }
});
new ResizeObserver(() => { if (app.clientWidth !== S.appWidth) draw(); }).observe(app);
// Con #a/muchos/oscuro abre directo en una propuesta, una situación y un modo.
const [prop, sit, mode] = location.hash.slice(1).split("/");
if (mode === "oscuro" || (!mode && matchMedia("(prefers-color-scheme: dark)").matches)) S.mode = "dark";
jump(PROPUESTAS[prop] ? prop : "a", SITUACIONES[sit] ? sit : "varios");
