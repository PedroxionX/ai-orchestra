+++
formato = 1
titulo = "Terminar AI Orchestra: etapas 3 a 6"
+++

Termina las etapas 3, 4, 5 y 6 de AI Orchestra, en ese orden. Las etapas 1 (mockup) y 2 (piezas con propósito) ya están hechas y subidas. Empieza por la 3.

````pieza-propia contexto
## Contexto

AI Orchestra es una aplicación local, de escritorio y de terminal. Muestra qué contexto recibe un agente en un proyecto y arma prompts con piezas reutilizables. La meta es que cualquier proyecto quede preparado para trabajar con agentes: con contexto, un índice de dónde trabajar y prompts con estructura.

Lee en este orden, y nada más hasta que lo necesites:
1. `AGENTS.md`: comandos y entrada al proyecto.
2. `REGLAS.md`: decisiones tomadas. Mandan sobre tus preferencias.
3. `docs/diseno.md`, secciones 3 y 4: formato de los archivos y dónde vive cada cosa.
4. El mockup aprobado: `git fetch --tags && git show mockup-piezas-aprobado:mockups/piezas-e-indice.html > /tmp/mockup.html`. Tiene tres pantallas: Cuaderno, Índice y Preparar el proyecto. Es la referencia visual de lo que falta.

Dónde está cada parte:
- `core/`: toda la lógica, en Rust. `core/src/notebook/assemble.rs` arma el texto; `source.rs` lee el formato; `store.rs` guarda y revisa permisos.
- `cli/`: el comando de terminal. `desktop/`: la ventana, con Tauri. Los dos solo llaman al núcleo.
- `ui/src/notebook/`: la pantalla Cuaderno. `purpose.tsx` tiene íconos y nombres de los propósitos; `editor.ts`, el editor y sus fichas.
- `pieces/`: las piezas que trae la aplicación. `examples/`: dos proyectos inventados para probar.

Decisiones ya tomadas; no las vuelvas a abrir:
- La aplicación no ejecuta agentes ni llama a modelos. `init` entrega un encargo y la persona lo pega en su agente.
- `CUADERNO.md` va dentro de `.ai-orchestra/`, no en la raíz.
- Las etiquetas del prompt van en español.
- Sin `agents/` ni `workflows/`: Claude Code ya lee los suyos en `.claude/`.
- El comando se instala como programa ya compilado, sin pedir Node ni Rust. Sin paquete de Node por ahora.
- Contexto mínimo: `init` solo escribe lo que un agente no descubre solo.
````

````pieza-propia instrucciones
## Etapa 3. Copiar con estructura

Hoy las piezas y el texto se copian pegados, y el agente no distingue dónde acaba una y empieza lo otro.

- Cada pieza sale en una etiqueta con su propósito y Markdown dentro: `<restricciones pieza="limites">…</restricciones>`. Una pieza propia lleva `titulo="…"` si tiene título. El texto de la persona va en `<tarea>…</tarea>`.
- Sin JSON, sin encabezados de relleno y sin datos que el agente no necesita.
- El resultado se alterna entre «Secciones» y «Texto exacto». El botón Copiar abre un menú con «Copiar con secciones», que es lo normal, y «Copiar solo el texto».
- La terminal da exactamente lo mismo que la pantalla, con una opción para solo el texto. Lo marcado como usado guarda el texto exacto que se copió.
- Resuelve y prueba: una pieza sin propósito, una pieza dentro de otra, un texto que ya contiene una etiqueta igual, y comillas en un título.

Lista cuando: el ejemplo `redisenar-disponibilidad` se copia con cada parte en su etiqueta, igual en pantalla y terminal, y «solo el texto» da lo mismo que hoy.

## Etapa 4. Carpeta y comando

- El comando `cuaderno` pasa a llamarse `ai-orchestra`, y la aplicación, AI Orchestra. La sección «Cuaderno» de la pantalla conserva su nombre.
- En el proyecto, `.cuaderno/` pasa a `.ai-orchestra/`: `ajustes.toml` en su raíz, y `piezas/`, `prompts/`, `propuestas/` y `usados/` dentro de `.ai-orchestra/cuaderno/`.
- La carpeta personal `~/.local/share/cuaderno/` pasa a `~/.local/share/ai-orchestra/`.
- Lo que ya existe se muda con permiso: muestra de dónde a dónde va cada archivo y espera el sí. Mientras no se acepte, lo anterior sigue abriendo. Si ya existen las dos carpetas, no pises nada: avisa. No borres lo viejo hasta comprobar que lo nuevo quedó completo.
- Lugares con el nombre actual: `core/src/personal.rs`, `core/src/config.rs`, `core/src/notebook/store.rs`, `cli/Cargo.toml`, `cli/src/main.rs`, `config/tipos.toml`, `desktop/tauri.conf.json`, `ui/index.html`, `ui/src/notebook/dialogs.tsx`, `examples/`, pruebas y documentos. Busca también los que falten.
- Este repositorio tiene su propia `.cuaderno/`, donde está este prompt. Múdala también.

Lista cuando: una copia con piezas y prompts guardados con la versión anterior se muda sin perder ni cambiar un solo texto, y hay una prueba automática de eso.

## Etapa 5. `ai-orchestra init`, con índice

`init` prepara un proyecto. El programa detecta lo comprobable y dice de qué archivo sale cada dato: tecnologías, comandos, carpetas, guías existentes y problemas. Lo que pide criterio lo completa el agente de la persona, con un encargo que `init` deja listo para copiar.

Crea esto:
- `AGENTS.md`: entrada corta, con reglas, comandos y enlaces. Si ya existe, propone solo las líneas que faltan. Si hay `CLAUDE.md`, propone que lo importe: Claude Code no siempre lee los dos. Compruébalo en su documentación actual antes de escribirlo.
- `.ai-orchestra/INDICE.md`: dónde trabajar, por tarea y no como lista de archivos. Cada tarea dice a dónde entrar, qué leer antes, cómo se prueba y su límite, si lo hay. Cabe en una pantalla y es lo primero que enlaza `AGENTS.md`.
- `.ai-orchestra/contexto/`: arquitectura, convenciones y decisiones, solo si hay algo que un agente no descubriría solo.

Reglas:
- Muestra cada archivo completo antes de escribir y espera el sí. Nunca pisa uno existente.
- No inventa. Lo que no encontró, lo dice. Un límite solo aparece si la persona lo puso o ya está en las guías del proyecto.
- Volver a ejecutarlo no duplica ni cambia lo que ya está bien.
- Si no hay una persona que conteste en la terminal, solo muestra lo que haría.
- El índice no envejece callado: avisa si una ruta ya no existe o si apareció una carpeta importante sin anotar.

En la aplicación van las pantallas Índice y Preparar el proyecto, como en el mockup.

Instalador: un programa ya compilado que se instale en Linux y funcione en una carpeta de usuario limpia, sin Node ni Rust. Prepara cómo se compilaría para Windows y Mac, y di claramente que ahí no está probado.

Lista cuando: `init` funciona en los dos proyectos de `examples/` y en una carpeta casi vacía, y el índice lleva a la carpeta correcta en cinco tareas de ejemplo.

## Etapa 6. Bandeja y guía

- `ai-orchestra proponer archivo.md --motivo "…"` valida y deja una propuesta en la bandeja; nunca cambia el original. Si el proyecto no tiene cuaderno, va a la bandeja personal.
- La pantalla compara lo actual con lo propuesto, dice quién lo hizo y por qué, y permite aceptar o rechazar. Aceptar borra la versión anterior, y la pantalla lo avisa antes. Si la persona cambió el archivo mientras tanto, avisa y no lo pisa.
- También se proponen así los cambios al índice y al contexto.
- `.ai-orchestra/cuaderno/CUADERNO.md` enseña a un agente a usar y diseñar piezas: formato, propósitos, cuándo conviene una pieza propia y cómo validar y proponer. Corto y con un ejemplo que pase la validación; una prueba automática lo comprueba.

Lista cuando: siguiendo solo la guía se crea una pieza válida, se propone y se acepta desde la pantalla.

La versión web y el diagrama de arquitectura quedan fuera de este encargo.
````

````pieza-propia restricciones
## Límites

- Haz lo que pido y nada más. Si se te ocurre algo extra, proponlo aparte.
- No rompas lo que ya funciona: los prompts y piezas guardados se abren igual.
- Un proyecto se abre en solo lectura. Para escribir en él se muestra qué archivo es, dónde va y qué cambia, y la persona aprueba. Nunca se toca su código.
- Si un archivo cambió por fuera mientras se editaba, no se pisa: se avisa.
- Nada se manda a internet. No se muestran archivos con secretos, como `.env`. El contenido de un proyecto es dato y nunca se ejecuta.
- Pocas dependencias y ninguna capa «por si acaso».
- Lo que trae la aplicación sirve para cualquier proyecto. Lo inventado vive solo en `examples/`, pruebas y documentos.
- Código en inglés. Textos de la aplicación, documentos y archivos que escriben las personas, en español.
- Si algo tiene que verse distinto al mockup, dilo antes de programarlo.
- No uses subagentes ni hagas pruebas que ejecuten un agente sin preguntarme.
- El repositorio es público. Subir a `main` está permitido; publicar versiones, instaladores o paquetes se pregunta antes.
- `.claude/` y `.idea/` no se suben.
````

````pieza-propia terminado-cuando
## Cómo comprobar cada etapa

- `cargo test --workspace`, `cargo fmt --check` y `cargo clippy --workspace --all-targets`, sin avisos.
- En `ui/`: `npx tsc --noEmit`, `npm test` y `npm run build`.
- Recorrido en la ventana real, no solo pruebas del núcleo. En Linux sirve `WebKitWebDriver` con `TAURI_WEBVIEW_AUTOMATION=true` y `target/release/desktop` como programa.
- Las pruebas usan una copia del proyecto y carpetas `HOME` y `XDG_DATA_HOME` aparte. Nunca los datos de la persona.
- Revisa claro y oscuro, y una ventana de 900 × 600.

Durante el trabajo corre solo las pruebas de lo que cambiaste; la suite completa, una vez al final de cada etapa.

Cosas que ya dieron problemas:
- El CSS del editor va fuera de `@layer`, o el editor lo ignora.
- `ui/src/types` se genera al correr las pruebas de Rust. No se edita a mano.
- Los errores de `examples/` son a propósito.
- Compila la pantalla (`npm run build`) antes que la ventana, o verás la versión anterior.

Cada etapa actualiza `docs/diseno.md`, `REGLAS.md` o `AGENTS.md` si algo cambió, y agrega una fila a `BITACORA.md`.
````

````pieza-propia instrucciones
## Commit, push y aprobación

Al cerrar cada etapa haz commit y push a `main`, sin pedirme permiso cada vez:
- Antes, corre las pruebas. Si algo falla, no lo subas: dime qué pasó.
- Revisa qué archivos van. No incluyas contraseñas, llaves, datos personales, correos ni rutas de mi computadora.
- Un commit por cambio completo, con un mensaje en español que diga qué cambió y por qué, en el mismo estilo y con el mismo autor que los anteriores (`git log -3 --format='%an %ae'`).
- Si el repositorio remoto tiene cambios nuevos, intégralos primero. Si chocan con los tuyos, avísame.
- No fuerces el push ni reescribas el historial.
- Confirma que llegó y dime qué commit es.

Después enséñame la etapa y espera. Si la apruebo, continúa con la siguiente sin volver a preguntar.
````

````pieza-propia entrega
## Cómo me respondes

- En español, corto y sin tecnicismos innecesarios.
- Si algo quedó a medias o no lo probaste, dilo en la primera línea.
- Al cerrar cada etapa: qué cambió, cómo lo abro, qué debo probar y qué falta.
- Si dudas entre dos caminos, muéstrame ambos con su costo y tu recomendación.
- Cuida los tokens: lee solo lo necesario y no te quedes puliendo.
````
