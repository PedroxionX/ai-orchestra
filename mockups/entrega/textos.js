"use strict";
/* Lo que se copia: el prompt de corrección o el texto para pedir la respuesta. Lleva las mismas etiquetas que ya usa la aplicación. */
const marked = (n = S.n) => ENTREGAS[n].items.filter((i) => S.marks[i.id]);
const quoted = (t) => t.trim().split("\n").join("\n   ");
/** Lo que vio la persona va tal cual; si no escribió nada, el texto no inventa la razón. */
const fixText = (i) => {
  const mine = (S.notes[i.id] ?? "").trim(), own = i.fix ?? `Contestaste que esto está cumplido: «${i.ask}» Lo revisé y no quedó bien.${mine ? "" : " Compruébalo otra vez y dime qué encuentras."}`;
  return `${own}${mine ? ` Esto vi: ${quoted(mine)}` : ""}`;
};
const RUN = { web: "    cd web\n    NODE_OPTIONS=--test-reporter=junit npm test -s | ai-orchestra tests --save -", "servicios/reservas": "    cd servicios/reservas\n    ./gradlew test\n    ai-orchestra tests --save" };
const list = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} ni ${l.at(-1)}`);
const fixes = (n) => { const all = [...marked(n).map(fixText), ...(S.extra.trim() ? [quoted(S.extra)] : [])]; return all.length === 1 ? all[0].replace(/\n {3}/g, "\n") : all.map((t, k) => `${k + 1}. ${t}`).join("\n\n"); };
const hasFixes = (n = S.n) => marked(n).length + (S.extra.trim() ? 1 : 0);

function correction(n) {
  const e = ENTREGAS[n], until = [...marked(n).map((i) => i.until ?? i.ask), ...(S.extra.trim() ? ["Quedó corregido lo demás que anoté arriba."] : [])];
  return [
    { tag: "tarea", purpose: "tarea", text: `Revisé lo que entregaste en «${e.title}», la fila ${n} de \`BITACORA.md\`, commit \`${e.commit}\`. Corrige solo esto:\n\n${fixes(n)}` },
    { tag: 'restricciones pieza="limites"', purpose: "restricciones", text: `Haz lo que pido y nada más. Si se te ocurre algo extra, proponlo aparte. No toques ${list(e.limits)}${marked(n).some((i) => i.id === "cobros") ? ", salvo para regresar `servicios/cobros/cargos.py` a como estaba" : ""}.` },
    { tag: 'terminado-cuando pieza="terminado-cuando"', purpose: "terminado-cuando", text: `Está terminado cuando:\n\n${until.map((u) => `- ${u}`).join("\n")}` },
    { tag: "entrega", purpose: "entrega", text: `Al terminar, corre las pruebas y guarda el reporte:\n${RUN[e.tests]}\n\nDespués completa la fila de este encargo en \`BITACORA.md\`: qué hiciste, el commit y qué quedó sin probar. En Notas contesta cada condición: cumplida o no, y cómo lo comprobaste.` },
  ];
}
function askAnswer(n) {
  const e = ENTREGAS[n], c = ORDEN[n].map((id) => e.items.find((i) => i.id === id).ask);
  return [
    { tag: "tarea", purpose: "tarea", text: `La fila ${n} de \`BITACORA.md\`, «${e.title}», está sin completar. Si todavía no terminas, termina primero el encargo. Después complétala tú:\n\n- Qué se hizo, en una o dos frases.\n- El commit. Si no hiciste uno, dilo.\n- En Notas, qué quedó sin probar y tu respuesta a cada condición: cumplida o no, y cómo lo comprobaste.\n\n${c.map((t, k) => `${k + 1}. ${t}`).join("\n")}\n\nSi no comprobaste algo, dilo así. No lo des por cumplido.` },
    { tag: "entrega", purpose: "entrega", text: `Corre también las pruebas y guarda el reporte:\n${RUN[e.tests]}` },
    ...(hasFixes(n) ? [{ tag: "tarea", purpose: "tarea", text: `Antes de completar la fila, corrige esto:\n\n${fixes(n)}` }] : []),
  ];
}
const partsNow = () => (ENTREGAS[S.n].answered ? correction(S.n) : askAnswer(S.n));
const plainText = () => partsNow().map((x) => `<${x.tag}>\n${x.text}\n</${x.tag.split(" ")[0]}>`).join("\n\n");
const exact = () => `<div class="exact" id="exact">${partsNow().map((x) => `<div data-purpose="${x.purpose}"><b>&lt;${esc(x.tag)}&gt;</b>\n${esc(x.text)}\n<b>&lt;/${x.tag.split(" ")[0]}&gt;</b></div>`).join("\n")}</div>`;
