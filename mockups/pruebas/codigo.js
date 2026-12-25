"use strict";
/* Código: cada archivo con las pruebas que lo cuidan, y cuáles no tienen ninguna. */
const Codigo = {
  card(id, lang, tone, name, tests) {
    const open = S.open.has(id), bad = tests.filter((t) => last(t) === "f");
    return `<article class="tile held ${bad.length ? "bad" : ""}" style="--tone:var(--${tone})"><button class="tile-head" data-do="file" data-a="${esc(id)}" aria-expanded="${open}"><span class="tile-badge">${lang}</span><span class="grow"><b>${esc(name)}</b><small>${plural(tests.length, "prueba", "pruebas")}</small></span>${I(open ? "chevron-down" : "chevron-right")}</button>
<div class="beads" role="img" aria-label="${plural(bad.length, "falla", "fallan")} de ${tests.length}">${tests.map((t) => mark(last(t))).join("")}</div>${(open ? tests : bad).map((t) => `<button class="hit ${stateOf(t)[0]}" data-do="test" data-a="${esc(t.id)}" aria-pressed="${S.run === null && S.test === t.id}"><span class="grow">${esc(words(t.name))}</span>${stateTag(t)}</button>`).join("")}</article>`;
  },
  tile(folder, lang, tone, name) {
    const tests = project().files.filter((f) => f.folder === folder && f.covers.includes(name)).flatMap((f) => f.tests), id = `${folder}|${name}`;
    return tests.length ? this.card(id, lang, tone, name, tests) : `<button class="tile bare" data-do="source" data-a="${esc(id)}" aria-pressed="${S.source === id}" style="--tone:var(--${tone})"><span class="tile-head"><span class="tile-badge">${lang}</span><span><b>${esc(name)}</b><small>Ninguna prueba lo nombra</small></span></span></button>`;
  },
  report(folder) { const r = project().runs.filter((x) => x.folder === folder).at(-1); return r ? `<button class="link" data-do="run" data-a="${r.id}">Reporte de ${runText(r)}</button>` : ""; },
  draw() {
    const p = project(), [title, sub] = summary();
    const areas = p.many ? ["core", "cli", "requests", "server", "ui"].map((k) => { const fs = p.files.filter((f) => f.path.startsWith(`${k}/`)), src = p.sources.find(([s]) => s === k)[1], bare = src.filter(([, t]) => !t).length; return `<section class="zone wide"><header>${I("folder")}<b>${k}</b><small class="grow">${plural(fs.reduce((n, f) => n + f.tests.length, 0), "prueba", "pruebas")}. Sin prueba con su nombre: ${bare} de ${src.length} archivos.</small>${this.report(k === "ui" ? "ui" : "todo")}</header><div class="tiles">${fs.map((f) => this.card(f.path, f.lang, f.tone, base(f.path), f.tests)).join("")}</div></section>`; })
      : p.sources.map(([folder, lang, tone, names]) => `<section class="zone"><header>${I("folder")}<b>${esc(folder)}</b><span class="grow"></span>${this.report(folder)}</header><div class="tiles">${names.map((n) => this.tile(folder, lang, tone, n)).join("")}</div></section>`);
    return beside(`<div class="wall scroll" id="main"><header class="top"><div class="grow"><h1 class="title">${title}</h1><small>${sub}</small></div></header>${oldTip()}<div class="zones">${areas.join("")}</div></div>`);
  },
};
