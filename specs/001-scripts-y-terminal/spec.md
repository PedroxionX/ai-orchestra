# Feature Specification: Scripts y terminal

**Feature Branch**: `main`: aquí no se usan ramas por spec

**Created**: 2026-12-27

**Status**: Aprobada el 2026-12-28. Se construye con [tasks.md](tasks.md). La historia 9 se agregó el 2026-12-29 y es un borrador: falta aprobar cómo se ve y construirla.

**Input**: «Quiero correr desde AI Orchestra los scripts que ya tiene cada proyecto. Hoy tengo que recordar cuáles hay y abrir una terminal para cada uno.»

Una sección nueva, **Scripts**. A la izquierda, los scripts del proyecto; a la derecha, la ficha del que elegiste; hasta abajo, una terminal. Los scripts corren en esa terminal, cada uno en su pestaña.

La referencia visual es la versión 2 del mockup, en `.ai-orchestra/mockups/scripts/`, con dos cambios que pidió la persona y que mandan sobre lo que ahí se ve:

1. Se quita la línea «Lo que escribes aquí corre sin preguntar. Solo tú la usas…» de la terminal.
2. El recuadro de la derecha es solo para la ficha. Lo que escribe un script, su estado, detenerlo y contestarle pasan a la terminal.

## User Scenarios & Testing

### User Story 1 - Ver qué scripts hay y entenderlos (Priority: P1)

Abro Scripts y veo los que tiene el proyecto, juntos, sin buscarlos ni recordarlos. Elijo uno y su ficha me dice qué hace, con mis palabras si ya las escribí.

**Why this priority**: es lo primero que falta hoy, y sirve aunque todavía no se corra nada.

**Independent Test**: abrir un proyecto con `.sh`, `package.json` y `Makefile`, comparar la lista con lo que hay, escribir una ficha y verla en otra computadora.

**Acceptance Scenarios**:

1. **Given** un proyecto con scripts, **When** abro la sección, **Then** cada uno dice su nombre, de qué archivo sale y su comentario inicial, si tiene.
2. **Given** un script, **When** le pongo nombre, grupo, qué hace y si es delicado, se queda abierto o es de pruebas, **Then** se guarda en `.ai-orchestra/` y el script no cambia.
3. **Given** un proyecto sin scripts, **When** abro la sección, **Then** dice qué buscó y me deja escoger un archivo.
4. **Given** el navegador, **When** abro Scripts, **Then** veo la lista y las fichas, y dice que ahí no se corren.
5. **Given** cualquier proyecto, **When** lo abro, **Then** no corre nada.

---

### User Story 2 - Una terminal hasta abajo (Priority: P1)

Escribo órdenes en la carpeta del proyecto sin salir de la ventana, con mi shell de siempre.

**Why this priority**: es donde van a correr los scripts, y ya sirve sola.

**Independent Test**: escribir con acentos, usar Ctrl C, las flechas, Tab y un programa de pantalla completa como `less`, y cerrar la ventana.

**Acceptance Scenarios**:

1. **Given** la sección Scripts, **When** abro la terminal, **Then** está en la carpeta del proyecto, con mis colores y mis atajos del shell.
2. **Given** la terminal abierta, **When** la estiro, la guardo en su barra o cambio de sección o de proyecto, **Then** lo que corría sigue y lo escrito se conserva.
3. **Given** una ventana de 900 × 600, **When** la abro, **Then** ocupa la sección, y su flecha regresa a la lista.
4. **Given** el foco en la terminal, **When** uso Ctrl W o Ctrl K, **Then** los recibe el shell, no la aplicación.

---

### User Story 3 - Correr un script (Priority: P1)

Elijo un script, veo qué se va a correr, confirmo y lo sigo en su pestaña de la terminal.

**Why this priority**: es lo que se pidió.

**Independent Test**: correr uno que termina, uno que se queda abierto, uno que pide contraseña y uno delicado; cambiar un script ya revisado y volver a correrlo.

**Acceptance Scenarios**:

1. **Given** un script que nunca se ha corrido en esta computadora, **When** pido correrlo, **Then** la ficha enseña la orden exacta, su carpeta y el contenido completo, y espera a que diga que ya lo leí.
2. **Given** un script ya revisado, **When** pido correrlo, **Then** pregunta una vez, con la orden y la carpeta, y Enter lo corre.
3. **Given** uno que cambió desde que lo revisé, **When** pido correrlo, **Then** lo vuelve a enseñar y marca lo nuevo.
4. **Given** uno delicado, **When** pido correrlo, **Then** sale un aviso con lo que escribí que hace, y Enter no lo corre.
5. **Given** que confirmé, **When** empieza, **Then** la terminal se abre en una pestaña con su nombre, cuánto lleva y Detener. La ficha no cambia de lugar.
6. **Given** uno marcado «se queda abierto», **When** corre, **Then** dice «Abierto», no «Corriendo».
7. **Given** uno que pide una contraseña, **When** la pide, **Then** la pestaña lo dice, el foco va a la terminal y lo que escribo no se ve ni se guarda.
8. **Given** uno que parece esperar otra respuesta, **When** lleva 8 segundos callado con su última línea a medias, **Then** dice «Parece que espera respuesta».

---

### User Story 4 - No perder de vista lo que corre (Priority: P2)

Sigo trabajando en otra parte y sé si algo terminó, falló o me espera.

**Independent Test**: dejar un servidor abierto, cambiar de sección y de proyecto, y cerrar la ventana.

**Acceptance Scenarios**:

1. **Given** algo corriendo, **When** estoy en otra sección u otro proyecto, **Then** lo dicen la barra, en Scripts, y la columna, en su proyecto.
2. **Given** que terminó, falló o me espera y no lo estoy viendo, **When** pasa, **Then** sale un aviso con «Ver».
3. **Given** algo corriendo, **When** cierro la ventana o el proyecto, **Then** pregunta una sola vez, nombra lo que se va a detener y, si acepto, no queda nada corriendo.
4. **Given** que cerré la ventana, **When** la vuelvo a abrir, **Then** nada corre solo.

---

### User Story 5 - Falló: pasarlo a un agente (Priority: P2)

Cuando un script falla, copio el error listo para mi agente.

**Independent Test**: hacer fallar un script que escribe una contraseña inventada y revisar lo copiado.

**Acceptance Scenarios**:

1. **Given** un script que falló, **When** termina, **Then** su pestaña dice «Falló», con qué código, y lo que escribió sigue ahí.
2. **Given** esa pestaña, **When** pido copiar para un agente, **Then** veo el texto exacto antes de copiarlo, con lo que parece un secreto ya tapado.
3. **Given** lo que escribió, **When** no hago nada, **Then** se olvida al cerrar la pestaña o la ventana. Solo se guarda si lo pido y donde yo diga.

---

### User Story 6 - Correr las pruebas desde Pruebas (Priority: P2)

En Pruebas toco «Correr las pruebas» y la corrida nueva aparece ahí.

**Independent Test**: con un proyecto de pytest y uno de cargo, correr desde Pruebas y ver la corrida guardada.

**Acceptance Scenarios**:

1. **Given** un script marcado «es de pruebas», **When** toco el botón en Pruebas, **Then** me lleva a Scripts, con la misma pregunta de siempre.
2. **Given** que terminó, **When** dejó un reporte que se sabe leer, **Then** se guarda como lo hace `ai-orchestra tests --save` y la pestaña dice «Ya está en Pruebas».
3. **Given** que no dejó reporte, **When** termina, **Then** lo dice y no inventa un resultado.
4. **Given** ningún script marcado, **When** abro Pruebas, **Then** se ve igual que hoy.

---

### User Story 7 - Permitir que un agente corra scripts (Priority: P3)

Prendo un interruptor y mi agente puede pedir los scripts que ya revisé.

**Independent Test**: pedirlo con el interruptor apagado, prendido, con uno delicado, con uno que cambió y con la ventana cerrada.

**Acceptance Scenarios**:

1. **Given** el interruptor apagado, que es como empieza, **When** un agente usa `ai-orchestra run`, **Then** no corre nada y le dice por qué.
2. **Given** el interruptor prendido, **When** pide uno revisado, sin cambios y no delicado, **Then** corre en una pestaña que dice que lo pidió un agente, y recibe lo que escribió con los secretos tapados.
3. **Given** el interruptor prendido, **When** pide uno delicado, uno sin revisar o uno que cambió, **Then** no corre.
4. **Given** la ventana cerrada, **When** lo pide, **Then** no corre y dice que hay que abrirla.

---

### User Story 8 - Abrir la carpeta en kitty (Priority: P3)

Con un botón abro esa carpeta en mi terminal de siempre, en su propia ventana.

**Acceptance Scenarios**:

1. **Given** kitty instalada, **When** toco «Abrir en kitty», **Then** se abre en la carpeta de esa pestaña.
2. **Given** otra terminal escogida en Ajustes, **When** la uso, **Then** el botón dice su nombre. Si no hay ninguna, no hay botón.

---

### User Story 9 - Varias terminales en un proyecto (Priority: P2)

Borrador del 2026-12-29. La persona vio varias terminales en el mockup de una red y las pidió también aquí. Se ve en la versión 3 de ese mockup, en `.ai-orchestra/mockups/red/`.

Abro otra terminal en su pestaña, sin cerrar la que ya tengo: en una sigue el servidor y en la otra trabajo.

**Independent Test**: dejar un servidor en una, escribir en otra, correr un script y cerrar la del servidor.

**Acceptance Scenarios**:

1. **Given** la terminal abierta, **When** toco «+», **Then** se abre otra pestaña con mi shell en la carpeta del proyecto, lista para escribir. La anterior sigue como estaba.
2. **Given** varias, **When** veo sus pestañas, **Then** cada una dice en qué carpeta está o qué está corriendo, y las repetidas llevan número.
3. **Given** una sin nada corriendo, **When** la cierro, **Then** se cierra sin preguntar y queda al frente la de al lado.
4. **Given** una con algo corriendo, **When** la cierro, **Then** pregunta una vez y dice qué se detiene.
5. **Given** varias en un proyecto, **When** cambio de sección o de proyecto y regreso, **Then** siguen ahí. Cada proyecto tiene las suyas.

### Edge Cases

| Caso | Qué pasa |
|---|---|
| El script cambia entre que lo leo y lo corro | Se compara otra vez justo antes de correr. Si cambió, no corre y se vuelve a enseñar. |
| Llama a otro archivo | La revisión cubre solo el archivo que se enseña, y la ficha lo dice. |
| Un script de `package.json` tiene `pre` y `post` | Se enseñan también, porque npm los corre. |
| Un objetivo de `Makefile` | Se enseña ese objetivo, pero cualquier cambio en el archivo pide revisarlo otra vez. |
| No tiene permiso de ejecución | La orden que se enseña empieza con su intérprete, como `bash run.sh`. No se cambia el archivo. |
| Es un acceso directo que sale del proyecto | No se lista. |
| Ya está corriendo | «Correr» cambia por «Ver», que lleva a su pestaña. |
| No hace caso a Detener | A los 5 segundos ofrece «Forzar». |
| Escribe sin parar | Se conservan las últimas 5,000 líneas y la ventana sigue respondiendo. |
| Se suelta de la terminal y queda por detrás | No se puede seguir ni detener, y la guía lo dice. |
| Otra persona le quita «delicado» por Git | Cuenta como cambio: se vuelve a revisar en esta computadora. |
| Escribo a mano un script delicado en la terminal | Corre, como en cualquier terminal. No hay aviso en la pantalla, por decisión de la persona; queda dicho en `REGLAS.md`. |
| El archivo o la carpeta desaparecen | La ficha lo dice y no se puede correr. Lo que ya corría sigue. |

## Requirements

### Functional Requirements

**Ver**

- **FR-001**: La lista DEBE salir de los `.sh` del proyecto, de todos los scripts de `package.json` y `composer.json` y de los objetivos de `Makefile`. Qué se busca es configuración, no código.
- **FR-002**: Un archivo que no se reconoció DEBE poder agregarse escogiéndolo.
- **FR-003**: La aplicación NO DEBE decir qué hace un script por su cuenta. Muestra su comentario inicial y lo que escribió la persona, cada cosa con su nombre.
- **FR-004**: Nombre, grupo, qué hace y las tres marcas (delicado, se queda abierto, es de pruebas) DEBEN guardarse en `.ai-orchestra/` y viajar con ella.

**Correr**

- **FR-005**: Un script DEBE correr solo desde la ventana, y cuando una persona lo pide o un agente con permiso. Nunca al abrir un proyecto.
- **FR-006**: La primera vez en cada computadora, y si cambió, DEBE enseñarse la orden exacta, la carpeta y el contenido.
- **FR-007**: DEBE confirmarse cada vez, y con más cuidado si es delicado.
- **FR-008**: Que ya se revisó, y si los agentes pueden correr, DEBE guardarse solo en esa computadora.
- **FR-009**: Todo script DEBE correr en una pestaña de la terminal, con su estado, cuánto lleva y cómo detenerlo.
- **FR-010**: El recuadro de la derecha DEBE enseñar solo la ficha. Revisar antes de correr y confirmar son parte de ella.

**Terminal**

- **FR-011**: Cada proyecto DEBE tener su terminal, con el shell de la persona, y una pestaña por cada script que corre.
- **FR-018** (borrador): DEBE poder haber varias terminales de la persona a la vez en un proyecto, cada una con su shell y su pestaña, junto a las de los scripts. Cambia lo que decía FR-011, que era una sola.
- **FR-012**: La terminal NO DEBE llevar el texto «Lo que escribes aquí corre sin preguntar…» ni otro parecido.
- **FR-013**: Un agente NO DEBE poder escribir en ella ni leerla, tampoco con su permiso prendido. Lo único que recibe es lo que escribió el script que pidió.
- **FR-014**: Al cerrar la ventana o el proyecto NO DEBE quedar corriendo nada de lo que se abrió ahí, salvo lo que se soltó por su cuenta.

**Secretos**

- **FR-015**: Lo que escribe un script o la terminal NO DEBE guardarse en el disco sin que la persona lo pida.
- **FR-016**: Lo que se copia para un agente, o se le entrega, DEBE llevar tapado lo que parece un secreto.
- **FR-017**: El navegador y el teléfono NO DEBEN poder correr nada ni abrir la terminal, aunque alguien haga la petición a mano.

### Key Entities

- **Script**: una orden del proyecto, con su carpeta y el archivo de donde sale.
- **Ficha**: lo que la persona escribió de un script. Viaja con el proyecto.
- **Revisión**: la huella de lo que la persona leyó y aprobó. Se queda en esa computadora.
- **Pestaña**: un shell o un script que corre o ya terminó. Vive mientras la ventana está abierta.

## Success Criteria

- **SC-001**: Correr un script ya revisado toma dos acciones: Correr y confirmar.
- **SC-002**: En 20 cierres seguidos con algo corriendo, no queda ningún proceso de los que se abrieron ahí.
- **SC-003**: La lista sale en medio segundo o menos en un proyecto de 4,400 archivos.
- **SC-004**: Con un script escribiendo sin parar, Detener responde en un segundo o menos.
- **SC-005**: Después de correr un script que escribe una contraseña inventada, esa contraseña no aparece en ningún archivo ni en lo copiado.
- **SC-006**: Sin abrir la terminal, la ventana ocupa la misma memoria que hoy, con 5 MB de margen.

## Assumptions

- Primero Linux, que es donde se puede probar. En Mac el código es el mismo, pero no se da por hecho hasta probarlo ahí.
- En Windows la sección enseña la lista y las fichas, y dice que todavía no se corren.
- No se incrusta kitty: en Wayland una ventana no se mete dentro de otra. La terminal es propia y usa el mismo shell.

## Fuera de esta spec

Programar scripts a una hora, encadenarlos, correrlos en otra computadora y editarlos desde aquí.
