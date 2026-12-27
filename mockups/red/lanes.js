"use strict";
/* B. Lanes: one row per machine, in a single table. Time runs to the right, and everything opens inside its own row. */
const ORDER = { home: 0, out: 1 };
/** The rows in order, with the name of each group as one more row, so the lines of the services can cross it. */
function laneRows(n) {
  const all = [...n.machines].sort((a, b) => ORDER[a.place] - ORDER[b.place] || (b.id === HERE) - (a.id === HERE)), out = []; let last = null;
  for (const x of all) { if (x.place !== last) out.push({ group: x.place === "home" ? "Casa" : "Afuera", icon: x.place === "home" ? "house" : "globe" }); last = x.place; out.push({ x }); }
  return out;
}
/** One line per service, from who gives it to who uses it. */
function rails(n, rows) {
  const at = (id) => rows.findIndex((r) => r.x?.id === id);
  return Object.keys(SERVICES).filter((s) => spansAt(TODAY, n).some((x) => x.s === s && at(x.m) >= 0)).map((s) => { const spans = spansAt(TODAY, n).filter((x) => x.s === s), gives = spans.map((x) => at(x.m)), uses = [...new Set(spans.flatMap((x) => usersOf(x, n).map(at)))].filter((i) => !gives.includes(i)), all = [...gives, ...uses].filter((i) => i >= 0), bad = spans.some((x) => { const c = S.checks[x.m]; return c && (!c.ok || c.services?.[s] === false); }), fresh = S.draft && spans.some((x) => !doing(x.m).some((y) => y.s === s)); return { s, gives, uses, min: Math.min(...all), max: Math.max(...all), bad, fresh }; });
}
const railCells = (R, i, name) => `<span class="c-rails">${R.map((r) => { const g = r.gives.includes(i), u = r.uses.includes(i), up = i > r.min && i <= r.max, down = i >= r.min && i < r.max, what = SERVICES[r.s].name; return `<span class="rail ${up ? "up" : ""} ${down ? "down" : ""} ${r.bad ? "bad" : ""}" style="--tone:var(--${SERVICES[r.s].tone})" ${g || u ? `title="${esc(name)} ${g ? "da" : "usa"}: ${what}"` : ""}>${g ? `<i class="gives">${I(r.bad ? "unplug" : SERVICES[r.s].icon)}</i>` : u ? '<i class="uses"></i>' : ""}</span>`; }).join("")}</span>`;
/** What a machine did in each stretch; neighbours that say the same become one bar. */
function bars(x, n, all) {
  const cells = all.map((t) => (existsAt(x, t.from) ? doing(x.id, t.from, n) : null)), out = [], key = (c) => (c ? c.map((y) => y.s).sort().join() : "no");
  for (let i = 0; i < cells.length; i++) { const last = out.at(-1); if (last && last.key === key(cells[i])) last.to++; else out.push({ key: key(cells[i]), spans: cells[i], from: i, to: i + 1 }); }
  return out.filter((b) => b.spans).map((b) => { const now = b.to === all.length, fresh = S.draft && now && b.spans.some((y) => !doing(x.id).some((z) => z.s === y.s)), blind = b.from === 0 && (b.spans.length ? b.spans.some((y) => !y.from) : !x.since), one = b.spans[0], names = b.spans.map((y) => (b.to - b.from > 1 && b.spans.length === 1 && !isNarrow() ? SERVICES[y.s].name : SERVICES[y.s].short)).join(" y "); return b.spans.length ? `<span class="bar-of ${now ? "now" : ""} ${fresh ? "fresh-bar" : ""} ${blind ? "blind" : ""}" style="grid-column:${b.from + 1}/${b.to + 1};--tone:var(--${SERVICES[one.s].tone})" title="${names}. ${one.from ? `${since(one.from)}${one.to ? ` hasta el ${day(one.to)}` : ""}` : "No se sabe desde cuándo"}">${blind ? I("circle-help") : ""}${I(SERVICES[one.s].icon)}<span class="cut">${names}</span></span>` : `<span class="bar-of idle ${blind ? "blind" : ""}" style="grid-column:${b.from + 1}/${b.to + 1}"></span>`; }).join("");
}
function levelCells(x) {
  if (x.id === HERE) return '<span class="c-level"><small class="own">No hace falta</small></span>';
  const l = levelOf(x.id), want = S.perm?.m === x.id ? S.perm.to : null;
  return `<span class="c-level" role="group" aria-label="Qué puede hacer la aplicación en ${esc(x.id)}">${LEVELS.map(([, name], k) => (k > topLevel(x) ? `<span class="lv no" title="No es un equipo tuyo">${I("minus")}</span>` : `<button class="lv ${k <= l ? "has" : ""} ${k === l ? "top" : ""} ${want === k ? "want" : ""}" data-do="level" data-a="${esc(x.id)}" data-b="${k}" aria-pressed="${k === l}" aria-label="${name}, ${esc(x.id)}" title="${k < l ? `Dejarlo en ${name.toLowerCase()}` : name}"><i>${k <= l ? I("check") : ""}</i></button>`)).join("")}</span>`;
}

/* ===== What opens inside a row ===== */
function openRow(id) {
  const x = machine(id), c = S.checks[id], link = x.link === null ? "no se sabe cómo se conecta" : x.link ? `por ${LINKS[x.link][1] === "Cable" ? "cable" : "Wi-Fi"}` : "";
  if (S.act?.m === id) return `<div class="open act">${actSheet()}</div>`;
  if (S.perm?.m === id) return `<div class="open">${permitForm()}<small class="kept">${I("lock")}${KEPT}</small></div>`;
  const off = c && !c.ok ? silent(id) : null, l = levelOf(id);
  return `<div class="open"><div class="about"><p>${[esc(x.model), x.addr ? `<code>${esc(x.addr)}</code>` : x.kind === "cloud" ? "" : "no se sabe su dirección", link].filter(Boolean).join(", ")}</p><span class="grow"></span>${l ? `<button class="btn small" data-do="check" data-a="${id}" ${S.checking.has(id) ? "disabled" : ""}>${I("radar")}${S.checking.has(id) ? "Comprobando" : off ? "Comprobar otra vez" : "Comprobar"}</button>` : ""}<button class="btn small" data-do="draft" data-a="${esc(id)}">${I("pencil-line")}Anotar un cambio aquí</button></div>
${off ? `<div class="silent thirds"><div>${off.head}</div><div>${off.unknown}</div><div>${off.look}</div></div>` : ""}${c?.back ? `<div class="note ok">${I("circle-check")}<span>Volvió a responder. Estuvo sin respuesta en algún momento entre ${c.back} y ${c.at}.</span></div>` : ""}
<div class="thirds"><section><h3>Hoy</h3>${todayBlock(id)}${lastDone(id)}</section>${id === HERE ? "" : `<section><h3>Proyectos que dependen de ${esc(id)}</h3>${dependRows(id)}</section>`}<section><h3>Antes</h3>${beforeRows(id, () => "")}</section></div></div>`;
}
function actSheet() {
  const a = S.act, r = review();
  if (a.phase === "review") return `<div class="act-head"><h3 class="title">${r.title}</h3><small>Todavía no ha corrido nada</small></div>${r.who}<div class="thirds"><section>${r.run}</section><section>${r.stops}</section><section>${r.after}</section></div><div class="acts end">${r.accept}</div>`;
  if (a.phase === "running") return `<div class="act-head"><h3 class="title">${r.title}</h3><small>En curso. Ya se mandó: cerrar esta ventana no lo detiene.</small></div>${stepsList()}`;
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
const readRows = () => { const all = readLines(S.lines); return `<ul class="read">${`<li><span class="tile-head">${badge({ kind: "laptop" })}</span><span class="grow"><b>${HERE}</b><small>Laptop. Esta computadora</small></span></li>`}${all.map((x) => `<li><span class="tile-head">${badge({ kind: x.kind ?? "pc" })}</span><span class="grow"><b>${esc(x.id)}</b><small>${x.kind ? esc(x.model ?? KINDS[x.kind].name) : "No se entendió qué es: queda como PC"}</small></span>${x.s ? service(x.s) : '<small>Sin servicio anotado</small>'}</li>`).join("")}</ul>`; };
const writing = () => { const n = readLines(S.lines).length; return `<div class="write2"><section class="sheet col"><div class="head"><h1 class="title">${esc(net().name)}</h1><small>Un renglón por equipo: cómo se llama, qué es y qué hace. Lo que no sepas, no lo pongas.</small></div><textarea id="lines" data-set="lines" aria-label="Un renglón por equipo" spellcheck="false" placeholder="frambuesa, Raspberry Pi 4, servidor de Git">${esc(S.lines)}</textarea><div class="foot-acts">${S.lines ? "" : `<button class="btn plain" data-do="sample">Poner un ejemplo</button>`}<button class="btn" data-do="same">${I("bot")}Que lo escriba mi agente</button></div></section>
<section class="sheet col"><div class="head"><b>Así se entiende</b></div><div class="scroll grow" data-read>${readRows()}</div><div class="foot-acts"><button class="btn primary" data-do="written" data-count ${n ? "" : "disabled"}>${I("check")}Guardar ${plural(n + 1, "equipo", "equipos")}</button></div></section></div>${footer(`<span class="cell strong">${I("eye")}Solo muestra lo anotado</span>`)}`; };

VIEW.b = {
  mark: () => "",
  /** Grouped by what they are. The names of the groups show only if there is more than one. */
  entries() {
    const nets = S.open.filter(isNet), soft = S.open.filter((id) => !isNet(id)), group = (name, icon, ids) => (ids.length ? `<h3 class="kind-head" role="presentation">${isRail() ? `<span title="${name}">${I(icon)}</span>` : `${I(icon)}${name}`}</h3>${ids.map(entry).join("")}` : "");
    return nets.length ? group("Red", "network", nets) + group("Software", "boxes", soft) : soft.map(entry).join("");
  },
  page() {
    if (S.writing) return writing();
    const n = S.draft ? withDraft() : net(), few = S.draft && isNarrow() && hasDraft() ? new Set([S.draft.m, ...Object.values(S.draft.heirs), ...S.draft.starts.flatMap((x) => x.users)]) : null, rows = laneRows(n).filter((r) => !few || few.has(r.x?.id)), R = rails(n, rows), all = stretches(n), draftFrom = S.draft && hasDraft() ? (draftDate() ?? TODAY) : null, narrow = isNarrow();
    const times = all.map((t, i) => `<button class="when ${i === all.length - 1 ? "now" : ""} ${t.from === draftFrom ? "drafted" : ""}" data-do="change" data-a="${t.from}" aria-pressed="${S.change === t.from}" title="Qué cambió">${t.from === draftFrom ? `<b>${S.draft.when === "unknown" ? "Sin fecha" : t.from === TODAY ? "Hoy" : narrow ? month(t.from) : day(t.from)}</b><small>Sin guardar</small>` : `<b>${narrow ? month(t.from) : day(t.from)}</b><small>${i === all.length - 1 ? "hasta hoy" : i ? "cambió" : "empieza"}</small>`}</button>`).join("");
    const strip = S.change && !S.draft ? `<div class="strip">${I("history")}<div class="grow"><b>${day(S.change)}</b> ${all[0].from === S.change ? "" : `${list(changeAt(S.change, n))}. `}<span class="quiet">${esc(n.why[S.change] ?? "")}</span></div><button class="icon-btn" data-do="change" data-a="${S.change}" aria-label="Cerrar">${I("x")}</button></div>` : "";
    const odd = mismatch(), warn = odd.length && !S.draft ? `<div class="strip warning">${I("triangle-alert")}<div class="grow"><b>${plural(odd.length, "proyecto guarda", "proyectos guardan")} su repositorio en ${odd[0].m}</b>, pero ahí está anotado otro servicio.</div><button class="btn small" data-do="draft" data-a="${odd[0].m}">Anotar el cambio</button></div>` : "";
    return `<div class="sheet lanes scroll" data-keep="lanes" style="--rails:${R.length};--spans:${all.length}"><div class="lane-row lane-head"><span class="c-name">${S.draft ? "<b>Anotando un cambio</b>" : `<button class="btn primary small" data-do="draft">${I("pencil-line")}Anotar un cambio</button>`}</span><span class="c-rails">${R.map((r) => `<span class="rail-name" style="--tone:var(--${SERVICES[r.s].tone})" title="${SERVICES[r.s].name}">${I(SERVICES[r.s].icon)}<small>${SERVICES[r.s].short}</small></span>`).join("")}</span><span class="c-time">${times}</span><span class="c-level">${LEVELS.map(([icon, name]) => `<span class="lv-name" title="${name}">${I(icon)}<small>${name}</small></span>`).join("")}</span></div>
${S.draft ? composer() : ""}${few ? `<p class="few">Aquí se ven solo los que cambian.</p>` : ""}${warn}${strip}${rows.map((r, i) => { if (r.group) return `<div class="lane-row group"><span class="c-name">${I(r.icon)}${r.group}</span>${railCells(R, i, "")}<span class="c-time"></span><span class="c-level"></span></div>`; const x = r.x, on = S.sel === x.id && !S.draft, ev = evidence(x.id); return `<div class="lane ${on ? "on" : ""} ${S.draft?.m === x.id ? "editing" : ""}" id="lane-${esc(x.id)}"><div class="lane-row"><button class="c-name" data-do="sel" data-a="${esc(x.id)}" aria-expanded="${on}"><span class="tile-head">${badge(x)}</span><span class="grow"><b class="cut">${esc(x.id)}</b>${sign(ev)}</span>${I(on ? "chevron-down" : "chevron-right", "turn")}</button>${railCells(R, i, x.id)}<span class="c-time">${bars(x, n, all)}</span>${levelCells(x)}</div>${on ? openRow(x.id) : ""}</div>`; }).join("")}</div>
${footer(`<span class="cell strong">${I(LEVELS[Math.max(0, ...reachable().map((x) => levelOf(x.id)))][0])}${allowedText()}</span>${reachable().some((x) => levelOf(x.id)) ? `<button class="cell" data-do="revoke">${I("shield-off")}Quitar todo</button>` : ""}${checkButton()}<span class="cell legend"><i class="gives"></i>lo da<i class="uses"></i>lo usa</span>`)}`;
  },
  begin() { S.nets.nueva = emptyNet(S.start.name); S.open.unshift("nueva"); DO.go("nueva"); S.writing = true; S.lines = ""; S.focus = "#lines"; },
};
Object.assign(DO, {
  change(d) { S.change = S.change === d ? null : d; },
  sample() { S.lines = EXAMPLE_LINES; S.focus = "#lines"; },
  written() { const n = net(); for (const x of readLines(S.lines)) if (x.id !== HERE) addMachine(n, { ...x, kind: x.kind ?? "pc" }); S.writing = false; say("Guardada. Solo muestra lo que anotaste: no se conecta a nada."); },
});
Object.assign(SET, {
  lines(v) { S.lines = v; $("[data-read]").innerHTML = readRows(); const k = readLines(v).length, b = $("[data-count]"); b.disabled = !k; b.lastChild.textContent = `Guardar ${plural(k + 1, "equipo", "equipos")}`; },
  dm(v) { S.draft = { ...newDraft(v), when: S.draft.when, date: S.draft.date, why: S.draft.why }; S.sel = v; },
  dstop(v) { S.draft.stops = v ? [v] : []; S.draft.heirs = {}; }, dstart(v) { S.draft.starts = v ? [{ s: v, users: [] }] : []; }, dheir(v) { if (v) S.draft.heirs[S.draft.stops[0]] = v; else delete S.draft.heirs[S.draft.stops[0]]; },
});
