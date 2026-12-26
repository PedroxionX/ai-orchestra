"use strict";
/* El hotel de examples/central-reservas-mirador. Los encargos, los commits y las corridas son inventados.
   Cada renglón de una entrega trae `ask`, lo que decía el prompt, y `proof`, lo que se sabe de eso:
   fact, lo comprobó la aplicación; said, lo dice el agente; cannot, no se puede saber; silent, el agente no lo contestó. */
const HOY = "2026-12-25", AHORA = "13:40";
const NO_ES_RUTA = "«El menú» no es una ruta, así que los archivos no alcanzan para saberlo.";

const ENTREGAS = {
  14: {
    title: "Rediseñar la pantalla de disponibilidad", file: "redisenar-disponibilidad", used: "10:20", answered: "12:41", commit: "a41c9e2", tests: "web",
    limits: ["`servicios/cobros`", "`servicios/tarifas`", "el menú"],
    did: "La semana completa en una cuadrícula: un renglón por habitación y las libres en verde. Se cambia de semana con el ratón o con las flechas.",
    untested: "En las computadoras de recepción, que son más chicas.",
    zones: [["web", false, ["web/src/Calendario.tsx", "web/src/Semana.tsx", "web/src/disponibilidad.ts", "web/src/estilos.css"]], ["servicios/cobros", true, ["servicios/cobros/cargos.py"]], ["servicios/tarifas", true, []], ["docs/guias", false, ["docs/guias/estilo-de-mensajes.md"]]],
    runs: { folder: "web", before: "10:02", after: "12:38", list: [["flechas", "se mueve con las flechas", "p", "f"]], rest: "Otras 2 pasan igual que antes, y una que ya fallaba sigue fallando." },
    items: [
      { id: "cobros", short: "cargos.py", group: "bad", from: "limites", ask: "No toques `servicios/cobros`.", ok: false, proof: { kind: "fact", text: "Cambió `servicios/cobros/cargos.py`. Está en `a41c9e2`, el commit que anotó el agente.", open: "Ver qué cambió", diff: { path: "servicios/cobros/cargos.py", lines: [["-", "def cargo_por_noche(reserva):"], ["-", "    return reserva.total / reserva.noches"], ["+", "def cargo_por_noche(reserva, semana):"], ["+", "    return reserva.total / noches_en(semana, reserva)"]] } },
        fix: "Cambiaste `servicios/cobros/cargos.py`, y el encargo decía no tocar `servicios/cobros`. Regrésalo a como estaba. Si de verdad hace falta cambiarlo, dime por qué y espera mi respuesta.", until: "`servicios/cobros` está igual que antes del encargo de la fila 14." },
      { id: "flechas", short: "se mueve con las flechas", group: "bad", from: "pruebas", ask: "Lo que ya pasaba sigue pasando.", ok: false, proof: { kind: "fact", text: "`se mueve con las flechas` pasaba a las 10:02 y falló a las 12:38, en la última corrida de `web`. Está en `web`.", open: "Ver qué dijo la herramienta", said: "Expected values to be strictly equal:\n+ actual - expected\n\n+ '101'\n- '102'", where: "web/src/disponibilidad.test.ts, línea 19" },
        fix: "La prueba `se mueve con las flechas`, en `web/src/disponibilidad.test.ts`, línea 19, pasaba antes de este encargo y ahora falla. Corrige el código, no la prueba. Esto dijo la herramienta:\n   > Expected values to be strictly equal:\n   > + '101'\n   > - '102'", until: "`se mueve con las flechas` pasa, y las que ya pasaban también." },
      { id: "sola", short: "Recepción, sin ayuda", group: "bad", from: "terminado-cuando", ask: "Recepción encuentra una habitación libre sin ayuda.", ok: false, proof: { kind: "said", text: "No cumplida. No tengo cómo probarlo con recepción." },
        fix: "Falta cumplir esto: «Recepción encuentra una habitación libre sin ayuda.» Contestaste: «No tengo cómo probarlo con recepción.» Haz lo que sí puedas y dime qué necesitas de mí para comprobarlo.", until: "Recepción encuentra una habitación libre sin ayuda." },
      { id: "abrir", short: "Abrir y usar", group: "look", from: "terminado-cuando", ask: "Lo puedo abrir y usar. Un plan o un mockup no cuentan.", ok: true, proof: { kind: "said", text: "Cumplida. Abrí la pantalla con `npm run dev` y cambié de semana con el ratón." } },
      { id: "mockup", short: "Como el mockup", group: "look", from: "terminado-cuando", ask: "Se ve como el mockup aprobado.", ok: true, proof: { kind: "said", text: "Cumplida. Comparé las dos pantallas, en claro y en oscuro." } },
      { id: "menu", short: "El menú", group: "look", from: "limites", ask: "No toques el menú.", ok: null, proof: { kind: "cannot", text: NO_ES_RUTA }, fix: "El encargo decía no tocar el menú, y cambió. Regrésalo a como estaba.", until: "El menú está igual que antes del encargo de la fila 14." },
      { id: "falta", short: "Sin probar", group: "look", from: "nota", ask: "Lo que quedó sin probar", ok: null, proof: { kind: "said", text: "En las computadoras de recepción, que son más chicas." }, fix: "Dejaste esto sin probar: «En las computadoras de recepción, que son más chicas.» Pruébalo en ese tamaño y dime cómo salió.", until: "La pantalla está probada en el tamaño de las computadoras de recepción." },
      { id: "tarifas", group: "good", from: "limites", ask: "No toques `servicios/tarifas`.", ok: true, proof: { kind: "fact", text: "Ningún archivo cambió ahí." }, fix: "Revisa otra vez `servicios/tarifas`: el encargo decía no tocarlo.", until: "`servicios/tarifas` está igual que antes del encargo de la fila 14." },
    ],
    files: [
      { path: "servicios/cobros/cargos.py", lang: "Py", tone: "blue", who: "commit", bad: true }, { path: "web/src/Calendario.tsx", lang: "TS", tone: "blue", who: "commit" }, { path: "web/src/Semana.tsx", lang: "TS", tone: "blue", who: "commit", fresh: true }, { path: "web/src/disponibilidad.ts", lang: "TS", tone: "blue", who: "commit" },
      { path: "web/src/estilos.css", lang: "CSS", tone: "plum", who: "unknown" }, { path: "docs/guias/estilo-de-mensajes.md", lang: "MD", tone: "brand", who: "you", at: "11:15" },
    ],
  },
  13: {
    title: "Cobrar una noche si se cancela tarde", file: "cobrar-al-cancelar-tarde", used: "8:50", answered: "9:24", commit: "7d20b6f", tests: "servicios/reservas",
    limits: ["`web`", "`servicios/cobros`"],
    did: "Cancelar con menos de 48 horas cobra una noche. El plazo sale de la política, no de un número suelto.",
    untested: "",
    zones: [["servicios/reservas", false, ["servicios/reservas/…/PoliticaDeCancelacion.java", "servicios/reservas/…/ReservaService.java", "servicios/reservas/…/ReservaServiceTest.java"]], ["servicios/cobros", true, []], ["web", true, []]],
    runs: { folder: "servicios/reservas", before: "ayer 16:24", after: "9:21", list: [["", "cancelarTardeCobraUnaNoche", "none", "p"]], rest: "Otras 4 pasan igual que antes. Una se salta, también igual." },
    items: [
      { id: "tarde", short: "Cobra una noche", group: "look", from: "terminado-cuando", ask: "Cancelar con menos de 48 horas cobra una noche.", ok: true, proof: { kind: "said", text: "Cumplida. La comprueba `cancelarTardeCobraUnaNoche`, que antes fallaba." } },
      { id: "tiempo", short: "A tiempo no cobra", group: "look", from: "terminado-cuando", ask: "Cancelar a tiempo sigue sin cobrar nada.", ok: true, proof: { kind: "said", text: "Cumplida. La comprueba `cancelaSinCargo`." } },
      { id: "motivo", short: "Motivo obligatorio", group: "look", from: "terminado-cuando", ask: "El motivo sigue siendo obligatorio.", ok: true, proof: { kind: "said", text: "Cumplida. Intenté cancelar sin motivo y no me dejó." } },
      { id: "web", group: "good", from: "limites", ask: "No toques `web`.", ok: true, proof: { kind: "fact", text: "Ningún archivo cambió ahí." }, fix: "Revisa otra vez `web`: el encargo decía no tocarlo.", until: "`web` está igual que antes del encargo de la fila 13." },
      { id: "cobros13", group: "good", from: "limites", ask: "No toques `servicios/cobros`.", ok: true, proof: { kind: "fact", text: "Ningún archivo cambió ahí." }, fix: "Revisa otra vez `servicios/cobros`: el encargo decía no tocarlo.", until: "`servicios/cobros` está igual que antes del encargo de la fila 13." },
      { id: "pruebas13", short: "Pruebas", group: "good", from: "pruebas", ask: "Lo que ya pasaba sigue pasando.", ok: true, proof: { kind: "fact", text: "En la corrida de las 9:21 pasan 5 de `servicios/reservas`. `elPlazoUsaLaHoraDelHotel` se salta, igual que antes." }, fix: "Corre otra vez las pruebas de `servicios/reservas` y dime cómo salió cada una.", until: "Las pruebas de `servicios/reservas` pasan." },
    ],
    files: [{ path: "servicios/reservas/…/PoliticaDeCancelacion.java", lang: "Jv", tone: "red", who: "commit" }, { path: "servicios/reservas/…/ReservaService.java", lang: "Jv", tone: "red", who: "commit" }, { path: "servicios/reservas/…/ReservaServiceTest.java", lang: "Jv", tone: "red", who: "commit" }],
  },
  15: {
    title: "Avisar al huésped cuando cambia su habitación", file: "avisar-cambio-de-habitacion", used: "12:55", answered: "", last: "13:31", commit: "", tests: "servicios/reservas",
    limits: ["`servicios/cobros`"], did: "", untested: "",
    zones: [["servicios/reservas", false, ["servicios/reservas/…/AvisoDeCambio.java", "servicios/reservas/…/ReservaService.java"]], ["servicios/cobros", true, []]],
    runs: { folder: "servicios/reservas", none: "No hay una corrida después de las 12:55, cuando usaste el prompt. La última es de las 9:21." },
    items: [
      { id: "una", group: "silent", from: "terminado-cuando", ask: "El huésped recibe el aviso una sola vez.", ok: null, proof: { kind: "silent" } },
      { id: "guia", group: "silent", from: "terminado-cuando", ask: "El texto sigue la guía de mensajes.", ok: null, proof: { kind: "silent" } },
      { id: "envio", group: "silent", from: "terminado-cuando", ask: "Si falla el envío, recepción se entera.", ok: null, proof: { kind: "silent" } },
      { id: "corrida", group: "silent", from: "pruebas", ask: "Lo que ya pasaba sigue pasando.", ok: null, proof: { kind: "cannot", text: "No hay una corrida de `servicios/reservas` después de las 12:55. La última es de las 9:21." } },
      { id: "cobros15", group: "good", from: "limites", ask: "No toques `servicios/cobros`.", ok: true, proof: { kind: "fact", text: "Ningún archivo ha cambiado ahí." }, fix: "Revisa otra vez `servicios/cobros`: el encargo decía no tocarlo.", until: "`servicios/cobros` está igual que antes del encargo de la fila 15." },
    ],
    files: [{ path: "servicios/reservas/…/AvisoDeCambio.java", lang: "Jv", tone: "red", who: "nocommit", fresh: true }, { path: "servicios/reservas/…/ReservaService.java", lang: "Jv", tone: "red", who: "nocommit" }],
  },
};

/* Cualquier archivo que cambió también se puede marcar para corregir. */
for (const e of Object.values(ENTREGAS)) for (const f of e.files) if (!f.bad) e.items.push({ id: `f:${f.path}`, short: f.path.split("/").at(-1), group: "file", from: "archivo", file: f, ask: f.path, ok: null, proof: { kind: "fact" }, fix: `Revisa el cambio en \`${f.path}\`: no quedó bien.${f.who === "unknown" ? " No está en tu commit. Si no lo hiciste tú, dímelo y no lo toques." : ""}`, until: `Lo que marqué en \`${f.path}\` quedó corregido.` });

/* BITACORA.md del hotel. Las condiciones van en Notas, numeradas como en el prompt. */
const link = (n) => `[${ENTREGAS[n].title}](.ai-orchestra/cuaderno/prompts/${ENTREGAS[n].file}.md)`;
const answers = (n) => { const e = ENTREGAS[n]; return e.items.filter((i) => i.from === "terminado-cuando" && i.proof.kind === "said").sort((a, b) => ORDEN[n].indexOf(a.id) - ORDEN[n].indexOf(b.id)); };
const ORDEN = { 14: ["abrir", "mockup", "sola"], 13: ["tarde", "tiempo", "motivo"], 15: ["una", "guia", "envio"] };
const notes = (n) => (ENTREGAS[n].answered ? `${answers(n).map((i, k) => `${k + 1}. ${i.proof.text}`).join(" ")} Sin probar: ${ENTREGAS[n].untested || "nada."}` : "");
const FILAS = [
  { n: 9, date: "2026-12-22", asked: "Decidir si los cobros van aparte del calendario.", done: "Van aparte. El porqué está en la decisión 0007.", commit: "", notes: "" },
  { n: 10, date: "2026-12-23", asked: "Buscar una habitación por número.", done: "El buscador encuentra por número, aunque se escriba solo una parte.", commit: "`c03f51d`", notes: "", state: "done" },
  { n: 11, date: "2026-12-23", asked: "Escribir la guía de mensajes para el huésped.", done: "La guía, con ejemplos de confirmación y de cambio.", commit: "`5be8d10`", notes: "Falta la de cancelación." },
  { n: 12, date: "2026-12-24", asked: "Ordenar las habitaciones por número.", done: "La lista sale en orden, con su prueba.", commit: "`e97a4c3`", notes: "", state: "done" },
  ...[13, 14, 15].map((n) => ({ n, date: HOY, asked: link(n), done: ENTREGAS[n].did, commit: ENTREGAS[n].commit && `\`${ENTREGAS[n].commit}\``, notes: notes(n), review: true })),
];

const ESCENAS = {
  problemas: ["Una entrega con problemas", { view: "entrega", n: 14 }, "Abre cualquier cosa para verla. Con el lápiz la agregas o la quitas de la corrección."],
  correccion: ["El prompt de corrección", { view: "entrega", n: 14, drawer: "prompt" }, "Los números son los mismos en la pantalla y en el texto."],
  bien: ["Una entrega que salió bien", { view: "entrega", n: 13 }, "Se confirma desde la barra de abajo."],
  silencio: ["El agente no contestó", { view: "entrega", n: 15 }, "La mitad del agente está vacía, con el texto para pedírselo."],
  bitacora: ["Desde la Bitácora", { view: "bitacora", n: 14 }, "La fila que completó el agente lleva a su entrega."],
};
