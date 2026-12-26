"use strict";
/* Lo que comparten las tres vistas: leer las corridas, saber en qué va cada cosa, armar el texto y la barra de arriba. */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const I = (n, c = "") => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const base = (path) => path.split("/").at(-1);
/** El nombre de una prueba, en palabras. No se inventa nada: sale de cómo la llamaron. */
const words = (name) => { const w = name.replace(/^test_?/, "").replace(/_/g, " ").replace(/([a-záéíóúñ])([A-Z0-9])/g, "$1 $2").replace(/([0-9])([A-Za-z])/g, "$1 $2").trim(); return w.charAt(0).toUpperCase() + (/ /.test(name) ? w.slice(1) : w.slice(1).toLowerCase()); };

const S = { view: "corridas", scene: "fallas", dark: false, test: null, source: null, change: null, run: null, open: new Set(), only: false, menu: false, settings: false, off: false, pieces: ["tdd"], exact: false, added: [], tidy: {}, writing: false, kind: "nuevo", draft: "", at: null, toast: "" };

/* ===== Leer el proyecto de cada situación ===== */
const memory = {};
function project() {
  if (memory[S.scene]) return memory[S.scene];
  const [, name] = ESCENAS[S.scene], many = S.scene === "bien", none = S.scene === "nada", unread = S.scene === "falta";
  let runs = CORRIDAS, files = ARCHIVOS, sources = FUENTES, changes = CAMBIOS;
  if (many) {
    const at = [["Ayer", "22:41"], ["Ayer", "22:58"], ["Hoy", "9:12"], ["Hoy", "9:30"], ["Hoy", "11:47"], ["Hoy", "12:06"]];
    runs = at.map(([day, time], id) => ({ id, day, time, date: day === "Hoy" ? "2026-12-25" : "2026-12-24", folder: id % 2 ? "ui" : "todo", changed: [] }));
    files = MUCHAS.map(([path, names]) => { const ui = path.startsWith("ui/"), its = runs.filter((r) => (r.folder === "ui") === ui); return { path, folder: ui ? "ui" : "todo", lang: ui ? "TS" : "Rs", tone: ui ? "blue" : "orange", covers: [], tests: names.map((n, i) => ({ name: n, line: 10 + i * 14, code: [], res: Object.fromEntries(its.map((r) => [r.id, path === "core/src/pending.rs" || (path === "core/tests/proposals.rs" && i === 1 && r.id === 0) ? "f" : "p"])) })) }; });
    const by = {}; for (const [f, t] of CODIGO) { const k = f.split("/")[0]; (by[k] ??= []).push([f, t]); }
    sources = Object.entries(by); changes = [];
  }
  if (none) { runs = []; files = []; changes = []; sources = [["scripts", "GD", "green", ["jugador.gd"]], ["scripts/combate", "C#", "plum", ["Enemigo.cs", "Entidad.cs"]]]; }
  if (S.scene === "primera") { runs = runs.filter((r) => [5, 7, 8].includes(r.id)); changes = changes.filter((c) => ["alta", "ocupados", "aviso"].includes(c.id)).map((c) => ({ ...c, broke: undefined })); }
  if (unread) { runs = []; files = files.map((f) => ({ ...f, tests: f.tests.map((t) => ({ ...t, res: {}, said: "" })) })); }
  files.forEach((f) => f.tests.forEach((t) => { t.file = f; t.id = `${f.path}:${t.name}`; }));
  return (memory[S.scene] = { name, many, none, unread, old: S.scene === "viejo", runs, files, sources, changes, tests: files.flatMap((f) => f.tests) });
}
const seen = (t) => project().runs.filter((r) => t.res[r.id]).map((r) => [r, t.res[r.id]]);
const last = (t) => seen(t).at(-1)?.[1] ?? null;
/** Se rompió: antes pasaba. Falla: nunca ha pasado. La diferencia sale de las corridas guardadas. */
const stateOf = (t) => { const l = last(t), old = project().old; return l === "f" ? (seen(t).some(([, x]) => x === "p") ? ["broke", old ? "Estaba rota" : "Se rompió"] : ["fails", old ? "Fallaba" : "Falla"]) : l === "p" ? ["pass", old ? "Pasaba" : "Pasa"] : l === "s" ? ["skip", "Se salta"] : ["none", "No se sabe"]; };
const failing = () => project().tests.filter((t) => last(t) === "f").sort((a, b) => (stateOf(a)[0] === "broke" ? 0 : 1) - (stateOf(b)[0] === "broke" ? 0 : 1));
const testNamed = (name) => project().tests.find((t) => t.name === name);
const runText = (r) => `${r.day.toLowerCase()} a las ${r.time}`;
const orderFor = (folder) => (folder === "todo" ? "cargo test" : folder === "ui" ? "npm test" : ORDEN[folder]);

/* ===== En qué paso va un cambio ===== */
const PASOS = {
  escribir: ["Escribir la prueba", "flask-conical", 0], comprobar: ["Revisar la prueba", "flask-conical", 0], pasar: ["Hacer que pase", "hammer", 1], arreglar: ["Arreglar", "hammer", 1], ordenar: ["Ordenar el código", "brush-cleaning", 2], listo: ["Terminado", "check", 3], correr: ["Correr las pruebas", "refresh-cw", 1],
};
const changes = () => [...project().changes, ...S.added.filter((c) => c.scene === S.scene)];
function stepOf(c) {
  const t = c.test && testNamed(c.test), old = project().old, unread = project().unread;
  const go = (step, why, short = why) => ({ step, why, short, test: t });
  if (!t) return go("escribir", c.kind === "falla" ? "Primero, una prueba que repita la falla." : "Todavía no tiene prueba.");
  if (unread) return go("correr", "Ya tiene prueba, pero no hay ningún reporte que diga cómo salió.", "Tiene prueba y no hay reporte");
  const list = seen(t), red = list.find(([, x]) => x === "f"), green = red && list.find(([r, x]) => x === "p" && r.id > red[0].id);
  if (old && CAMBIADOS[c.folder]) return go("correr", `${CAMBIADOS[c.folder].join(" y ")} cambió después de la última corrida. No se sabe si sigue igual.`, "El código cambió después");
  if (!red && !project().runs.some((r) => r.folder === t.file.folder && !r.broken && r.id < list[0][0].id)) return go("ordenar", "Ya pasaba en la primera corrida guardada. No se sabe si antes falló.", "Ya pasaba");
  if (!red) return go("comprobar", "Pasó desde la primera vez. Una prueba que nunca ha fallado puede no estar comprobando nada.", "Nunca ha fallado");
  if (!green) return go("pasar", c.kind === "falla" ? `La prueba ya repite la falla: falló ${runText(red[0])}.` : `La prueba falló ${runText(red[0])}, como debía. Falta el código.`, `${plural(list.length, "corrida", "corridas")} en rojo`);
  if (c.tidy || S.tidy[c.id]) return go("listo", "Falló, pasó y se ordenó sin romperse.", "Falló, pasó y se ordenó");
  return go("ordenar", `Pasó ${runText(green[0])}. Es el momento de ordenar, con la prueba cuidando que nada cambie.`, `Pasó ${runText(green[0])}`);
}
const SHELVES = [["En curso", (s) => !["escribir", "listo"].includes(s)], ["Por empezar", (s) => s === "escribir"], ["Terminados", (s) => s === "listo"]];
const shelved = () => SHELVES.map(([name, is]) => [name, changes().filter((c) => is(stepOf(c).step))]).filter(([, l]) => l.length);

/* ===== El texto para el agente ===== */
const said = (t) => (t.said ? `\n\nEsto dijo la herramienta:\n${t.said.split("\n").map((l) => `> ${l}`).join("\n")}` : "");
/** Las órdenes exactas para correr las pruebas de una carpeta y guardar su reporte. Cada herramienta lo deja a su manera. */
const save = (folder, change) => ({ [R]: ["./gradlew test", "ai-orchestra tests --save"], [T]: ["pytest --junitxml=../../.ai-orchestra/pruebas/nuevo.xml", "ai-orchestra tests --save"], [W]: ["NODE_OPTIONS=--test-reporter=junit npm test -s | ai-orchestra tests --save -"], ui: ["NODE_OPTIONS=--test-reporter=junit npm test -s | ai-orchestra tests --save -"], todo: ["cargo test 2>&1 | ai-orchestra tests --save -"] })[folder]?.map((l, i, all) => `    ${l}${change && i === all.length - 1 ? ` --change ${change}` : ""}`).join("\n");
const ends = (folder, change) => (save(folder) ? `\n\nAl terminar, corre las pruebas${folder === "todo" ? "" : ` en \`${folder}\``} y guarda el reporte:\n${save(folder, change)}` : "\n\nAl terminar, corre las pruebas y guarda el reporte. `ai-orchestra tests` dice cómo.");
function taskFor(it) {
  if (it.run) return `Corre las pruebas del proyecto y guarda el reporte de cada una. Todavía no corrijas nada.\n\n${(project().many ? ["todo", "ui"] : [R, T, W]).map((f) => `En ${f === "todo" ? "la raíz" : `\`${f}\``}:\n${save(f)}`).join("\n\n")}\n\nAl final dime cuántas pasaron y cuáles fallaron.`;
  if (it.first) return "Este proyecto no tiene pruebas. Dime con qué herramienta conviene probarlo, por qué y qué habría que instalar. Propón también cuáles serían las primeras tres pruebas.\n\nNo instales ni escribas nada hasta que te conteste.";
  if (it.source) return `Ninguna prueba nombra \`${it.source}\`. Léelo y dime qué convendría comprobar primero y por qué.\n\nCuando te diga cuál, escribe solo esa prueba.${ends(it.folder)}`;
  if (it.test && !it.change) {
    const t = it.test, l = seen(t), was = l.filter(([, x]) => x === "p").at(-1), at = l.find(([r]) => was && r.id > was[0].id);
    return `${project().old && CAMBIADOS[t.file.folder] ? `El código cambió después de la última corrida. Corre primero \`${orderFor(t.file.folder)}\` en \`${t.file.folder}\`. Si ya pasa, dímelo y no cambies nada.\n\n` : ""}Arregla lo que hace fallar \`${t.name}\`, en \`${t.file.path}\`, línea ${t.line}.${said(t)}${was ? `\n\nPasaba ${runText(was[0])}. Después cambió ${at[0].changed.map((c) => `\`${c}\``).join(" y ")}.` : ""}\n\nCorrige el código, no la prueba. Si la que está mal es la prueba, dímelo antes de cambiarla.${ends(t.file.folder)}`;
  }
  const c = it.change, s = stepOf(c), t = s.test;
  return {
    escribir: () => (c.kind === "falla" ? `Hay una falla: ${c.text}.\n\nEscribe una prueba que la repita. Córrela y comprueba que falla por eso. Todavía no corrijas el código.${ends(c.folder, 7)}` : `Vamos a construir esto: ${c.text}.\n\nEscribe solo la prueba, todavía no el código. Córrela y comprueba que falla porque falta hacerlo, no por un error al escribirla.${ends(c.folder, 7)}`),
    comprobar: () => `Revisa \`${t.name}\`, en \`${t.file.path}\`. Debería comprobar esto: ${c.text}.\n\nPasó desde la primera vez, así que puede no estar comprobando nada. Corrígela para que falle si el código está mal, y demuéstramelo. No cambies el código.${ends(c.folder)}`,
    pasar: () => `Haz que pase \`${t.name}\`, en \`${t.file.path}\`. Comprueba esto: ${c.text}.${said(t)}${c.broke && last(testNamed(c.broke)) === "f" ? `\n\nOjo: en el último intento se rompió \`${c.broke}\`. Al terminar deben pasar las dos.` : ""}\n\nHaz lo mínimo y no cambies la prueba.${ends(c.folder)}`,
    ordenar: () => `\`${t.name}\` ya pasa. Ordena \`${c.code}\` sin cambiar lo que hace: nombres claros, nada repetido y nada de más.\n\nSi ya está bien, dímelo y no lo toques.${ends(c.folder)}`,
    correr: () => `Corre las pruebas en \`${c.folder}\` y guarda el reporte. Todavía no cambies nada.\n\n${save(c.folder)}\n\nDespués dime cómo salió \`${t.name}\`.`,
    listo: () => "",
  }[s.step]();
}
const parts = (it) => { const text = taskFor(it); return text ? [{ tag: "tarea", purpose: "tarea", text }, ...(it.run || it.first ? [] : S.pieces).map((n) => ({ tag: `${PIEZAS[n].purpose} pieza="${n}"`, purpose: PIEZAS[n].purpose, text: PIEZAS[n].text }))] : []; };
const exact = (it) => `<div class="exact">${parts(it).map((x) => `<div data-purpose="${x.purpose}"><b>&lt;${esc(x.tag)}&gt;</b>\n${esc(x.text)}\n<b>&lt;/${x.tag.split(" ")[0]}&gt;</b></div>`).join("\n")}</div>`;
const pieces = () => `<div class="picks" role="group" aria-label="Piezas que lleva el texto">${Object.entries(PIEZAS).map(([n, x]) => `<button data-do="piece" data-a="${n}" data-purpose="${x.purpose}" aria-pressed="${S.pieces.includes(n)}" title="${x.about}">${I(S.pieces.includes(n) ? "check" : "plus")}${n}</button>`).join("")}</div>`;
const copy = (wide = "") => `<button class="btn primary ${wide}" data-do="copy">${I("copy")}Copiar para tu agente</button><button class="btn plain" data-do="same" data-a="Se abriría en el Cuaderno, para ajustarlo.">${I("book-open")}Abrir en el Cuaderno</button>`;

/* ===== Partes que se repiten ===== */
const MARK = { f: ["x", "Falló"], p: ["check", "Pasó"], s: ["minus", "Se saltó"] };
const mark = (x, extra = "") => `<span class="mark ${x ?? "none"} ${project().old ? "old" : ""}" role="img" aria-label="${MARK[x]?.[1] ?? "No se sabe"}">${x ? I(MARK[x][0]) : ""}${extra}</span>`;
const stateTag = (t) => { const [k, name] = stateOf(t); return `<span class="state ${k} ${project().old ? "old" : ""}">${name}</span>`; };
const badge = (lang, tone) => `<span class="lang" style="--tone:var(--${tone})">${lang}</span>`;
const codeOf = (t) => (t.code.length ? `<div class="source"><header><code>${esc(base(t.file.path))}</code><button class="link" data-do="same" data-a="Se abriría el archivo en esa línea, como hoy en Proyecto.">Línea ${t.line}</button></header><ol>${t.code.map(([n, l]) => `<li class="${n === t.line && last(t) === "f" ? "bad" : ""}"><i>${n}</i><span>${esc(l)}</span></li>`).join("")}</ol></div>` : "");
const saidBox = (t) => (t.said && last(t) === "f" ? `<pre class="said">${esc(t.said)}</pre>` : "");
/** Desde cuándo falla y qué cambió justo antes: lo que ayuda a encontrar la causa. */
function since(t) {
  const l = seen(t); if (!l.length) return "";
  if (last(t) !== "f") return last(t) === "s" ? "La herramienta la salta porque así está escrita. No cuenta como que pasa." : l.some(([, x]) => x === "f") ? `Falló por última vez ${runText(l.filter(([, x]) => x === "f").at(-1)[0])} y desde entonces pasa.` : `No ha fallado en ${l.length === 1 ? "la corrida guardada" : `las ${l.length} corridas guardadas`}.`;
  const was = l.filter(([, x]) => x === "p").at(-1); if (!was && project().runs.filter((r) => r.folder === t.file.folder).length === 1) return "Falla en la única corrida guardada. Todavía no se sabe si antes pasaba."; if (!was) return `Falla desde que se escribió, ${runText(l[0][0])}. Es normal si todavía se está construyendo.`;
  const at = l.find(([r]) => r.id > was[0].id)[0]; return `Pasaba ${runText(was[0])} y falló ${runText(at)}. Entre las dos cambió <code>${at.changed.join("</code> y <code>")}</code>.`;
}
const oldTip = () => (project().old ? `<div class="tip oldtip">${I("triangle-alert")}<span class="grow"><b>El código cambió después de la última corrida.</b> Cambiaron <code>calculadora_de_tarifas.py</code>, <code>modelos.py</code> y <code>ReservaService.java</code>. Lo que ves es de antes.</span><button class="btn small" data-do="rerun">Preparar otra corrida</button></div>` : "");

/* ===== El reporte de una corrida: el .md, fácil de leer ===== */
function reportOf(run) {
  const list = project().files.filter((f) => f.folder === run.folder).flatMap((f) => f.tests).filter((t) => t.res[run.id]), by = (x) => list.filter((t) => t.res[run.id] === x), order = orderFor(run.folder), name = run.folder === "todo" ? "todo el proyecto" : run.folder;
  const path = `.ai-orchestra/pruebas/${run.date}-${run.time.replace(":", "").padStart(4, "0")}-${base(run.folder)}.md`;
  const line = (t) => `- ${t.name}`, head = [`# Pruebas de ${name}`, "", `- Cuándo: ${run.date}, ${run.time}`, `- Orden: \`${order}\``];
  if (run.broken) return { path, md: [...head, `- Cambió desde la anterior: ${run.changed.map((c) => `\`${c}\``).join(", ")}`, "", "No compiló. No se corrió ninguna prueba.", "", "## Esto dijo la herramienta", "", "```", run.broken, "```"].join("\n") };
  return { path, list, by, md: [...head, `- Código: \`d80cd09\`, con cambios sin guardar en Git`, ...(run.changed.length ? [`- Cambió desde la anterior: ${run.changed.map((c) => `\`${c}\``).join(", ")}`] : []), `- Salió de: ${project().many ? (run.folder === "ui" ? "el XML que deja Node" : "la salida de cargo") : SALE[run.folder]}`, "", !by("f").length && !by("s").length ? `Las ${list.length} pasaron.` : `${plural(by("p").length, "pasó", "pasaron")}, ${plural(by("f").length, "falló", "fallaron")}${by("s").length ? ` y ${plural(by("s").length, "se saltó", "se saltaron")}` : ""}.`,
    ...(by("f").length ? ["", "## Fallaron", ...by("f").flatMap((t) => ["", `### ${t.name}`, `\`${t.file.path}:${t.line}\``, ...(t.said ? ["```", t.said, "```"] : [])])] : []), ...(by("s").length ? ["", "## Se saltaron", "", ...by("s").map(line)] : []), "", "## Pasaron", "", ...by("p").slice(0, 60).map(line), ...(by("p").length > 60 ? [`- y ${by("p").length - 60} más`] : [])].join("\n") };
}
const tick = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
function mdHtml(md) {
  const out = []; let pre = null;
  for (const l of md.split("\n")) {
    if (l === "```") { if (pre) { out.push(`<pre class="said">${esc(pre.join("\n"))}</pre>`); pre = null; } else pre = []; continue; }
    if (pre) { pre.push(l); continue; }
    if (!l) continue;
    const h = /^(#+) (.*)/.exec(l); out.push(h ? `<h${h[1].length}>${tick(h[2])}</h${h[1].length}>` : l.startsWith("- ") ? `<div class="li"><i></i><span>${tick(l.slice(2)).replace(/^([^:<]{4,26}):/, "<b>$1:</b>")}</span></div>` : `<p>${tick(l)}</p>`);
  }
  return `<div class="doc">${out.join("")}</div>`;
}
const reportBody = (run) => { const r = reportOf(run); return S.exact ? `<div class="exact">${esc(r.md)}</div>` : mdHtml(r.md); };
const formats = () => `<div class="seg" role="group" aria-label="Cómo verlo"><button data-do="exact" data-a="" aria-pressed="${!S.exact}">Con formato</button><button data-do="exact" data-a="1" aria-pressed="${S.exact}">Texto exacto</button></div>`;

/* ===== Escribir un cambio nuevo ===== */
const composer = () => { const c = { kind: S.kind, text: S.draft.trim() || (S.kind === "falla" ? "(aquí va qué pasa y qué debería pasar)" : "(aquí va lo que debe pasar)"), folder: project().none ? "scripts" : T, scene: S.scene }; return { c, html: `<div class="seg" role="group" aria-label="Qué es"><button data-do="kind" data-a="nuevo" aria-pressed="${S.kind === "nuevo"}">${I("sparkles")}Algo nuevo</button><button data-do="kind" data-a="falla" aria-pressed="${S.kind === "falla"}">${I("bug")}Una falla</button></div><textarea class="field" id="draft" rows="3" aria-label="${S.kind === "falla" ? "Qué pasa y qué debería pasar" : "Qué debe pasar"}" placeholder="${S.kind === "falla" ? "Qué pasa y qué debería pasar. Por ejemplo: al cancelar dos veces se cobra doble, y debería cobrar una" : "Qué debe pasar, en tus palabras. Por ejemplo: cancelar tarde cobra una noche"}">${esc(S.draft)}</textarea>` }; };

/* ===== La barra de arriba, Ajustes y lo que no cambia ===== */
const SECTIONS = [["Proyecto", "boxes"], ["Cuaderno", "book-open"], ["Arquitectura", "workflow"], ["Specs", "clipboard-check"], ["Pruebas", "flask-conical"]];
const topbar = () => { const n = failing().length; return `<header class="topbar"><div><button class="glass bar project" data-do="menu" aria-expanded="${S.menu}">${I("folder-open")}<b>${project().name}</b>${I("chevron-down")}<span class="tag">${I("lock")}Solo lectura</span></button>${S.menu ? `<div class="menu" style="top:54px;left:0"><button data-do="settings">${I("settings-2")}<span><b>Ajustes</b><small>Modo, paleta y qué secciones se ven</small></span></button></div>` : ""}</div>
<nav class="glass bar" aria-label="Secciones">${SECTIONS.filter(([s]) => s !== "Pruebas" || !S.off).map(([s, icon]) => `<button class="nav" ${s === "Pruebas" ? 'aria-current="page" data-do="home"' : `data-do="same" data-a="${s} queda igual que hoy."`}>${I(icon)}<span>${s}</span></button>`).join("")}</nav>
<div class="glass bar"><button class="nav" data-do="same" data-a="Buscar queda igual que hoy.">${I("search")}<span>Buscar</span> <kbd>Ctrl K</kbd></button><button class="nav tight" data-do="same" data-a="Problemas queda igual que hoy." aria-label="Problemas">${I("check")}<span class="count">0</span></button><button class="nav tight" data-do="same" data-a="Propuestas queda igual que hoy." aria-label="Propuestas">${I("inbox")}</button></div></header>`; };
const VISTAS = [["corridas", "Corridas", "history"], ["codigo", "Código", "file-code"], ["tdd", "TDD", "route"]];
const dock = () => `<div class="dock"><nav class="glass bar" aria-label="Vista">${VISTAS.map(([id, name, icon]) => `<button class="nav" data-do="view" data-a="${id}" ${S.view === id ? 'aria-current="page"' : ""}>${I(icon)}${name}</button>`).join("")}</nav></div>`;
const settings = () => `<div class="veil" data-do="settings"></div><section class="settings panel" role="dialog" aria-label="Ajustes"><header><h2 class="title grow">Ajustes</h2><button class="icon-btn" data-do="settings" aria-label="Cerrar">${I("x")}</button></header>
<div class="set-row" style="padding-top:16px"><span><b>Modo</b></span><div class="seg"><button data-do="dark" data-a="" aria-pressed="${!S.dark}">Claro</button><button data-do="dark" data-a="1" aria-pressed="${S.dark}">Oscuro</button></div></div>
<div class="set-row"><span><b>Mostrar las specs</b><small>La sección Specs, en los proyectos que usan Spec Kit.</small></span><button class="switch" role="switch" aria-checked="true" aria-label="Mostrar las specs" data-do="same" data-a="Este ya existe y no cambia."><i></i></button></div>
<div class="set-row"><span><b>Mostrar las pruebas</b><small>La sección Pruebas, con sus vistas Corridas, Código y TDD. Apagada, la aplicación no lee los reportes, y se conservan.</small></span><button class="switch" role="switch" aria-checked="${!S.off}" aria-label="Mostrar las pruebas" data-do="off"><i></i></button></div></section>`;
