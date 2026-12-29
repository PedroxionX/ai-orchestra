"use strict";
/* What the network says, with no drawing: what each machine did and when, what was checked, what is allowed and what an action does. */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n, c = "") => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (xs) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} ${/^h?i/i.test(xs.at(-1)) ? "e" : "y"} ${xs.at(-1)}`);

const S = { prop: "a", sit: "red", variant: null, mode: "light", box900: false };
const VIEW = {}, DO = {}, SET = {};
const isNet = (id) => !!S.nets[id];
const net = () => S.nets[S.now];
/** A software project has no machines: only this computer. */
const machine = (id, n = net()) => n?.machines.find((x) => x.id === id) ?? (id === HERE && !n ? { id: HERE, kind: "laptop" } : undefined);
Object.defineProperty(S, "term", { get: () => (S.terms[S.now] ??= { open: false, tab: null, tabs: [] }) });

/* ===== Dates ===== */
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const day = (d) => { if (!d) return "No se sabe"; const [y, m, x] = d.split("-"); return `${x ? `${+x} ` : ""}${MONTHS[m - 1]} ${y}`; };
const since = (d) => (!d ? "No se sabe desde cuándo" : `Desde ${d.split("-").length === 3 ? "el " : ""}${day(d)}`);
const month = (d) => { const [y, m] = d.split("-"); return `${MONTHS[m - 1]} ${y}`; };
const stamp = () => `hoy, ${Math.floor(S.clock / 60)}:${String(S.clock % 60).padStart(2, "0")}`;

/* ===== What each machine does, at any time ===== */
const isAt = (x, d) => (!x.from || x.from <= d) && (!x.to || x.to > d);
const spansAt = (d = TODAY, n = net()) => n.spans.filter((x) => isAt(x, d));
const doing = (id, d = TODAY, n = net()) => spansAt(d, n).filter((x) => x.m === id);
const before = (id, n = net()) => n.spans.filter((x) => x.m === id && x.to).sort((a, b) => (a.to < b.to ? 1 : -1));
const existsAt = (x, d) => !x.since || x.since <= d;
/** Each date where something changed opens a stretch. The last one is today's. */
function stretches(n = net()) {
  const dates = [...new Set([...n.spans.flatMap((x) => [x.from, x.to]), ...n.machines.map((x) => x.since)].filter(Boolean))].sort();
  return (dates.length ? dates : [TODAY]).map((d, i, all) => ({ from: d, to: all[i + 1] ?? null }));
}
const usersOf = (x, n = net(), d = TODAY) => (x.users === "home" ? n.machines.filter((y) => y.place === "home" && y.id !== x.m && existsAt(y, d)).map((y) => y.id) : (x.users ?? []).filter((id) => machine(id, n) && existsAt(machine(id, n), d)));
const usersText = (x, n = net()) => (x.users === "home" ? "Toda la casa" : x.users?.length ? list(x.users) : "No se sabe quién");
/** A change in sentences: what arrived, what stopped and what started. */
function changeAt(d, n = net()) {
  const say = (id) => `<b>${esc(id)}</b>`, out = [];
  const came = n.machines.filter((x) => x.since === d).map((x) => x.id);
  for (const id of came) { const starts = n.spans.filter((y) => y.m === id && y.from === d); out.push(`Llega ${say(id)}${starts.length ? `, con ${list(starts.map((y) => SERVICES[y.s].short))}` : ""}`); }
  for (const x of n.spans) if (x.to === d) { const starts = n.spans.filter((y) => y.m === x.m && y.from === d); out.push(`${say(x.m)} deja ${SERVICES[x.s].short}${starts.length ? ` y empieza con ${list(starts.map((y) => SERVICES[y.s].short))}` : ""}`); }
  for (const x of n.spans) if (x.from === d && !came.includes(x.m) && !n.spans.some((y) => y.m === x.m && y.to === d)) out.push(`${say(x.m)} empieza con ${SERVICES[x.s].short}`);
  return out;
}
/** Only what a project's own files say, and only while the machine still gives that. */
const dependents = (id) => (S.now === "casa" ? DEPENDS.filter((x) => x.m === id && doing(id).some((y) => y.s === x.s)) : []);
/** Projects that point to a machine for something that isn't written down there. */
const mismatch = () => (S.now === "casa" ? DEPENDS.filter((x) => !doing(x.m).some((y) => y.s === x.s)) : []);
const unknowns = () => net().machines.flatMap((x) => [!x.since && S.now === "casa" && `Desde cuándo está ${x.id}`, x.place === "home" && x.link === null && `Cómo se conecta ${x.id}`, !x.addr && x.kind !== "cloud" && `Qué dirección tiene ${x.id}`].filter(Boolean));

/* ===== Written down or checked ===== */
const levelOf = (id) => S.level[id] ?? 0;
const LEVELS = [["eye", "Mostrar"], ["radar", "Comprobar"], ["hand", "Actuar"]];
const topLevel = (x) => (canSsh(x) ? 2 : 1);
const reachable = () => net().machines.filter((x) => x.id !== HERE);
/** A time in little room: only the hour if it was today, only the day if it wasn't. The whole date is in the detail. */
const brief = (at) => (at.startsWith("hoy, ") ? at.slice(5) : at.split(",")[0]);
/** [tone, icon, in a few words]. The icon and the words always go together. */
function evidence(id) {
  if (id === HERE) return ["", "laptop", "Esta computadora"];
  const c = S.checks[id];
  if (S.checking.has(id)) return ["", "circle-dashed", "Comprobando"];
  if (c) { if (!c.ok) return ["error", "unplug", `No responde, ${brief(c.at)}`]; const bad = Object.entries(c.services ?? {}).find(([, ok]) => !ok); return bad ? ["error", "triangle-alert", `${SERVICES[bad[0]].short} no responde`] : S.moved[id] ? ["warning", "map-pin", `Contestó en .${octet(S.moved[id])}`] : isFull(id) ? ["warning", "hard-drive", `Disco al ${share(known(id).disk)} %`] : c.at.startsWith("hoy") ? ["ok", "circle-check", `Responde, ${brief(c.at)}`] : ["", "history", `Respondió ${brief(c.at)}`]; }
  return levelOf(id) ? ["", "circle-dashed", "Sin comprobar"] : ["", "pencil-line", "Solo anotado"];
}
const sign = ([tone, icon, text]) => `<span class="sign ${tone}">${I(icon, icon === "circle-dashed" && /^(Comprobando|Corre)/.test(text) ? "spin" : "")}<span>${text}</span></span>`;
const troubles = () => Object.keys(S.checks).filter((id) => evidence(id)[0] === "error");
function check(ids) {
  ids = ids.filter((id) => id !== HERE && levelOf(id)); if (!ids.length) return;
  const turn = S.turn; ids.forEach((id) => S.checking.add(id));
  setTimeout(() => {
    if (turn !== S.turn) return; S.clock++;
    for (const id of ids) {
      S.checking.delete(id); const ok = !S.down.has(id), was = S.checks[id];
      S.checks[id] = { ok, at: stamp(), last: ok ? stamp() : (was?.last ?? null), tries: ok ? 0 : (was?.tries ?? 0) + 1, back: ok && was && !was.ok ? was.last : null, services: ok ? Object.fromEntries(doing(id).filter((x) => SERVICES[x.s].port).map((x) => [x.s, !S.broken.has(`${id}:${x.s}`)])) : null };
    }
    if (S.act?.end === "cut" && ids.includes(S.act.m) && S.checks[S.act.m].ok) S.act.end = "late";
    draw();
  }, 900);
}

/* ===== What the application may do ===== */
function levelText(id, to) {
  const x = machine(id), gives = doing(id).filter((y) => SERVICES[y.s].port).map((y) => SERVICES[y.s].name);
  if (to === 1) return x.kind === "cloud" ? `Cuando tú lo pidas, mira si tus sitios en ${id} contestan. No entra a tu cuenta.` : `Cuando tú lo pidas, ${HERE} se conecta a ${id} y mira si responde${gives.length ? ` y si sigue dando ${list(gives)}` : ""}. ${canSsh(x) ? "También lee su sistema, disco, memoria, MAC y puertos" : "También lee su MAC y sus puertos"}. No cambia nada.`;
  return "Además, puede hacer lo que marques, y nada más.";
}
const SESSION = `Usa la sesión SSH que ${HERE} ya tiene. Aquí no se escribe, se ve ni se guarda ninguna contraseña o llave.`;
const KEPT = `Lo que permites se guarda en ${HERE}, no en el proyecto: un archivo o un agente no lo pueden cambiar.`;
const allowedText = () => { const n = [0, 1, 2].map((l) => reachable().filter((x) => levelOf(x.id) === l).length); return !n[1] && !n[2] ? "Solo muestra lo anotado" : [n[1] && `Comprueba ${plural(n[1], "equipo", "equipos")}`, n[2] && `${n[1] ? "actúa" : "Comprueba y actúa"} en ${n[2]}`].filter(Boolean).join(" y "); };
const restartable = (id) => doing(id).filter((x) => SERVICES[x.s].unit).map((x) => x.s);
Object.assign(DO, {
  /** Going up asks first. Going down happens at once, and a check that was already made keeps its date. */
  level(id, to) {
    to = +to; if (to === levelOf(id)) { S.perm = null; return; }
    if (to < levelOf(id)) { S.level[id] = to; delete S.allowed[id]; cutOff(id); S.perm = null; say(to ? `Ya no actúa en ${id}. Todavía puede comprobarlo.` : `Ya no se conecta a ${id}.`); } else S.perm = { m: id, to, allow: new Set(restartable(id)) };
    if (S.perm && !S.permOpen) S.sel = id; // in the table, the question opens in its own row
  },
  allow(s) { const a = S.perm.allow; a.has(s) ? a.delete(s) : a.add(s); },
  permit() { const { m, to, allow, then } = S.perm; S.level[m] = to; if (to === 2) S.allowed[m] = [...allow]; S.perm = null; say(to === 2 ? `Ya puede actuar en ${m}, si tú lo aceptas cada vez.` : `Ya puede comprobar ${m}. Todavía no se conecta: eso lo pides tú.`); if (then === "term" && allow.has("term")) DO.shell(m); if (then === "scripts" && allow.has("scripts")) { if (S.after) DO.ask(S.after, m); else if (!where(S.script).includes(m)) DO.place(m); } S.after = null; },
  noPermit() { S.perm = S.after = null; },
  revoke() { net().machines.forEach((x) => cutOff(x.id)); S.level = {}; S.allowed = {}; S.perm = null; say("Solo muestra lo anotado. Ya no se conecta a ningún equipo."); },
  check(id) { check(id ? [id] : reachable().map((x) => x.id)); },
});

/* ===== Writing down a change ===== */
const newDraft = (m) => ({ m, stops: [], starts: [], heirs: {}, when: "today", date: "2026-11-14", why: "" });
const draftDate = (d = S.draft) => (d.when === "today" ? TODAY : d.when === "date" ? d.date : null);
const hasDraft = (d = S.draft) => !!d && d.stops.length + d.starts.length > 0;
function draftProblem(d = S.draft) {
  if (!hasDraft(d)) return "Falta decir qué cambió.";
  if (d.when === "date" && (!d.date || d.date > TODAY)) return "Escoge una fecha que ya haya pasado.";
  const at = draftDate(d), late = d.stops.map((s) => doing(d.m, TODAY).find((x) => x.s === s)).find((x) => at && x?.from && x.from >= at);
  if (late) return `${d.m} empezó con ${SERVICES[late.s].short} el ${day(late.from)}. Escoge una fecha posterior.`;
  const open = d.stops.find((s) => !d.heirs[s]);
  return open ? `Falta decir quién queda con ${SERVICES[open].short}.` : "";
}
/** The network with the change on it. Nothing that was there is erased: what ends keeps its dates. */
function withDraft(n = net(), d = S.draft) {
  if (!hasDraft(d)) return n;
  const at = draftDate(d) ?? TODAY, sure = d.when !== "unknown", spans = n.spans.map((x) => (x.m === d.m && !x.to && d.stops.includes(x.s) ? { ...x, to: at } : x));
  for (const x of d.starts) spans.push({ m: d.m, s: x.s, from: at, to: null, users: x.users, unsure: !sure });
  for (const s of d.stops) { const to = d.heirs[s]; if (to && machine(to, n)) spans.push({ m: to, s, from: at, to: null, users: n.spans.find((x) => x.m === d.m && x.s === s && !x.to)?.users ?? null, unsure: !sure }); }
  return { ...n, spans, why: { ...n.why, [at]: d.why || n.why[at] || (sure ? "" : "No se sabe desde cuándo.") } };
}
/** What gets written, line by line. The shape of the file is only an example. */
function draftLines(d = S.draft) {
  const q = (s) => `"${s}"`, at = draftDate(d);
  return ["[[cambio]]", at ? `fecha = ${q(at)}` : "# fecha: no se sabe", `equipo = ${q(d.m)}`, d.stops.length && `deja = [${d.stops.map(q).join(", ")}]`, d.starts.length && `empieza = [${d.starts.map((x) => q(x.s)).join(", ")}]`, ...d.starts.map((x) => (x.users.length ? `usan_${x.s} = [${x.users.map(q).join(", ")}]` : `# quién usa ${x.s}: no se sabe`)), ...d.stops.map((s) => (machine(d.heirs[s]) ? `${s}_queda_en = ${q(d.heirs[s])}` : d.heirs[s] === "nobody" ? `# ${s}: ya nadie lo da` : `# ${s}: no se sabe quién lo da`)), d.why && `por_que = ${q(d.why)}`].filter(Boolean);
}
Object.assign(DO, {
  draft(m) { S.netOpen = false; S.draft = newDraft(m || S.sel || (machine("frambuesa") ? "frambuesa" : HERE)); S.sel = S.draft.m; S.at = null; S.act = S.perm = S.change = S.ask = null; S.permOpen = S.addrOpen = false; },
  noDraft() { S.draft = null; },
  keeps(s) { const d = S.draft; d.stops = d.stops.filter((x) => x !== s); delete d.heirs[s]; },
  stops(s) { const d = S.draft; if (!d.stops.includes(s)) d.stops.push(s); },
  starts(s, m) { const d = S.draft; if (m && m !== d.m) { if (hasDraft(d)) { say(`Primero termina el cambio de ${d.m}.`); return; } Object.assign(d, newDraft(m)); S.sel = m; } if (doing(d.m).some((x) => x.s === s)) { say(`${d.m} ya hace eso.`); return; } if (!d.starts.some((x) => x.s === s)) d.starts.push({ s, users: [] }); },
  unstart(s) { S.draft.starts = S.draft.starts.filter((x) => x.s !== s); },
  uses(s, id) { const x = S.draft.starts.find((y) => y.s === s); x.users = x.users.includes(id) ? x.users.filter((y) => y !== id) : [...x.users, id]; },
  heir(s, to) { S.draft.heirs[s] = to; },
  when(w) { S.draft.when = w; },
  save() { const d = S.draft; if (draftProblem(d)) return; S.nets[S.now] = withDraft(); S.draft = null; S.sel = d.m; delete S.checks[d.m]; say("Anotado. Todavía no se ha comprobado."); },
});
Object.assign(SET, { date(v) { S.draft.date = v; }, why(v) { S.draft.why = v; } });

/* ===== An action on a machine. Here nothing runs: each ending is prepared. ===== */
const PROPOSED = "hoy, 19:24";
const command = (s) => `sudo systemctl restart ${SERVICES[s].unit}`;
const actSteps = ({ m, s }) => [`Entrar a ${m}`, `Reiniciar ${SERVICES[s].unit}`, `Comprobar que ${SERVICES[s].short} responda`];
/** Per step: done, now, bad, lost or waiting. */
function stepState(i) { const a = S.act; if (a.phase === "running") return i < a.step ? "done" : i === a.step ? "now" : "next"; if (a.end === "ok") return "done"; if (a.end === "fail") return i < 2 ? "done" : "bad"; return i === 0 ? "done" : i === 1 ? "lost" : a.end === "late" ? "done" : "next"; }
const sent = () => (S.act.step ? "Ya se mandó: cerrar esta ventana no lo detiene." : "Todavía no se manda la orden.");
const STEP_ICON = { done: ["circle-check", "Listo"], now: ["circle-dashed", "En curso"], bad: ["circle-x", "Falló"], lost: ["circle-help", "No se sabe"], next: ["minus", "No llegó a esto"] };
function whyNot(id, s) {
  if (S.checks[id] && !S.checks[id].ok) return `No se puede reiniciar: ${id} no responde.`;
  if (levelOf(id) < 2) return "Reiniciar no está permitido en este equipo.";
  return (S.allowed[id] ?? []).includes(s) ? "" : `Reiniciar ${SERVICES[s].short} no está permitido.`;
}
function finish(end) {
  const a = S.act; a.phase = "done"; a.end = end; a.at = stamp();
  const services = { ...(S.checks[a.m]?.services ?? {}), [a.s]: end === "ok" };
  if (end !== "cut") S.checks[a.m] = { ok: true, at: a.at, last: a.at, services }; else delete S.checks[a.m];
  if (end === "fail") S.broken.add(`${a.m}:${a.s}`); else S.broken.delete(`${a.m}:${a.s}`);
  S.log.unshift({ p: S.now, m: a.m, at: a.at, end, text: `${{ ok: "Se reinició", fail: "No volvió después de reiniciar", cut: "No se sabe si reinició" }[end]}: ${SERVICES[a.s].name}`, by: a.by });
}
function runAct() {
  const turn = S.turn, a = S.act, next = () => { if (turn !== S.turn || S.act !== a) return; a.step++; S.clock += a.step === 1 ? 1 : 0; if (a.step >= 3 || (S.ending === "cut" && a.step === 2)) { finish(S.ending); S.ending = "ok"; } else setTimeout(next, 1100); draw(); };
  setTimeout(next, 1100);
}
Object.assign(DO, {
  act(m, s) { if (whyNot(m, s)) return; S.act = { m, s, by: null, phase: "review", step: 0 }; S.sel = m; S.at = S.perm = S.ask = null; S.permOpen = S.addrOpen = false; S.tab = null; },
  run() { S.act.phase = "running"; runAct(); },
  noAct() { if (S.act?.phase === "running") return; S.act = null; },
});
