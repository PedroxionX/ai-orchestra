# Bitácora de prompts

**Los prompts de esta bitácora están sanitizados:** no son el texto original. Se reescribieron para que los entiendan personas y agentes, sin datos personales, rutas privadas ni secretos.

Lo más nuevo va al final. Las decisiones vigentes están en [REGLAS.md](REGLAS.md).

| N.º | Fecha | Qué pidió | Qué se hizo | Commit | Notas |
|---|---|---|---|---|---|
| 1 | 2026-12-22 | Crear una aplicación local, de escritorio y web, con dos partes: un explorador que muestre qué contexto recibe un agente en cada carpeta, y un cuaderno para armar prompts con piezas reutilizables. Trabajar en tres etapas: mockups, diseño técnico y construcción. Contestar primero solo con lo entendido, tres ideas, el estado de la skill `impeccable` y dudas. | Se contestaron los cuatro puntos, sin crear nada. | Sin commit | Tecnología ya decidida: Rust, Tauri 2, React y TypeScript. |
| 2 | 2026-12-22 | Instalar `impeccable` solo en el proyecto y crear el repositorio local. Mostrar los archivos como cuadros en un lienzo, distintos según su tipo o lenguaje, con datos UML opcionales y los archivos de contexto resaltados. Que un agente pueda leer lo mismo. Agregar una sección con el stack y un diagrama de arquitectura hecho por IA. | Tres mockups navegables: Mesa, Taller e Hilo, con siete situaciones, en claro y oscuro. | `4baa310` | La carga de instrucciones se tomó de la documentación oficial de Claude Code. Probado solo en Chrome. |
| 3 | 2026-12-22 | Explicar qué se hizo y por qué se gastaron tantos tokens. | Se indicó dónde estaba la página y en qué se fue el gasto. | Sin commit | De aquí sale la regla de cuidar los tokens. |
| 4 | 2026-12-22 | Combinar las propuestas: Mesa como base; Hilo para escoger proyecto y para arquitectura; alternar vistas en archivo de contexto, carpeta y armar un prompt. Integrar «insertar una pieza» en el mismo flujo. Borrar la versión anterior al aceptar una propuesta. Corregir los `.md` claros en modo oscuro y agregar paletas. Crear esta bitácora y un archivo de reglas. | Mockup combinado con cambio de vistas, flujo de piezas que se puede recorrer con clics y cuatro paletas. Se crearon `REGLAS.md`, `BITACORA.md` y `AGENTS.md`. | `27fd69d` | Aprobado en el encargo 6. |
| 5 | 2026-12-22 | Dejar los commits sin autor mientras se resuelve el acceso a GitHub. | Se rehicieron los commits como «Sin autor», sin correo. | Sin commit propio | Las referencias de esta tabla ya son las nuevas. |
| 6 | 2026-12-22 | Aprobar el mockup combinado, guardarlo en el historial de la forma más limpia y pasar al diseño técnico. | Etiqueta `mockup-aprobado`; los mockups salieron de `main`. Diseño técnico en `docs/diseno.md`. | `41440f5` | El mockup se probó en el motor que usa Tauri en Linux. Falta aprobar el diseño. |
