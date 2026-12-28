"use strict";
/* El trabajo inventado de taller-ronda, un taller de bicicletas. */
const EPICAS = [
  { id: "ordenes", n: 1, titulo: "Órdenes del taller", tono: "blue", objetivo: "Que cada bicicleta tenga su orden desde que entra hasta que se la llevan, sin libreta." },
  { id: "avisos", n: 2, titulo: "Avisos al cliente", tono: "plum", objetivo: "Que nadie tenga que llamar para preguntar si su bicicleta ya está." },
  { id: "consulta", n: 3, titulo: "Página de consulta", tono: "orange", objetivo: "Que el cliente vea cómo va su orden desde el teléfono, sin cuenta ni contraseña." },
  { id: "cobro", n: 4, titulo: "Cobro en línea", tono: "green", objetivo: "Que se pueda pagar antes de pasar a recoger." },
  { id: "refacciones", n: 5, titulo: "Refacciones", tono: "ochre", objetivo: "Saber qué piezas quedan antes de prometer una fecha." },
];
const COLUMNAS = [{ id: "hacer", nombre: "Por hacer", limite: 10 }, { id: "curso", nombre: "En curso", limite: 4 }, { id: "revisar", nombre: "Por revisar", limite: 5 }, { id: "hecho", nombre: "Hecho", limite: null }];
const cr = (...l) => l.map((t) => (t.startsWith("+") ? { t: t.slice(1), ok: true } : { t, ok: false }));
/* número, tipo, título, épica, columna, prioridad, etiquetas y lo demás */
const TARJETAS = [
  // Por hacer
  [21, "hu", "Avisar por WhatsApp cuando la bicicleta está lista", "avisos", "hacer", "alta", ["mensajes"], { pts: 5, desc: "**Como** dueño del taller, **quiero** que el cliente reciba un aviso cuando su orden pase a «entregable», **para** que no tenga que llamar.\n\n## Lo que ya sé\n- El estado cambia en `servicio/ordenes`.\n- Hoy el aviso se manda a mano, desde el teléfono del taller.", criterios: cr("El aviso sale una sola vez, aunque la orden se marque dos veces.", "Dice el nombre del cliente, la bicicleta y el horario del taller.", "Si el número no existe, la orden lo dice y se puede corregir."), tareas: cr("+Escribir el texto del aviso", "Guardar a quién ya se le avisó", "Probar con un número que no existe"), enlaces: [["prompt", "avisar-bicicleta-lista"], ["spec", "specs/002-avisos-de-entrega"], ["mockup", "Aviso en el teléfono, versión 2"], ["tdd", "Cambio 7: un solo aviso por orden"]] }],
  [34, "falla", "El total no suma la refacción que se agregó después", "ordenes", "hacer", "alta", ["cuentas"], { pts: 2, desc: "Se agrega una refacción a una orden ya cotizada y el total se queda igual.", criterios: cr("Al agregar o quitar una refacción, el total cambia al momento.") }],
  [22, "hu", "Escoger por dónde quiere que le avisen", "avisos", "hacer", "media", ["mensajes"], { pts: 3, criterios: cr("Se puede escoger WhatsApp, correo o ninguno.", "Se cambia después, desde la orden.") }],
  [26, "hu", "Ver las fotos de la bicicleta al recibirla", "consulta", "hacer", "media", ["fotos"], { pts: 3, criterios: cr("Salen las fotos con su fecha.", "Se pueden ampliar.") }],
  [28, "hu", "Pagar con tarjeta desde la página", "cobro", "hacer", "alta", ["pagos"], { pts: 8, bloqueo: "Falta que el banco apruebe la cuenta del taller.", criterios: cr("El pago aparece en la orden.", "Si el banco lo rechaza, dice qué hacer.") }],
  [30, "hu", "Avisar cuando queda una sola pieza", "refacciones", "hacer", "media", ["inventario"], { pts: 3, criterios: cr("La cantidad que avisa se escoge por pieza.") }],
  [35, "tarea", "Actualizar las dependencias de Python", null, "hacer", "baja", ["mantenimiento"], { pts: 1 }],
  [27, "hu", "Que la página se lea bien con letra grande", "consulta", "hacer", null, ["accesibilidad"], { pts: 2, criterios: cr("Con la letra al doble no se encima nada.") }],
  [19, "hu", "Imprimir la orden en media carta", "ordenes", "hacer", "baja", ["impresión"], { pts: 2, criterios: cr("Cabe en una hoja.", "Lleva el código para consultarla.") }],
  // En curso
  [18, "hu", "Cotizar antes de empezar la reparación", "ordenes", "curso", "alta", ["cuentas"], { pts: 5, por: ["Tú", "ayer"], criterios: cr("+La cotización separa mano de obra y refacciones.", "El cliente la acepta o la rechaza.", "Sin respuesta en tres días, la orden lo dice."), tareas: cr("+Sumar mano de obra", "Guardar la respuesta"), enlaces: [["spec", "specs/001-registro-de-bicicletas"]] }],
  [25, "hu", "Consultar una orden con su código", "consulta", "curso", "alta", ["teléfono"], { pts: 5, por: ["Claude Code", "hace 1 h"], criterios: cr("+Sin cuenta ni contraseña.", "+Un código equivocado no dice de quién es la orden.", "Se ve en qué paso va."), enlaces: [["prompt", "consultar-orden"], ["mockup", "Consulta en el teléfono"]] }],
  [33, "falla", "Los acentos salen mal en el correo", "avisos", "curso", "media", ["mensajes"], { pts: 1, por: ["Codex", "hace 40 min"], desc: "«Reparación» llega como «ReparaciÃ³n».", criterios: cr("Los acentos y la ñ se leen bien en Gmail y en Outlook."), enlaces: [["tdd", "Cambio 9: acentos en el correo"]] }],
  [29, "hu", "Dejar un anticipo", "cobro", "curso", "media", ["pagos"], { pts: 5, por: ["Tú", "el lunes"], bloqueo: "No está decidido si el anticipo se devuelve.", criterios: cr("El anticipo se resta del total.") }],
  [31, "hu", "Apartar refacciones para una orden", "refacciones", "curso", null, ["inventario"], { pts: 3, por: ["Claude Code", "hace 3 h"], criterios: cr("+La pieza apartada ya no cuenta como libre.", "Si se cancela la orden, regresa.") }],
  // Por revisar
  [16, "hu", "Buscar una orden por nombre o teléfono", "ordenes", "revisar", "alta", ["búsqueda"], { pts: 3, por: ["Claude Code", "hace 20 min"], desc: "Como encargado, quiero encontrar una orden con lo que el cliente recuerde, para no pedirle el folio.", criterios: cr("+Encuentra por parte del nombre, sin importar acentos.", "+Encuentra por los últimos cuatro números del teléfono.", "Sale en menos de un segundo con 5,000 órdenes."), tareas: cr("+Quitar acentos al comparar", "+Prueba con nombres repetidos"), enlaces: [["prompt", "buscar-orden"], ["spec", "specs/001-registro-de-bicicletas"], ["tdd", "Cambio 6: buscar sin acentos"], ["commit", "a41c9e2 Busca órdenes por nombre y teléfono"]] }],
  [32, "falla", "La orden se duplica si se toca dos veces Guardar", "ordenes", "revisar", "alta", ["órdenes"], { pts: 2, por: ["Codex", "hace 2 h"], desc: "Con internet lento, dos toques crean dos órdenes.", criterios: cr("+Dos toques seguidos crean una sola orden."), enlaces: [["tdd", "Cambio 8: guardar una vez"], ["commit", "7be01d4 Evita guardar dos veces"]] }],
  [24, "hu", "Mostrar en qué paso va la bicicleta", "consulta", "revisar", "media", ["teléfono"], { pts: 3, por: ["Claude Code", "ayer"], criterios: cr("+Cuatro pasos: recibida, en reparación, lista y entregada."), enlaces: [["mockup", "Consulta en el teléfono"], ["commit", "c09f5aa Pasos de la orden"]] }],
  [23, "hu", "No mandar avisos de noche", "avisos", "revisar", null, ["mensajes"], { pts: 2, por: ["Claude Code", "ayer"], criterios: cr("+Entre 9 de la noche y 8 de la mañana espera."), enlaces: [["commit", "51d2b70 Espera a que abra el taller"]] }],
  // Hecho
  [15, "hu", "Registrar una bicicleta en menos de un minuto", "ordenes", "hecho", "alta", ["órdenes"], { pts: 5, por: ["Tú", "ayer"], criterios: cr("+Solo pide nombre, teléfono y qué le pasa."), enlaces: [["spec", "specs/001-registro-de-bicicletas"], ["commit", "e2f8813 Registro corto"]] }],
  [14, "hu", "Guardar varias bicicletas de un cliente", "ordenes", "hecho", "media", ["órdenes"], { pts: 3, por: ["Tú", "el viernes"] }],
  [13, "falla", "La fecha de entrega salía un día antes", "ordenes", "hecho", "alta", ["fechas"], { pts: 1, por: ["Tú", "el viernes"] }],
  [12, "hu", "Escribir el aviso de entrega con tono amable", "avisos", "hecho", null, ["mensajes"], { pts: 1, por: ["Tú", "el jueves"] }],
  [11, "hu", "Mandar el correo de confirmación", "avisos", "hecho", "media", ["mensajes"], { pts: 3, por: ["Tú", "el jueves"] }],
  [10, "tarea", "Comprar el dominio del taller", null, "hecho", null, [], { pts: 1, por: ["Tú", "el miércoles"] }],
  [9, "hu", "Página de inicio con horario y mapa", "consulta", "hecho", "media", ["teléfono"], { pts: 2, por: ["Tú", "el martes"] }],
  [8, "hu", "Registrar una pieza nueva", "refacciones", "hecho", "media", ["inventario"], { pts: 2, por: ["Tú", "el martes"] }],
  [7, "hu", "Descontar la pieza al usarla", "refacciones", "hecho", "alta", ["inventario"], { pts: 3, por: ["Tú", "el lunes"] }],
  [6, "tarea", "Respaldar los datos cada noche", null, "hecho", "alta", ["mantenimiento"], { pts: 2, por: ["Tú", "el lunes"] }],
  [4, "hu", "Cancelar una orden", "ordenes", "hecho", "media", ["órdenes"], { pts: 2, por: ["Tú", "hace 2 semanas"] }],
  [3, "hu", "Anotar cuánto se cobró en efectivo", "cobro", "hecho", null, ["pagos"], { pts: 1, por: ["Tú", "hace 2 semanas"] }],
  // Backlog, en orden
  [36, "hu", "Recordar la bicicleta que nadie recoge", "avisos", "backlog", "alta", ["mensajes"], { pts: 3, desc: "Como dueño del taller, quiero avisar a los cinco días, para que no se junten bicicletas.", criterios: cr("El recordatorio sale a los cinco días.", "Como máximo se mandan dos.") }],
  [37, "hu", "Pagar con transferencia", "cobro", "backlog", "alta", ["pagos"], { pts: 5, criterios: cr("La orden dice la cuenta y la referencia.") }],
  [38, "falla", "El mapa no carga en teléfonos viejos", "consulta", "backlog", "media", ["teléfono"], { pts: 2 }],
  [39, "hu", "Asignar un color a cada mecánico", "ordenes", "backlog", "media", ["órdenes"], { pts: 2 }],
  [40, "hu", "Mandar el recibo por correo", "cobro", "backlog", "media", ["pagos", "mensajes"], { pts: 3 }],
  [41, "hu", "Pedir piezas al proveedor desde aquí", "refacciones", "backlog", null, ["inventario"], { pts: 8 }],
  [42, "hu", "Dejar una opinión al recoger", "consulta", "backlog", "baja", [], { pts: 2 }],
  [43, "tarea", "Borrar las fotos de hace más de un año", null, "backlog", "baja", ["mantenimiento", "fotos"], { pts: 1 }],
  [44, "hu", "Servicio anual con recordatorio", null, "backlog", "baja", ["mensajes"], { pts: 5 }],
  [45, "hu", "Descuento al segundo servicio", "cobro", "backlog", null, ["pagos"], { pts: 3 }],
];
/* Las specs que enlazan: cuántas de sus tareas van. Una spec puede tener varias HU. */
const ESPECS = { "specs/001-registro-de-bicicletas": [18, 18], "specs/002-avisos-de-entrega": [8, 18] };
for (const t of TARJETAS) if ([22, 23, 12, 11].includes(t[0])) (t[7].enlaces ??= []).unshift(["spec", "specs/002-avisos-de-entrega"]);
const PROPUESTAS_AGENTE = [
  { n: 46, tipo: "falla", titulo: "El código de la orden se puede adivinar", epica: "consulta", prio: "alta", tags: ["seguridad"], quien: "Claude Code", motivo: "Al hacer la consulta por código vi que son números seguidos: con sumar uno se ve la orden de otra persona.", criterios: cr("El código no sigue un orden.", "Tras diez intentos fallidos, espera un minuto."), enlaces: [["prompt", "consultar-orden"]] },
  { n: 47, tipo: "hu", titulo: "Repetir una orden anterior", epica: "ordenes", prio: null, tags: ["órdenes"], quien: "Codex", motivo: "Muchas órdenes son el mismo servicio para la misma bicicleta.", criterios: cr("Copia bicicleta y servicio, no el precio.") },
];
