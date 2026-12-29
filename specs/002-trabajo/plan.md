# Implementation Plan: Trabajo

**Branch**: `main` | **Date**: 2026-12-28 | **Spec**: [spec.md](spec.md)

## Summary

El núcleo aprende a leer y guardar tarjetas, épicas y el tablero, a decidir hasta dónde llega un agente y a deshacer. La ventana y el navegador lo usan con las mismas peticiones; el comando `ai-orchestra work`, con las reglas del agente. La pantalla suma la sección Trabajo, con tres vistas sobre los mismos datos.

## Technical Context

**Language/Version**: Rust, edición 2024. TypeScript con React 19 en `ui/`

**Primary Dependencies**: las de hoy. Ninguna nueva

**Storage**: `.ai-orchestra/trabajo/`; sin ella, la carpeta personal

**Testing**: `cargo test`, `npm test` y uso real en Chrome

**Constraints**: no ejecuta Git ni agentes; no escribe fuera de su carpeta

## Constitution Check

| Principio | Cómo se cumple |
|---|---|
| I. La persona decide | Acepta propuestas y es la única que pasa a terminado |
| II. Sin adivinar | Dice qué archivo no entendió y qué enlace ya no está |
| III. Los secretos no salen | Un archivo con lo que parece un secreto no se sube, como hoy |
| IV. Lo del proyecto vive en el proyecto | Todo en `.ai-orchestra/trabajo/` |
| V. Por partes | Un commit por parte, con pruebas en verde |

## Los archivos

```text
.ai-orchestra/trabajo/
  tablero.toml                                  estados, papeles y lo opcional
  tarjetas/21-avisar-por-whatsapp.md            una por tarjeta
  epicas/2-avisos-al-cliente.md                 una por épica
```

Una tarjeta lleva su encabezado entre `+++`, como los prompts, y luego texto:

```markdown
+++
formato = 1
numero = 21
tipo = "hu"

estado = "por-hacer"
lugar = 3.0
desde = "2026-12-28T15:20:00Z"

titulo = "Avisar por WhatsApp cuando la bicicleta está lista"

epica = "2-avisos-al-cliente"

prioridad = "alta"

etiquetas = ["mensajes"]

specs = ["specs/002-avisos-de-entrega"]
+++

**Como** dueño del taller, **quiero** …

## Criterios de aceptación

- [ ] El aviso sale una sola vez.

## Tareas

- [x] Escribir el texto del aviso
```

El orden y los renglones vacíos del encabezado están a propósito: Git junta solo dos cambios si no son de renglones pegados. El título, que siempre está, separa dónde va la tarjeta de lo que se le agrega: moverla en una computadora y escribirle en otra no choca.

## Decisiones

- **El nombre del archivo es su identidad** y no cambia aunque cambie el título. El número es para hablar de ella. Por eso dos computadoras pueden repetir un número sin perder una tarjeta.
- **El lugar es un número con decimales**: ponerla entre 2 y 3 la deja en 2.5 y no toca a las demás. Si ya no cabe otro, se renumera esa parte.
- **Guardar es campo por campo.** La pantalla manda cómo estaba y cómo queda; el núcleo cambia solo lo distinto. Si ese mismo campo cambió por fuera, no guarda y lo dice.
- **Deshacer** guarda los archivos como estaban. Si alguno cambió después, no lo pisa.
- **Las reglas del agente están en el núcleo**, no en el comando.
- **El tablero es del proyecto, no de cada copia de trabajo de Git**: un agente que trabaja en otra copia ve y mueve las mismas tarjetas.
- **En qué quedó** es un dato del encabezado, `quedo`, en su propio grupo. Lo escribe un agente al mover la tarjeta y dura hasta que otro lo cambia, la persona lo quita o la tarjeta llega a revisión.
- **Cada tarjeta dice desde cuándo está donde está**, y quién la dejó si fue un agente. Con eso se sabe qué se terminó en un sprint, sin guardar otra lista.
- **Los commits** para enlazar se leen del historial que Git deja en `.git/logs/HEAD`: es leer un archivo, no ejecutar Git. Se puede escribir uno a mano.
- **Las secciones de criterios y tareas** se reconocen por su título al final del texto, en español o en inglés.

## Cómo queda por dentro

| Parte | Qué hace |
|---|---|
| `core/src/work.rs` | Tipos, la vista y qué se puede enlazar |
| `core/src/work/files.rs` | Leer y escribir cada archivo |
| `core/src/work/change.rs` | Los cambios de la persona, deshacer y lo que puede un agente |
| `core/src/work/prompt.rs` | La tarjeta como prompt |
| `requests/src/work.rs` | Las peticiones |
| `cli/src/work.rs` | `ai-orchestra work` |
| `ui/src/work/` | La sección |

## Frases que cambian en los documentos

| Dónde | Cómo queda |
|---|---|
| `REGLAS.md`, regla nueva | «El trabajo de un proyecto, sus HU, épicas, tareas y fallas, vive en `.ai-orchestra/trabajo/`, un archivo por tarjeta. Un agente propone tarjetas y mueve las aceptadas hasta el estado que la persona escogió; pasar a terminado le toca solo a ella. Specs, prompts, mockups y cambios de TDD se enlazan, no se copian, y la bitácora sigue siendo el registro.» |
| `REGLAS.md`, regla nueva | «Una HU terminada no termina su spec, ni al revés: cada una dice cómo va la otra.» |
| `REGLAS.md`, tabla de pantallas | «Trabajo: Columnas, Mesa y Lista» |
| `config/CUADERNO.md` y la de inglés | Cómo proponer una tarjeta y cómo dejarla por revisar |

## Versión

Al terminar propongo una versión con el segundo número: hay algo nuevo y nada deja de funcionar igual.
