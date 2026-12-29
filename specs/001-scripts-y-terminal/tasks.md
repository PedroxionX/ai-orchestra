# Tasks: Scripts y terminal

**Input**: [spec.md](spec.md), [plan.md](plan.md) y [research.md](research.md)

**Cómo se usa**: una tarea a la vez, en orden, y se marca `[x]` al comprobarla, no al escribirla. `[P]` puede ir a la par con otras. En el núcleo, la prueba se escribe primero y se ve fallar. Cada **parada** termina con pruebas en verde, commit y la parte a la vista; se sigue cuando la persona responde.

## Phase 1: Setup

- [x] T001 Confirmar que la persona aprobó la spec y anotarlo en su `Status`
- [x] T002 Cambiar las frases de `REGLAS.md`, `README.md` y `docs/diseno.md` que dice el plan, y poner la sección en `AGENTS.md`
- [x] T003 Correr todas las pruebas y anotar cuántas pasan: es lo que no puede romperse. Antes de esta función: 484 de Rust y 121 de la pantalla

## Phase 2: La prueba corta (bloquea las fases 4 en adelante)

**Meta**: saber que la terminal sirve en la ventana, con el menor código posible. Lo de aquí puede tirarse.

- [x] T004 Unir xterm.js con `portable-pty` en la ventana de Linux: escribir con acentos, Tab, flechas, Ctrl C, copiar, pegar, `less` y cambiar de tamaño
- [x] T005 Medir la memoria y si responde con un script que escribe sin parar
- [x] T006 Comprobar que se sabe cuándo se pide una contraseña, y con qué forma del shell aparece Node instalado con `nvm`
- [x] T007 Comprobar que las reglas de seguridad de la página (`csp`) no se aflojan
- [x] T008 Anotar los resultados en `research.md` y corregir el plan si hace falta

**Si algo de esto falla, se para y se le pregunta a la persona.** Si todo sale, se sigue.

## Phase 3: Ver los scripts (US1)

- [x] T009 [US1] Agregar scripts inventados a `examples/taller-ronda`: `.sh`, `Makefile` y `package.json` con `pre`, uno sin comentario y uno sin permiso de ejecución
- [x] T010 [US1] La lista en `core/src/scripts.rs`, con sus pruebas: qué se busca, el comentario inicial, la orden y la carpeta
- [x] T011 [US1] Las fichas en `core/src/scripts/notes.rs`, y `scripts/` en `ALSO`, de `core/src/sync.rs`, con la prueba de las dos computadoras
- [x] T012 [US1] Las peticiones en `requests/src/scripts.rs` y `ui/src/lib/core.ts`
- [x] T013 [US1] La sección en `ui/src/scripts/` y en Ajustes: lista, ficha, editar, sin scripts y fuera de la ventana
- [x] T014 [P] [US1] `ai-orchestra scripts` en `cli/src/run.rs`: lo mismo en texto y con `--json`

**PARADA 1**: enseñar la lista y las fichas con proyectos de verdad. SC-003 comprobado en la ventana: 200 scripts entre 4,400 archivos, en 0.2 s. En el teléfono la sección todavía no sale.

## Phase 4: La terminal (US2)

- [x] T015 [US2] La carpeta `terminal/`: abrir el shell, escribir, cambiar de tamaño, cerrar y contar procesos, con pruebas
- [x] T016 [US2] Los comandos en `desktop/src/terminal.rs`, y una prueba de que `server` y `cli` no dependen de `terminal/`
- [x] T017 [US2] La terminal en la pantalla: barra, alto, ventana chica, una por proyecto, y sin la línea que se pidió quitar
- [x] T018 [US2] Los atajos con el foco en la terminal

**PARADA 2**: enseñar la terminal en la ventana. Comprobada con teclas del sistema en una pantalla oculta. Hasta T024, cerrar la ventana o el proyecto termina lo que corre sin preguntar.

## Phase 5: Correr un script (US3)

- [x] T019 [US3] La huella y las revisiones en `core/src/scripts/reviewed.rs`: primera vez, cambió, dejó de ser delicado
- [x] T020 [US3] Correr por nombre y huella, y negarse si el archivo cambió
- [x] T021 [US3] Revisar y confirmar en la ficha, y el aviso del delicado
- [x] T022 [US3] Las pestañas: estado, tiempo, Detener, Forzar, «Pide tu contraseña» y «Parece que espera respuesta»

**PARADA 3**: enseñar los cuatro casos de la prueba de US3. Desde aquí ya sirve para el día a día.

## Phase 6: No perderlo de vista, y cuando falla (US4 y US5)

- [x] T023 [US4] Las señales en la barra, la columna y los avisos
- [x] T024 [US4] La pregunta al cerrar la ventana y al cerrar un proyecto, junto con lo que está sin guardar. Comprobar SC-002
- [x] T025 [US5] Tapar secretos en `core/src/secrets.rs`, con pruebas
- [x] T026 [US5] Ver y copiar el texto para un agente, y guardar lo que escribió donde diga la persona. Comprobar SC-005

**PARADA 4**

## Phase 7: Pruebas (US6)

- [x] T027 [US6] Guardar la corrida al terminar un script de pruebas, con el mismo código de `tests --save`: Gradle, Maven, `cargo test` y pytest, y lo que resulte de Node
- [x] T028 [US6] El botón en Pruebas y «Ya está en Pruebas» en la pestaña

**PARADA 5**

## Phase 8: Agentes (US7)

- [x] T029 [US7] La conexión local, abierta solo con el permiso prendido, y sus negativas, con pruebas
- [x] T030 [US7] `ai-orchestra run`, el interruptor y quién pidió cada pestaña
- [x] T031 [US7] Decirlo en `config/CUADERNO.md` y `config/CUADERNO.en.md`, con la huella anterior en `config/guias-anteriores.txt`

**PARADA 6**

## Phase 9: Kitty y cierre (US8)

- [x] T032 [US8] «Abrir en kitty», y escoger otra terminal en Ajustes
- [x] T033 Revisar SC-001 a SC-006, los casos raros de la spec, claro y oscuro, 1440 × 900 y 900 × 600
- [x] T034 Correr todas las pruebas, `npm run test:isolation` y `ai-orchestra check`. Comparar con T003
- [x] T035 Escribir la sección en `docs/diseno.md`, revisar los avisos de licencia y completar `BITACORA.md`
- [ ] T036 Proponer la versión

| Criterio | Cómo salió, en la ventana de Linux |
|---|---|
| SC-001 | Dos acciones |
| SC-002 | 20 cierres, nada vivo a los 0.1 s |
| SC-003 | 0.1 s |
| SC-004 | 0.06 s, tres veces |
| SC-005 | En ningún archivo ni en lo copiado o entregado |
| SC-006 | 4.7 MB más que antes de empezar (311.6 contra 306.9, mediana de 5). Incluye la sección Trabajo, que se agregó en medio |

**PARADA 7**: entregar y decir lo que no se probó.

## Phase 10: Varias terminales (US9)

Se construye junto con la red: son las tareas T003 y T004 de [003-red](../003-red/tasks.md).

- [x] T037 [US9] El motor: varias por proyecto, cerrar una y saber en qué carpeta está y qué corre
- [x] T038 [US9] La pantalla: «+», nombres, cerrar y la pregunta
