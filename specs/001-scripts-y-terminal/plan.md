# Implementation Plan: Scripts y terminal

**Branch**: `main` | **Date**: 2026-12-27 | **Spec**: [spec.md](spec.md) | **Investigación**: [research.md](research.md)

## Summary

El núcleo aprende a listar scripts, guardar sus fichas y saber si ya se revisaron. Un programa nuevo y chico, `terminal/`, es el único que corre algo, y solo lo usa la ventana. Así el navegador y el comando no pueden correr nada, ni por error: no lo llevan dentro. La pantalla suma la sección Scripts, con la terminal hasta abajo.

## Technical Context

**Language/Version**: Rust, edición 2024. TypeScript con React 19 en `ui/`

**Primary Dependencies**: las de hoy, más `portable-pty` 0.9.0 en Rust, y `@xterm/xterm` 6.0.0 y `@xterm/addon-fit` 0.11.0 en la pantalla. Las tres son MIT

**Storage**: fichas en `.ai-orchestra/scripts/fichas.toml`; revisiones y permiso de agentes en la carpeta personal; lo que escriben los scripts, solo en memoria

**Testing**: `cargo test --workspace --exclude desktop`; `npm test` en `ui/`; y a mano en la ventana

**Target Platform**: Linux primero. Mac con el mismo código, sin probar. Windows solo ve la lista

**Constraints**: nada corre sin pedirlo; nada se guarda sin pedirlo; no cambia lo que hoy hacen Pruebas, el índice ni `ai-orchestra tests`

## Constitution Check

| Principio | Cómo se cumple |
|---|---|
| I. La persona decide | Revisar la primera vez, confirmar siempre, agentes apagados de inicio |
| II. Sin adivinar | Dice de qué archivo sale; «Parece que espera» cuando no es seguro |
| III. Los secretos no salen | Se tapan al copiar y al entregar a un agente; nada va al disco |
| IV. Lo del proyecto vive en el proyecto | Las fichas viajan; los permisos no |
| V. Por partes | Siete partes, cada una con su parada |

**Cambia una decisión de hoy**: la aplicación no ejecutaba nada del proyecto. La persona lo sabe y lo pidió. Las frases nuevas van en la primera tarea, antes que el código.

## Cómo queda por dentro

| Parte | Nuevo | Se reutiliza |
|---|---|---|
| `config/tecnologias.toml` | `[[scripts]]`: qué archivos se buscan y cómo se escribe su orden | |
| `core/src/scripts.rs` | La lista, el comentario inicial, la huella y qué cambió | Lectura de `package.json` y `Makefile` de `detect.rs` |
| `core/src/scripts/notes.rs` | Las fichas | `kept.rs` |
| `core/src/scripts/reviewed.rs` | Qué se revisó y si los agentes pueden | La carpeta personal |
| `core/src/secrets.rs` | Tapar, además de encontrar | Las formas de `config/secretos.toml` |
| `terminal/` | Abrir, escribir, medir, detener y cerrar. Es lo único que corre algo | |
| `requests/src/scripts.rs` | Ver la lista, leer y guardar fichas. **No corre nada**: lo comparten la ventana y el navegador | |
| `desktop/src/terminal.rs` | Los comandos de la ventana para correr, escribir y detener, y la pregunta al cerrar | El aviso de cierre que ya existe |
| `cli/src/run.rs` | `ai-orchestra scripts` y `ai-orchestra run` | |
| `ui/src/scripts/` | La sección, la ficha, la terminal y sus pestañas | El aviso de la columna y los colores de siempre |

## Decisiones

- **Correr no pasa por `requests/`.** Va en comandos propios de la ventana, como actualizar. La pantalla manda el nombre del script y la huella que la persona vio; el programa vuelve a leer el archivo y, si no coincide, no corre. La pantalla nunca manda una orden escrita por ella.
- **La huella** junta la orden, la carpeta, el contenido y si era delicado. En `package.json` son sus líneas, con `pre` y `post`; en `Makefile`, todo el archivo.
- **Detener** manda Ctrl C. A los 5 segundos ofrece «Forzar», que termina el grupo completo de procesos. Al cerrar la ventana se avisa a todos, se esperan 2 segundos y se fuerza lo que quede.
- **El ambiente** se le pide una vez al shell de la persona, y con él corre la orden, sin shell de por medio. Así aparece lo que instaló `nvm`, y un alias no cambia lo que se enseñó.
- **Lo que escriben** llega a la pantalla en paquetes, no letra por letra. Si la pantalla se atrasa, el script espera: así no se llena la memoria.
- **La terminal se carga al abrirla,** no al abrir la aplicación.
- **Los atajos** de la aplicación no actúan con el foco en la terminal, salvo Ctrl Tab. Copiar y pegar son Ctrl Shift C y Ctrl Shift V, como en las demás.
- **Una conexión local** atiende a `ai-orchestra run`, y existe solo mientras hay algún proyecto con el permiso prendido.

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| xterm.js va mal en WebKitGTK | Probado en la fase 2: va bien. Falta verlo en el escritorio de verdad, en la parada 2 |
| El shell de la persona tarda o no contesta al pedirle su ambiente | Se espera poco, se corre con el de la aplicación y la pestaña lo dice |
| Quedan procesos vivos al cerrar | Prueba automática que cuenta procesos, y SC-002 a mano |
| La página de la ventana se compromete y pide correr algo | Solo puede pedir scripts ya revisados con su huella; lo delicado y lo nuevo se confirma. El shell sí acepta lo que se escriba: por eso los mockups siguen aislados y se corre `npm run test:isolation` |
| Las fichas se suben a un repositorio público | Se suben, como lo demás de `.ai-orchestra/`. Lo que parece un secreto se detiene, como hoy |

## Frases que cambian en los documentos

| Dónde | Cómo queda |
|---|---|
| `REGLAS.md`, regla de las pruebas | «La aplicación corre las pruebas solo si una persona corre su script, o un agente con permiso. Cómo salieron lo sigue leyendo del reporte que deja la herramienta o de lo que escribió en la terminal, nunca de lo que un agente cuente. Lo que no se entiende se guarda tal cual y se dice.» |
| `REGLAS.md`, regla nueva | «Un script del proyecto corre solo desde la ventana y cuando una persona lo pide, o un agente si ella lo permitió en esa computadora. Antes de la primera vez, y si cambió, se enseña completo. Lo que escribe no se guarda sin pedirlo.» |
| `REGLAS.md`, regla nueva | «La terminal es de la persona: lo que escribe ahí corre sin preguntar, también un script delicado, y la pantalla no lo avisa. Los agentes no la usan.» |
| `REGLAS.md`, tabla de pantallas | «Scripts y terminal: Tablero» |
| `README.md`, Privacidad | «El contenido de un proyecto se muestra como texto y no se cargan imágenes remotas. Su código corre solo si tú corres un script o escribes en la terminal, o si un agente tiene tu permiso.» |
| `docs/diseno.md`, Seguridad | Lo mismo que en el README |
| `docs/diseno.md`, Pruebas y TDD | «AI Orchestra no corre las pruebas por su cuenta. Las corre el agente, la persona en su terminal o un script desde la ventana, y la aplicación lee el reporte.» |

## Versión

Al terminar propongo `0.11.0`: hay algo nuevo y nada deja de funcionar igual.
