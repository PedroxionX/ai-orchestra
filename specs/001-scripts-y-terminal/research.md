# Investigación: Scripts y terminal

Lo que se revisó antes del plan, el 2026-12-27. Lo marcado **por comprobar** se decide en la fase 2 de [tasks.md](tasks.md), con una prueba corta.

## La terminal

| Opción | Qué se encontró | Decisión |
|---|---|---|
| Incrustar kitty | Tiene su propia ventana. En Wayland, [meter la de otro programa pide un compositor dentro de la aplicación](https://discourse.gnome.org/t/embedding-external-window-in-gtk-window/2371). No se encontró que kitty ofrezca otra forma. | No. Un botón la abre aparte |
| [xterm.js](https://xtermjs.org) 6.0.0 | Solo dibuja y recibe teclas; necesita un proceso detrás. Licencia MIT, sin dependencias. Hay aplicaciones con Tauri que la usan. | **Sí**, con `@xterm/addon-fit` 0.11.0 |
| Dibujar una propia | Los programas de pantalla completa piden cientos de códigos. | No |

**Por comprobar:** cómo se comporta xterm.js en WebKitGTK, el motor de la ventana en Linux. No se encontró nada escrito sobre eso. Lo que más importa: acentos, copiar y pegar, y cuánto tarda en salir una letra.

## El proceso de atrás

- **`portable-pty` 0.9.0**, MIT, del proyecto WezTerm. Abre una terminal de verdad en Linux, Mac y Windows. Su última versión es de febrero de 2025. Si se abandona, solo la usa una carpeta y se puede cambiar.
- **`tauri-plugin-pty`** se descartó: se describe como en desarrollo, y daría a la pantalla permiso de correr cualquier cosa. Aquí la pantalla solo puede pedir un script por su nombre o abrir el shell.

## Saber si espera una respuesta

- **Una contraseña:** el programa le pide a la terminal que no muestre lo que se escribe, y que lo entregue por renglón. Eso se puede leer, así que es seguro. **Por comprobar** que `portable-pty` lo deje leer; si no, se lee directo del sistema.
- **Un «sí»:** no hay señal. Se deduce de que lleva 8 segundos callado y su última línea quedó a medias. Por eso dice «Parece que». No se usa con los que se quedan abiertos.

## Con qué ambiente corre

Al abrir la ventana desde el menú de aplicaciones, no recibe lo que la persona configuró en su shell, como la ruta de Node con `nvm`. El script fallaría aquí y no en su terminal. Se corre a través de su shell. **Por comprobar:** si basta con el de inicio de sesión (`-l`) o hace falta también el interactivo (`-i`).

## Qué detecta hoy la aplicación

`core/src/detect.rs` busca siete nombres (`test`, `build`, `dev`, `start`, `serve`, `lint`, `check`) y toma uno por cada uso. Sirve para el índice y no se cambia. La lista de scripts es otra función, que reutiliza cómo se leen esos archivos y cómo se sabe si es npm, pnpm, yarn o bun.

`Makefile` se lee con una regla sencilla que también toma `.PHONY` y variables como si fueran objetivos. Hoy no se nota, porque solo se buscan los siete nombres; al listar todos, hay que filtrarlos.

## Dónde se guarda cada cosa

- **Las fichas**, en `.ai-orchestra/scripts/fichas.toml`, con `core/src/kept.rs`. No pueden ir sueltas en `.ai-orchestra/`: `kept.rs` escribe un `.gitignore` con `*` en la carpeta del archivo, y ahí escondería todo. `scripts/` se agrega a `ALSO`, en `core/src/sync.rs`, o no llegaría a la otra computadora.
- **La revisión y el permiso de los agentes**, en la carpeta personal. Si viajaran por Git, otra persona podría aprobar un script por ti.

## Los reportes de las pruebas

Hoy el reporte pasa por una tubería, y en una terminal no se puede. Con un script:

| Herramienta | Cómo |
|---|---|
| Gradle y Maven | Dejan su archivo solos |
| `cargo test` | Se lee lo que escribió en la pestaña |
| pytest | `PYTEST_ADDOPTS=--junitxml=<archivo temporal>`. Sirve aunque el script llame a pytest por dentro |
| Node | **Por comprobar** si acepta por variable dónde dejarlo |
| Vitest y las demás | No se puede desde fuera sin cambiar el script. Se guarda su salida como texto, y se dice que no se entendió |

Lo que se agrega a la orden se ve en la revisión, como parte de ella.

## Cómo le pide un agente

Hoy la terminal y la ventana no se hablan. Dos caminos:

- **Por archivos**, como lo demás. Pero lo que escribe el script tendría que pasar por el disco, y eso rompe FR-015.
- **Por una conexión local**, un archivo de tipo socket en la carpeta personal que solo esa cuenta puede abrir. Nada queda escrito. **Es la escogida.** En Linux y Mac no necesita otra biblioteca.

El interruptor limita a AI Orchestra, no al agente: uno que ya puede usar tu terminal puede correr el script por su cuenta. La pantalla no debe prometer otra cosa.
