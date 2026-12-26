"use strict";
/* Proyectos inventados. Los tres primeros son los de examples/.
   mapa: [carpeta, [tipo, nombre, qué es]]. Tipos: g guía, d documento, t datos, c carpeta; lo demás es la marca de su lenguaje. */
const PROYECTOS = {
  taller: {
    name: "taller-ronda", path: "~/ejemplos/taller-ronda", files: 32, specs: true,
    issues: [["warning", "Claude Code no lo lee: ordenes/AGENTS.md", "Existe un CLAUDE.md en la misma carpeta."]],
    proposals: [
      { title: "Tono de los avisos", who: "Claude Code", file: "prompts/avisos.md", before: "Avisa al cliente cuando su bicicleta esté lista.", after: "Avisa al cliente cuando su bicicleta esté lista. Háblale de tú y di el horario del taller." },
      { title: "Índice: agregar la carpeta sitio", who: "Codex", file: "INDICE.md", before: "servicio: órdenes y avisos.", after: "servicio: órdenes y avisos.\nsitio: la página donde se consulta una orden." },
    ],
    prompt: ["Avisar cuando la bicicleta está lista", "Manda un aviso al cliente cuando su orden pase a «entregable». Un solo aviso por orden, aunque se marque dos veces."],
    map: [["", [["g", "CLAUDE.md", "Raíz del proyecto"]]], ["servicio/avisos", [["g", "CLAUDE.md", "servicio/avisos"], ["Py", "enviar.py", "Python"], ["d", "lista.txt", "Documento"]]], ["servicio/ordenes", [["g", "AGENTS.md", "servicio/ordenes"], ["Py", "orden.py", "Clase"]]], ["specs", [["d", "README.md", "Documento"], ["c", "001-registro-de-bicicletas", "3 archivos"], ["c", "002-avisos-de-entrega", "7 archivos"]]], ["sitio", [["Ht", "index.html", "HTML"]]]],
  },
  mirador: {
    name: "central-reservas-mirador", path: "~/ejemplos/central-reservas-mirador", files: 53,
    issues: [["error", "Enlace roto: docs/guias/temporadas.md", "Lo nombra AGENTS.md y no existe."], ["warning", "Guía muy larga: docs/arquitectura.md", "Un agente la lee completa cada vez."]],
    proposals: [],
    prompt: ["Rediseñar la pantalla de disponibilidad", "Rediseña la pantalla de disponibilidad para que recepción vea de un vistazo qué habitaciones quedan libres esta semana."],
    bands: [["Quién lo usa", "Recepción y huéspedes.", [["user-round", "Recepción", "Navegador"], ["user-round", "Huéspedes", "Teléfono"]]], ["Pantalla", "Una sola para ambos.", [["monitor", "Web", "React"]]], ["Servicios", "Reservas manda.", [["boxes", "Tarifas", "Python"], ["boxes", "Reservas", "Java"]]], ["Datos", "Cada servicio, los suyos.", [["database", "Reservas", "PostgreSQL"]]]],
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"], ["g", "CLAUDE.md", "Raíz del proyecto"]]], ["docs", [["d", "arquitectura.md", "Documento"], ["c", "decisiones", "4 archivos"], ["c", "guias", "3 archivos"]]], ["servicios/reservas", [["g", "AGENTS.md", "servicios/reservas"], ["Ja", "Reserva.java", "Clase"], ["Ja", "Calendario.java", "Clase"]]], ["servicios/tarifas", [["g", "AGENTS.md", "servicios/tarifas"], ["Py", "tarifa.py", "Python"]]], ["web", [["Ts", "Disponibilidad.tsx", "TypeScript"], ["t", "package.json", "Datos"]]]],
  },
  faro: {
    name: "faro-de-niebla", path: "~/ejemplos/faro-de-niebla", files: 41, issues: [], proposals: [],
    prompt: ["Diálogo del guardián al amanecer", "Escribe la conversación del guardián cuando el jugador vuelve al faro después de la primera noche."],
    typed: " Que no mencione el barco: todavía no aparece.",
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"], ["t", "project.godot", "Datos"]]], ["docs", [["d", "tono.md", "Documento"], ["d", "biblia-del-mundo.md", "Documento"]]], ["scripts", [["Gd", "jugador.gd", "Clase"], ["c", "combate", "5 archivos"]]], ["dialogos/faro", [["d", "guardian.md", "Documento"], ["d", "llegada.md", "Documento"]]]],
  },
  espiga: {
    name: "panaderia-la-espiga", path: "~/proyectos/panaderia-la-espiga", files: 28, issues: [], proposals: [],
    prompt: ["Pedidos para el día siguiente", "Que se puedan apartar pedidos hasta las ocho de la noche para recogerlos al día siguiente."],
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["pedidos", [["Ts", "Pedido.ts", "Clase"], ["Ts", "horario.ts", "TypeScript"]]], ["recetas", [["d", "bolillo.md", "Documento"], ["d", "concha.md", "Documento"]]]],
  },
  vivero: {
    name: "sitio", path: "~/clientes/vivero-alcatraz/sitio", files: 19, issues: [],
    proposals: [{ title: "Pieza nueva: nombres de plantas", who: "Claude Code", file: "piezas/nombres.md", before: "", after: "Usa el nombre común primero y el científico entre paréntesis." }],
    prompt: ["Página de cada planta", "Haz una página por planta con foto, riego, luz y precio."],
    map: [["", [["g", "CLAUDE.md", "Raíz del proyecto"], ["Ht", "index.html", "HTML"]]], ["plantas", [["d", "helecho.md", "Documento"], ["d", "lavanda.md", "Documento"]]]],
  },
  optica: {
    name: "sitio", path: "~/clientes/optica-lucero/sitio", files: 23, issues: [["warning", "Carpeta sin anotar en el índice: citas", "El índice no dice para qué sirve."]], proposals: [],
    prompt: ["Apartar una cita", "Que se pueda apartar una cita de examen de la vista sin crear una cuenta."],
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["citas", [["Ts", "agenda.ts", "TypeScript"], ["Ts", "Cita.ts", "Clase"]]], ["armazones", [["t", "catalogo.json", "Datos"]]]],
  },
  norte: {
    name: "sistema-de-inventario-y-etiquetas-para-bodega-norte", path: "~/bodegas/sistema-de-inventario-y-etiquetas-para-bodega-norte", files: 214, issues: [["error", "Enlace roto: docs/etiquetas.md", "Lo nombra AGENTS.md y no existe."]], proposals: [],
    prompt: ["Etiquetas de temperatura", "Agrega a la etiqueta la temperatura a la que se guarda cada caja."],
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["inventario", [["Py", "caja.py", "Clase"], ["Py", "conteo.py", "Python"]]], ["etiquetas", [["Py", "imprimir.py", "Python"], ["t", "tamanos.json", "Datos"]]]],
  },
  sur: {
    name: "sistema-de-inventario-y-etiquetas-para-bodega-sur", path: "~/bodegas/sistema-de-inventario-y-etiquetas-para-bodega-sur", files: 208, issues: [],
    proposals: [{ title: "Prompt: conteo de fin de mes", who: "Codex", file: "prompts/conteo.md", before: "Cuenta las cajas de cada pasillo.", after: "Cuenta las cajas de cada pasillo y anota las que no tengan etiqueta." }],
    prompt: ["Conteo por pasillo", "Prepara una hoja de conteo por pasillo, en el orden en que se camina."], typed: " Una hoja por pasillo.",
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["inventario", [["Py", "caja.py", "Clase"], ["Py", "pasillo.py", "Clase"]]], ["etiquetas", [["Py", "imprimir.py", "Python"]]]],
  },
  coro: {
    name: "coro-municipal", path: "~/discos/respaldo/coro-municipal", files: 17, issues: [], proposals: [],
    prompt: ["Programa del concierto", "Arma el programa de mano del concierto con obra, autor y duración."],
    map: [["", [["g", "CLAUDE.md", "Raíz del proyecto"]]], ["partituras", [["d", "alabado.md", "Documento"], ["d", "pastorela.md", "Documento"]]]],
  },
  riego: {
    name: "bitacora-de-riego", path: "~/proyectos/bitacora-de-riego", files: 12, issues: [], proposals: [],
    prompt: ["Aviso de sequía", "Avisa si una parcela lleva más de tres días sin riego."],
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["parcelas", [["t", "parcelas.csv", "Datos"], ["Py", "riego.py", "Python"]]]],
  },
  recetario: {
    name: "recetario", path: "~/proyectos/recetario", files: 9, issues: [["warning", "Sin guía en la raíz", "Un agente no recibe ninguna instrucción."]], proposals: [],
    prompt: ["Lista del mercado", "Junta los ingredientes de las recetas de la semana en una sola lista."],
    map: [["", [["d", "README.md", "Documento"]]], ["recetas", [["d", "mole.md", "Documento"], ["d", "pozole.md", "Documento"]]]],
  },
  ajedrez: {
    name: "club-de-ajedrez", path: "~/proyectos/club-de-ajedrez", files: 36, issues: [], proposals: [],
    prompt: ["Tabla del torneo", "Muestra la tabla del torneo y quién juega contra quién en la próxima ronda."],
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["torneo", [["Ts", "Ronda.ts", "Clase"], ["Ts", "tabla.ts", "TypeScript"]]], ["jugadores", [["t", "jugadores.json", "Datos"]]]],
  },
  huerto: {
    name: "huerto-escolar", path: "~/proyectos/huerto-escolar", files: 14, issues: [], proposals: [],
    prompt: ["Turnos para regar", "Reparte los turnos de riego entre los grupos, sin repetir grupo en la semana."],
    map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["turnos", [["Py", "turnos.py", "Python"]]], ["cultivos", [["d", "jitomate.md", "Documento"], ["d", "calabaza.md", "Documento"]]]],
  },
};
/** Los que la aplicación recuerda, del más reciente al más viejo. huerto no está: se escoge su carpeta. */
const RECIENTES = ["taller", "mirador", "faro", "espiga", "vivero", "optica", "norte", "sur", "ajedrez", "riego", "recetario", "coro"];
const VARIOS = ["taller", "mirador", "faro", "espiga"];
const MUCHOS = ["taller", "mirador", "vivero", "norte", "faro", "optica", "sur", "espiga", "riego", "recetario", "ajedrez"];
const PIEZAS = [["contexto", "map", "primer-mensaje", "Lo que hay que saber antes de empezar"], ["restricciones", "shield", "limites", "Qué no se toca y qué hacer con las ideas extra"], ["instrucciones", "list-checks", "entrega-por-partes", "Una parte a la vez, con pausa entre ellas"], ["entrega", "package", "mockups", "Propuestas antes de construir"], ["terminado-cuando", "circle-check-big", "terminado-cuando", "Cómo se sabe que quedó"]];

const PROPUESTAS = {
  a: ["A. Fila", "Pestañas arriba, como en un navegador. Con un solo proyecto no se ven."],
  b: ["B. Columna", "Los proyectos en una columna a la izquierda, con su nombre completo y lo pendiente en palabras."],
  c: ["C. Panorama", "Sin pestañas a la vista: el botón del proyecto abre una mesa con todos, tal como los dejaste."],
};
const TECLAS = "En la ventana: Ctrl T, Ctrl W y Ctrl Tab. Si ves esto en un navegador, esas son suyas: usa Ctrl 1 a 9 o, sobre un proyecto, flechas y Supr.";
/** Lo que conviene mirar. Un texto para todas, o uno por propuesta. */
const SITUACIONES = {
  varios: ["Varios abiertos", { a: `Cambia, cierra y abre otro con «+». ${TECLAS}`, b: `Cambia y cierra desde la columna. ${TECLAS}`, c: `Toca el nombre del proyecto, arriba a la izquierda. ${TECLAS}` }],
  uno: ["Uno solo", { a: "Igual que hoy. La fila sale cuando abres el segundo, desde el menú del proyecto.", b: "Igual que hoy. La columna sale cuando abres el segundo, desde el menú del proyecto.", c: "Igual que hoy, pero el nombre del proyecto abre el Panorama en vez de un menú." }],
  abrir: ["Abrir otro", { a: "Es una pestaña más, con la pantalla de inicio de hoy. Si ya está abierto, te lleva a él: nunca se abre dos veces.", b: "Se escoge junto a la columna, sin dejar lo que estás viendo. Si ya está abierto, te lleva a él.", c: "Es el mismo Panorama: arriba los abiertos, abajo los recientes. Escribe para buscar en los dos." }],
  muchos: ["Muchos, a 900 de ancho", { a: "Caben cinco; los demás están en «más», con lo pendiente. Un nombre largo se corta en medio y uno repetido dice de qué carpeta es.", b: "La columna se angosta a siglas. Pasa el ratón para ver el nombre, o ábrela con el botón de abajo.", c: "Se ven todos con su nombre completo, pero hay que abrir el Panorama para verlos." }],
  cerrar: ["Cerrar con algo sin guardar", { a: "Primero te lleva a la pestaña, para que veas qué se perdería, y ahí pregunta.", b: "Pregunta ahí mismo, junto a la columna. No te saca de donde estás.", c: "Pregunta en su tarjeta. Las demás siguen a la vista." }],
  salir: ["Cerrar la aplicación", { a: "Una sola pregunta, con lo de todos los proyectos.", b: "Una sola pregunta, con lo de todos los proyectos.", c: "Una sola pregunta, con lo de todos los proyectos." }],
  falta: ["Carpeta que ya no está", { a: "La pestaña se queda hasta que tú la cierres. Prueba los dos botones.", b: "La columna lo dice con palabras. Prueba los dos botones.", c: "Se arregla en la tarjeta, sin entrar. Prueba los dos botones." }],
  volver: ["Al volver a abrirla", { a: "Regresan las pestañas y quedas en la última. Lo pendiente de las demás aparece conforme se lee.", b: "Regresa la columna y quedas en el último. Lo pendiente de los demás aparece conforme se lee.", c: "Empieza en el Panorama: escoges por dónde seguir." }],
  web: ["En el navegador", { a: "La fila no sale: serían dos filas de pestañas. Cada proyecto es una pestaña del navegador, que ya dice lo pendiente en su título.", b: "La columna sale igual, dentro de una sola pestaña del navegador.", c: "El Panorama funciona igual, dentro de una sola pestaña del navegador." }],
};
