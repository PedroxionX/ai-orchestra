"use strict";
/* A. Plan: the network drawn on a canvas. One panel at the side; time runs along the bottom; changes are made on the drawing. */
const DRAG = { s: null, moved: false };
const atDate = () => (S.at === null ? TODAY : stretches()[S.at].from);
/** The drawing for a moment: where each machine goes and how much room there is. */
function planRoom(n, d) {
  const narrow = isNarrow(), open = !!(S.sel || S.draft || S.act || S.building), side = narrow ? 304 : 360, W = S.stageWidth, H = S.stageHeight, top = 80 + (S.at !== null || (narrow && !open && mismatch().length) ? 46 : 0), bottom = 112 + (S.term.open && !termFull() ? termHeight() + 10 : 0);
  const w = narrow ? W - 32 : W - side - 48, h = H - top - bottom, tw = Math.max(148, Math.min(188, (w - 148) / 4)), th = 114, gx = Math.min(64, Math.max(24, (w - 4 * tw - 96) / 2));
  const rows = Math.max(2, ...n.machines.map((x) => (x.place === "home" ? Math.floor(x.slot / 3) : x.slot) + 1)), gy = Math.max(50, Math.min(180, (h - 54 - rows * th) / (rows - 1)));
  const hw = 32 + 3 * tw + 2 * gx, ow = 28 + tw, hh = 34 + rows * th + (rows - 1) * gy + 18, x0 = 16 + Math.max(0, (w - hw - 36 - ow) / 2), y0 = top + Math.max(0, (h - hh) / 2.4);
  const pos = {}; for (const x of n.machines) { const home = x.place === "home", col = home ? x.slot % 3 : 0, row = home ? Math.floor(x.slot / 3) : x.slot; pos[x.id] = { x: home ? x0 + 16 + col * (tw + gx) : x0 + hw + 36 + 14, y: y0 + 34 + row * (th + gy) }; }
  const seen = open && narrow ? W - side - 24 : W; let pan = 0;
  if (open && narrow) { const f = pos[S.draft?.m ?? S.act?.m ?? S.sel ?? HERE]; if (f) pan = Math.min(0, Math.max(seen - (x0 + hw + 36 + ow) - 16, seen / 2 - (f.x + tw / 2))); }
  return { pos, tw, th, gy, home: { x: x0, y: y0, w: hw, h: hh }, out: { x: x0 + hw + 36, y: y0, w: ow, h: hh }, pan: S.pan ?? { x: pan, y: 0 }, side, open: open || !narrow, narrow, w: seen, full: x0 + hw + 36 + ow };
}
/** Who uses what, or how each one is connected. A service for the whole house is said on its machine instead of drawing one line per user. */
function planLinks(n, d) {
  if (S.layer === "cables") { const r = n.machines.find((x) => x.kind === "router" && existsAt(x, d)); return r ? n.machines.filter((x) => x !== r && existsAt(x, d)).map((x) => (x.place === "out" ? { a: r.id, b: x.id, cls: "far" } : { a: x.id, b: r.id, cls: x.link ?? "unknown" })) : []; }
  return spansAt(d, n).filter((x) => x.users !== "home").flatMap((x) => usersOf(x, n, d).map((u) => { const c = S.at === null ? S.checks[x.m] : null, bad = c && (!c.ok || c.services?.[x.s] === false), busy = S.act && S.act.phase !== "done" && S.act.m === x.m && S.act.s === x.s; return { a: u, b: x.m, s: x.s, cls: `${bad ? "bad" : busy ? "busy" : ""} ${S.draft && x.m === S.draft.m && S.draft.starts.some((y) => y.s === x.s) ? "new" : ""}`, icon: bad ? "unplug" : SERVICES[x.s].icon, text: SERVICES[x.s].short, tone: SERVICES[x.s].tone }; }));
}
function drawLinks(links, R) {
  const { pos, tw, th, gy } = R, focus = S.draft?.m ?? S.act?.m ?? S.sel, ports = {};
  // Each side of a machine shares its edge among the lines that leave from it, in the order they go.
  const side = (id, up, x) => ((ports[`${id}${up}`] ??= []).push(x), { id, up, x });
  const ends = links.filter((l) => pos[l.a] && pos[l.b]).map((l) => { const A = pos[l.a], B = pos[l.b], same = Math.abs(A.y - B.y) < 2, down = same ? A.y + th < R.home.y + R.home.h - 30 : B.y > A.y; return { l, A, B, same, p: side(l.a, !down, B.x), q: side(l.b, same ? !down : down, A.x) }; });
  const at = (p) => { const all = ports[`${p.id}${p.up}`].sort((a, b) => a - b), i = all.indexOf(p.x), box = pos[p.id]; all[i] = NaN; return [box.x + (tw * (i + 1)) / (all.length + 1), p.up ? box.y : box.y + th]; };
  const lines = [], labels = [];
  ends.sort((a, b) => a.p.x - b.p.x).forEach(({ l, same, p, q }) => {
    const [x1, y1] = at(p), [x2, y2] = at(q), mid = gy * (same ? (Math.abs(x1 - x2) > tw * 2 ? 0.98 : 0.8) : 0.62), c1 = y1 + (p.up ? -mid : mid), c2 = y2 + (q.up ? -mid : mid), t = same ? 0.5 : Math.abs(x1 - x2) > tw * 1.4 ? 0.66 : 0.5, u = 1 - t;
    const x = u ** 3 * x1 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x2, y = u ** 3 * y1 + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t ** 3 * y2, dim = focus && l.a !== focus && l.b !== focus ? "dim" : "";
    lines.push(`<path class="${l.cls} ${dim}" style="--tone:var(--${l.tone ?? "gray"})" d="M${x1} ${y1}C${x1} ${c1} ${x2} ${c2} ${x2} ${y2}"/><circle class="${l.cls} ${dim}" style="--tone:var(--${l.tone ?? "gray"})" cx="${x2}" cy="${y2}" r="3.5"/>`);
    if (l.text) labels.push(`<span class="link-label ${l.cls} ${dim}" style="left:${x}px;top:${y}px;--tone:var(--${l.tone ?? "gray"})">${I(l.icon)}${l.text}</span>`);
  });
  return `<svg class="links" aria-hidden="true">${lines.join("")}</svg>${labels.join("")}`;
}
function planTile(x, n, d, R) {
  const p = R.pos[x.id], here = existsAt(x, d), D = S.draft, mine = D?.m === x.id, asks = D && D.stops.find((s) => !D.heirs[s]), target = asks && !mine && x.place === "home" && here && x.id !== HERE;
  const style = `left:${p.x}px;top:${p.y}px;width:${R.tw}px;height:${R.th}px`;
  if (!here) return `<div class="absent" style="${style}">${I(KINDS[x.kind].icon)}<span><b>${esc(x.id)}</b><small>Todavía no estaba</small></span></div>`;
  const past = S.at !== null, ev = past ? ["", "pencil-line", "Anotado"] : signOf(x.id), r = past ? null : known(x.id), gone = mine ? D.stops : [], roles = [...doing(x.id, d, n).map((y) => [y, !doing(x.id, d).some((z) => z.s === y.s) || (D && D.stops.some((s) => s === y.s && D.heirs[s] === x.id)) ? "new" : ""])];
  const wire = x.kind === "router" ? ["network", "Une a todos"] : x.place === "out" ? ["globe", "Por internet"] : x.link ? LINKS[x.link] : ["circle-help", "No se sabe cómo"];
  const line = S.layer === "cables" ? `<span class="role">${I(wire[0])}${r?.iface && x.place === "home" ? `<code>${r.iface}</code> ${x.kind === "router" ? "" : r.speed}` : wire[1]}</span>` : [...gone.map((s) => `<s>${SERVICES[s].short}</s>`), ...roles.map(([y, c]) => `<span class="role ${c}" style="--tone:var(--${SERVICES[y.s].tone})">${I(SERVICES[y.s].icon)}${roles.length + gone.length > 1 ? SERVICES[y.s].short : y.users === "home" ? `${SERVICES[y.s].short} para la casa` : SERVICES[y.s].name}</span>`)].join("") || `<span class="role none">${x.id === HERE ? "Aquí trabajas" : "Sin servicio anotado"}</span>`;
  const changed = past && (x.since === d || n.spans.some((y) => y.m === x.id && (y.from === d || y.to === d))) && S.at > 0;
  return `<button class="machine k-${x.kind} ${ev[0]} ${mine ? "editing" : ""} ${target ? "target" : ""} ${S.act && S.act.m !== x.id && !usersOf(doing(S.act.m).find((y) => y.s === S.act.s) ?? {}).includes(x.id) ? "dim" : ""}" style="${style}" data-machine="${esc(x.id)}" ${target ? `data-do="heir" data-a="${asks}" data-b="${esc(x.id)}"` : `data-do="sel" data-a="${esc(x.id)}"`} aria-pressed="${S.sel === x.id}"><span class="tile-head">${badge(x)}<span class="grow"><b class="cut">${esc(x.id)}</b><small class="cut">${esc(x.model)}</small></span></span><code class="ip">${x.addr ?? (x.kind === "cloud" ? "Sin IP fija" : "IP: no se sabe")}</code><span class="roles">${line}</span>${target ? `<span class="sign brand">${I("plus")}<span>Dejar aquí ${SERVICES[asks].short}</span></span>` : changed ? `<span class="sign brand">${I("history")}<span>Cambió entonces</span></span>` : sign(ev)}</button>`;
}
function planCanvas(n, d, R) {
  const none = !n.machines.some((x) => x.place === "out"), area = (a, icon, name) => `<div class="area" style="left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px"><header>${I(icon)}${name}</header></div>`;
  return `<div class="canvas" style="transform:translate(${R.pan.x}px,${R.pan.y}px)">${area(R.home, "house", "Casa")}${area(R.out, "globe", "Afuera")}${none ? `<p class="empty-out" style="left:${R.out.x}px;top:${R.out.y + 60}px;width:${R.out.w}px">Aquí van los VPS y los servicios de otros.</p>` : ""}${drawLinks(planLinks(n, d), R)}${n.machines.map((x) => planTile(x, n, d, R)).join("")}</div>`;
}

/* ===== The bar below: time, what the lines mean and writing down a change ===== */
function planDock(R) {
  const all = stretches(), i = S.at ?? all.length - 1, tight = R.narrow && R.open, name = (k) => (k === all.length - 1 ? "Hoy" : month(all[k].from));
  const time = all.length < 2 ? "" : tight ? `<div class="glass bar time"><button class="icon-btn" data-do="at" data-a="${i - 1}" ${i ? "" : "disabled"} aria-label="Antes">${I("chevron-left")}</button><b>${name(i)}</b><button class="icon-btn" data-do="at" data-a="${i + 1}" ${i < all.length - 1 ? "" : "disabled"} aria-label="Después">${I("chevron-right")}</button></div>` : `<div class="glass bar time" role="group" aria-label="Cómo estaba la red">${all.map((x, k) => `<button class="nav" data-do="at" data-a="${k}" aria-pressed="${k === i}">${name(k)}</button>`).join("<i></i>")}</div>`;
  const layers = `<div class="glass bar" role="group" aria-label="Qué dicen las líneas">${[["uses", "network", "Uso", "Quién usa qué"], ["cables", "cable", "Cables", "Cómo se conecta cada uno"], ["addr", "map-pin", "IP", "Todas las direcciones de la red"]].map(([id, icon, short, long]) => `<button class="nav ${tight ? "tight" : ""}" data-do="layer" data-a="${id}" aria-pressed="${id === "addr" ? !!S.addrOpen : S.layer === id}" aria-label="${long}" title="${long}">${I(icon)}${tight ? "" : short}</button>`).join("")}</div>`;
  return `<div class="plan-dock" style="right:${R.open ? R.side + 32 : 16}px;bottom:${48 + (S.term.open && !termFull() ? termHeight() + 10 : 0)}px">${time}${layers}${S.draft || S.act || S.building ? "" : `<button class="btn primary tall" data-do="draft" ${tight ? 'aria-label="Anotar un cambio"' : ""}>${I("pencil-line")}${tight ? "Anotar" : "Anotar un cambio"}</button>`}</div>`;
}

/* ===== The panel ===== */
const head = (icon, title, about, close) => `<header><div class="panel-head">${icon}<span class="grow"><h2 class="title">${title}</h2><small>${about}</small></span>${close ? `<button class="icon-btn" data-do="${close}" aria-label="Cerrar">${I("x")}</button>` : ""}</div></header>`;
function machinePanel(id) {
  const x = machine(id), c = S.checks[id], off = c && !c.ok ? silent(id) : null, l = levelOf(id);
  const again = l ? `<button class="btn small" data-do="check" data-a="${id}" ${S.checking.has(id) ? "disabled" : ""}>${I("radar")}${S.checking.has(id) ? "Comprobando" : off ? "Comprobar otra vez" : "Comprobar"}</button>` : "", tab = S.tab ?? "hoy";
  const top = head(`<span class="tile-head">${badge(x)}</span>`, esc(id), `${esc(x.model)}${known(id)?.os ? `, ${known(id).os}` : ""}`, "unsel").replace("</header>", `${address(id)}<div class="seg tabs4" role="group" aria-label="Qué ver de ${esc(id)}">${[["hoy", "Hoy"], ["red", "Red"], ["sistema", "Sistema"], ["correr", "Correr"]].map(([k, t]) => `<button data-do="tab" data-a="${k}" aria-pressed="${tab === k}">${t}</button>`).join("")}</div></header>`);
  if (S.perm?.m === id && !S.permOpen) return `${top}<div class="scroll body">${permitForm()}<p class="kept">${I("lock")}<span>${KEPT}</span></p></div>`;
  if (tab !== "hoy") return `${top}<div class="scroll body" data-keep="p-${id}-${tab}">${tab === "red" ? netFacts(id) + portFacts(id) : tab === "sistema" ? sysFacts(id) : runHere(id)}</div>${again && tab !== "correr" ? `<div class="foot-acts">${again}</div>` : ""}`;
  return `${top}<div class="scroll body" data-keep="p-${id}-${c?.at ?? ""}">
${off ? `<div class="silent"><div>${off.head}</div><div>${off.unknown}</div><div>${off.look}</div><div class="acts">${again}</div></div>` : ""}${c?.back ? `<div class="note ok">${I("circle-check")}<span>Volvió a responder. Estuvo sin respuesta en algún momento entre ${c.back} y ${c.at}.</span></div>` : ""}
<section><h3>Hoy</h3>${todayBlock(id)}${lastDone(id)}</section>
${id === HERE ? "" : `<section><h3>Proyectos que dependen de ${esc(id)}</h3>${dependRows(id)}</section>`}
<section><h3>Antes</h3>${beforeRows(id, (y) => `<button class="link" data-do="at" data-a="${stretches().findIndex((z) => z.to === y.to)}">Ver la red así</button>`)}</section>
${id === HERE ? "" : `<section><h3>Lo que puede hacer la aplicación aquí</h3><div class="row"><span class="tag ${l === 2 ? "warning" : l ? "brand" : ""}">${I(LEVELS[l][0])}${LEVELS[l][1]}</span><button class="link" data-do="perms">Cambiar</button><span class="grow"></span>${off ? "" : again}</div></section>`}</div>
<div class="foot-acts"><button class="btn" data-do="draft" data-a="${esc(id)}">${I("pencil-line")}Anotar un cambio aquí</button></div>`;
}
function summaryPanel() {
  const n = net(), all = stretches(), i = S.at ?? all.length - 1, d = all[i].from, home = n.machines.filter((x) => x.place === "home").length, cloud = n.machines.filter((x) => x.kind === "cloud").length, vps = n.machines.length - home - cloud, un = unknowns(), odd = mismatch();
  return `${head("", esc(n.name), [`${plural(home, "equipo", "equipos")} en casa`, vps && `${vps} afuera`, cloud && `${plural(cloud, "servicio", "servicios")} de otros`].filter(Boolean).join(", "))}<div class="scroll body">
${odd.length ? `<div class="note warning">${I("triangle-alert")}<span><b>${plural(odd.length, "proyecto guarda", "proyectos guardan")} su repositorio en ${odd[0].m}</b>, pero ahí está anotado otro servicio.<button class="link" data-do="draft" data-a="${odd[0].m}">Anotar el cambio</button></span></div>` : ""}
${S.at === null ? `<section><h3>La red</h3>${lanFacts()}</section>` : ""}<section><h3>${S.at === null ? "Lo último que cambió" : "Lo que cambió"}, ${day(d)}</h3>${i ? `<ul class="said">${changeAt(d).map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}<p class="quiet">${esc(n.why[d] ?? "")}</p>${S.at === null && all.length > 1 ? `<button class="link" data-do="at" data-a="${i - 1}">Ver cómo estaba antes</button>` : ""}</section>
${un.length ? `<section><h3>Lo que no se sabe</h3><ul class="said unknown">${un.map((t) => `<li>${t}</li>`).join("")}</ul></section>` : ""}</div>`;
}
/** The questions of a change, in both proposals: who keeps what stops and who uses what starts. */
const pick = (on, act, a, b, text) => `<button type="button" class="opt" data-do="${act}" data-a="${a}" data-b="${b}" aria-pressed="${on}">${text}</button>`;
function draftPanel() {
  const d = S.draft, n = net(), problem = draftProblem(), now = doing(d.m), homes = n.machines.filter((x) => x.place === "home" && x.id !== d.m), free = Object.keys(SERVICES).filter((s) => !now.some((x) => x.s === s) && !d.starts.some((x) => x.s === s));
  return `${head(I("pencil-line", "lead"), `Un cambio en ${esc(d.m)}`, "Se ve en el plano mientras lo escribes", "noDraft")}<div class="scroll body" data-keep="draft">
<section><h3>Lo que hace</h3>${now.map((x) => `<div class="row">${service(x.s, d.stops.includes(x.s) ? "gone" : "")}<span class="grow"></span><span class="seg">${`<button data-do="keeps" data-a="${x.s}" aria-pressed="${!d.stops.includes(x.s)}">Sigue</button><button data-do="stops" data-a="${x.s}" aria-pressed="${d.stops.includes(x.s)}">Lo deja</button>`}</span></div>`).join("")}${d.starts.map((x) => `<div class="row">${service(x.s)}<span class="tag brand">Nuevo</span><span class="grow"></span><button class="icon-btn" data-do="unstart" data-a="${x.s}" aria-label="Quitar ${SERVICES[x.s].name}">${I("x")}</button></div>`).join("")}<small>Arrastra lo que ahora hace hasta un equipo, o tócalo.</small><div class="tray">${free.map((s) => `<button class="service grab" data-do="starts" data-a="${s}" data-drag="${s}" style="--tone:var(--${SERVICES[s].tone})">${I(SERVICES[s].icon)}${SERVICES[s].name}</button>`).join("")}</div></section>
${d.stops.map((s) => `<section><h3>¿Quién queda con ${SERVICES[s].short}?</h3><div class="opts">${homes.filter((x) => x.id !== HERE).map((x) => pick(d.heirs[s] === x.id, "heir", s, x.id, x.id)).join("")}${pick(d.heirs[s] === "nobody", "heir", s, "nobody", "Nadie")}${pick(d.heirs[s] === "unknown", "heir", s, "unknown", "No sé")}</div></section>`).join("")}
${d.starts.map((x) => `<section><h3>¿Quién usa ${SERVICES[x.s].short}?</h3><div class="opts">${homes.filter((y) => y.kind !== "router").map((y) => pick(x.users.includes(y.id), "uses", x.s, y.id, y.id)).join("")}</div>${x.users.length ? "" : "<small>Si no escoges, queda «No se sabe».</small>"}</section>`).join("")}
<section><h3>¿Desde cuándo?</h3><div class="opts">${[["today", "Hoy"], ["date", "Otra fecha"], ["unknown", "No me acuerdo"]].map(([w, t]) => pick(d.when === w, "when", w, "", t)).join("")}</div>${d.when === "date" ? `<input type="date" class="field" data-change="date" value="${d.date}" max="${TODAY}" aria-label="Desde qué fecha">` : ""}</section>
<section><label for="why"><b>¿Por qué?</b> <small>Opcional</small></label><input class="field" id="why" data-set="why" value="${esc(d.why)}" autocomplete="off"></section>
${hasDraft() ? `<details><summary>Qué se escribe en <code>.ai-orchestra/red.toml</code></summary><pre class="exact" data-lines>${esc(draftLines().join("\n"))}</pre><small>Se agrega al final. Lo anterior no se borra.</small></details>` : ""}</div>
<div class="foot-acts">${problem && hasDraft() ? `<small class="grow">${problem}</small>` : ""}<button class="btn plain" data-do="noDraft">Cancelar</button><button class="btn primary" data-do="save" ${problem ? "disabled" : ""}>${I("check")}Anotar</button></div>`;
}
function actPanel() {
  const a = S.act, x = machine(a.m), r = review();
  if (a.phase === "review") return `${head(`<span class="tile-head">${badge(x)}</span>`, r.title, "Todavía no ha corrido nada", "noAct")}<div class="scroll body" data-keep="act">${r.who}<section>${r.run}</section><section>${r.stops}</section><section>${r.after}</section></div><div class="foot-acts">${r.accept}</div>`;
  if (a.phase === "running") return `${head(`<span class="tile-head">${badge(x)}</span>`, r.title, "En curso")}<div class="scroll body">${stepsList()}<p class="quiet">${sent()}</p></div>`;
  const o = outcome();
  return `${head(`<span class="big ${o.tone}">${I(o.icon)}</span>`, o.title, a.at, "noAct")}<div class="scroll body"><p>${o.text}</p>${stepsList()}${o.more ? `<section>${o.more}</section>` : ""}<p class="quiet">Quedó en el historial de ${esc(a.m)}.</p></div><div class="foot-acts">${o.acts}</div>`;
}
function buildPanel() {
  const n = net(), kinds = ["router", "pc", "mac", "board", "vps", "cloud"], a = S.adding;
  return `${head(I("network", "lead"), "Agrega lo que tienes", "Esta computadora ya está")}<div class="scroll body" data-keep="build"><div class="kinds">${kinds.map((k) => `<button data-do="adding" data-a="${k}" aria-pressed="${a?.kind === k}">${I(KINDS[k].icon)}<span>${KINDS[k].name}</span></button>`).join("")}</div>
${a ? `<div class="adding"><label for="aname">Nombre</label><input class="field" id="aname" data-set="aname" data-enter="add" value="${esc(a.id)}" placeholder="Como tú le dices" autocomplete="off"><label for="aaddr">Dirección <small>Opcional</small></label><input class="field" id="aaddr" data-set="aaddr" data-enter="add" value="${esc(a.addr)}" placeholder="Si no la sabes, déjala vacía" autocomplete="off"><span><b>Qué hace</b> <small>Opcional</small></span><div class="opts">${Object.keys(SERVICES).map((s) => pick(a.s === s, "addS", s, "", SERVICES[s].short)).join("")}</div><div class="acts"><button class="btn small" type="button" data-do="adding" data-a="">Cancelar</button><button class="btn small primary" data-do="add">Agregar</button></div></div>` : `<section><h3>¿Prefieres que lo escriba tu agente?</h3><p class="quiet">Cuéntale qué tienes. Lo propone y tú lo aceptas aquí.</p><button class="btn small" data-do="same">${I("copy")}Copiar el prompt</button></section>${foundList()}`}</div>
<div class="foot-acts"><small class="grow">${plural(n.machines.length, "equipo", "equipos")}</small><button class="btn primary" data-do="built" ${n.machines.length < 2 ? "disabled" : ""}>Listo</button></div>`;
}

/* ===== Up to where it goes: three columns, and each machine is in one ===== */
function permDrawer() {
  const about = ["Enseña lo que anotaste. No se conecta a nada.", "Cuando tú lo pides, ve si responde y lee sus datos. No cambia nada.", "También corre lo que marcaste. Cada vez lo ves antes y lo aceptas."];
  return `<section class="drawer" aria-label="Hasta dónde llega la aplicación"><header><h2 class="title">Hasta dónde llega la aplicación</h2><span class="grow"></span><button class="btn small" data-do="revoke" ${reachable().some((x) => levelOf(x.id)) ? "" : "disabled"}>${I("shield-off")}Quitar todo</button><button class="icon-btn" data-do="perms" aria-label="Cerrar">${I("x")}</button></header>
<div class="levels scroll" data-keep="levels">${LEVELS.map(([icon, name], l) => `<div class="level l${l}"><h3>${I(icon)}${name}</h3><small>${about[l]}</small>${S.perm?.to === l ? permitForm() : ""}<ul>${reachable().filter((x) => levelOf(x.id) === l).map((x) => `<li>${I(KINDS[x.kind].icon)}<span class="grow"><b class="cut">${esc(x.id)}</b>${l === 2 ? `<small>${allowedWords(x.id).replace(/^./, (c) => c.toUpperCase())}</small>` : ""}</span>${l ? `<button class="btn small plain" data-do="level" data-a="${x.id}" data-b="0" aria-label="Quitar el permiso en ${x.id}">Quitar</button>` : ""}${l < topLevel(x) ? `<button class="btn small" data-do="level" data-a="${x.id}" data-b="${l + 1}" aria-label="Permitir ${LEVELS[l + 1][1].toLowerCase()} en ${x.id}">${LEVELS[l + 1][1]}${I("arrow-right")}</button>` : ""}</li>`).join("") || `<li class="none">Ninguno</li>`}</ul></div>`).join("")}</div><p class="kept">${I("lock")}${KEPT}</p></section>`;
}

function addressDrawer() {
  return `<section class="drawer addr" aria-label="Direcciones"><header><h2 class="title">Direcciones</h2><code>${net().lan.cidr}</code><span class="grow"></span>${scanButton()}<button class="icon-btn" data-do="layer" data-a="addr" aria-label="Cerrar">${I("x")}</button></header><div class="scroll grow" data-keep="addr">${scanAsk()}${addressMap()}<div class="wide">${addressTable()}</div>${openToWorld()}</div></section>`;
}
/** What answered in the network, to write it down without typing. */
function foundList() {
  if (S.scan !== "done") return `${scanAsk()}${S.scan === "ask" ? "" : `<section><h3>O que los busque ${HERE}</h3><p class="quiet">Encuentra los que están prendidos, con su dirección y su MAC. Tú escoges cuáles anotar.</p>${scanButton()}</section>`}`;
  const has = new Set(net().machines.map((x) => x.addr)), all = [...HOME().machines.filter((x) => octet(x.addr) && !has.has(x.addr)).map((x) => ({ id: x.id, kind: x.kind, ip: x.addr, mac: REAL[x.id].mac })), ...strangers().map((x) => ({ id: slug(x.host ?? `aparato-${x.ip}`).replace(/_/g, "-"), kind: "other", ip: net().lan.base + x.ip, mac: x.mac, about: x.guess }))];
  return `<section><h3>Contestaron en la red</h3>${all.length ? `<ul class="run-list">${all.map((x) => `<li>${I(KINDS[x.kind].icon)}<span class="grow"><b>${esc(x.id)}</b><small><code>${x.ip}</code>${x.about ? ` ${x.about}` : ""}</small></span><button class="btn small" data-do="addFound" data-a="${x.ip}" data-b="${x.id} ${x.kind} ${x.mac}">${net().machines.some((y) => y.id === x.id && !y.addr) ? "Ponerle esta IP" : "Agregar"}</button></li>`).join("")}</ul>` : `<p class="quiet">Ya anotaste todos.</p>`}</section>`;
}
DO.addFound = (ip, rest) => { const [id, kind, mac] = rest.split(" "); const old = machine(id); if (old && !old.addr) Object.assign(old, { addr: ip, mac }); else addMachine(net(), { id, kind, mac, addr: ip }); };
DO.tab = (t) => { S.tab = t; S.perm = S.after = null; };

VIEW.a = {
  mark: (id) => (isNet(id) ? (isRail() ? `<span class="corner">${I("network")}</span>` : `<span class="sign kind">${I("network")}<span>Red</span></span>`) : ""),
  entries: () => S.open.map(entry).join(""),
  page() {
    const d = atDate(), n = S.draft ? withDraft() : net(), R = planRoom(n, d), past = S.at !== null, all = stretches(), odd = mismatch();
    const ask = S.ask ? askBox() : null, panel = ask ? `${head(`<span class="tile-head">${badge(machine(S.ask.on[0]))}</span>`, ask.title, ask.about, "noAsk")}<div class="scroll body" data-keep="ask">${ask.body}</div><div class="foot-acts">${ask.foot}</div>` : S.act ? actPanel() : S.draft ? draftPanel() : S.building ? buildPanel() : S.sel ? machinePanel(S.sel) : R.narrow ? "" : summaryPanel();
    return `<div class="plan" data-pan>${planCanvas(n, d, R)}</div>${past ? `<div class="then" style="right:${R.open ? R.side + 32 : 16}px">${I("history")}<span class="grow">Del ${day(d)} al ${day(all[S.at].to)}. Es lo que anotaste: nadie lo comprobó entonces.</span><button class="btn small" data-do="at" data-a="${all.length - 1}">Volver a hoy</button></div>` : !panel && odd.length ? `<div class="then warning" style="right:16px">${I("triangle-alert")}<span class="grow">${plural(odd.length, "proyecto guarda", "proyectos guardan")} su repositorio en ${odd[0].m}, pero ahí está anotado otro servicio.</span><button class="btn small" data-do="draft" data-a="${odd[0].m}">Anotar el cambio</button></div>` : ""}${planDock(R)}${panel ? `<aside class="panel inspect col" style="width:${R.side}px" aria-label="Detalle">${panel}</aside>` : ""}${termDock(`position:absolute;left:16px;bottom:48px;right:${R.open ? R.side + 32 : 16}px`, false)}${S.addrOpen ? addressDrawer() : ""}${S.permOpen ? permDrawer() : ""}${footer(`<button class="cell strong" data-do="perms" aria-expanded="${S.permOpen}">${I(LEVELS[Math.max(0, ...reachable().map((x) => levelOf(x.id)))][0])}${allowedText()}${I(S.permOpen ? "chevron-down" : "chevron-right")}</button>${checkButton()}${S.building ? "" : `<button class="cell" data-do="term" aria-expanded="${S.term.open}">${I("terminal")}Terminal${S.term.tabs.length ? ` <span class="count">${S.term.tabs.length}</span>` : ""}</button>`}`)}`;
  },
  begin() { S.nets.nueva = emptyNet(S.start.name); S.open.unshift("nueva"); DO.go("nueva"); S.building = true; S.adding = null; },
};
Object.assign(DO, {
  at(i) { const last = stretches().length - 1; S.at = +i >= last ? null : +i; if (S.sel && S.at !== null && !existsAt(machine(S.sel), atDate())) S.sel = null; },
  layer(l) { if (l === "addr") { S.addrOpen = !S.addrOpen; S.permOpen = false; } else { S.layer = l; S.addrOpen = false; } }, unsel() { S.sel = null; S.pan = null; }, perms() { S.permOpen = !S.permOpen; S.addrOpen = false; S.perm = null; },
  adding(k) { S.adding = k ? { kind: k, id: "", addr: "", s: null } : null; if (k) S.focus = "#aname"; }, addS(s) { S.adding.s = S.adding.s === s ? null : s; },
  add() {
    if (!S.adding.id.trim()) { S.focus = "#aname"; say("Ponle un nombre."); return; }
    const id = addMachine(net(), { ...S.adding, id: slug(S.adding.id), addr: S.adding.addr.trim() || null }); S.adding = null; S.focus = `[data-machine="${CSS.escape(id)}"]`;
  },
  built() { S.building = false; S.adding = S.scan = null; say("Guardada. Solo muestra lo que anotaste: no se conecta a nada."); },
});
Object.assign(SET, { aname(v) { S.adding.id = v; }, aaddr(v) { S.adding.addr = v; } });

/* Dragging a service to a machine, and the canvas with the empty hand. */
document.addEventListener("pointerdown", (e) => {
  const chip = e.target.closest("[data-drag]"), bare = !chip && e.target.closest("[data-pan]") && !e.target.closest("[data-machine]"); if ((!chip && !bare) || e.button) return;
  const from = [e.clientX, e.clientY], canvas = $(".canvas"), start = canvas ? new DOMMatrix(getComputedStyle(canvas).transform) : null; let ghost = null, over = null; DRAG.moved = false; if (bare) e.preventDefault();
  const move = (m) => {
    const dx = m.clientX - from[0], dy = m.clientY - from[1]; if (!DRAG.moved && Math.hypot(dx, dy) < 6) return; DRAG.moved = true;
    if (bare) { S.pan = { x: start.e + dx, y: start.f + dy }; canvas.style.transform = `translate(${S.pan.x}px,${S.pan.y}px)`; return; }
    if (!ghost) { ghost = chip.cloneNode(true); ghost.className = "service ghost"; $("#app").append(ghost); }
    const box = $("#app").getBoundingClientRect(); ghost.style.transform = `translate(${m.clientX - box.x + 8}px,${m.clientY - box.y + 8}px)`;
    const to = document.elementFromPoint(m.clientX, m.clientY)?.closest("[data-machine]"); if (to !== over) { over?.classList.remove("over"); (over = to)?.classList.add("over"); }
  };
  const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); ghost?.remove(); if (chip && DRAG.moved && over) { DO.starts(chip.dataset.drag, over.dataset.machine); draw(); } setTimeout(() => { DRAG.moved = false; }); };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
});
