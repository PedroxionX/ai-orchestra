# Guía para agentes

Aplicación local para ver qué contexto recibe un agente y armar prompts con piezas reutilizables.

Antes de cambiar algo, busca tu tarea en [.ai-orchestra/INDICE.md](.ai-orchestra/INDICE.md).

`.ai-orchestra/` vive en la rama `ai-orchestra`, no en `main`. Si no la tienes, tráela desde la raíz: `git worktree add .ai-orchestra ai-orchestra`. Lo que se guarda ahí puede subirse solo a GitHub, que es público.

- Antes de cambiar algo, lee [REGLAS.md](REGLAS.md): decisiones tomadas y forma de trabajar.
- Al terminar un encargo, agrega una fila a [BITACORA.md](BITACORA.md).
- Al terminar un encargo, propón si sube la versión y espera la respuesta. Las reglas están en [VERSIONADO.md](VERSIONADO.md).
- La referencia visual es el mockup aprobado. Está en la etiqueta `mockup-aprobado`; para abrirlo: `git show mockup-aprobado:mockups/combinado.html > /tmp/mockup.html`.
- Lo nuevo de piezas, índice y preparar el proyecto está en la etiqueta `mockup-piezas-aprobado`: `git show mockup-piezas-aprobado:mockups/piezas-e-indice.html > /tmp/mockup.html`.
- El de la bitácora está en la etiqueta `mockup-bitacora-aprobado`: `git show mockup-bitacora-aprobado:mockups/bitacora.html > /tmp/mockup.html`.
- El de la estructura de un archivo está en la etiqueta `mockup-estructura-aprobado`: `git show mockup-estructura-aprobado:mockups/estructura.html > /tmp/mockup.html`.
- El de leer y escribir Markdown con formato está en la etiqueta `mockup-editor-aprobado`: `git show mockup-editor-aprobado:mockups/editor-markdown.html > /tmp/mockup.html`.
- El de ver mockups está en la etiqueta `mockup-vitrina-aprobado`. Lee sus muestras de proyectos vecinos, así que se abre aquí mismo: `git archive mockup-vitrina-aprobado mockups | tar -x`, y luego `mockups/visor/index.html`. No lo subas.
- Al cambiar una guía del cuaderno, agrega la huella de la anterior a `config/guias-anteriores.txt`; el archivo dice cómo.
- Para usar piezas, o proponer cambios a ellas: [.ai-orchestra/cuaderno/CUADERNO.md](.ai-orchestra/cuaderno/CUADERNO.md). Se cambia en `config/CUADERNO.md`, que es la que `init` copia en otros proyectos, junto con la de inglés, `config/CUADERNO.en.md`; luego se copia aquí.
- El de la biblioteca de mockups y de Propuestas está en la etiqueta `mockup-biblioteca-aprobado`: `git archive mockup-biblioteca-aprobado mockups/biblioteca | tar -x -C /tmp`, y luego `/tmp/mockups/biblioteca/index.html`. Su código está en `core/src/notebook/showcase.rs`, `core/src/notebook/showcase/review.rs` y `ui/src/proposals/`.
- El de las pantallas para teléfono está en la etiqueta `mockup-telefono-aprobado`: `git show mockup-telefono-aprobado:mockups/telefono.html > /tmp/mockup.html`. Se aprobó «Taller», con el panel de «Mesa». Su código está en `ui/src/phone/`; lo demás se comparte con la ventana.
- El de seguir specs de Spec Kit está en la etiqueta `mockup-specs-aprobado`. Son tres páginas, una por vista: `git archive mockup-specs-aprobado mockups/specs | tar -x -C /tmp`, y luego `/tmp/mockups/specs/index.html`. Su código está en `core/src/specs.rs`, `core/src/specs/prepare.rs`, `core/src/specs/comments.rs` y `ui/src/specs/`.
- El de tener varios proyectos abiertos está en la etiqueta `mockup-pestanas-aprobado`: `git archive mockup-pestanas-aprobado mockups/pestanas | tar -x -C /tmp`, y luego `/tmp/mockups/pestanas/index.html#b/varios/claro`. Se aprobó «Columna», la B. Los proyectos abiertos están en `requests/src/open.rs`; lo que cada uno tiene pendiente, en `core/src/pending.rs`; la columna, en `ui/src/column/`; lo que sabe cada renglón, en `ui/src/lib/entries.ts`; y cada proyecto abierto, en `ui/src/views/Stage.tsx`. En la pantalla, lo que es de un proyecto se pide con `useCore()`, nunca con `core`. El ancho es el que deja la columna, no el de la ventana: en los estilos se usa `var(--vw)` y `data-under`, no `vw` ni `@media` de ancho, salvo en lo que ocupa toda la ventana; en el código, `useRoom()`.
- El de Pruebas y TDD está en la etiqueta `mockup-pruebas-aprobado`: `git archive mockup-pruebas-aprobado mockups/pruebas | tar -x -C /tmp`, y luego `/tmp/mockups/pruebas/index.html`. Su código está en `core/src/runs.rs`, `core/src/runs/`, `cli/src/tests.rs`, `cli/src/tdd.rs` y `ui/src/tests/`. Los reportes de `core/tests/reports/` son reales; si agregas una herramienta, guarda ahí uno suyo.
- El de mantener `.ai-orchestra/` al día con Git está en la etiqueta `mockup-git-aprobado`: `git archive mockup-git-aprobado mockups/git | tar -x -C /tmp`, y luego `/tmp/mockups/git/index.html#a/aldia/claro`. Se aprobó «Renglón», la A. Están hechos la terminal y el renglón; faltan los choques en la pantalla y «Todo el proyecto». Su código: `core/src/sync.rs`, `core/src/sync/git.rs`, `core/src/secrets.rs`, `cli/src/sync.rs`, `requests/src/sync.rs` y `ui/src/sync/`. Git se ejecuta solo en `core/src/sync/git.rs`. Sus pruebas usan repositorios temporales: nunca lo pruebes en este.
- Scripts y terminal se construye con la spec [specs/001-scripts-y-terminal/](specs/001-scripts-y-terminal/spec.md), una tarea a la vez. Si algo se ve distinto en su mockup, manda la spec. Correr algo no va en `requests/`, que también usa el navegador: va solo en la ventana. Hecho: ver los scripts y sus fichas, en `core/src/scripts.rs`, `core/src/scripts/notes.rs`, `cli/src/run.rs` y `ui/src/scripts/`; qué archivos se buscan, en `config/tecnologias.toml`. También la terminal: el motor está en `terminal/`, que solo usa la ventana; sus comandos, en `desktop/src/terminal.rs`; y la pantalla, en `ui/src/scripts/shell.ts` y `Terminal.tsx`. Pruebas del motor: `cargo test -p terminal`.
- El de la marca está en la etiqueta `mockup-marca-aprobado`: `git archive mockup-marca-aprobado mockups/marca | tar -x -C /tmp`, y luego `/tmp/mockups/marca/index.html`. Se aprobó «Calderón». El icono está en `desktop/icons/`, con un dibujo propio para 16 y 32 píxeles, y el nombre con el símbolo, en `docs/imagenes/marca-*.svg`.
- Lo que una persona escribe sobre un proyecto va en su `.ai-orchestra/`, nunca solo en la carpeta personal: se guarda con `core/src/kept.rs`. Una carpeta nueva con `.gitignore` se agrega a `ALSO`, en `core/src/sync.rs`, o no llega a la otra computadora.
- Al correr las pruebas, guarda cómo salieron: `ai-orchestra tests` da la línea exacta.
- El diseño técnico aprobado está en [docs/diseno.md](docs/diseno.md). Se construye por partes; cada una se muestra antes de seguir.
- Pruebas del núcleo: `cargo test -p app-core`. Para ver lo que entiende de un proyecto: `cargo run --release --example outline -- carpeta`.
- Comando de terminal, `ai-orchestra`: `cargo run -p cli -- help`; sus pruebas: `cargo test -p cli`.
- La ventana y el navegador piden lo mismo, en `requests/`: una petición nueva se agrega ahí y en `ui/src/lib/core.ts`. Para abrirla en el navegador, compila antes la pantalla (`npm run build` en `ui/`) y usa `cargo run --release -p cli -- web`.
- Un mockup es código ajeno. Si cambias cómo se sirve o se abre (`showcase.rs`, `showcase.js`, `Frame.tsx`, `Review.tsx`), corre también `npm run test:isolation` en `ui/`, con la pantalla, `cli` y `desktop` recién compilados.
- Pruebas de la pantalla: `npm test` en `ui/`. Para compilar y abrir la aplicación: `./run.sh`.
- Los agentes solo hacen commits. Subir y publicar lo hace una persona con `./push-release.sh`.
- Probar e instalar en Mac: sigue [.ai-orchestra/cuaderno/prompts/probar-en-mac.md](.ai-orchestra/cuaderno/prompts/probar-en-mac.md).
- Instalador para Linux: `installer/linux/pack.sh`. Cómo se instala y qué falta en Windows y Mac: [docs/instalar.md](docs/instalar.md).
- `ui/src/types` se genera al correr las pruebas de Rust: no se edita a mano.
- Antes de un commit: `cargo run -q -p cli -- check` dice qué quedó fuera de lugar. Su código está en `core/src/check.rs` y `cli/src/check.rs`.
- Los errores de `examples/` (enlaces rotos, guías sin leer) son a propósito: las pruebas los buscan.
