"use strict";
/* Corridas: un renglón por prueba y una columna por corrida. El hilo dice cuándo falló y cuándo pasó. TDD usa el mismo hilo. */
let COL = 52; // Con más lugar, las columnas se abren.
const Corridas = {
  visible() { const w = $("#app").clientWidth, side = S.view === "tdd" ? 0 : (w > 1900 ? 540 : w > 1240 ? 430 : 360) + 20, sheet = Math.min(w - 32 - side, S.view === "tdd" ? 1760 : 1e5), room = sheet - 60 - 164 - (sheet > 1300 ? 380 : 256), n = Math.max(3, Math.floor(room / 52)), runs = project().runs.slice(-n); COL = Math.max(52, Math.min(104, Math.floor(room / (runs.length || 1)))); return runs; },
  /** `at(run)` dice qué salió en esa corrida: p, f, s o nada; `n` es cuántas fallaron, si el renglón junta varias. */
  thread(at, wide) {
    const runs = this.visible(), all = project().runs, hidden = all.slice(0, all.length - runs.length).map((r) => at(r)?.x).filter(Boolean).at(-1), x = (i) => i * COL + COL / 2;
    const on = runs.map((r, i) => ({ i, ...at(r) })).filter((r) => r.x), lines = [], tone = { p: "ok", f: "error", s: "line-2" };
    if (hidden) lines.push([0, on.length ? x(on[0].i) : runs.length * COL, tone[hidden], on.length ? "" : "end"]);
    on.forEach((r, k) => lines.push([x(r.i), k + 1 < on.length ? x(on[k + 1].i) : runs.length * COL, tone[r.x], k + 1 === on.length ? "end" : ""]));
    return `<div class="track ${wide ? "wide" : ""} ${project().old ? "old-run" : ""}" style="width:${runs.length * COL}px"><svg aria-hidden="true">${lines.map(([a, b, t, c]) => `<line class="${c} ${project().old ? "old" : ""}" x1="${a}" x2="${b}" y1="50%" y2="50%" style="stroke:var(--${t})"/>`).join("")}</svg>${on.map((r) => `<span class="at" style="left:${x(r.i)}px" title="${MARK[r.x][1]} ${runText(runs[r.i])}">${r.n > 1 ? `<span class="mark f many" role="img" aria-label="Fallaron ${r.n}">${r.n}</span>` : mark(r.x)}</span>`).join("")}</div>`;
  },
  heads() {
    const p = project(), runs = this.visible(), older = p.runs.length - runs.length; let day = ""; if (!runs.length) return "";
    return `<div class="line cols"><small class="grow">${older ? `${plural(older, "corrida", "corridas")} antes de ${runs.length === 1 ? "esta" : "estas"}` : "Cada columna es una corrida"}</small><div class="heads">${runs.map((r) => { const f = p.files.find((x) => x.folder === r.folder), d = r.day !== day; day = r.day; const bad = p.files.some((y) => y.folder === r.folder && y.tests.some((t) => t.res[r.id] === "f")); return `<button data-do="run" data-a="${r.id}" aria-pressed="${S.run === r.id}" title="Ver el reporte: ${esc(r.folder)}, ${runText(r)}${r.broken ? ". No compiló" : ""}"><em>${d ? r.day : ""}</em><b>${r.time}</b>${r.broken ? `<span class="lang stop" role="img" aria-label="No compiló">${I("triangle-alert")}</span>` : badge(f?.lang ?? "", bad ? "error" : "gray")}</button>`; }).join("")}</div><small class="now">Ahora</small></div>`;
  },
  row(t) { return `<button class="line item" data-do="test" data-a="${esc(t.id)}" aria-pressed="${S.run === null && S.test === t.id}"><span class="who"><b>${esc(words(t.name))}</b><small><code>${esc(base(t.file.path))}</code></small></span>${project().unread ? '<span class="unknown"></span>' : this.thread((r) => ({ x: t.res[r.id] }))}<span class="now">${stateTag(t)}</span></button>`; },
  file(f) {
    const p = project(), open = S.open.has(f.path), bad = f.tests.filter((t) => last(t) === "f").length;
    return `<button class="line file" data-do="file" data-a="${esc(f.path)}" aria-expanded="${open}"><span class="who row">${I(open ? "chevron-down" : "chevron-right")}${badge(f.lang, f.tone)}<span class="cutbox"><b>${esc(base(f.path))}</b><small>${plural(f.tests.length, "prueba", "pruebas")}, en ${esc(f.path.split("/").slice(0, 2).join("/"))}</small></span></span>${p.unread ? '<span class="unknown"></span>' : this.thread((r) => { const l = f.tests.map((t) => t.res[r.id]).filter(Boolean), n = l.filter((x) => x === "f").length; return l.length ? { x: n ? "f" : "p", n } : {}; })}<span class="now">${p.unread ? '<span class="state none">No se sabe</span>' : bad ? `<span class="state fails ${p.old ? "old" : ""}">${bad} de ${f.tests.length} ${p.old ? "fallaban" : bad === 1 ? "falla" : "fallan"}</span>` : `<span class="state pass ${p.old ? "old" : ""}">${p.old ? "Pasaban" : "Pasan"}</span>`}</span></button>${open ? `<div class="inner">${f.tests.map((t) => this.row(t)).join("")}</div>` : ""}`;
  },
  grid(html) { const runs = this.visible(); return `<div class="scroll grid" id="main" style="--on:${runs.findIndex((r) => r.id === S.run)};--room:${runs.length * COL || 220}px;--col:${COL}px">${html}</div>`; },
  draw() {
    const p = project(), bad = failing(), [title, sub] = summary();
    if (p.none) return beside(`<section class="sheet"><div class="blank">${I("flask-conical")}<h1 class="title">${title}</h1><p>${sub} Si las tuyas se llaman de otra forma, dilo en <code>.ai-orchestra/ajustes.toml</code>.</p></div></section>`);
    return beside(`<section class="sheet">${this.grid(`<header class="top"><div class="grow"><h1 class="title">${title}</h1><small>${sub}</small></div>${bad.length ? `<div class="seg" role="group" aria-label="Cuáles ver"><button data-do="only" data-a="" aria-pressed="${!S.only}">Todas</button><button data-do="only" data-a="1" aria-pressed="${S.only}">Solo las que fallan</button></div>` : ""}</header>${this.heads()}${oldTip()}${bad.length ? `<h2 class="shelf">${p.old ? "Fallaban" : "Fallan"}</h2>${bad.map((t) => this.row(t)).join("")}` : ""}${S.only && bad.length ? "" : `<h2 class="shelf">Todas, por archivo</h2>${p.files.map((f) => this.file(f)).join("")}`}`)}</section>`);
  },
};
