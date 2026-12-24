"use strict";
/* Un proyecto inventado, el mismo de examples/: la central de reservas Mirador.
   Lo que se ve en pantalla (avance, dudas, siguiente paso) se calcula de estos textos, como lo haría la aplicación. */
const T3 = "`";
const DOCS = {
"specs/001-consulta-de-disponibilidad/spec.md": `# Spec: Consulta de disponibilidad

**Creada**: 2026-11-10
**Estado**: Aprobada

## Historias de usuario

### Historia 1 - Ver la semana de un hotel (Prioridad: P1)

Recepción escoge un hotel y ve qué cuartos quedan libres cada noche de la semana.

**Escenarios de aceptación**:

1. **Dado** un hotel con cuartos libres, **Cuando** recepción lo escoge, **Entonces** ve los siete días con los cuartos libres de cada noche
2. **Dado** un hotel lleno, **Cuando** recepción lo escoge, **Entonces** se le ofrece el hotel más cercano con lugar

## Requisitos funcionales

- **RF-001**: El sistema DEBE mostrar los nueve hoteles y siete noches a la vez
- **RF-002**: Los cuartos en mantenimiento NO DEBEN contar como libres

## Criterios de éxito

- **CE-001**: Recepción contesta «sí hay» o «no hay» en menos de 10 segundos`,
"specs/001-consulta-de-disponibilidad/plan.md": `# Plan: Consulta de disponibilidad

**Resumen**: una consulta nueva en Reservas y una vista de semana en la web.

## Contexto técnico

- **Lenguaje**: Java 21 en ${T3}servicios/reservas${T3}, TypeScript en ${T3}web${T3}
- **Pruebas**: JUnit y Vitest

## Revisión contra la constitución

- **I. Recepción primero**: cumple. Se probó con dos turnos.
- **II. Una reserva nunca se borra**: no aplica, solo lee.`,
"specs/001-consulta-de-disponibilidad/tasks.md": `# Tareas: Consulta de disponibilidad

## Fase 1: Preparación

- [x] T001 Crear ${T3}web/src/disponibilidad.ts${T3}
- [x] T002 [P] Datos de prueba de los nueve hoteles

## Fase 2: Historia 1 - Ver la semana

- [x] T003 [H1] Consulta por hotel y semana en ${T3}servicios/reservas${T3}
- [x] T004 [P] [H1] Prueba: los cuartos en mantenimiento no salen libres
- [x] T005 [H1] Vista de semana en ${T3}web/src/Calendario.tsx${T3}
- [x] T006 [H1] Ofrecer el hotel más cercano con lugar

## Fase 3: Pulir

- [x] T007 [Recepción] Probarlo un turno completo
- [x] T008 Documentar la consulta en ${T3}docs/arquitectura.md${T3}`,
"specs/001-consulta-de-disponibilidad/research.md": `# Investigación

## Decisión: calcular en el servidor

**Por qué**: nueve hoteles por siete noches son pocas filas, y así todas las computadoras ven lo mismo.

**Se descartó**: calcular en el navegador. Dos recepciones podían ver cosas distintas.`,

"specs/002-apartado-por-telefono/spec.md": `# Spec: Apartado por teléfono

**Creada**: 2026-12-02
**Estado**: Borrador
**Lo que se pidió**: «Cuando alguien llama, recepción quiere apartarle un cuarto sin cobrarle todavía»

## Historias de usuario

### Historia 1 - Apartar un cuarto durante la llamada (Prioridad: P1)

Recepción aparta un cuarto a nombre de quien llama, sin pedirle tarjeta. Desde ese momento el cuarto deja de salir libre en los nueve hoteles.

**Por qué esta prioridad**: hoy se anota en papel y el mismo cuarto se ha vendido dos veces.

**Escenarios de aceptación**:

1. **Dado** un cuarto libre, **Cuando** recepción lo aparta, **Entonces** deja de salir libre en las demás computadoras en menos de 5 segundos
2. **Dado** un cuarto que otra persona acaba de apartar, **Cuando** recepción intenta apartarlo, **Entonces** se le avisa y se le ofrecen tres parecidos

### Historia 2 - El apartado vence solo (Prioridad: P2)

Un apartado sin confirmar se libera a las 24 horas, para no dejar cuartos vacíos.

**Escenarios de aceptación**:

1. **Dado** un apartado de hace 24 horas, **Cuando** nadie lo confirma, **Entonces** el cuarto vuelve a salir libre y queda anotado por qué

### Historia 3 - Convertirlo en reserva (Prioridad: P3)

Cuando la persona paga, el apartado se vuelve reserva sin capturar todo otra vez.

## Casos límite

- ¿Qué pasa si se va el internet a media llamada?
- ¿Y si la misma persona aparta cuartos en dos hoteles?

## Requisitos funcionales

- **RF-001**: Recepción DEBE poder apartar un cuarto con solo nombre y teléfono
- **RF-002**: Un cuarto apartado NO DEBE poder venderse en la web
- **RF-003**: El sistema DEBE liberar el apartado a las 24 horas
- **RF-004**: Cada persona puede tener como máximo 2 apartados a la vez
- **RF-005**: Un apartado vencido NO se borra: se cancela con motivo

## Criterios de éxito

- **CE-001**: Apartar un cuarto toma menos de 40 segundos
- **CE-002**: Cero cuartos vendidos dos veces en el primer mes`,
"specs/002-apartado-por-telefono/plan.md": `# Plan: Apartado por teléfono

**Rama**: ${T3}002-apartado-por-telefono${T3}
**Fecha**: 2026-12-04

**Resumen**: un apartado es una reserva en estado «apartada», con hora de vencimiento. Así no hay dos listas de cuartos ocupados.

## Contexto técnico

- **Lenguaje**: Java 21 en ${T3}servicios/reservas${T3}, TypeScript en ${T3}web${T3}
- **Datos**: la base de Reservas, con dos columnas nuevas
- **Pruebas**: JUnit y Vitest
- **Límite**: el apartado se ve en las demás computadoras en menos de 5 segundos

## Revisión contra la constitución

- **I. Recepción primero**: cumple. T016 y T021 se prueban con un turno real.
- **II. Una reserva nunca se borra**: cumple. El vencimiento cancela con motivo.
- **III. Reservas no habla con Cobros**: cumple. El pago llega por el aviso que ya existe.

## Archivos que cambian

${T3}${T3}${T3}text
servicios/reservas/src/main/java/mx/mirador/reservas/
├── Apartado.java
└── VencimientoDeApartados.java
web/src/
├── Calendario.tsx
└── Apartar.tsx
${T3}${T3}${T3}`,
"specs/002-apartado-por-telefono/tasks.md": `# Tareas: Apartado por teléfono

**Se basa en**: plan.md, spec.md, data-model.md y contracts/

## Fase 1: Preparación

- [x] T001 Crear la rama y las carpetas del plan
- [x] T002 [P] Datos de prueba con dos hoteles llenos
- [x] T003 [P] Avisar a recepción qué va a cambiar

## Fase 2: Cimientos

- [x] T004 [BD] Agregar estado y vencimiento a la tabla de reservas
- [x] T005 [BD] Migrar las reservas actuales al estado «confirmada»
- [x] T006 [P] Modelo en ${T3}servicios/reservas/…/Apartado.java${T3}
- [x] T007 Regla: un cuarto apartado no sale libre
- [x] T008 [P] Prueba: una reserva nunca se borra

## Fase 3: Historia 1 - Apartar durante la llamada

- [x] T009 [P] [H1] Prueba del contrato ${T3}contracts/apartados.yaml${T3}
- [x] T010 [P] [H1] Prueba: dos recepciones apartan el mismo cuarto
- [x] T011 [H1] Servicio para apartar en ${T3}servicios/reservas${T3}
- [ ] T012 [H1] Botón «Apartar» en ${T3}web/src/Calendario.tsx${T3}
- [ ] T013 [H1] Formulario de nombre y teléfono en ${T3}web/src/Apartar.tsx${T3}
- [ ] T014 [H1] Avisar si alguien más lo apartó y ofrecer tres parecidos
- [ ] T015 [P] [H1] Ver los cambios de otras computadoras en menos de 5 segundos
- [ ] T016 [H1] [Recepción] Probarlo una hora con el turno de la mañana

## Fase 4: Historia 2 - El apartado vence solo

- [ ] T017 [P] [H2] Prueba: a las 24 horas el cuarto vuelve a salir libre
- [ ] T018 [H2] Proceso que vence apartados cada minuto
- [ ] T019 [H2] Anotar el motivo de la cancelación
- [ ] T020 [H2] Mostrar cuánto falta para que venza
- [ ] T021 [H2] [Recepción] Probarlo un día completo

## Fase 5: Historia 3 - Convertirlo en reserva

- [ ] T022 [H3] Pasar de apartada a confirmada al recibir el pago
- [ ] T023 [P] [H3] Prueba: no se pierde ningún dato al confirmar
- [ ] T024 [H3] Botón «Confirmar» en la ficha del cuarto

## Fase 6: Pulir

- [ ] T025 [P] Textos según la guía de mensajes
- [ ] T026 Actualizar ${T3}docs/arquitectura.md${T3}`,
"specs/002-apartado-por-telefono/research.md": `# Investigación

## Decisión: el apartado es un estado de la reserva

**Por qué**: con dos tablas, un cuarto podía salir libre en una y ocupado en la otra.

**Se descartó**: una tabla aparte de apartados.

## Decisión: vencer cada minuto

**Por qué**: recepción acepta un minuto de más. Hacerlo al instante pedía otro servicio.`,
"specs/002-apartado-por-telefono/data-model.md": `# Modelo de datos

## Reserva

- **estado**: apartada, confirmada o cancelada
- **vence_el**: fecha y hora. Solo existe si está apartada
- **motivo**: obligatorio al cancelar

## Cambios de estado permitidos

1. De apartada a confirmada, al recibir el pago
2. De apartada a cancelada, al vencer o por petición
3. De confirmada a cancelada, siempre con motivo`,
"specs/002-apartado-por-telefono/contracts/apartados.yaml": `openapi: 3.1.0
paths:
  /apartados:
    post:
      summary: Aparta un cuarto por 24 horas
      requestBody:
        required: [cuarto, nombre, telefono]
      responses:
        "201": { description: Apartado }
        "409": { description: Alguien más lo apartó }`,
"specs/002-apartado-por-telefono/checklists/requirements.md": `# Revisión de la spec

- [x] CHK001 No habla de lenguajes ni de bases de datos
- [x] CHK002 Cada requisito se puede probar
- [x] CHK003 No quedan dudas marcadas
- [x] CHK004 Los criterios de éxito se pueden medir`,
"specs/002-apartado-por-telefono/notas-de-recepcion.md": `# Notas de recepción

Plática con el turno de la mañana, 3 de diciembre.

- La mayoría de las llamadas dura menos de dos minutos
- Casi nadie quiere dar su tarjeta por teléfono
- «Si son familias grandes, dos cuartos no alcanzan»`,

"specs/003-avisos-de-llegada/spec.md": `# Spec: Avisos de llegada

**Creada**: 2026-12-23
**Estado**: Borrador
**Lo que se pidió**: «Que el huésped reciba un mensaje un día antes con la hora y cómo llegar»

## Historias de usuario

### Historia 1 - Recibir el aviso un día antes (Prioridad: P1)

El huésped recibe un mensaje con su hora de entrada, la dirección y un teléfono para avisar si llega tarde.

**Escenarios de aceptación**:

1. **Dado** una reserva para mañana, **Cuando** son las 10 de la mañana, **Entonces** el huésped recibe el aviso en el idioma en que reservó

## Requisitos funcionales

- **RF-001**: El sistema DEBE mandar el aviso un día antes de la llegada
- **RF-002**: El aviso DEBE llegar por [NEEDS CLARIFICATION: ¿correo, WhatsApp o los dos?]
- **RF-003**: Si la reserva se hizo el mismo día, el aviso [NEEDS CLARIFICATION: ¿se manda al momento o no se manda?]
- **RF-004**: Los textos DEBEN seguir la guía de mensajes

## Criterios de éxito

- **CE-001**: Las llamadas para preguntar cómo llegar bajan a la mitad`,
"specs/003-avisos-de-llegada/checklists/requirements.md": `# Revisión de la spec

- [x] CHK001 No habla de lenguajes ni de bases de datos
- [ ] CHK002 Cada requisito se puede probar
- [ ] CHK003 No quedan dudas marcadas
- [x] CHK004 Los criterios de éxito se pueden medir`,

"specs/004-lista-de-espera/spec.md": `# Spec: Lista de espera

**Creada**: 2026-12-15
**Estado**: Aprobada

## Historias de usuario

### Historia 1 - Anotarse cuando no hay lugar (Prioridad: P1)

Si el hotel está lleno, recepción anota a la persona. Si se libera un cuarto, sale primero para ella.

## Requisitos funcionales

- **RF-001**: Recepción DEBE poder anotar a alguien con nombre, teléfono y fechas
- **RF-002**: Al liberarse un cuarto, el sistema DEBE avisar a recepción a quién llamar`,
"specs/004-lista-de-espera/plan.md": `# Plan: Lista de espera

**Fecha**: 2026-12-18

**Resumen**: una lista por hotel y noche en ${T3}servicios/reservas${T3}. No toca los apartados.

## Revisión contra la constitución

- **I. Recepción primero**: cumple.
- **II. Una reserva nunca se borra**: cumple. Salir de la lista también guarda el motivo.`,
"specs/004-lista-de-espera/research.md": `# Investigación

## Decisión: avisa a recepción, no al huésped

**Por qué**: una llamada evita que dos personas de la lista crean que ganaron el cuarto.`,

"specs/features/F13-tarifas-de-temporada/spec.md": `# Spec: Tarifas de temporada

**Creada**: 2026-11-25

## Historias de usuario

### Historia 1 - Cobrar distinto en temporada alta (Prioridad: P1)

Gerencia define fechas de temporada alta y cuánto sube el precio en cada hotel.

## Requisitos funcionales

- **RF-001**: Los precios DEBEN calcularse en pesos
- **RF-002**: Una reserva ya hecha NO DEBE cambiar de precio`,
"specs/features/F13-tarifas-de-temporada/plan.md": `# Plan: Tarifas de temporada

**Resumen**: la temporada vive en ${T3}servicios/tarifas${T3}. Reservas solo pregunta el precio.`,
"specs/features/F13-tarifas-de-temporada/tasks.md": `# Tareas: Tarifas de temporada

Este archivo es solo un índice. Las tareas están en:

- ${T3}tareas/01-calculo.md${T3}: el cálculo en ${T3}servicios/tarifas${T3}
- ${T3}tareas/02-pantalla.md${T3}: la pantalla para gerencia`,
"specs/features/F13-tarifas-de-temporada/tareas/01-calculo.md": `# El cálculo

1. Agregar la temporada a ${T3}servicios/tarifas/modelos.py${T3}
2. Sumar el porcentaje en ${T3}servicios/tarifas/calculadora_de_tarifas.py${T3}
3. Probar la noche en que cambia la temporada`,
"specs/features/F13-tarifas-de-temporada/tareas/02-pantalla.md": `# La pantalla

1. Calendario para marcar fechas de temporada
2. Un porcentaje por hotel, con el precio de ejemplo a un lado`,

".specify/memory/constitution.md": `# Constitución de Mirador

**Versión**: 1.1.0
**Aprobada**: 2026-11-03

## Principios

### I. Recepción primero

Todo cambio visible se prueba con un turno real antes de publicarse.

### II. Una reserva nunca se borra

Se cancela, y siempre queda el motivo.

### III. Reservas no habla con Cobros

El calendario funciona aunque los pagos estén caídos.`,
"specs/README.md": `# Cómo escribimos specs

Una carpeta por cambio. Las que empiezan con F vienen del documento de gerencia y van en ${T3}features/${T3}.`,
"specs/glosario.md": `# Glosario

- **Apartado**: cuarto guardado a un nombre, todavía sin pagar
- **Temporada alta**: fechas que gerencia marca cada año`,
};
const PLANTILLA = `# [PROJECT_NAME] Constitution

## Core Principles

### [PRINCIPLE_1_NAME]

[PRINCIPLE_1_DESCRIPTION]

### [PRINCIPLE_2_NAME]

[PRINCIPLE_2_DESCRIPTION]

## Governance

[GOVERNANCE_RULES]`;

/* Cuándo cambió algo en cada carpeta. */
const MOVIDA = { "001": "28 de noviembre", "002": "hoy 9:12", "003": "ayer", "004": "18 de diciembre", F13: "1 de diciembre" };
/* Los nombres de Spec Kit van en configuración: una versión nueva no obliga a cambiar código. */
const PASOS = {
  constitution: ["Llenar la constitución", "Los principios que toda spec debe cumplir."],
  specify: ["Escribir una spec", "Qué se quiere y para quién, sin decir cómo se programa."],
  clarify: ["Aclarar las dudas", "El agente pregunta y escribe tus respuestas en la spec."],
  plan: ["Hacer el plan", "Cómo se va a construir, revisado contra la constitución."],
  tasks: ["Dividir en tareas", "Convierte el plan en una lista ordenada."],
  analyze: ["Revisar que todo cuadre", "Compara spec, plan y tareas. No cambia nada."],
  implement: ["Seguir con las tareas", "El agente programa y marca cada tarea al terminarla."],
  converge: ["Comprobar contra el código", "Busca lo que la spec pide y el código no hace. Si falta algo, lo agrega a las tareas."],
};
/* Qué guías recibe Claude Code según las carpetas que toca una spec. Sale de lo que la aplicación ya calcula. */
const GUIAS = {
  raiz: [["CLAUDE.md", "La de la raíz del proyecto"], ["AGENTS.md", "La importa CLAUDE.md"]],
  "servicios/reservas": ["servicios/reservas/CLAUDE.md", "Al tocar servicios/reservas"],
  "servicios/tarifas": ["servicios/tarifas/AGENTS.md", "Claude Code no la lee: ahí falta un CLAUDE.md", true],
};
const PIEZAS = [
  { name: "entrega-por-partes", purpose: "instrucciones", about: "Avanzar por etapas y detenerse", text: "Trabaja por partes. Al terminar cada una, enséñame qué cambió y espera mi respuesta antes de seguir." },
  { name: "commit-y-push", purpose: "instrucciones", about: "Guardar y subir cada parte", text: "Al cerrar cada parte haz commit, solo con las pruebas en verde. No subas nada sin preguntarme." },
  { name: "limites", purpose: "restricciones", about: "Qué no se toca en Mirador", own: true, options: [["no tocar", "servicios/cobros"]], text: "Haz lo que pido y nada más. Si se te ocurre algo extra, proponlo aparte. No toques `servicios/cobros`.\n\nCualquier cambio visible se prueba primero con recepción." },
  { name: "forma-de-hablar", purpose: "rol", about: "Idioma, tono y largo de las respuestas", text: "Háblame en español. Contesta corto. Si algo quedó a medias o no lo probaste, dilo en la primera línea." },
  { name: "primer-mensaje", purpose: "entrega", about: "Qué contestar antes de empezar", text: "Antes de empezar, dime en pocas líneas qué entendiste y qué vas a hacer." },
  { name: "revision-visual", purpose: "terminado-cuando", about: "Lista para revisar lo que se ve", text: "Revisa lo que se ve en claro y oscuro, con textos largos y sin datos." },
];
