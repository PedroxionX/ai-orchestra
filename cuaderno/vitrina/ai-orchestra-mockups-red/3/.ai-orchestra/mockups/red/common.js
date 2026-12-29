"use strict";
/* What both proposals share: the column, the bars, the start page, software projects as they already are, and the pieces of text about machines. */
let toastTimer;
const say = (t) => { S.toast = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => { S.toast = ""; $(".toast")?.remove(); }, 4600); };
const isRail = () => S.appWidth < 1180;
const isNarrow = () => S.stageWidth < 1000;
const nameOf = (id) => (S.nets[id] ?? PROJECTS[id]).name;
const initials = (n) => { const w = n.split("-").filter((x) => x && !["de", "la"].includes(x)); return ((w[0]?.[0] ?? "?") + (w.length > 1 ? w.at(-1)[0] : (w[0]?.[1] ?? ""))).toUpperCase(); };

/* ===== The column ===== */
const liveIn = (id) => S.runs.filter((r) => r.p === id && liveOn(r)).length + (S.terms[id]?.tabs ?? []).filter((t) => t.busy).length;
const markOf = (id) => (isNet(id) ? (isRail() ? `<span class="corner">${I("network")}</span>` : `<span class="sign kind">${I("network")}<span>Red</span></span>`) : "");
function pendingOf(id) {
  if (isNet(id)) { if (id !== S.now && id !== "casa") return ""; const bad = troubles(), odd = (id === "casa" && S.now === "casa" ? Object.keys(S.moved).length + net().machines.filter((x) => isFull(x.id)).length : 0) + (id === "casa" ? new Set(DEPENDS.filter((x) => !S.nets.casa.spans.some((y) => y.m === x.m && y.s === x.s && !y.to)).map((x) => x.m)).size : 0), runs = liveIn(id); return [runs && `<span class="sign ok"><i class="live"></i><span>${plural(runs, "corriendo", "corriendo")}</span></span>`, bad.length && `<span class="sign error">${I("unplug")}<span>${plural(bad.length, "con falla", "con falla")}</span></span>`, S.draft && hasDraft() && `<span class="sign"><i class="unsaved"></i><span>Sin guardar</span></span>`, odd && `<span class="sign">${I("triangle-alert")}<span>${plural(odd, "problema", "problemas")}</span></span>`].filter(Boolean).join(""); }
  const p = PROJECTS[id], runs = liveIn(id);
  return [runs && `<span class="sign ok"><i class="live"></i><span>${plural(runs, "corriendo", "corriendo")}</span></span>`, p.proposals && `<span class="sign brand">${I("inbox")}<span>${plural(p.proposals, "propuesta", "propuestas")}</span></span>`, p.issues && `<span class="sign ${p.error ? "error" : ""}">${I("triangle-alert")}<span>${plural(p.issues, "problema", "problemas")}</span></span>`].filter(Boolean).join("");
}
function entry(id) {
  const rail = isRail(), kind = isNet(id), words = pendingOf(id), mark = markOf(id);
  const inner = rail ? `<span class="letters">${initials(nameOf(id))}</span>${mark}${/error/.test(words) ? `<span class="warn error">${I(kind ? "unplug" : "triangle-alert")}</span>` : ""}` : `<b>${esc(nameOf(id))}</b><small>${mark}${words || (mark ? "" : kind ? "Sin pendientes" : "Al día")}</small>`;
  return `<div class="entry ${S.now === id ? "on" : ""}" role="presentation"><button role="tab" aria-selected="${S.now === id}" data-do="go" data-a="${id}" aria-label="${esc(nameOf(id))}${kind ? ", red" : ""}" ${rail ? `title="${esc(nameOf(id))}"` : ""}>${inner}</button></div>`;
}
function column() {
  const rail = isRail(), home = S.now === "new";
  return `<div id="nav" class="column ${rail ? "rail" : "wide"}"><div class="inner"><div class="tabs scroll" role="tablist" aria-orientation="vertical" aria-label="Proyectos abiertos">${S.open.map(entry).join("")}${home ? `<div class="entry on" role="presentation"><button role="tab" aria-selected="true" data-do="same" aria-label="Abrir otro proyecto">${rail ? I("plus") : "<b>Abrir otro</b><small>Todavía nada</small>"}</button></div>` : ""}</div>${home ? "" : `<button class="add" data-do="home" aria-label="Abrir otro proyecto">${I("plus")}${rail ? "" : "Abrir otro"}</button>`}<span class="grow"></span><div class="foot">${rail ? "" : `<button class="add" data-do="same">${I("settings-2")}Ajustes</button>`}</div></div></div>`;
}

/* ===== The bar on top. A network has no sections that would be of no use to it. ===== */
function issues() {
  const out = [], n = net();
  for (const id of Object.keys(S.moved)) out.push(["warning", `${id} cambió de dirección`, `Anotada ${machine(id).addr}, contestó en ${S.moved[id]}.`, id]);
  for (const x of n.machines) if (isFull(x.id)) out.push(["warning", `${x.id}: disco al ${share(known(x.id).disk)} %`, `Se leyó ${known(x.id).at}.`, x.id]);
  for (const id of troubles()) { const [, , text] = evidence(id); out.push(["error", `${id}: ${text.toLowerCase().split(",")[0]}`, `Se comprobó ${S.checks[id].at}.`, id]); }
  const odd = mismatch(); if (odd.length) out.push(["warning", `${plural(odd.length, "proyecto guarda", "proyectos guardan")} su repositorio en ${odd[0].m}`, `Ahí no está anotado ningún servidor de Git. Lo dice la configuración de Git de ${list(odd.map((x) => nameOf(x.p)))}.`, odd[0].m]);
  return n ? out : [];
}
const issueRow = ([sev, text, why, id]) => `<button class="issue ${sev}" data-do="sel" data-a="${id}" data-b="stay">${I("triangle-alert")}<span><b>${esc(text)}</b><small>${esc(why)}</small></span></button>`;
function topbar(id) {
  const kind = isNet(id), narrow = isNarrow(), p = PROJECTS[id], found = kind ? issues() : [], n = kind ? found.length : p.issues, error = kind ? found.some(([s]) => s === "error") : p.error;
  const sections = kind ? [["net", "Red", "network"], ["scripts", "Scripts", "file-terminal"], ["notebook", "Cuaderno", "book-open"]] : [["project", "Proyecto", "boxes"], ["notebook", "Cuaderno", "book-open"], ["architecture", "Arquitectura", "workflow"], ["scripts", "Scripts", "file-terminal"], ["mockups", "Mockups", "images"], ["tests", "Pruebas", "flask-conical"]];
  return `<header class="topbar"><div class="left">${isRail() ? `<button class="glass bar project" data-do="same" aria-label="Menú de ${esc(nameOf(id))}">${I(kind ? "network" : "folder-open")}<b class="cut">${esc(nameOf(id))}</b>${I("chevron-down")}</button>` : ""}</div>
<nav class="glass bar" aria-label="Secciones">${sections.map(([s, name, icon], i) => { const on = s === S.section || (!kind && !i && S.section === "net"), live = s === "scripts" && liveIn(id); return `<button class="nav" data-do="${on || ["net", "project", "scripts"].includes(s) ? "section" : "same"}" data-a="${s}" aria-label="${name}" title="${name}" ${on ? 'aria-current="page"' : ""}>${I(icon)}${!narrow || on ? name : ""}${live ? '<i class="live"></i>' : ""}</button>`; }).join("")}</nav>
<div class="glass bar"><button class="nav ${narrow ? "tight" : ""}" data-do="same" aria-label="Buscar">${I("search")}${narrow ? "" : `Buscar${kind || S.stageWidth > 1280 ? " <kbd>Ctrl K</kbd>" : ""}`}</button><button class="nav tight" data-do="menu" data-a="issues" aria-expanded="${S.menu === "issues"}" aria-label="Problemas: ${n}">${I(n ? "triangle-alert" : "check")}<span class="count ${error ? "error" : ""}">${n}</span></button><button class="nav tight" data-do="same" aria-label="Propuestas: ${kind ? 0 : p.proposals}">${I("inbox")}${!kind && p.proposals ? `<span class="count brand">${p.proposals}</span>` : ""}</button>
${S.menu === "issues" && kind ? `<div class="menu issues">${found.map(issueRow).join("") || "<p>Sin problemas en lo anotado.</p>"}</div>` : ""}</div></header>`;
}

/* ===== Software, the same as today ===== */
const TONES = { Py: "blue", Ts: "blue", Ja: "orange", Gd: "plum", Ht: "orange", d: "blue", t: "ochre", c: "gray" }, FILE_ICONS = { g: "compass", d: "file-text", t: "database", c: "folder" };
const fileTile = ([k, name, about]) => `<div class="tile ${{ g: "guide", d: "leaf", c: "folder", t: "" }[k] ?? "code"}" style="--tone:var(--${TONES[k] ?? "gray"})"><span class="tile-head"><span class="tile-badge">${FILE_ICONS[k] ? I(FILE_ICONS[k]) : k === "Ht" ? "&lt;&gt;" : k}</span><span class="grow"><b>${esc(name)}</b><small>${esc(about)}</small></span></span></div>`;
function software(id) {
  const p = PROJECTS[id], guide = p.map[0][1][0][1];
  return `<div class="tiles">${p.map.map(([folder, files]) => (folder ? `<div class="area"><header>${I("folder")}<span class="cut">${esc(folder)}</span></header>${files.map(fileTile).join("")}</div>` : `<div class="roots">${files.map(fileTile).join("")}</div>`)).join("")}</div>
<aside class="panel inspect col"><header><h2 class="title">${esc(p.name)}</h2><small>${p.files} archivos</small></header><div class="scroll body"><div><h3>Lo que recibe un agente aquí, en orden</h3><ol class="steps"><li><span class="number">1</span><span><b>${esc(guide)}</b><small>La de la raíz del proyecto</small></span></li></ol></div></div></aside>
<div class="views"><nav class="glass bar" aria-label="Vista">${[["Lienzo", "network"], ["Cuadros", "shapes"], ["Lectura", "scroll-text"], ["Índice", "signpost"]].map(([n, i], k) => `<button class="nav" data-do="same" aria-pressed="${!k}" aria-label="${n}">${I(i)}${!isNarrow() || !k ? n : ""}</button>`).join("")}</nav></div>`;
}

/* ===== Start: what is going to be managed. The list has room for other kinds. ===== */
function home() {
  const s = S.start, recent = Object.keys(PROJECTS).slice(0, 3);
  return `<div class="start scroll" data-keep="home"><div><h1>¿Qué quieres leer hoy?</h1><div class="glass find">${I("search")}<input placeholder="Busca un proyecto o escribe una ruta" aria-label="Busca un proyecto o escribe una ruta" autocomplete="off"><button class="btn primary" data-do="same">${I("folder-open")}Abrir carpeta</button></div>
<h2>Empezar algo nuevo</h2><div class="kinds2"><button class="kind-card" data-do="same">${I("boxes")}<span><b>Software</b><small>Decides qué es y con qué se hace. Tu agente lo construye.</small></span></button><button class="kind-card" data-do="kind" aria-expanded="${s.open}">${I("network")}<span><b>Red</b><small>Tus equipos, qué hace cada uno y cómo se conectan.</small></span></button></div>
${s.open ? `<div class="sheet named"><label for="netname">¿Cómo se llama?</label><div class="row"><input class="field" id="netname" data-set="netname" data-enter="begin" value="${esc(s.name)}" autocomplete="off"><button class="btn primary" data-do="begin">Empezar${I("arrow-right")}</button></div><p>Se guarda en <code data-netpath>${netPath(s.name)}</code>. No se conecta a nada: empieza solo con lo que tú anotes.</p><p>${I("lock")}<span>Va a llevar las direcciones de tus equipos. No la subas a un repositorio público.</span></p></div>` : ""}
<h2>Recientes</h2><ul class="recent">${recent.map((id) => `<li><button data-do="go" data-a="${id}"><span class="grow"><b>${PROJECTS[id].name}</b><code>${PROJECTS[id].path}</code></span></button></li>`).join("")}</ul></div></div>`;
}
const slug = (s) => s.trim().toLowerCase().replace(/\s+/g, "-") || "mi-red";
const netPath = (s) => `~/redes/${esc(slug(s))}/`;
const emptyNet = (name) => ({ name: slug(name), path: `~/redes/${slug(name)}`, lan: { ...LAN, lends: null, wan: null, vpn: null, forwards: [] }, machines: [{ id: HERE, kind: "laptop", model: "Laptop", addr: "192.168.40.21", how: null, place: "home", slot: 1, link: null, since: TODAY }], spans: [], why: { [TODAY]: "Es lo primero que anotaste." } });
/** Puts one more machine in the first free place. */
function addMachine(n, { id, kind, model, addr = null, s = null, how = null, mac = null }) {
  const place = ["vps", "cloud"].includes(kind) ? "out" : "home", taken = n.machines.filter((x) => x.place === place).map((x) => x.slot), order = place === "home" ? [4, 5, 3, 2, 0, 6, 7, 8, 9, 10, 11] : [0, 1, 2, 3];
  let name = id, k = 2; while (n.machines.some((x) => x.id === name)) name = `${id}-${k++}`;
  n.machines.push({ id: name, kind, model: model || KINDS[kind].name, addr, how, mac, place, slot: order.find((x) => !taken.includes(x)) ?? taken.length, link: place === "home" ? null : undefined, since: TODAY });
  if (s) n.spans.push({ m: name, s, from: TODAY, to: null, users: s === "dns" ? "home" : null });
  return name;
}

/* ===== Text about a machine ===== */
const badge = (x) => `<span class="tile-badge">${I(KINDS[x.kind].icon)}</span>`;
const service = (s, extra = "") => `<span class="service ${extra}" style="--tone:var(--${SERVICES[s].tone})">${I(SERVICES[s].icon)}${SERVICES[s].name}</span>`;
const facts = (rows) => `<dl class="facts">${rows.filter(Boolean).map(([icon, k, v, tone = ""]) => `<div class="${tone}"><dt>${I(icon)}${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
const checkedText = (id, s) => { const c = S.checks[id]; if (S.checking.has(id)) return ["circle-dashed", "Comprobado", "Comprobando…"]; if (!c) return ["circle-dashed", "Comprobado", "Todavía no"]; if (!c.ok) return ["unplug", "Comprobado", `Sin respuesta, ${c.at}`, "error"]; const ok = c.services?.[s]; return ok === false ? ["circle-x", "Comprobado", `No responde, ${c.at}`, "error"] : ok ? ["circle-check", "Comprobado", `Responde, ${c.at}`, "ok"] : ["circle-dashed", "Comprobado", "Este servicio no"]; };
/** Today: one block per service, with what was written and what was checked on their own lines. */
function todayBlock(id) {
  const now = doing(id);
  if (!now.length) return `<p class="quiet">${id === HERE ? "Aquí trabajas. No da ningún servicio a los demás." : "No está anotado que dé algún servicio."}</p>`;
  return now.map((x) => { const no = whyNot(id, x.s); return `<div class="today">${service(x.s)}${facts([["pencil-line", "Anotado", x.unsure ? "No se sabe desde cuándo" : since(x.from)], SERVICES[x.s].port && id !== HERE && checkedText(id, x.s), ["users", "Lo usa", usersText(x)]])}${SERVICES[x.s].unit && levelOf(id) === 2 ? `<div class="acts"><button class="btn small" data-do="act" data-a="${id}" data-b="${x.s}" ${no ? "disabled" : ""}>${I("rotate-cw")}Reiniciar ${SERVICES[x.s].short}</button>${no ? `<small>${no}</small>` : ""}</div>` : ""}</div>`; }).join("");
}
const beforeRows = (id, act) => { const all = before(id); return all.length ? `<ol class="was">${all.map((x) => `<li>${service(x.s)}<small>${x.from ? day(x.from) : "No se sabe"} a ${day(x.to)}${net().why[x.to] ? `. ${esc(net().why[x.to])}` : ""}</small>${act(x)}</li>`).join("")}</ol>` : `<p class="quiet">No hay nada anotado de antes.</p>`; };
function dependRows(id) {
  const all = dependents(id), odd = mismatch().filter((x) => x.m === id);
  return `${all.length ? `<ul class="deps">${all.map((x) => `<li><button data-do="go" data-a="${x.p}">${I("boxes")}<span class="grow"><b>${nameOf(x.p)}</b><small>${x.how}</small></span>${I("chevron-right")}</button></li>`).join("")}</ul>` : `<p class="quiet">${odd.length ? "" : "Ninguno de los que has abierto."}</p>`}${odd.length ? `<div class="note warning">${I("triangle-alert")}<span><b>${list(odd.map((x) => nameOf(x.p)))}</b> guardan aquí su repositorio, pero no está anotado que dé Git.</span></div>` : ""}${all.length ? "<small>Se buscó solo en los proyectos que has abierto.</small>" : ""}`;
}
/** A machine that doesn't answer: what is known, what isn't, and what else did answer. */
function silent(id) {
  const c = S.checks[id], x = machine(id), others = Object.entries(S.checks).filter(([k, y]) => k !== id && y.ok && y.at.startsWith("hoy")).map(([k]) => k);
  return { head: `<b>${id} no responde</b><p>Se buscó en <code>${esc(x.addr)}</code>, ${c.at}${c.tries > 1 ? `. Van ${c.tries} intentos` : ""}. ${c.last ? `Respondió por última vez ${c.last}.` : "Nunca se ha visto responder."}</p>`, unknown: `<b>No se sabe por qué</b><p>Puede estar apagado, sin red o con otra dirección.${others.length ? ` ${list(others)} sí ${others.length === 1 ? "respondió" : "respondieron"}.` : ""}</p>`, look: `<b>Qué revisar</b><ol><li>Que tenga luz y cable.</li><li>Que el router todavía le dé <code>${esc(x.addr)}</code>.</li></ol>` };
}
const lastDone = (id) => { const l = S.log.find((x) => x.m === id && x.p === S.now); return l ? `<div class="logged">${I("history")}<span>${l.text}, ${l.at}. ${l.by ? `La propuso ${l.by} y tú la aceptaste.` : "La pediste tú."}</span></div>` : ""; };

/* ===== The words of an action: the same facts in both proposals, laid out by each one ===== */
function review() {
  const a = S.act, x = machine(a.m), sv = SERVICES[a.s], span = doing(a.m).find((y) => y.s === a.s), deps = dependents(a.m).filter((y) => y.s === a.s), c = S.checks[a.m], prev = S.log.find((l) => l.m === a.m && l.end === "ok");
  return {
    title: `Reiniciar ${sv.short} en ${a.m}`,
    who: a.by ? `<div class="note">${I("bot")}<span><b>La propuso ${a.by}</b>, ${PROPOSED}. Por sí sola no corre: falta que tú la aceptes.</span></div>` : "",
    run: `<h3>Qué va a correr</h3><pre class="exact">${command(a.s)}</pre><p>En <b>${a.m}</b>, <code>${esc(x.addr)}</code>, como el usuario <code>casa</code>, con la sesión SSH que ${HERE} ya tiene.</p><small>Si pide una contraseña, se detiene: aquí no se escribe ninguna.</small>`,
    stops: `<h3>Qué se detiene mientras</h3><p>${usersText(span)} se queda sin ${sv.short}.${deps.length ? ` No se puede subir ni traer en ${list(deps.map((y) => `<b>${nameOf(y.p)}</b>`))}.` : ""}</p><small>${prev ? "La vez pasada tardó 6 segundos." : "No se sabe cuánto tarda: es la primera vez que se hace desde aquí."}</small>`,
    after: `<h3>Al terminar</h3><p>Comprueba que ${sv.short} responda en el puerto ${sv.port}. Si no vuelve, te lo dice y no intenta nada más.</p><small>${c?.ok ? `Antes de empezar: ${c.services?.[a.s] === false ? "no respondía" : "responde"}, ${c.at}.` : "Antes de empezar: no se ha comprobado."}</small>`,
    accept: `<button class="btn" data-do="noAct">Cancelar</button><button class="btn primary" data-do="run">${I("rotate-cw")}Reiniciar ${sv.short} en ${a.m}</button>`,
  };
}
function outcome() {
  const a = S.act, sv = SERVICES[a.s], span = doing(a.m).find((y) => y.s === a.s), deps = dependents(a.m).filter((y) => y.s === a.s), copy = `<button class="btn" data-do="copy">${I("copy")}Copiar para mi agente</button>`, close = `<button class="btn ${a.end === "ok" || a.end === "late" ? "primary" : "plain"}" data-do="noAct">Cerrar</button>`;
  return {
    ok: { tone: "ok", icon: "circle-check", title: `${sv.short} volvió en ${a.m}`, text: `Tardó 6 segundos. Se comprobó ${a.at}: responde en el puerto ${sv.port}.`, more: "", acts: close },
    late: { tone: "ok", icon: "circle-check", title: `${sv.short} responde en ${a.m}`, text: `Se comprobó ${S.checks[a.m]?.at}. No se sabe si alcanzó a reiniciar ni cuánto estuvo sin responder.`, more: "", acts: close },
    fail: { tone: "error", icon: "circle-x", title: `${sv.short} no volvió en ${a.m}`, text: `La orden corrió, pero ${sv.short} no respondió en 30 segundos. ${a.m} sí responde.`, more: `<h3>Lo que contestó ${a.m}</h3><pre class="exact">${esc(OUTPUT)}</pre><p>${usersText(span)} sigue sin ${sv.short}${deps.length ? `, y ${plural(deps.length, "proyecto no puede", "proyectos no pueden")} subir ni traer` : ""}. La aplicación no va a intentar nada más por su cuenta.</p>`, acts: `${close}<button class="btn" data-do="check" data-a="${a.m}">${I("radar")}Comprobar otra vez</button>${copy.replace('class="btn"', 'class="btn primary"')}` },
    cut: { tone: "warning", icon: "circle-help", title: `No se sabe si ${sv.short} reinició`, text: `La conexión con ${a.m} se cortó después de mandar la orden, ${a.at}. No se va a mandar otra vez sola.`, more: "", acts: `${close}<button class="btn primary" data-do="check" data-a="${a.m}" ${S.checking.has(a.m) ? "disabled" : ""}>${I("radar")}Comprobar ${a.m}</button>` },
  }[a.end];
}
const stepsList = () => `<ol class="does">${actSteps(S.act).map((t, i) => { const st = stepState(i), [icon, word] = STEP_ICON[st]; return `<li class="${st}">${I(icon, st === "now" ? "spin" : "")}<span>${t}<small>${S.act.phase === "running" && st === "next" ? "Sigue" : word}</small></span></li>`; }).join("")}</ol>`;

/* ===== What both views of a network say, written only once ===== */
const netCount = () => { const n = net(), home = n.machines.filter((x) => x.place === "home").length, cloud = n.machines.filter((x) => x.kind === "cloud").length, vps = n.machines.length - home - cloud; return [`${plural(home, "equipo", "equipos")} en casa`, vps && `${vps} afuera`, cloud && `${plural(cloud, "servicio", "servicios")} de otros`].filter(Boolean).join(", "); };
/** Every change with its reason, the newest first. Any of them can be looked at. */
function netChanges() {
  const n = net(), all = stretches(), at = S.at ?? all.length - 1;
  return `<section><h3>Cambios</h3><ol class="changes">${all.map((t, i) => `<li ${i === at ? 'aria-current="true"' : ""}><b>${day(t.from)}</b>${i ? `<ul class="said">${changeAt(t.from).map((y) => `<li>${y}</li>`).join("")}</ul>` : ""}<p class="quiet">${esc(n.why[t.from] ?? "")}</p>${i === at ? (S.at === null ? "" : "<small>Es la que estás viendo</small>") : `<button class="link" data-do="at" data-a="${i}">${i === all.length - 1 ? "Volver a hoy" : "Ver la red así"}</button>`}</li>`).reverse().join("")}</ol></section>`;
}
const netUnknown = () => { const un = unknowns(); return `<section><h3>Lo que no se sabe</h3>${un.length ? `<ul class="said unknown">${un.map((t) => `<li>${t}</li>`).join("")}</ul>` : `<p class="quiet">Nada pendiente.</p>`}</section>`; };
const pastText = () => { const all = stretches(); return `Del ${day(atDate())} al ${day(all[S.at].to)}. Es lo que anotaste: nadie lo comprobó entonces.`; };
/** What a machine says of itself in one line, today or in another date. */
const changedThen = (x, n, d) => S.at > 0 && (x.since === d || n.spans.some((y) => y.m === x.id && (y.from === d || y.to === d)));
const signAt = (x, n, d) => (S.at === null ? signOf(x.id) : changedThen(x, n, d) ? ["brand", "history", "Cambió entonces"] : ["", "pencil-line", "Anotado"]);
const hoyBlock = (id) => `<section><h3>Hoy</h3>${todayBlock(id)}${lastDone(id)}</section>`;
const dependBlock = (id) => (id === HERE ? "" : `<section><h3>Proyectos que dependen de ${esc(id)}</h3>${dependRows(id)}</section>`);
const beforeBlock = (id) => `<section><h3>Antes</h3>${beforeRows(id, (y) => `<button class="link" data-do="at" data-a="${stretches().findIndex((z) => z.to === y.to)}">Ver la red así</button>`)}</section>`;
function permBlock(id, change = "") {
  if (id === HERE) return ""; const l = levelOf(id), can = allowedWords(id);
  return `<section><h3>Lo que puede hacer la aplicación aquí</h3><div class="row"><span class="tag ${l === 2 ? "warning" : l ? "brand" : ""}">${I(LEVELS[l][0])}${LEVELS[l][1]}</span>${change}</div><p class="quiet">${l === 2 ? `${can.replace(/^./, (c) => c.toUpperCase())}.` : l ? "Ver si responde y leer sus datos, cuando lo pidas." : "Solo enseñar lo que anotaste."}</p></section>`;
}
const backNote = (c) => (c?.back ? `<div class="note ok">${I("circle-check")}<span>Volvió a responder. Estuvo sin respuesta en algún momento entre ${c.back} y ${c.at}.</span></div>` : "");
const viewSeg = () => `<span class="seg views2" role="group" aria-label="Cómo ver la red">${[["a", "shapes", "Plano"], ["b", "scroll-text", "Carriles"]].map(([k, icon, t]) => `<button data-do="view" data-a="${k}" aria-pressed="${S.prop === k}">${I(icon)}${t}</button>`).join("")}</span>`;
const termCell = () => `<button class="cell" data-do="term" aria-expanded="${S.term.open}">${I("terminal")}Terminal${S.term.tabs.length ? ` <span class="count">${S.term.tabs.length}</span>` : ""}</button>`;
const termSpace = () => (S.term.open && !termFull() ? termHeight() + 10 : 0);
DO.netInfo = () => { S.netOpen = !S.netOpen; if (S.netOpen) { S.sel = S.act = S.perm = S.ask = null; } };
/** The other view, on the same thing: what was chosen, the date, the terminals and what runs stay. */
DO.view = (v) => {
  if (v === S.prop) return; const n = net();
  if (S.building) { S.lines = n.machines.filter((x) => x.id !== HERE).map((x) => [x.id, x.model, x.addr, x.mac, ...doing(x.id).map((y) => SERVICES[y.s].name)].filter(Boolean).join(", ")).join("\n"); S.building = false; S.writing = true; S.adding = S.scan = null; }
  else if (S.writing) { Object.assign(n, emptyNet(n.name)); for (const x of readLines(S.lines)) if (x.id !== HERE) addMachine(n, { ...x, kind: x.kind ?? "pc" }); S.writing = false; S.building = true; S.scan = null; }
  if (S.perm) S.sel = S.perm.m; S.prop = v; S.permOpen = S.addrOpen = S.netOpen = false; S.pan = null;
};

/* ===== Permission, in words ===== */
function permitForm() {
  const { m, to, allow } = S.perm, x = machine(m), can = restartable(m);
  return `<div class="permit"><h3>Permitir ${LEVELS[to][1].toLowerCase()} en ${m}</h3>${to === 2 && !levelOf(m) ? `<p>${levelText(m, 1)}</p>` : ""}<p>${levelText(m, to)}</p>${to === 2 ? `<div class="allow">${canSsh(x) ? Object.entries(WHAT).map(([k, [, name, why]]) => `<label><input type="checkbox" data-do="allow" data-a="${k}" ${allow.has(k) ? "checked" : ""}><span>${name}<small>${why}</small></span></label>`).join("") : ""}${can.map((s) => `<label><input type="checkbox" data-do="allow" data-a="${s}" ${allow.has(s) ? "checked" : ""}><span>Reiniciar ${SERVICES[s].short} <code>${SERVICES[s].unit}</code><small>Cada vez lo ves antes y lo aceptas.</small></span></label>`).join("")}</div>` : ""}<small>${x.kind === "cloud" ? "No pide ni guarda la contraseña de tu cuenta." : SESSION}</small><div class="acts"><button class="btn small" data-do="noPermit">Cancelar</button><button class="btn small primary" data-do="permit" ${to === 2 && !allow.size ? "disabled" : ""}>Permitir</button></div></div>`;
}
const footer = (left, views = false) => `<footer class="line">${left}<span class="grow"></span>${views ? `${viewSeg()}${isNarrow() ? "" : '<span class="grow"></span>'}` : ""}${isNarrow() ? "" : `<span class="cell">${I("lock")}Solo en esta computadora</span>`}</footer>`;
const checkButton = () => { const can = reachable().some((x) => levelOf(x.id)); return can ? `<button class="cell" data-do="check" ${S.checking.size ? "disabled" : ""}>${I("radar", S.checking.size ? "beat" : "")}${S.checking.size ? "Comprobando" : isNarrow() ? "Comprobar" : "Comprobar ahora"}</button>` : ""; };

Object.assign(DO, {
  go(id) { S.places[S.now] = S.section; S.now = id; S.closing = null; S.netOpen = false; S.menu = S.sel = S.draft = S.act = S.perm = S.change = S.ask = null; S.section = S.places[id] ?? "net"; S.script = scriptsHere()[0] ?? (isNet(id) ? "orden" : null); S.addrOpen = false; S.at = null; S.permOpen = false; S.building = S.writing = false; S.pan = null; S.toast = ""; },
  begin() { VIEW[S.prop].begin(); },
  home() { DO.go("new"); S.start = { open: false, name: "casa-jacaranda" }; },
  kind() { S.start.open = !S.start.open; if (S.start.open) S.focus = "#netname"; },
  section(s) { S.menu = S.ask = S.perm = null; if (S.building || S.writing) { say("Primero termina de armar la red."); return; } if (s === "project") s = "net"; if (S.section === s) S.sel = null; S.section = s; S.netOpen = false; if (s === "scripts" && SCRIPTS[S.script]?.p !== S.now && !(isNet(S.now) && S.script === "orden")) S.script = scriptsHere()[0] ?? (isNet(S.now) ? "orden" : null); S.permOpen = S.addrOpen = false; if (s === "scripts") S.draft = S.act = null; },
  menu(m) { S.menu = S.menu === m ? null : m; },
  sel(id, stay) { S.menu = null; if (S.act?.phase === "running" || S.draft) { if (S.draft) say("Primero guarda o cancela el cambio."); return; } S.act = S.perm = S.ask = null; S.addrOpen = S.netOpen = false; if (S.sel !== id) S.tab = null; S.section = "net"; S.sel = S.sel === id && !stay ? null : id; S.pan = null; if (S.at !== null && !existsAt(machine(id), stretches()[S.at].from)) S.at = null; },
  copy() { say("Copiado: qué se corrió, qué contestó y qué depende de eso. (En el mockup no copia.)"); },
  same() { S.menu = null; say("Igual que hoy. En este mockup no hace nada."); },
});
Object.assign(SET, { netname(v) { S.start.name = v; $("[data-netpath]").textContent = netPath(v); } });
