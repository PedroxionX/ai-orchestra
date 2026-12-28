<tarea>
Quiero organizar el trabajo de cada proyecto dentro de AI Orchestra, como en Trello o Taiga: épicas, historias de usuario (HU) y un tablero Kanban. Lo usamos una persona y sus agentes, no un equipo.

En este encargo haz dos cosas, en este orden, y detente:

1. La spec, solo `spec.md`, en una carpeta nueva de `specs/` y con el formato de `specs/001-scripts-y-terminal/spec.md`. Dice qué se quiere y cómo se comprueba, sin decidir la pantalla ni la técnica.
2. Tres mockups que cumplan esa spec.

Cuando escoja uno, la spec se corrige con lo aprobado y siguen el plan y las tareas. No hay código hasta que apruebe eso.
</tarea>

<instrucciones pieza="sdd">
La spec manda. Antes de cambiar código, lee qué dice sobre esto.
- Para construir, haz solo lo que la spec pide. Si falta algo, pregúntame y anótalo ahí primero.
- Para depurar, compara lo que pasa con lo que dice la spec. Si el código no la cumple, corrige el código. Si la spec está mal o no lo dice, corrígela conmigo antes.
</instrucciones>

<instrucciones titulo="Qué incluye">
- **Épicas, HU, tareas y fallas.** Una HU puede ser de una épica y dividirse en tareas. Una falla es su propio tipo.
- **Backlog:** lo pendiente en orden de prioridad, fuera del tablero.
- **Tablero:** columnas que puedo cambiar, agregar y quitar. Las tarjetas se mueven con el ratón y con el teclado.
- **Cada tarjeta:** criterios de aceptación, prioridad, etiquetas y, si está bloqueada, por qué. Solo el título es obligatorio; «Como… quiero… para…» es una sugerencia que puedo ignorar.
- **Buscar y filtrar:** por épica, etiqueta o estado.
- **Enlaces:** al prompt, la spec, el mockup, el cambio de TDD y el commit que le tocan.
- **Copiar como prompt:** la tarjeta con sus criterios y enlaces, lista para mi agente.
- **Opcional, apagado al inicio:** sprints con su objetivo, puntos, límite de tarjetas por columna y avance por épica. Sin prenderlo, el trabajo es un flujo continuo.
</instrucciones>

<restricciones titulo="Lo que debe respetar">
- Cada tarjeta es un archivo de texto dentro de `.ai-orchestra/`: viaja entre mis computadoras y un agente la puede leer. Di qué pasa si la misma cambió en dos.
- Un agente puede proponer tarjetas, que yo acepto, y mover las aceptadas hasta «Por revisar». Solo yo las paso a «Hecho». Si cambio las columnas, debe seguir claro cuáles hacen esos dos papeles.
- Las specs y los cambios de TDD se enlazan, no se copian ni se modifican. La bitácora sigue siendo el registro de lo hecho.
- Que sea simple: crear una tarjeta o moverla toma un paso.
- Fuera de este encargo: asignar personas, roles, permisos de equipo, avisos, chat, control de horas, Gantt, gráficas de velocidad e importar de Trello o Taiga.
</restricciones>

<tarea>
Lee antes `AGENTS.md`, `REGLAS.md` y, en `docs/diseno.md`, «Dónde vive cada cosa», «Specs» y «Pruebas y TDD». Sigue el estilo de los mockups aprobados, sobre todo `mockup-aprobado` y `mockup-pestanas-aprobado`. Usa un proyecto inventado. Propón cómo se llama la sección; «Tablero» ya es el nombre de la vista de Scripts.
</tarea>

<entrega pieza="mockups">
Antes de la arquitectura y del código, enséñame 3 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores. Muéstralas en modo claro y oscuro.

Todas cubren:
- un proyecto sin tarjetas, y cómo se crea la primera
- el backlog, y cómo pasa una HU al tablero
- el tablero con unas 30 tarjetas de varias épicas, buscando y filtrando
- una HU abierta, con sus criterios, tareas y enlaces
- una épica con sus HU
- una tarjeta bloqueada y una falla
- una tarjeta propuesta por un agente, y otra que dejó en «Por revisar»
- copiar una HU como prompt
- cambiar las columnas
- lo mismo con un sprint prendido

Haz como máximo 12 capturas para revisar y no te quedes puliendo sin fin. Al terminar, recomienda una y dime por qué en pocas líneas. Detente y espera mi respuesta.

Lo que hagas va en su propia carpeta, dentro de `.ai-orchestra/mockups/`; si el proyecto no tiene `.ai-orchestra/`, en otra del proyecto. Antes de avisar, entrégalo con `ai-orchestra mockup`: así se ve en AI Orchestra, en Mockups. Esa orden sola, sin nada más, explica cómo.
</entrega>

<tarea>
Ponlos en `.ai-orchestra/mockups/kanban/`, en una sola página.
</tarea>

<terminado-cuando pieza="terminado-cuando">
Está terminado cuando:

- La spec está escrita y lo que no se sabe está marcado como duda, no inventado.
- Los tres mockups se usan de verdad: se crean, abren y mueven tarjetas. Se leen bien a 1440 × 900 y a 900 × 600.
- Me dices en qué parte de la spec no cumple cada mockup, si hay alguna.
- Me dices qué reglas de `REGLAS.md` habría que cambiar o agregar, y cómo quedarían, sin cambiarlas.
- La fila de este encargo en `BITACORA.md` dice qué se hizo, el commit y lo que no probaste. Si no hay una, la agregas.
</terminado-cuando>

<al-terminar>
Cuando termines este encargo, archiva su prompt con `ai-orchestra archive gestion-de-hu-epicas-kanban-tipo-trello-taiga`. Si falla, dímelo.
</al-terminar>
