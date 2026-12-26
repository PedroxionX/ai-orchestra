"use strict";
/* Lo que va y viene, inventado. lineas: [" " igual, "-" se quita, "+" se agrega; texto]. */
const COSAS = {
  horario: { clase: "prompt", nombre: "Horario de entregas", archivo: "prompts/horario.md", quien: "Inés", cuando: "hace 6 min", que: "Cambió", lineas: [[" ", "Agrega el horario de entregas a la página de una orden."], ["-", "De lunes a viernes, de 9 a 18."], ["+", "De lunes a viernes, de 9 a 19. Sábados, de 10 a 14."], [" ", "Si el taller cierra ese día, dilo."]] },
  tono: { clase: "pieza", nombre: "tono-del-taller", archivo: "piezas/tono-del-taller.md", quien: "Inés", cuando: "hace 20 min", que: "Nueva", lineas: [["+", "Háblale de tú al cliente."], ["+", "Frases cortas, sin palabras de mecánica."]] },
  indice: { clase: "indice", nombre: "Índice", archivo: "INDICE.md", quien: "Teo", cuando: "hace 1 h", que: "Cambió", lineas: [[" ", "servicio: órdenes y avisos."], ["+", "sitio: la página donde se consulta una orden."]] },
  avisos: { clase: "prompt", nombre: "Avisar cuando la bicicleta está lista", archivo: "prompts/avisos.md", quien: "Tú", cuando: "hace 3 min", que: "Cambió", lineas: [[" ", "Manda un aviso al cliente cuando su orden pase a «entregable»."], ["+", "Un solo aviso por orden, aunque se marque dos veces."]] },
  ruedas: { clase: "pieza", nombre: "medidas-de-rueda", archivo: "piezas/medidas-de-rueda.md", quien: "Tú", cuando: "hace 12 min", que: "Nueva", lineas: [["+", "Las medidas van en pulgadas, como vienen en la llanta."]] },
};
/** Un choque: el mismo archivo cambió aquí y en GitHub. Los trozos con dos versiones son los que hay que decidir. */
const CHOQUES = {
  avisos: { clase: "prompt", nombre: "Avisar cuando la bicicleta está lista", archivo: "prompts/avisos.md", quien: "Inés", mia: "hoy, 10:42", suya: "hoy, 10:31", trozos: [
    { igual: "Manda un aviso al cliente cuando su orden pase a «entregable»." },
    { mia: "Un solo aviso por orden, aunque se marque dos veces.", suya: "Si no recoge en tres días, manda otro aviso." },
    { igual: "El aviso dice el número de orden." },
    { mia: "Di también el horario del taller.", suya: "Di también cuánto se debe." }] },
  indice: { clase: "indice", nombre: "Índice", archivo: "INDICE.md", quien: "Teo", mia: "ayer, 18:05", suya: "ayer, 19:20", trozos: [
    { igual: "servicio: órdenes y avisos." },
    { mia: "sitio: la página pública.", suya: "sitio: la página donde se consulta una orden." }] },
};
const CLASES = { prompt: ["message-square-text", "Prompt"], pieza: ["puzzle", "Pieza"], indice: ["signpost", "Índice"] };
const REPO = "github.com/taller-ronda/servicio";
/** Los tres ajustes. El que se ofrece al prender va marcado. */
const AJUSTES = {
  traer: ["Traer", "arrow-down", { auto: ["Automático", "Al abrir el proyecto y cada 5 minutos."], boton: ["Con un botón", "Revisa si hay algo y te avisa. Lo traes tú."], nunca: ["Nunca", "Ni revisa ni trae."] }],
  subir: ["Subir", "arrow-up", { auto: ["Automático", "Un minuto después de lo último que guardaste."], boton: ["Con un botón", "Te dice qué falta. Lo subes tú."], nunca: ["Nunca", "Lo tuyo se queda en esta computadora."] }],
  que: ["Qué se trae", "folder", { carpeta: ["Solo .ai-orchestra/", "Tu código, tu rama y lo que tienes a medias no se tocan."], todo: ["Todo el proyecto", "También adelanta tu rama. Si choca con algo tuyo, no la toca y te avisa. Subir sigue siendo solo la carpeta."] }],
};
const PROPUESTAS = {
  a: ["A. Renglón", "Un renglón fijo en la orilla de abajo, siempre con lo mismo en el mismo lugar. Las vistas flotan encima. Al tocarlo sube un cajón a todo lo ancho."],
  b: ["B. Isla", "Una sola barra: Git se une a la de las vistas. Dice una cosa a la vez y crece solo si hay algo que hacer. Al tocarla se abre una tarjeta."],
};
const SITUACIONES = {
  aldia: { nombre: "Todo al día", mira: "Escribe algo en Cuaderno y guárdalo: pasa a «sin subir». Los otros proyectos de la columna tienen su propio estado." },
  primera: { nombre: "Prenderla por primera vez", mira: "Usa el interruptor. Antes de prender se ve qué se sube, qué no y qué falta hacer en las ramas que todavía llevan la carpeta." },
  llego: { nombre: "Llegó algo nuevo", variantes: { auto: "Traer solo", boton: "Traer con botón" }, mira: { auto: "Ya está en tu carpeta. Queda señalado hasta que digas que lo viste.", boton: "Está en GitHub y todavía no en tu carpeta. Se puede ver qué cambia antes de traerlo." } },
  subir: { nombre: "Cambios sin subir", variantes: { auto: "Subir solo", boton: "Subir con botón" }, mira: { auto: "La cuenta corre de verdad: espera a que llegue a cero, o súbelo ya.", boton: "No sube nada hasta que toques Subir." } },
  choque: { nombre: "Un choque", mira: { a: "Dos archivos. Aquí se decide parte por parte, y a la derecha se ve cómo va quedando.", b: "Dos archivos. Aquí se escoge una versión completa, o se juntan a mano." } },
  falla: { nombre: "Algo falló", variantes: { internet: "Sin internet", permiso: "Sin permiso para subir" }, mira: { internet: "Se puede seguir trabajando. «Probar otra vez» simula que ya volvió.", permiso: "Traer sigue funcionando. Probar otra vez no lo arregla: el permiso lo da otra persona." } },
  sinrepo: { nombre: "Sin Git o sin repositorio", variantes: { no: "Sin Git", remoto: "Sin repositorio en línea" }, mira: { no: "«Buscar otra vez» simula que ya hiciste lo que pide, un paso a la vez.", remoto: "«Buscar otra vez» simula que ya hiciste lo que pide." } },
  apagada: { nombre: "Apagada", mira: "La aplicación no usa Git ni se conecta por esto. La carpeta sigue como estaba." },
};
