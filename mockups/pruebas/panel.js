"use strict";
/* A la derecha, igual en Corridas y en Código: qué pasó, desde cuándo y el texto listo para copiar. */
function panel() {
  const p = project();
  const box = (title, tag, sub, body, it, foot = "") => `<header><div class="grow"><h2 class="title">${title}</h2>${sub}</div>${tag}</header><div class="scroll body">${body}${it ? `<section class="give"><h3>El texto para tu agente</h3>${it.run || it.first ? "" : pieces()}${exact(it)}</section>` : ""}</div>${it ? `<footer>${copy()}</footer>` : foot}`;
  if (S.run !== null) { const run = p.runs.find((r) => r.id === S.run), r = reportOf(run); return `<header><div class="grow"><h2 class="title">Reporte de ${runText(run)}</h2><small><code>${r.path}</code></small></div><button class="icon-btn" data-do="run" data-a="${run.id}" aria-label="Cerrar el reporte">${I("x")}</button></header><div class="scroll body">${formats()}${reportBody(run)}</div>`; }
  if (S.at === "rerun") return box("Correr las pruebas otra vez", "", "<small>Para saber cómo están con el código de ahora</small>", "", { run: true });
  if (S.source) { const [folder, name] = S.source.split("|"); return box(esc(name), "", `<small><code>${esc(folder)}</code></small>`, '<p class="why">Ninguna prueba lo nombra. Puede que otra lo use sin decirlo.</p>', { source: `${folder}/${name}`, folder }); }
  const t = p.tests.find((x) => x.id === S.test);
  if (!t) return p.none ? box("Empezar con las pruebas", "", "<small>Tu agente propone y tú decides</small>", "", { first: true })
    : p.unread ? box("Falta la primera corrida", "", "<small>AI Orchestra no corre las pruebas: lee cómo salieron</small>", '<p class="why">Copia el texto para tu agente, o córrelas tú en la terminal:</p><pre class="said calm">cd servicios/tarifas\npytest --junitxml=../../.ai-orchestra/pruebas/nuevo.xml\nai-orchestra tests --save</pre>', { run: true }) : "";
  const c = changes().find((x) => x.test === t.name), bad = last(t) === "f";
  const steps = c ? `<p>Es la prueba de un cambio: <button class="link" data-do="change" data-a="${c.id}">${esc(c.text)}</button>.</p>` : bad ? `<button class="link" data-do="bench" data-a="${esc(t.id)}">Trabajarla paso por paso en TDD</button>` : "";
  return box(esc(words(t.name)), stateTag(t), `<small><code>${esc(t.name)}</code></small>`, `<p class="why">${p.unread ? "Está escrita, pero no hay ningún reporte que diga cómo salió." : since(t)}</p>${saidBox(t)}${codeOf(t)}${steps}${p.many ? `<p><small>${esc(t.file.path)}</small></p>` : ""}`, bad ? (c ? { change: c } : { test: t }) : null);
}
const beside = (main) => `<div class="time">${main}<aside class="panel col" id="side" aria-label="Detalle">${panel() || '<div class="blank small"><p>Elige una prueba para ver qué comprueba y cómo ha salido.</p></div>'}</aside></div>`;

/** El encabezado que dice lo mismo en las dos: cuántas fallan y de cuándo es. */
function summary() {
  const p = project(), bad = failing(), lastRun = p.runs.at(-1);
  return [p.none ? "No encontré pruebas en este proyecto" : p.unread ? `${plural(p.tests.length, "prueba", "pruebas")}, sin ningún reporte` : bad.length ? `${bad.length} de ${p.tests.length} ${p.old ? "fallaban" : "fallan"}` : `Las ${p.tests.length} pasan`,
    p.none ? "Busqué archivos con nombres de prueba, como <code>test_…</code> o <code>…Test.cs</code>." : p.unread ? "Están escritas, pero no se sabe cómo salen." : `Última corrida: ${runText(lastRun)}`];
}
