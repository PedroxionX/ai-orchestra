# Investigación: Scripts y terminal

Lo que se revisó antes del plan, el 2026-12-27. La prueba corta de la fase 2 se hizo el 2026-12-28; lo que dejó está en «Lo que dijo la prueba corta». Lo marcado **por comprobar** todavía no se sabe.

## La terminal

| Opción | Qué se encontró | Decisión |
|---|---|---|
| Incrustar kitty | Tiene su propia ventana. En Wayland, [meter la de otro programa pide un compositor dentro de la aplicación](https://discourse.gnome.org/t/embedding-external-window-in-gtk-window/2371). No se encontró que kitty ofrezca otra forma. | No. Un botón la abre aparte |
| [xterm.js](https://xtermjs.org) 6.0.0 | Solo dibuja y recibe teclas; necesita un proceso detrás. Licencia MIT, sin dependencias. Hay aplicaciones con Tauri que la usan. | **Sí**, con `@xterm/addon-fit` 0.11.0 |
| Dibujar una propia | Los programas de pantalla completa piden cientos de códigos. | No |

### Lo que dijo la prueba corta

Una ventana mínima con WebKitGTK 2.54.5, xterm.js, `portable-pty` y las mismas reglas de seguridad de la aplicación, con teclas puestas por el sistema y no por la página. **Sirve.**

| Qué | Cómo salió |
|---|---|
| `á é ü Ó` con tecla de acento, `ñ Ñ ¡` | Bien, con teclado latinoamericano |
| Tab, flechas, Ctrl C, `less` y cambiar de tamaño | Bien |
| Copiar con Ctrl Shift C y pegar con Ctrl Shift V | Bien. Pegar solo funciona con la tecla: el motor no deja leer el portapapeles desde un botón, así que no habrá botón «Pegar» |
| De la tecla a la pantalla | 10 ms la mitad de las veces; 28 ms lo peor |
| Un programa que escribe sin parar, 17 segundos y 65 MB | La memoria no pasa de unos 175 MB en el proceso de la página, y no crece. La pantalla sigue viva; Ctrl C responde en 0.2 s |
| Memoria | 64 MB la página sin terminal, 82 MB con ella. No se carga hasta abrirla |
| Reglas de la página (`csp`) | Iguales. Ninguna violación |

**Sin probar:** el teclado con el método de entrada de GNOME en el escritorio de verdad, y Mac.

## El proceso de atrás

- **`portable-pty` 0.9.0**, MIT, del proyecto WezTerm. Abre una terminal de verdad en Linux, Mac y Windows. Su última versión es de febrero de 2025. Si se abandona, solo la usa una carpeta y se puede cambiar.
  Al soltar su escritor presiona Enter: una orden a medias podría correr en un shell abierto con `sudo`, que no se puede terminar desde aquí. Por eso `terminal/` usa uno propio.
- **`tauri-plugin-pty`** se descartó: se describe como en desarrollo, y daría a la pantalla permiso de correr cualquier cosa. Aquí la pantalla solo puede pedir un script por su nombre o abrir el shell.

## Saber si espera una respuesta

- **Una contraseña:** el programa le pide a la terminal que no muestre lo que se escribe, y que lo entregue por renglón. Eso se puede leer, así que es seguro. Comprobado con `sudo`: `portable-pty` lo deja leer. El propio shell también apaga el eco mientras escribes, pero no pide renglones; así se distinguen.
- **Un «sí»:** no hay señal. Se deduce de que lleva 8 segundos callado y su última línea quedó a medias. Por eso dice «Parece que». No se usa con los que se quedan abiertos.

## Con qué ambiente corre

Al abrir la ventana desde el menú de aplicaciones, no recibe lo que la persona configuró en su shell, como la ruta de Node con `nvm`. El script fallaría aquí y no en su terminal. Comprobado con una carpeta personal inventada y la configuración que trae Ubuntu, que se sale si el shell no es interactivo:

| Forma | ¿Aparece Node de `nvm`? |
|---|---|
| `-c` y `-l -c` | No |
| `-i -c` y `-l -i -c` | Sí |

Correr el script dentro de un shell interactivo tiene un problema: ahí valen sus alias, y uno llamado `make` cambiaría lo que corre sin que la persona lo vea. Por eso se le pide al shell, una vez, solo su ambiente (`-l -i`), y la orden corre con él, sin shell de por medio: corre justo lo que se enseñó.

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
| Node | `NODE_OPTIONS`, con dos salidas: la de siempre en la terminal y JUnit en el archivo temporal. Comprobado con Node 26. Si el proyecto ya escoge la suya, no se agrega nada: Node no acepta mezclarlas |
| Vitest y las demás | No se puede desde fuera sin cambiar el script. No se guarda nada y la pestaña lo dice: guardar su salida como texto rompería FR-015 |

Si un script llama dos veces a pytest o a Node, el archivo temporal se queda con la última. Lo que dice una prueba que falla se guarda con lo que parece un secreto tapado.

Lo que se agrega a la orden se ve en la revisión, como parte de ella.

## Cómo le pide un agente

Hoy la terminal y la ventana no se hablan. Dos caminos:

- **Por archivos**, como lo demás. Pero lo que escribe el script tendría que pasar por el disco, y eso rompe FR-015.
- **Por una conexión local**, un archivo de tipo socket en la carpeta personal que solo esa cuenta puede abrir. Nada queda escrito. **Es la escogida.** En Linux y Mac no necesita otra biblioteca.

El interruptor limita a AI Orchestra, no al agente: uno que ya puede usar tu terminal puede correr el script por su cuenta. La pantalla no debe prometer otra cosa.
