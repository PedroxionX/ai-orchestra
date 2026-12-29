"use strict";
/* B. Lanes: one row per machine, in a single table with its data. Everything opens inside its own row; the first one is the network itself. */
const ORDER = { home: 0, out: 1 };
/** The rows in order, with the name of each group as one more row, so each one is told apart. */
function laneRows(n) {
  const all = [...n.machines].sort((a, b) => ORDER[a.place] - ORDER[b.place] || (b.id === HERE) - (a.id === HERE)), out = []; let last = null;
  for (const x of all) { if (x.place !== last) out.push({ group: x.place === "home" ? "Casa" : "Afuera", icon: x.place === "home" ? "house" : "globe" }); last = x.place; out.push({ x }); }
  return out;
}
function levelCells(x) {
  if (x.id === HERE) return '<span class="c-level"><small class="own">No hace falta</small></span>';
  const l = levelOf(x.id), want = S.perm?.m === x.id ? S.perm.to : null;
  return `<span class="c-level" role="group" aria-label="Qué puede hacer la aplicación en ${esc(x.id)}">${LEVELS.map(([, name], k) => (k > topLevel(x) ? `<span class="lv no" title="Ahí no se entra por SSH">${I("minus")}</span>` : `<button class="lv ${k <= l ? "has" : ""} ${k === l ? "top" : ""} ${want === k ? "want" : ""}" data-do="level" data-a="${esc(x.id)}" data-b="${k}" aria-pressed="${k === l}" aria-label="${name}, ${esc(x.id)}" title="${k < l ? `Dejarlo en ${name.toLowerCase()}` : name}"><i>${k <= l ? I("check") : ""}</i></button>`)).join("")}</span>`;
}

/* ===== What opens inside a row ===== */
function openRow(id) {
  const x = machine(id), c = S.checks[id], link = x.link === null ? "no se sabe cómo se conecta" : x.link ? `por ${LINKS[x.link][1] === "Cable" ? "cable" : "Wi-Fi"}` : "";
  if (S.ask) { const a = askBox(); return `<div class="open act"><div class="act-head"><h3 class="title">${a.title}</h3><small>${a.about}</small></div>${a.body}<div class="acts end">${a.foot}</div></div>`; }
  if (S.act?.m === id) return `<div class="open act">${actSheet()}</div>`;
  if (S.perm?.m === id) return `<div class="open">${permitForm()}<small class="kept">${I("lock")}${KEPT}</small></div>`;
  const off = c && !c.ok ? silent(id) : null, l = levelOf(id), tab = { hoy: "hoy", correr: "correr" }[S.tab] ?? "datos";
  return `<div class="open"><div class="about">${address(id)}<p>${[esc(x.model), known(id)?.os, link].filter(Boolean).join(", ")}</p><span class="grow"></span>${l ? `<button class="btn small" data-do="check" data-a="${id}" ${S.checking.has(id) ? "disabled" : ""}>${I("radar")}${S.checking.has(id) ? "Comprobando" : off ? "Comprobar otra vez" : "Comprobar"}</button>` : ""}<button class="btn small" data-do="draft" data-a="${esc(id)}">${I("pencil-line")}Anotar un cambio aquí</button></div><div class="seg" role="group" aria-label="Qué ver de ${esc(id)}">${[["datos", "Red y sistema"], ["hoy", "Hoy y antes"], ["correr", "Correr"]].map(([k, t]) => `<button data-do="tab" data-a="${k}" aria-pressed="${tab === k}">${t}</button>`).join("")}</div>
${off ? `<div class="silent thirds"><div>${off.head}</div><div>${off.unknown}</div><div>${off.look}</div></div>` : ""}${backNote(c)}
${tab === "datos" ? (known(id) && !known(id).bare ? `<div class="thirds"><div class="stack">${netFacts(id)}</div><div class="stack">${sysFacts(id)}</div><div class="stack">${portFacts(id)}</div></div>` : `<div class="thirds two">${`<div class="stack">${netFacts(id)}</div>`}</div>`) : tab === "correr" ? `<div class="thirds">${runHere(id)}</div>` : `<div class="thirds"><div class="stack">${hoyBlock(id)}${permBlock(id)}</div>${dependBlock(id)}${beforeBlock(id)}</div>`}</div>`;
}
function actSheet() {
  const a = S.act, r = review();
  if (a.phase === "review") return `<div class="act-head"><h3 class="title">${r.title}</h3><small>Todavía no ha corrido nada</small></div>${r.who}<div class="thirds"><section>${r.run}</section><section>${r.stops}</section><section>${r.after}</section></div><div class="acts end">${r.accept}</div>`;
  if (a.phase === "running") return `<div class="act-head"><h3 class="title">${r.title}</h3><small>En curso. ${sent()}</small></div>${stepsList()}`;
  const o = outcome();
  return `<div class="act-head"><span class="big ${o.tone}">${I(o.icon)}</span><span><h3 class="title">${o.title}</h3><p>${o.text}</p></span></div>${stepsList()}${o.more ? `<div class="more">${o.more}</div>` : ""}<div class="acts end">${o.acts}</div>`;
}

/* ===== Writing down a change: a sentence with blanks ===== */
const choose = (field, value, options, label) => `<select class="blank" data-change="${field}" aria-label="${label}">${options.map(([v, t]) => `<option value="${v}" ${v === value ? "selected" : ""}>${t}</option>`).join("")}</select>`;
function composer() {
  const d = S.draft, n = net(), now = doing(d.m), stop = d.stops[0] ?? "", start = d.starts[0], homes = n.machines.filter((x) => x.place === "home" && x.id !== d.m), problem = draftProblem();
  return `<section class="compose" aria-label="Anotar un cambio"><p class="sentence">${choose("when", d.when, [["today", "Desde hoy"], ["date", "Desde el día"], ["unknown", "No me acuerdo desde cuándo"]], "Desde cuándo")}${d.when === "date" ? `<input type="date" class="blank" data-change="date" value="${d.date}" max="${TODAY}" aria-label="Fecha">` : ""}, ${choose("dm", d.m, n.machines.map((x) => [x.id, x.id]), "Equipo")} ${now.length ? `${choose("dstop", stop, [["", `sigue con ${list(now.map((x) => SERVICES[x.s].short))}`], ...now.map((x) => [x.s, `deja ${SERVICES[x.s].short}`])], "Qué deja")} y ` : ""}${choose("dstart", start?.s ?? "", [["", "no empieza con nada nuevo"], ...Object.keys(SERVICES).filter((s) => !now.some((x) => x.s === s)).map((s) => [s, `empieza con ${SERVICES[s].name}`])], "Con qué empieza")}. ${stop ? `<span>${SERVICES[stop].short} queda en ${choose("dheir", d.heirs[stop] ?? "", [["", "… escoge"], ...homes.filter((x) => x.id !== HERE).map((x) => [x.id, x.id]), ["nobody", "nadie"], ["unknown", "no sé dónde"]], `Quién queda con ${SERVICES[stop].short}`)}.</span>` : ""}</p>
${start ? `<div class="sentence">${SERVICES[start.s].short} lo usa <span class="opts">${homes.filter((x) => x.kind !== "router").map((x) => pick(start.users.includes(x.id), "uses", start.s, x.id, x.id)).join("")}</span>${start.users.length ? "" : "<small>Sin escoger, queda «No se sabe».</small>"}</div>` : ""}
<p class="sentence">Porque <input class="blank long" id="why" data-set="why" value="${esc(d.why)}" placeholder="… puedes dejarlo vacío" aria-label="Por qué" autocomplete="off"></p>
<div class="acts">${hasDraft() ? `<details><summary>Qué se escribe en <code>.ai-orchestra/red.toml</code></summary><pre class="exact" data-lines>${esc(draftLines().join("\n"))}</pre></details>` : ""}<span class="grow"></span>${problem && hasDraft() ? `<small>${problem}</small>` : ""}<button class="btn plain" data-do="noDraft">Cancelar</button><button class="btn primary" data-do="save" ${problem ? "disabled" : ""}>${I("check")}Anotar</button></div></section>`;
}
/** The first machines: one line each. What isn't understood is said, not guessed. */
function readLines(text) {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [id, ...rest] = l.split(",").map((x) => x.trim()), all = rest.join(", "), low = all.toLowerCase(), kind = Object.keys(KINDS).find((k) => KINDS[k].words.test(low)), s = ["git", "files", "dns", "build", "deploy", "web"].find((k) => SERVICES[k].words.test(low.replace(/servicio de otros/, ""))); return { id: slug(id), kind, s, model: kind && rest[0] && KINDS[kind].words.test(rest[0].toLowerCase()) ? rest[0][0].toUpperCase() + rest[0].slice(1) : null, addr: all.match(/\d+\.\d+\.\d+\.\d+/)?.[0] ?? null }; });
}
const readRows = () => { const all = readLines(S.lines); return `<ul class="read">${`<li><span class="tile-head">${badge({ kind: "laptop" })}</span><span class="grow"><b>${HERE}</b><small>Laptop. Esta computadora</small></span></li>`}${all.map((x) => `<li><span class="tile-head">${badge({ kind: x.kind ?? "pc" })}</span><span class="grow"><b>${esc(x.id)}</b><small>${x.kind ? esc(x.model ?? KINDS[x.kind].name) : "No se entendió qué es: queda como PC"}${x.addr ? `, <code>${x.addr}</code>` : ""}</small></span>${x.s ? service(x.s) : '<small>Sin servicio anotado</small>'}</li>`).join("")}</ul>`; };
const writing = () => { const n = readLines(S.lines).length; return `<div class="write2"><section class="sheet col"><div class="head"><h1 class="title">${esc(net().name)}</h1><small>Un renglón por equipo: cómo se llama, qué es y qué hace. Lo que no sepas, no lo pongas.</small></div><textarea id="lines" data-set="lines" aria-label="Un renglón por equipo" spellcheck="false" placeholder="frambuesa, Raspberry Pi 4, servidor de Git">${esc(S.lines)}</textarea><div class="foot-acts">${S.lines ? "" : `<button class="btn plain" data-do="sample">Poner un ejemplo</button>`}<button class="btn" data-do="same">${I("bot")}Que lo escriba mi agente</button>${S.scan === "ask" ? "" : scanButton()}</div>${S.scan === "ask" ? `<div class="ask-in">${scanAsk()}</div>` : ""}</section>
<section class="sheet col"><div class="head"><b>Así se entiende</b></div><div class="scroll grow" data-read>${readRows()}</div><div class="foot-acts"><button class="btn primary" data-do="written" data-count ${n ? "" : "disabled"}>${I("check")}Guardar ${plural(n + 1, "equipo", "equipos")}</button></div></section></div>${footer(`<span class="cell strong">${I("eye")}Solo muestra lo anotado</span>`, true)}`; };

/* ===== The table ===== */
const dataHead = () => `<span class="c-data">${columns().map(([, icon, t]) => `<span>${I(icon)}${t}</span>`).join("")}</span>`;
const dataCells = (x, n, d) => { const c = cellsOf(x, n, d); return `<span class="c-data">${columns().map(([k]) => `<span class="${k}">${c[k]}</span>`).join("")}</span>`; };
const strangerRows = () => (strangers().length ? `<div class="lane-row group"><span class="c-name">${I("circle-help")}Sin anotar</span><span></span><span class="c-level"></span></div>${strangers().map((x) => `<div class="lane odd"><div class="lane-row"><span class="c-name"><span class="tile-head">${badge({ kind: "other" })}</span><span class="grow"><b class="cut">${esc(x.host ?? "Sin nombre")}</b><code class="ip">${net().lan.base + x.ip}</code></span></span><span class="c-data"><span><small>Sin anotar</small></span><span><b>Prestada</b></span><span>${cp(x.mac)}</span><span class="wide2"><small>${x.maker ? `${x.maker}. ` : ""}${x.guess}.</small></span></span><span class="c-level one">${adoptButton(x)}</span></div></div>`).join("")}` : "");
/** The network itself: its data in sight, and its changes and what isn't known when it opens. */
function netRow(d) {
  const { cidr, gateway, dns, lends, wan, vpn } = net().lan, past = S.at !== null, inVpn = net().machines.filter((x) => known(x.id)?.vpn).length;
  const few = [["Red", cp(cidr)], ["Salida", cp(gateway)], ["DNS", cp(dns)], lends && ["Presta", `<code>.${lends[0]}</code> a <code>.${lends[1]}</code>`], wan && ["Internet", `${cp(wan.ip)}<small>${wan.down} y ${wan.up} Mb/s</small>`], vpn && ["VPN", `${vpn.name}<small>${plural(inVpn, "visto", "vistos")}</small>`], ["Último cambio", day(stretches().at(-1).from)]].filter(Boolean);
  return `<div class="lane net ${S.netOpen ? "on" : ""}" id="lane-net"><div class="lane-row"><button class="c-name" data-do="netInfo" aria-expanded="${!!S.netOpen}"><span class="tile-head"><span class="tile-badge">${I("network")}</span></span><span class="grow"><b class="cut">${esc(net().name)}</b><small>${netCount()}</small></span>${I(S.netOpen ? "chevron-down" : "chevron-right", "turn")}</button>${past ? `<span class="net-facts"><span><small>${day(d)}</small><span>${S.at ? list(changeAt(d)) : esc(net().why[d] ?? "")}</span></span></span>` : `<span class="net-facts">${few.map(([k, v]) => `<span><small>${k}</small><span>${v}</span></span>`).join("")}</span>`}</div>${S.netOpen ? `<div class="open"><div class="thirds">${past ? "" : `<section><h3>La red</h3>${lanFacts()}</section>`}${netChanges()}${netUnknown()}</div></div>` : ""}</div>`;
}
DO.foundLines = () => { const has = new Set(readLines(S.lines).map((x) => x.addr)), rows = [...HOME().machines.filter((x) => octet(x.addr) && x.id !== HERE).map((x) => [x.id, x.model === "Del proveedor" ? "router" : x.model, x.addr]), ...STRANGERS.map((x) => [slug(x.host ?? `aparato-${x.ip}`).replace(/_/g, "-"), "otro aparato", net().lan.base + x.ip])].filter((x) => !has.has(x[2])); S.lines = [S.lines.trim(), ...rows.map((x) => x.join(", "))].filter(Boolean).join("\n"); S.scan = null; };

VIEW.b = {
  page() {
    if (S.writing) return writing();
    const d = atDate(), past = S.at !== null, n = S.draft ? withDraft() : net(), narrow = isNarrow(), few = S.draft && narrow && hasDraft() ? new Set([S.draft.m, ...Object.values(S.draft.heirs), ...S.draft.starts.flatMap((x) => x.users)]) : null, rows = laneRows(n).filter((r) => !few || few.has(r.x?.id)), odd = mismatch();
    const warn = odd.length && !S.draft && !past ? `<div class="strip warning">${I("triangle-alert")}<div class="grow"><b>${plural(odd.length, "proyecto guarda", "proyectos guardan")} su repositorio en ${odd[0].m}</b>, pero ahí está anotado otro servicio.</div><button class="btn small" data-do="draft" data-a="${odd[0].m}">Anotar el cambio</button></div>` : "";
    const row = (x) => {
      const on = S.sel === x.id && !S.draft, here = existsAt(x, d), name = `<span class="tile-head">${badge(x)}</span><span class="grow"><b class="cut">${esc(x.id)}</b><small class="cut">${esc(x.model)}</small><code class="ip">${x.addr ?? (x.kind === "cloud" ? "Sin IP fija" : "IP: no se sabe")}</code>${here ? sign(signAt(x, n, d)) : ""}</span>`;
      return `<div class="lane ${on ? "on" : ""} ${S.draft?.m === x.id ? "editing" : ""} ${here ? "" : "not-yet"}" id="lane-${esc(x.id)}"><div class="lane-row">${here ? `<button class="c-name" data-do="sel" data-a="${esc(x.id)}" aria-expanded="${on}">${name}${I(on ? "chevron-down" : "chevron-right", "turn")}</button>${dataCells(x, n, d)}${levelCells(x)}` : `<span class="c-name">${name}</span><span class="c-data"><span class="all"><small>Todavía no estaba</small></span></span><span class="c-level"></span>`}</div>${on ? openRow(x.id) : ""}</div>`;
    };
    return `${past ? `<div class="then" style="right:16px">${I("history")}<span class="grow">${pastText()}</span><button class="btn small" data-do="at" data-a="${stretches().length - 1}">Volver a hoy</button></div>` : ""}<div class="sheet lanes scroll" data-keep="lanes" style="${past ? "top:126px;" : ""}bottom:${48 + termSpace()}px"><div class="lane-row lane-head"><span class="c-name">${S.draft ? "<b>Anotando un cambio</b>" : `<button class="btn primary small" data-do="draft">${I("pencil-line")}Anotar un cambio</button>`}</span>${dataHead()}<span class="c-level">${LEVELS.map(([icon, t]) => `<span class="lv-name" title="${t}">${I(icon)}<small>${t}</small></span>`).join("")}</span></div>
${S.draft ? composer() : `${warn}${netRow(d)}${past ? "" : `<div class="map-row"><div class="row"><b>Direcciones</b><span class="grow"></span>${scanButton()}</div>${scanAsk()}${addressMap()}</div>`}`}${few ? `<p class="few">Aquí se ven solo los que cambian.</p>` : ""}${rows.map((r) => (r.group ? `<div class="lane-row group"><span class="c-name">${I(r.icon)}${r.group}</span><span></span><span class="c-level"></span></div>` : row(r.x))).join("")}${S.draft ? "" : `${strangerRows()}<div class="under">${openToWorld()}</div>`}</div>${termDock("position:absolute;left:16px;right:16px;bottom:48px", false)}
${footer(`${permCell()}${reachable().some((x) => levelOf(x.id)) ? `<button class="cell" data-do="revoke" aria-label="Quitar todos los permisos">${I("shield-off")}${narrow ? "Quitar" : "Quitar todo"}</button>` : ""}${checkButton()}${termCell()}`, true)}`;
  },
  begin() { S.nets.nueva = emptyNet(S.start.name); S.open.unshift("nueva"); DO.go("nueva"); S.writing = true; S.lines = ""; S.focus = "#lines"; },
};
Object.assign(DO, {
  sample() { S.lines = EXAMPLE_LINES; S.focus = "#lines"; },
  written() { const n = net(); for (const x of readLines(S.lines)) if (x.id !== HERE) addMachine(n, { ...x, kind: x.kind ?? "pc" }); S.writing = false; say("Guardada. Solo muestra lo que anotaste: no se conecta a nada."); },
});
Object.assign(SET, {
  lines(v) { S.lines = v; $("[data-read]").innerHTML = readRows(); const k = readLines(v).length, b = $("[data-count]"); b.disabled = !k; b.lastChild.textContent = `Guardar ${plural(k + 1, "equipo", "equipos")}`; },
  dm(v) { S.draft = { ...newDraft(v), when: S.draft.when, date: S.draft.date, why: S.draft.why }; S.sel = v; },
  dstop(v) { S.draft.stops = v ? [v] : []; S.draft.heirs = {}; }, dstart(v) { S.draft.starts = v ? [{ s: v, users: [] }] : []; }, dheir(v) { if (v) S.draft.heirs[S.draft.stops[0]] = v; else delete S.draft.heirs[S.draft.stops[0]]; },
});
