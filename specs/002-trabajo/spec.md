# Feature Specification: Trabajo: HU, épicas y Kanban

**Feature Branch**: `main`: aquí no se usan ramas por spec

**Created**: 2026-12-28

**Status**: Hecha el 2026-12-28, con la versión 2 del mockup. Se construyó con [tasks.md](tasks.md).

**Input**: «Quiero gestión de HU, épicas, KANBAN tipo Trello/Taiga.»

Una sección nueva, **Trabajo**: lo que falta, lo que va y lo que ya quedó de un proyecto. Se ve de tres formas (Columnas, Mesa y Lista) y se agrupa por estado o por épica en cualquiera.

La referencia visual es la versión 2 del mockup, en `.ai-orchestra/mockups/kanban/`. Si algo se ve distinto ahí, manda esta spec.

## User Scenarios & Testing

### User Story 1 - Anotar trabajo y moverlo (Priority: P1)

Escribo un título, presiono Enter y ya hay una tarjeta. La arrastro, o la muevo con el teclado, y sigue ahí mañana.

**Why this priority**: sin esto no hay nada que organizar.

**Independent Test**: crear tres tarjetas, moverlas con ratón y con teclado, cerrar la aplicación y volver.

**Acceptance Scenarios**:

1. **Given** un proyecto sin tarjetas, **When** escribo un título y presiono Enter, **Then** se crea con solo eso. «falla: …» y «tarea: …» la crean de ese tipo.
2. **Given** una tarjeta, **When** la suelto en otra columna o entre otras dos, **Then** se queda en ese lugar exacto.
3. **Given** el foco en una tarjeta, **When** uso Mayús y flechas, **Then** cambia de columna o de lugar, y el foco la sigue.
4. **Given** que moví, quité, acepté o descarté algo, **When** toco «Deshacer», **Then** regresa como estaba.
5. **Given** el backlog, **When** lo ordeno, **Then** está fuera del tablero y conserva mi orden.

---

### User Story 2 - Escribir bien una tarjeta (Priority: P1)

La abro y corrijo todo en su lugar, sin botón de guardar.

**Independent Test**: escribir con formato, pegar varios criterios, reordenarlos, ampliar la tarjeta y volver a abrirla.

**Acceptance Scenarios**:

1. **Given** una tarjeta abierta, **When** escribo de qué trata, **Then** es el mismo editor de Markdown del resto de la aplicación, con «Texto exacto».
2. **Given** los criterios o las tareas, **When** presiono Enter, borro un renglón vacío, pego varios renglones o arrastro el asa, **Then** se agrega, se quita, se separan o se ordenan.
3. **Given** cualquier tarjeta, **When** la guardo solo con título, **Then** nada más es obligatorio, y «Como… quiero… para…» es una ayuda que se puede ignorar.
4. **Given** una tarjeta abierta, **When** un agente la mueve o alguien cambia otra parte de ella, **Then** lo mío y lo suyo se conservan. Si cambió lo mismo que yo escribía, no se pisa: pregunta con cuál me quedo.
5. **Given** una tarjeta, **When** la bloqueo, **Then** dice por qué, también desde fuera, y eso no impide moverla.

---

### User Story 3 - Verlo de tres formas (Priority: P1)

**Acceptance Scenarios**:

1. **Given** la sección, **When** cambio entre Columnas, Mesa y Lista, **Then** siguen la búsqueda, los filtros y la tarjeta abierta.
2. **Given** cualquier vista, **When** cambio «Agrupar por», **Then** las partes son estados o épicas, y cada vista recuerda lo que escogí.
3. **Given** que están agrupadas por épica, **When** suelto una tarjeta en otra parte, **Then** cambia su épica y no su estado.
4. **Given** muchas tarjetas, **When** busco o filtro por épica, etiqueta o estado, **Then** se combinan, y dice cuántas son de cuántas.

---

### User Story 4 - Que un agente participe sin decidir (Priority: P1)

**Independent Test**: con el comando, proponer una tarjeta, mover una aceptada a «Por revisar» e intentar pasarla a «Hecho».

**Acceptance Scenarios**:

1. **Given** un agente, **When** propone una tarjeta, **Then** sale punteada, con quién y por qué, y no cuenta como trabajo hasta que la acepto.
2. **Given** una tarjeta aceptada, **When** el agente termina, **Then** la lleva hasta «Por revisar», y la tarjeta dice quién la dejó y cuándo.
3. **Given** cualquier tarjeta, **When** un agente pide pasarla a «Hecho», sacarla de ahí o mover una sin aceptar, **Then** no se mueve y se le dice por qué.
4. **Given** una tarjeta, **When** la copio como prompt, **Then** veo antes el texto exacto, y es el mismo que da el comando.
5. **Given** una tarjeta que un agente dejó a medias, **When** dice en qué quedó, **Then** la tarjeta lo enseña, lo puedo quitar y va en el prompt de quien siga. Al llegar a «Por revisar» se va, si no dice otra cosa.
6. **Given** que cambio, agrego o quito estados, **When** los guardo, **Then** siempre queda claro cuál es hasta donde llega un agente y cuál es el de lo terminado.

---

### User Story 5 - Unirlo con lo que ya existe (Priority: P2)

**Acceptance Scenarios**:

1. **Given** una tarjeta, **When** la enlazo, **Then** escojo de una lista un prompt, una spec, un mockup, un cambio de TDD o un commit, y nada de eso cambia ni se copia.
2. **Given** una tarjeta con spec, **When** la abro, **Then** dice cuántas tareas de esa spec van.
3. **Given** la sección Specs, **When** la abro, **Then** cada spec dice cuántas de sus HU están hechas y lleva a ellas. Ninguna termina a la otra.
4. **Given** un enlace a algo que ya no está, **When** abro la tarjeta, **Then** lo dice.

---

### User Story 6 - Épicas (Priority: P2)

**Acceptance Scenarios**:

1. **Given** una épica, **When** la abro, **Then** veo para qué es y sus tarjetas, por estado.
2. **Given** una épica que ya no sirve, **When** la quito, **Then** sus tarjetas se conservan, sin épica.

---

### User Story 7 - Lo opcional (Priority: P3)

Sprints con objetivo, puntos, límite por estado y avance por épica. Los cuatro empiezan apagados y se prenden por separado.

**Acceptance Scenarios**:

1. **Given** un proyecto nuevo, **When** abro Trabajo, **Then** no se ve ninguno.
2. **Given** los límites prendidos, **When** una columna se pasa, **Then** lo avisa y no impide mover.
3. **Given** un sprint, **When** lo termino con tarjetas sin acabar, **Then** pregunta si regresan al backlog o se quedan.

### Edge Cases

| Caso | Qué pasa |
|---|---|
| Se cambian tarjetas distintas en dos computadoras | Se juntan solas: cada una es un archivo. |
| Una la mueve y la otra le escribe | Git junta las dos cosas. |
| Las dos le agregan datos pegados, como épica y prioridad | Es un choque, como el caso que sigue. |
| Se cambia lo mismo de la misma tarjeta en las dos | Es un choque, como hoy con cualquier archivo de `.ai-orchestra/`: avisa, conserva lo de aquí y se decide con Git. |
| Las dos crean una tarjeta sin conexión y les toca el mismo número | Son dos archivos, así que no se pierde ninguna. La tarjeta dice que el número está repetido y ofrece darle otro. |
| Una quita un estado y la otra tiene ahí una tarjeta | La tarjeta sale en el primer estado. Su archivo no cambia hasta que se mueva. |
| Una tarjeta está mal escrita | No desaparece: la sección y `check` dicen qué archivo es y qué le pasa. Las demás se ven. |
| Un agente escribe a mano en los archivos | La aplicación no lo puede impedir ni saber. La guía pide usar el comando. |
| El proyecto no tiene `.ai-orchestra/` | Se guarda en la carpeta personal y se muda cuando la tenga. |
| Se quita un estado con tarjetas | Pasan al estado anterior, y se puede deshacer. |

## Requirements

- **FR-001**: Cada tarjeta y cada épica DEBE ser un archivo de texto en `.ai-orchestra/trabajo/`, legible sin la aplicación, y viajar con ella.
- **FR-002**: Solo el título DEBE ser obligatorio.
- **FR-003**: Crear o mover DEBE tomar un paso.
- **FR-004**: Todo lo que se mueve con el ratón DEBE poder moverse con el teclado.
- **FR-005**: El último estado DEBE ser siempre el de lo terminado, y otro, hasta donde llega un agente. No puede haber menos de dos estados ni quitarse uno con papel.
- **FR-006**: Un agente DEBE poder proponer tarjetas y mover las aceptadas hasta ese estado. Pasar a terminado DEBE ser solo de la persona.
- **FR-007**: Specs, prompts, mockups, cambios de TDD y commits se enlazan. NO DEBEN copiarse ni modificarse.
- **FR-008**: La bitácora sigue siendo el registro. Trabajo NO DEBE escribir en ella.
- **FR-009**: NO DEBE ejecutarse Git para mostrar los commits que se pueden enlazar.
- **FR-010**: Lo que se ve DEBE existir también en texto: `ai-orchestra work`.
- **FR-011**: Lo que no se conoce de un archivo, como un dato de una versión posterior, DEBE conservarse al guardarlo.
- **FR-012**: Un agente DEBE poder decir en qué quedó una tarjeta: qué está hecho, qué falta y el paso siguiente. Es una sola nota corta, no un historial.

### Key Entities

- **Tarjeta**: HU, tarea o falla. Tiene número, título, estado, lugar y, si se quiere, lo demás.
- **Épica**: un tema con su para qué, que junta tarjetas.
- **Propuesta**: una tarjeta que escribió un agente y nadie ha aceptado.
- **Tablero**: los estados, sus papeles y lo opcional.

## Success Criteria

- **SC-001**: Crear una tarjeta toma escribir su título y Enter; moverla, un solo gesto.
- **SC-002**: Con 500 tarjetas, abrir la sección toma medio segundo o menos.
- **SC-003**: Dos computadoras que cambian tarjetas distintas se juntan sin choques.
- **SC-004**: Ninguna orden del comando deja una tarjeta en el estado de lo terminado.
- **SC-005**: Todo se lee y se usa a 1440 × 900 y a 900 × 600, en claro y en oscuro.

## Assumptions

- En el teléfono la sección todavía no sale, como Scripts.
- Quien usa la aplicación es una persona. No se asigna a nadie.

## Fuera de esta spec

Asignar personas, roles, permisos de equipo, notificaciones, chat, tiempo, Gantt, gráficas de velocidad e importar de Trello o Taiga.
