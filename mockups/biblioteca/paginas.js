"use strict";
/* Cada página se dibuja según su versión: así se ve qué cambió de una a otra. */
const TOP = (what, how = "") => `<div class="top"><b>Hotel Mirador</b><span>${what}</span><i class="${how}">Nueva reserva</i></div>`;
const GENTE = [["101", 0, 3, "Lucía Ferrer", "pay", 2], ["101", 4, 3, "Familia Ochoa", "owe", 5], ["102", 1, 1, "Tomás Arrieta", "pay", 1], ["102", 3, 4, "Renata Gil", "pay", 2], ["201", 0, 2, "Ismael Cota", "owe", 1], ["201", 2, 1, "Valentina Montes", "owe", 2], ["201", 5, 2, "Bruno Salas", "pay", 2], ["202", 2, 4, "Irene Palacios", "pay", 3], ["203", 0, 1, "Alejandro Zepeda", "pay", 1], ["203", 3, 2, "Mara Quintana", "owe", 2], ["204", 1, 5, "Grupo Senderos", "pay", 4]];
const DIAS = ["Lun 12", "Mar 13", "Mié 14", "Jue 15", "Vie 16", "Sáb 17", "Dom 18"], CUARTOS = ["101", "102", "201", "202", "203", "204"];
function cal({ color, out, weekend, h = 66 }) {
  const cells = CUARTOS.map((c, r) => `<div class="r" style="grid-area:${r + 2}/1">${c}</div>${DIAS.map((_, d) => `<div class="${weekend && d > 4 ? "we" : ""}" style="grid-area:${r + 2}/${d + 2}"></div>`).join("")}`).join("");
  const bars = GENTE.map(([c, d, n, who, how]) => `<div class="b ${color ? how : ""} ${out && n === 1 ? "short" : ""}" style="grid-area:${CUARTOS.indexOf(c) + 2}/${d + 2}/auto/span ${n}">${out && n === 1 ? who.replace(/^(\S)\S*/, "$1.") : who}</div>`).join("");
  return `<div class="cal" style="grid-template:44px repeat(6, ${h}px)/70px repeat(7, 1fr)"><div class="d" style="border-left:0"></div>${DIAS.map((d, i) => `<div class="d ${weekend && i > 4 ? "we" : ""}">${d}</div>`).join("")}${cells}${bars}</div>`;
}
const LLEGAN = `<aside class="day"><h2>Llegan hoy</h2><ul><li><b>Irene Palacios</b><small>Habitación 202, 3 personas</small></li><li><b>Valentina Montes</b><small>Habitación 201, falta pagar</small></li></ul></aside>`;
const KEY = '<div class="key"><span style="--c:var(--pay)">Ya pagó</span><span style="--c:#f6dfb6">Falta pagar</span></div>';
const PAGINAS = {
  calendario: (v) => [
    `${TOP("Reservas", "weak")}<div class="in"><h1>Reservas</h1><table><tr><th>Folio</th><th>Huésped</th><th>Habitación</th><th>Entra</th><th>Noches</th><th>Personas</th><th>Pago</th></tr>${GENTE.map(([c, d, n, who, how, p], i) => `<tr><td>R-${1840 + i}</td><td>${who}</td><td>${c}</td><td>${DIAS[d]}</td><td>${n}</td><td>${p}</td><td>${how === "pay" ? "Pagado" : "Pendiente"}</td></tr>`).join("")}</table></div>`,
    `${TOP("Reservas")}<div class="in"><h1>Semana del 12 al 18 de enero</h1>${cal({})}</div>`,
    `${TOP("Reservas")}<div class="in"><h1>Semana del 12 al 18 de enero</h1><div class="two">${cal({ color: true })}${LLEGAN}</div>${KEY}</div>`,
    `${TOP("Reservas")}<div class="in"><h1>Semana del 12 al 18 de enero</h1><div class="two">${cal({ color: true, out: true, weekend: true })}${LLEGAN}</div>${KEY}</div>`,
  ][v - 1],
  recibo: () => `<div class="paper"><h1>Recibo</h1><small>Hotel Mirador, 14 de enero</small><div style="height:20px"></div><p><span>3 noches, habitación 202</span><span>$4,350</span></p><p><span>Desayuno para 3</span><span>$810</span></p><p><span>Estacionamiento</span><span>$240</span></p><p><span>Total</span><span>$5,400</span></p></div>`,
  aviso: (v) => `<div class="phone"><p>Hola, Irene. Tu habitación ya está lista.</p>${v > 1 ? "<p>Entra por la calle Faro. El estacionamiento está a la izquierda.</p>" : ""}<p class="me">Gracias, llego a las 4.</p>${v > 1 ? "<p>Perfecto. Te esperamos en recepción.</p>" : ""}</div>`,
  tarifas: (v) => `${TOP("Tarifas")}<div class="in"><h1>Tarifas por temporada</h1>${v < 2 ? "" : '<small>Precio por noche, para dos personas</small>'}<table><tr><th>Habitación</th><th>Baja</th><th>Media</th><th>Alta</th></tr>${CUARTOS.map((c, i) => `<tr>${[c, 900 + i * 60, 1150 + i * 70, 1480 + i * 90].map((x, k) => `<td style="padding:${v < 3 ? 8 : 17}px 14px;font-size:${v < 3 ? 14 : 18}px">${k ? `$${x.toLocaleString("es-MX")}` : x}</td>`).join("")}</tr>`).join("")}</table></div>`,
  inicio: (v) => `${TOP("Inicio")}<div class="in"><h1>Buenos días</h1><div class="tiles">${[["Llegan hoy", 2], ["Salen hoy", 1], ["Libres", 3], ...(v < 2 ? [] : [["Falta pagar", 4], ["Desayunos", 11], ["Avisos", 5]])].map(([n, x]) => `<div><small>${n}</small><b>${x}</b></div>`).join("")}</div></div>`,
};
const pagina = (id, v) => `<div class="pg" data-v="${v}">${PAGINAS[id](v)}</div>`;
