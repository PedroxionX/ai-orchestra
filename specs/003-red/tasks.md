# Tasks: Una red como proyecto

**Input**: [spec.md](spec.md) y [plan.md](plan.md)

**Cómo se usa**: en orden, y se marca `[x]` al comprobarla, no al escribirla. La persona aprobó el mockup y la spec y pidió construirlo, así que las partes van seguidas, con un commit cada una.

## Phase 1: Setup

- [x] T001 Anotar la aprobación en las specs y cambiar las tres reglas en `REGLAS.md`, `README.md` y `docs/diseno.md`
- [x] T002 Correr todas las pruebas y anotar cuántas pasan: 593 de Rust y 159 de la pantalla

## Phase 2: Varias terminales (US5, y la historia 9 de la 001)

- [x] T003 El motor y sus comandos: varias por proyecto, cerrar una y saber qué corre en cada una
- [x] T004 La pantalla: «+», nombres que se distinguen, cerrar con pregunta si algo corre, y la pregunta al cerrar la ventana

## Phase 3: La red anotada (US1, US3, US6)

- [x] T005 Leer `red.toml`: equipos, cambios y qué hacía cada uno en una fecha; lo que no se entiende se dice
- [x] T006 Crear una red, agregar equipos, corregir una dirección y anotar un cambio, sin perder lo que ya estaba
- [x] T007 Qué proyectos dependen de cada equipo, y los avisos en Problemas y en `check`
- [x] T008 Las peticiones, y `ai-orchestra network` en texto y con `--json`

## Phase 4: Las dos vistas (US1, US3, US6)

- [ ] T009 Empezar una red, y la pantalla de una red con sus secciones
- [ ] T010 Plano: lienzo, capas, tiempo, panel, «Datos» y armar la red
- [ ] T011 Carriles: la tabla, el renglón de la red, el mapa y escribir los equipos
- [ ] T012 Anotar un cambio en las dos vistas
- [ ] T013 La prueba que compara los datos de las dos (SC-001)

## Phase 5: Conectarse (US2, US3, US7)

- [ ] T014 Permisos por equipo y por acción, en esa computadora
- [ ] T015 Comprobar: las lecturas, lo que contesta cada sistema y el que no responde
- [ ] T016 Buscar en la red: sin anotar y los que cambiaron de dirección
- [ ] T017 Lo mismo en la pantalla, en las dos vistas

## Phase 6: Correr en un equipo (US4, US5)

- [ ] T018 La orden exacta, su huella y correr en varios
- [ ] T019 Terminales en un equipo, y quitar el permiso las cierra
- [ ] T020 La sección Scripts con «¿Dónde?», la orden sin script y la pestaña con varios equipos
- [ ] T021 Un agente propone correr uno, y la persona lo acepta

## Phase 7: Reiniciar un servicio (US8)

- [ ] T022 Reiniciar, comprobar que volvió y lo que pasa si falla o se corta

## Phase 8: Cierre

- [ ] T023 SC-001 a SC-006 con uso real, en Chrome y en la ventana, a 1440 × 900 y 900 × 600, en claro y en oscuro
- [ ] T024 Todas las pruebas, `npm run test:isolation` y `ai-orchestra check`. Comparar con T002
- [ ] T025 `REGLAS.md`, `docs/diseno.md`, `README.md`, `AGENTS.md`, la guía del cuaderno y `BITACORA.md`
- [ ] T026 Proponer la versión
