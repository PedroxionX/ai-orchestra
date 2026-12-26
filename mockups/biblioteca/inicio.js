"use strict";
const ESCENAS = {
  biblioteca: ["Biblioteca", {}], comentar: ["Comentar y corregir", { open: "calendario", v: 3 }], tiempo: ["Una versión anterior", { open: "calendario", v: 2 }], comparar: ["Comparar", { open: "calendario", v: 3, compare: true, split: 46 }], espera: ["En corrección", { open: "aviso", v: 2 }], aprobado: ["Aprobado", { open: "tarifas", v: 3 }],
  propuestas: ["Propuestas", { view: "proposals" }],
};
function fit() {
  const st = $("#stage"), f = $("#fit"); if (st && f) { const k = Math.min((st.clientWidth - 32) / 1200, (st.clientHeight - 32) / 720); f.style.setProperty("--k", k); f.style.width = `${1200 * k}px`; f.style.height = `${720 * k}px`; }
  document.querySelectorAll(".thumb, .mini").forEach((t) => t.style.setProperty("--k", t.clientWidth / 1200));
}
function draw() {
  const y = ["#wall", "#side", "#text"].map((q) => [q, $(q)?.scrollTop ?? 0]), x = $("#track")?.scrollLeft ?? 0, f = document.activeElement, id = f?.id, at = f?.selectionStart, key = f?.dataset?.do && `[data-do="${f.dataset.do}"][data-a="${f.dataset.a ?? ""}"]`;
  document.documentElement.className = S.dark ? "dark" : "light";
  const m = S.open && one();
  $("#meta").innerHTML = `<div class="set">${Object.entries(ESCENAS).map(([k, [n]]) => `<button data-do="scene" data-a="${k}" aria-pressed="${S.scene === k}">${n}</button>`).join("")}</div>${m && m.state === "waiting" ? `<div class="set"><button class="arrive" data-do="arrive">Hacer que llegue la versión ${last(m) + 1}</button></div>` : ""}<div class="set"><button data-do="dark" data-a="" aria-pressed="${!S.dark}">Claro</button><button data-do="dark" data-a="1" aria-pressed="${S.dark}">Oscuro</button></div>`;
  $("#app").innerHTML = (m ? full(m) : topbar() + (S.view === "mockups" ? wall() : tray())) + (S.toast ? `<p class="toast" role="status">${esc(S.toast)}${S.undo ? '<button data-do="undo">Deshacer</button>' : ""}</p>` : "");
  fit(); y.forEach(([q, v]) => { if ($(q)) $(q).scrollTop = v; }); if ($("#track")) { $("#track").scrollLeft = x; $('.stop[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  const back = id ? $(`#${id}`) : key ? $(key) : null; if (back) { back.focus({ preventScroll: true }); if (id && at != null && back.setSelectionRange && back.type !== "range") back.setSelectionRange(at, at); }
}
let timer = 0;
const say = (text, undo = null) => { S.toast = text; S.undo = undo; clearTimeout(timer); timer = setTimeout(() => { S.toast = ""; S.undo = null; draw(); }, 6000); };
const goTo = (v) => { const m = one(); S.v = Math.max(1, Math.min(last(m), v)); S.pin = null; S.pointing = false; };
/** Cambia algo de un mockup y sabe regresarlo. */
const change = (m, what) => { const old = Object.fromEntries(Object.keys(what).map((k) => [k, m[k]])); Object.assign(m, what); return () => Object.assign(m, old); };
const decide = (text) => { const p = prop(), all = S.props, i = all.indexOf(p); S.props = all.filter((x) => x !== p); S.at = (S.props[i] ?? S.props.at(-1))?.id; Object.assign(S, { opt: 0, unfolded: [], editing: null }); say(text(p), () => { S.props = all; S.at = p.id; }); };
const DO = {
  scene: (a) => { Object.assign(S, FRESH(), { scene: a, view: "mockups", toast: "", undo: null }, ESCENAS[a][1]); }, dark: (a) => { S.dark = !!a; }, same: (a) => say(a), view: (a) => { S.view = a; }, filter: (a) => { S.filter = a; }, tab: (a) => { S.tab = a; },
  open: (a) => { Object.assign(S, { open: a, v: last(one(a)), compare: false, tab: "notes", asking: false, pin: null, pointing: false }); }, close: () => { Object.assign(S, { open: "", asking: false, pointing: false, pin: null }); },
  ver: (a) => goTo(+a), step: (a) => goTo(S.v + +a), compare: () => { S.compare = !S.compare; S.pointing = false; },
  point: () => { if (S.pin) S.pin = null; else { S.pointing = !S.pointing; S.compare = false; } },
  note: () => { const m = one(); m.versions[S.v - 1].notes.push({ text: m.draft.trim(), ...S.pin }); m.draft = ""; S.pin = null; setTimeout(() => { const s = $("#side"); if (s) s.scrollTop = s.scrollHeight; $("#draft")?.focus(); }); },
  erase: (a) => { const l = one().versions[S.v - 1].notes, [n] = l.splice(+a, 1); say("Se borró el comentario.", () => l.splice(+a, 0, n)); }, lit: (a) => { S.tab = "notes"; setTimeout(() => { const n = $(`#side .notes:last-of-type #n${a}`) ?? $(`#n${a}`); n?.scrollIntoView({ block: "center" }); n?.classList.add("lit"); }); },
  copy: () => { const m = one(), text = forAgent(m), sent = m.state === "pending"; if (sent) m.state = "waiting"; const ok = sent ? "Copiado. Pégalo en tu agente." : "Copiado."; Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => say(ok), () => say(sent ? "Pasó a En corrección. Aquí no se pudo copiar; en la aplicación, sí." : "Aquí no se pudo copiar. En la aplicación, sí.")).then(draw); },
  arrive: () => { const m = one(), before = m.versions.at(-1).notes; before.forEach((n, i) => { n.did ??= m.next?.did[i] ?? "Aquí tu agente dice qué hizo."; }); m.versions.push({ when: "ahora", notes: [] }); if (m.id === "calendario" && last(m) > 4) m.versions.at(-1).when = "ahora"; m.state = "pending"; S.v = last(m); S.tab = "notes"; say(`Llegó la versión ${S.v}.`); },
  approve: () => { const m = one(), undo = change(m, { state: "approved", approved: S.v }); S.v = last(m); say(`Aprobaste la versión ${m.approved}.`, undo); }, ask: () => { S.asking = !S.asking; if (S.asking) setTimeout(() => $("#why")?.focus()); },
  discard: () => { const undo = change(one(), { state: "discarded", why: S.why.trim() }); Object.assign(S, { open: "", asking: false, why: "" }); say("Pasó a Descartados.", undo); }, back: () => say("Volvió a Por revisar.", change(one(), { state: "pending" })), undo: () => { S.undo(); S.toast = ""; S.undo = null; },
  pick: (a) => { Object.assign(S, { at: a, opt: 0, unfolded: [], editing: null }); }, opt: (a) => { Object.assign(S, { opt: +a, unfolded: [], editing: null }); }, whole: (a) => { S.whole = !!a; }, unfold: (a) => { S.unfolded.push(a); },
  accept: () => decide((p) => `Aceptaste «${p.title}».`), reject: () => decide((p) => `Rechazaste «${p.title}». Tu versión sigue igual.`),
  edit: () => { S.editing = prop().options[S.opt].lines.filter(([k]) => k !== "-").map(([, t]) => t).join("\n"); setTimeout(() => $("#edit")?.focus()); }, stop: () => { S.editing = null; },
  save: () => { const p = prop(), o = p.options[S.opt], now = S.editing.split("\n"), old = o.lines.filter(([k]) => k !== "+").map(([, t]) => t); o.lines = diff(old, now); p.stale = false; S.editing = null; say("Corregiste la propuesta. Tu archivo sigue igual."); },
};
/** Lo que cambia entre dos textos, por líneas. */
function diff(a, b) { const t = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0)); for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]); const out = []; let i = 0, j = 0; while (i < a.length || j < b.length) { if (i < a.length && j < b.length && a[i] === b[j]) { out.push(["=", a[i++]]); j++; } else if (i < a.length && (j === b.length || t[i + 1][j] >= t[i][j + 1])) out.push(["-", a[i++]]); else out.push(["+", b[j++]]); } return out; }
document.addEventListener("click", (e) => {
  const spot = S.pointing && e.target.closest("#fit");
  if (spot) { const r = spot.getBoundingClientRect(), text = e.target.textContent.trim().replace(/\s+/g, " "); S.pin = { x: ((e.clientX - r.x) / r.width) * 100, y: ((e.clientY - r.y) / r.height) * 100, at: text && text.length < 48 ? text : "ese lugar" }; S.pointing = false; S.tab = "notes"; draw(); $("#draft")?.focus(); return; }
  const b = e.target.closest("[data-do]"); if (b) { DO[b.dataset.do](b.dataset.a); draw(); }
});
document.addEventListener("input", (e) => { const t = e.target; if (t.id === "split") { S.split = +t.value; $(".before").style.clipPath = `inset(0 ${100 - S.split}% 0 0)`; $(".cut-line").style.left = `${S.split}%`; } else if (t.id === "draft") { one().draft = t.value; $('[data-do="note"]').disabled = !t.value.trim(); } else if (t.id === "why") S.why = t.value; else if (t.id === "edit") S.editing = t.value; else if (t.id === "q") { S.q = t.value; draw(); } });
document.addEventListener("keydown", (e) => {
  const typing = /TEXTAREA|INPUT/.test(e.target.tagName), by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (e.key === "Escape") { if (S.asking) S.asking = false; else if (S.pointing || S.pin) { S.pointing = false; S.pin = null; } else if (S.open) S.open = ""; else return; draw(); }
  else if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.id === "draft" && one().draft.trim()) { DO.note(); draw(); }
  else if (!typing && by && S.open && /Left|Right/.test(e.key)) { goTo(S.v + by); draw(); }
  else if (!typing && by && !S.open && S.view === "proposals" && /Up|Down/.test(e.key)) { const i = S.props.indexOf(prop()) + by; if (S.props[i]) { e.preventDefault(); DO.pick(S.props[i].id); draw(); } }
});
/* Arrastrar sobre la línea de tiempo pasa de una versión a otra. */
let dragging = false;
const near = (x) => { const l = [...document.querySelectorAll(".stop[data-v]")].map((s) => { const r = s.getBoundingClientRect(); return [Math.abs(r.x + r.width / 2 - x), +s.dataset.v]; }).sort((a, b) => a[0] - b[0]); if (l[0] && l[0][1] !== S.v) { goTo(l[0][1]); draw(); } };
document.addEventListener("pointerdown", (e) => { if (e.target.closest("#track")) { dragging = true; near(e.clientX); } });
document.addEventListener("pointermove", (e) => { if (dragging) near(e.clientX); else { const t = e.target.closest?.(".card")?.querySelector("[data-thumb]"); if (t) { const m = one(t.dataset.thumb), r = t.getBoundingClientRect(), v = Math.max(1, Math.min(last(m), Math.ceil(((e.clientX - r.x) / r.width) * last(m)))); if (+t.firstElementChild.dataset.v !== v) { t.innerHTML = pagina(m.id, v); t.parentElement.querySelectorAll(".dots i:not(.soon)").forEach((d, i) => d.classList.toggle("on", i + 1 === v)); } } } });
document.addEventListener("pointerup", () => { dragging = false; });
document.addEventListener("pointerout", (e) => { const c = e.target.closest?.(".card"); if (c && !c.contains(e.relatedTarget)) { const t = c.querySelector("[data-thumb]"), m = one(t.dataset.thumb); t.innerHTML = pagina(m.id, last(m)); c.querySelectorAll(".dots i:not(.soon)").forEach((d, i) => d.classList.toggle("on", i + 1 === last(m))); } });
addEventListener("resize", fit);
const [scene, mode] = location.hash.slice(1).split("/"); S.dark = mode ? mode === "oscuro" : matchMedia("(prefers-color-scheme: dark)").matches; DO.scene(ESCENAS[scene] ? scene : "biblioteca"); draw(); document.fonts?.ready.then(fit);
