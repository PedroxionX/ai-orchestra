"use strict";
/* Datos inventados. Un comentario puede señalar un punto: `x` y `y` son su lugar en la página, en porcentaje. */
const MOCKUPS = () => [
  { id: "calendario", title: "Calendario de reservas", folder: "mockups/calendario", state: "pending", draft: "", versions: [
    { when: "ayer, 17:20", notes: [{ text: "No veo qué habitaciones están libres. Quiero verlo por día.", did: "Ahora es un calendario: cada renglón es una habitación." }, { text: "El botón de nueva reserva se pierde.", x: 93, y: 5.2, at: "Nueva reserva", did: "Es un botón de color." }] },
    { when: "ayer, 18:05", notes: [{ text: "Todas se ven igual: no sé quién ya pagó.", x: 33, y: 28, at: "Lucía Ferrer", did: "Verde, ya pagó. Ámbar, falta pagar." }, { text: "Falta ver quién llega hoy.", did: "Agregué la columna «Llegan hoy»." }] },
    { when: "hoy, 9:40", notes: [{ text: "Los nombres se cortan cuando es una sola noche.", x: 19.5, y: 71.5, at: "Alejandro Zepeda" }] },
  ], next: { when: "ahora", notes: [], did: ["Los de una noche usan la inicial: «A. Zepeda»."] } },
  { id: "recibo", title: "Recibo para el huésped", folder: "mockups/recibo", state: "pending", draft: "", versions: [{ when: "hoy, 8:15", notes: [] }] },
  { id: "aviso", title: "Aviso de llegada", folder: "mockups/aviso", state: "waiting", draft: "", versions: [{ when: "24 de diciembre", notes: [{ text: "Que diga por dónde entrar.", did: "Agregué la calle y el estacionamiento." }] }, { when: "ayer, 12:30", notes: [{ text: "Que se pueda mandar también en inglés." }] }] },
  { id: "tarifas", title: "Tarifas por temporada", folder: "mockups/tarifas", state: "approved", approved: 3, draft: "", versions: [{ when: "22 de diciembre", notes: [{ text: "¿Los precios son por noche o por persona?", did: "Lo dice debajo del título." }] }, { when: "22 de diciembre", notes: [{ text: "Letra más grande, se lee de lejos.", did: "Renglones y letra más grandes." }] }, { when: "23 de diciembre", notes: [] }] },
  { id: "inicio", title: "Inicio de recepción", folder: "mockups/inicio", state: "discarded", why: "Son puros números. No me dice qué hacer primero.", draft: "", versions: [{ when: "20 de diciembre", notes: [{ text: "Falta ver quién debe.", did: "Agregué «Falta pagar»." }] }, { when: "21 de diciembre", notes: [] }] },
];
const ESTADOS = { pending: "Por revisar", waiting: "En corrección", approved: "Aprobados", discarded: "Descartados" };

/* `=` queda igual, `-` se quita, `+` se agrega. */
const PROPUESTAS = () => [
  { id: "llegada", icon: "file-text", kind: "Prompt", title: "Ordenar la llegada de huéspedes", options: [
    { who: "Claude Code", when: "hoy, 9:12", why: "Decía dos veces lo mismo y no decía cuándo está terminado.", lines: [["=", "Quiero que recepción sepa quién llega hoy y qué falta."], ["=", ""], ["=", "## Qué debe tener"], ["=", "- La hora a la que llega cada quien."], ["-", "- Que se vea la hora de llegada de cada huésped."], ["-", "- Que esté bien hecho."], ["+", "- Quién falta por pagar, arriba de los demás."], ["=", "- El número de habitación."], ["=", "- Cuántas personas son."], ["=", ""], ["=", "## Qué no se toca"], ["=", "El calendario y los precios."], ["+", ""], ["+", "## Cuándo está terminado"], ["+", "Recepción encuentra a un huésped sin preguntar a nadie."]] },
    { who: "Codex", when: "hoy, 9:30", why: "Lo dejé en tres puntos.", lines: [["-", "Quiero que recepción sepa quién llega hoy y qué falta."], ["+", "Haz una lista de quién llega hoy, para recepción."], ["=", ""], ["=", "## Qué debe tener"], ["=", "- La hora a la que llega cada quien."], ["-", "- Que se vea la hora de llegada de cada huésped."], ["-", "- Que esté bien hecho."], ["=", "- El número de habitación."], ["=", "- Cuántas personas son."], ["=", ""], ["=", "## Qué no se toca"], ["=", "El calendario y los precios."]] }] },
  { id: "hablar", icon: "puzzle", kind: "Pieza", title: "forma-de-hablar", options: [{ who: "Claude Code", when: "ayer, 19:02", why: "Tres prompts piden lo mismo aparte: no usar tecnicismos.", uses: "La usan 4 prompts.", lines: [["=", "Háblame en {{idioma}}, con respuestas {{largo}}."], ["+", "Sin tecnicismos. Si uno hace falta, explícalo en una frase."], ["=", "Di primero lo que falta o no probaste."]] }] },
  { id: "indice", icon: "signpost", kind: "Índice", title: "INDICE.md", stale: true, options: [{ who: "Un agente", when: "24 de diciembre", why: "La carpeta de avisos es nueva y no estaba.", lines: [["=", "## Cambiar una reserva"], ["=", "- Entra a: servicios/reservas"], ["=", ""], ["+", "## Mandar un aviso"], ["+", "- Entra a: servicios/avisos"]] }] },
];
