# Versiones

**Versión actual: 0.13.1**, del 2026-12-30.

## Cómo se numera

Tres números, como `0.1.0`, igual que las herramientas con las que está hecha la aplicación. Mientras el primero sea 0, todavía se prepara.

| Sube | Cuándo |
|---|---|
| Segundo | Hay algo nuevo o, antes de la `1.0.0`, algo que ya se usaba deja de funcionar igual. En ese caso el historial lo avisa. |
| Tercero | Solo hay arreglos o detalles pequeños, sin nada nuevo que aprender. |
| Ninguno | No cambió nada que note quien usa la aplicación. |

- Al subir un número, los que siguen vuelven a cero. Nunca se baja ni se repite uno.
- La `1.0.0` llega cuando los prompts y piezas guardados tengan garantizado seguir abriendo. Desde ahí, si algo que ya se usaba deja de funcionar igual, sube el primero.
- Al terminar cada encargo el agente propone el número y PedroxionX decide.
- El número se escribe en `Cargo.toml`, en la raíz; la ventana y el instalador lo toman de ahí. Aquí se actualiza en el mismo cambio.
- Cada versión lleva una etiqueta de git, como `v0.1.0`. Las `mockup-…` no son versiones.
- Para publicarla, con todo en commits: `./push-release.sh`. Enseña qué va a subir, pregunta, corre las pruebas, arma el instalador y crea la etiqueta y la página en GitHub.

## Historial

### 0.13.1 (2026-12-30)

- **Instalador para Mac:** un `.dmg` para procesadores de Apple y macOS 14 o más nuevo, con el comando `ai-orchestra` dentro. No lleva firma de Apple: la primera vez hay que autorizarlo.
- **⌘Q y «Salir» desde el Dock** preguntan antes de perder algo sin guardar o de detener lo que corre. Antes salían sin preguntar.
- **Un mockup ya no puede salir a internet en Mac.** En Linux ya no podía.
- **En Mac, la terminal sabe en qué carpeta está,** y las instrucciones de tu organización se buscan donde Claude Code las lee ahí.
- **En Mac falta:** una red nueva no detecta el nombre del equipo, el rango ni el router, y `ai-orchestra update` avisa pero no instala.
- Probado en una sola Mac, con macOS 26.4.1 y Apple M1, y sin conectarse a equipos de verdad.

### 0.13.0 (2026-12-29)

**Ahora la aplicación puede conectarse a tus equipos por SSH**, pero solo en un proyecto de red, a los que permitas en esa computadora y cuando lo pidas. Usa la sesión que ya tienes: no pide ni guarda contraseñas.

- **Una red como proyecto:** anotas tus equipos, qué hace cada uno y qué cambió con el tiempo. Se ve en Plano o en Carriles, con los mismos datos. Se empieza desde el inicio o con «Abrir otro».
- **Comprobar y buscar:** si cada equipo responde, su disco, memoria y puertos, y qué aparatos hay en la red sin anotar.
- **Correr en tus equipos:** un script o una orden en varios a la vez, una terminal en cada uno y reiniciar un servicio. Antes ves la orden completa. Si la conexión se corta, lo dice y no la repite.
- **Tu agente** lee la red con `ai-orchestra network` y puede pedir correr algo con `ai-orchestra run script --on equipo`. Lo aceptas cada vez.
- **Varias terminales por proyecto,** también en los que no son una red.
- **`red.toml` lleva las direcciones de tus equipos,** y viaja con `.ai-orchestra/`: no lo subas a un repositorio público.
- El rango, el internet, la VPN y los puertos abiertos se escriben en `red.toml`; no hay pantalla para eso.
- Probado solo en Linux y con equipos simulados. En Windows, en el navegador y en el teléfono, una red solo se ve.

### 0.12.1 (2026-12-29)

- **El encargo del diagrama de arquitectura ya no confunde:** su ejemplo hablaba de Pedidos y Spring Boot, como si fuera el proyecto. Ahora avisa que solo enseña el formato y sus valores son de relleno.

### 0.12.0 (2026-12-29)

- **En qué quedó una tarjeta:** un agente que no termina deja qué está hecho, qué falta y el paso siguiente, con `ai-orchestra work 21 --to "En curso" --author "Codex" --note "…"`. Se ve en la tarjeta, la puedes quitar y va en el prompt de quien siga.
- **Ocultar el panel derecho del lienzo:** un botón en la barra izquierda, debajo de «Conexiones», deja más espacio para el diagrama. No se recuerda al cerrar la aplicación.
- **Aviso de skills que Claude Code no carga:** un archivo suelto en `.claude/skills/` no es una skill; Problemas dice a dónde pasarlo.
- **Más secretos reconocidos:** las llaves de una petición, `Bearer` y `Basic`, y las cookies. Se tapan en lo que recibe un agente, y un archivo de `.ai-orchestra/` que las tenga ya no se sube hasta que digas que no es un secreto.
- Probado solo en Linux. En teléfono no sale Trabajo ni el botón del panel.

### 0.11.0 (2026-12-29)

**Ahora la aplicación puede correr código de un proyecto**, pero solo si tú corres un script, escribes en la terminal o le das permiso a un agente.

- **Trabajo, una sección nueva:** HU, épicas, tareas y fallas en columnas, sobre una mesa o en una lista. Con un título basta; sprints, puntos y límites son opcionales. Cada tarjeta se copia como prompt. Tu agente propone tarjetas y deja las suyas «Por revisar» con `ai-orchestra work`; a «Hecho» las pasas tú.
- **Scripts, otra sección nueva:** los `.sh`, `package.json`, `composer.json` y `Makefile` del proyecto en una lista, con lo que escribas de cada uno. La primera vez, y si cambió, ves qué va a correr; se confirma siempre. En la terminal, `ai-orchestra scripts`.
- **Una terminal por proyecto**, con una pestaña por script: cómo va, cuánto lleva y si te espera. Cerrar pregunta antes de detener un script. «Abrir en…» lleva esa carpeta a kitty o a la terminal que uses.
- **Tu agente también, si quieres:** con `ai-orchestra run` pide correr un script. Apagado de inicio y por proyecto; solo los que ya leíste, no cambiaron y no son delicados. El permiso limita a AI Orchestra, no a un agente que ya usa tu terminal.
- **Correr las pruebas desde Pruebas:** con un script que marques «Es de pruebas». Si deja un reporte que se entienda, la corrida se guarda sola.
- **Aviso de specs que no están en línea**, si tienes la sincronización prendida.
- **Lo que parece un secreto va tapado** en lo que copias o recibe un agente. Solo se reconocen las formas conocidas.
- **Si sincronizas `.ai-orchestra/`, también se suben** las tarjetas y lo que escribes de cada script: en un repositorio público, cualquiera los puede ver.
- Probado solo en Linux. En Windows los scripts solo se ven. En teléfono se ven sin correrlos, y Trabajo no sale.

### 0.10.1 (2026-12-27)

- **Icono y logotipo propios:** un calderón, el signo que detiene a la orquesta hasta que quien dirige da la entrada. Está en el menú de aplicaciones, en la pestaña del navegador y en la pantalla de inicio.
- **README al día:** qué se guarda sin preguntar, qué sube la sincronización y las órdenes que faltaban.
- Probado solo en Linux.

### 0.10.0 (2026-12-26)

**Cambia lo que se sube.** Si un proyecto tiene la sincronización prendida, ahora sube toda su carpeta `.ai-orchestra/`: también propuestas, prompts usados, mockups con sus versiones y comentarios, pruebas y borradores. En un repositorio público, cualquiera los puede ver. Si subes en automático, pasa solo al abrir el proyecto.

- **Los mockups ya se ven en tus otras computadoras.** Antes llegaban sus archivos, pero no aparecían en la lista. Todas tus computadoras necesitan esta versión; actualízalas antes de seguir trabajando en ellas.
- **Lo que escribes sobre un proyecto vive en él:** los comentarios de specs y los cambios de TDD pasan de tu carpeta personal a su `.ai-orchestra/`. Lo que ya tenías se muda al abrir el proyecto, y el original no se borra.
- **No se sube** lo que parece una contraseña, los archivos de más de 10 MB ni lo que la aplicación escribe para sí misma.
- **Lo que llega nunca se pone encima** de un archivo tuyo que no se ha guardado: se detiene y avisa.
- Probado solo en Linux, con dos computadoras simuladas.

### 0.9.0 (2026-12-26)

- **Mockups, una sección aparte:** cada mockup se comenta ahí mismo, también señalando un punto. Con eso se arma el prompt para que tu agente lo corrija, y su versión siguiente llega junto a las anteriores: se recorren en una línea de tiempo y se comparan. Al aprobar uno sale el prompt para construirlo; los descartados se quedan con su razón.
- **Propuestas más cómodo:** una sola hoja con lo que cambia. Las que son para el mismo archivo se deciden juntas, y la última decisión se puede deshacer.
- **Secciones a tu gusto:** en Ajustes, cada una se prende, se apaga y se cambia de lugar.
- **Los prompts usados se archivan:** al terminar, tu agente guarda el prompt con `ai-orchestra archive`. No se borra y se puede recuperar; «Conservar» es para los que usas varias veces.
- **`ai-orchestra check`:** dice qué quedó fuera de lugar en un proyecto, como enlaces rotos, guías viejas o mockups en otra carpeta. Solo mira: no cambia nada.
- **Cada cosa en su carpeta:** los mockups van en `.ai-orchestra/mockups/` y los borradores en `.ai-orchestra/borradores/`, no en la raíz del proyecto. Los que ya tenías siguen abriendo donde están.
- **Guía del cuaderno al día:** si un proyecto tiene una versión vieja que nadie cambió, prepararlo otra vez ofrece actualizarla.
- **Si sincronizas `.ai-orchestra/`, los mockups también se suben:** en un repositorio público, cualquiera los puede ver. Los comentarios y las versiones de cada mockup se quedan en tu computadora.
- **Una versión anterior marca error en un prompt archivado o conservado.**
- Probado solo en Linux. En teléfono no se señalan puntos ni se ven las versiones anteriores de un mockup.

### 0.8.0 (2026-12-26)

- **`.ai-orchestra/` al día con Git:** la carpeta con tus prompts, piezas e índice puede ser la misma en todas tus ramas y computadoras. Vive en una rama aparte, `ai-orchestra`; tu código y tu rama no cambian. Viene apagado, y antes de prenderlo dice qué se sube y qué se queda.
- **Un renglón abajo**, en la ventana y en el navegador, dice si está al día, qué falta traer o subir y qué falló. Al tocarlo se ven los cambios. Traer y Subir se escogen aparte: automático, con un botón o nunca.
- **En la terminal:** `ai-orchestra sync` dice cómo va; con `on`, `pull`, `push`, `clean` y `off` se maneja desde ahí.
- **Lo que parece una contraseña no se sube** hasta que digas que no es un secreto. Usa la sesión de Git de tu computadora: no pide ni guarda contraseñas.
- **Falta:** si algo cambió aquí y en línea en el mismo lugar, avisa y conserva tu versión, pero todavía se decide con Git. Pide Git 2.38 o más nuevo; se probó con la 2.56.
- Probado solo en Linux y con repositorios de prueba; todavía no se prueba subiendo a GitHub. No se maneja desde el teléfono.

### 0.7.0 (2026-12-25)

- **Pruebas:** una sección nueva en los proyectos con código. **Corridas** dice qué falla, desde cuándo y qué cambió justo antes; **Código**, qué archivos no tienen ninguna prueba. Cada falla trae el texto para que tu agente la corrija. Se apaga en Ajustes.
- **TDD:** en la misma sección, cada cambio se sigue en tres pasos: la prueba falla, que pase, ordenar. Avanza solo cuando tu agente guarda otra corrida.
- **La aplicación no corre las pruebas:** lee el reporte. En la terminal, `ai-orchestra tests` dice cómo guardarlo y cómo salieron, y `ai-orchestra tdd`, qué sigue en cada cambio.
- **Dos piezas nuevas:** `tdd`, para trabajar con pruebas primero, y `sdd`, con la spec por delante.
- **Los diagramas de arquitectura grandes** abren más rápido.
- Probado solo en Linux. En Windows todavía no da la orden para guardar el reporte de pytest, Vitest y Node; ahí sirve `ai-orchestra tests --save reporte.xml`. En teléfono no sale la sección.

### 0.6.0 (2026-12-25)

- **Varios proyectos abiertos a la vez:** con dos o más sale una columna a la izquierda para cambiar de uno a otro, abrir y cerrar. Al volver a un proyecto, todo sigue como lo dejaste, también lo que no has guardado. La columna se puede angostar.
- **Lo pendiente de cada uno:** su renglón dice cuántas propuestas y problemas tiene, o «Al día», y se actualiza aunque estés viendo otro.
- **Volver con los mismos:** al abrir la aplicación regresan los proyectos que tenías y quedas en el último. Si falta una carpeta, puedes buscarla otra vez o decir dónde está.
- Probado solo en Linux. Con el acomodo de teléfono sigue habiendo un proyecto a la vez.

### 0.5.0 (2026-12-25)

- **Soltar archivos:** arrastra un archivo de texto de tu computadora y suéltalo en un prompt, en una pieza, en un `.md` que estés editando o en «Lee antes» del índice. En el Cuaderno queda como un bloque aparte, marcado como externo, y «Descomprimir» lo vuelve texto. Los que pueden tener secretos no entran. Probado solo en Linux.
- **Comentar las specs:** se comenta cualquier línea de un documento, y con esos comentarios se arma un prompt para corregirlo. En la terminal, `ai-orchestra specs 002 --fix spec.md`.
- **Una versión anterior no reconoce los archivos de un prompt:** lo abre, pero los trata como código escrito por ti.

### 0.4.0 (2026-12-24)

- **Ver mockups:** en Propuestas, la Vitrina abre lo que diseña un agente tal como lo hizo, aislado y sin internet. Se entregan con `ai-orchestra mockup`, y `ai-orchestra mockups` dice cuáles hay.
- **Seguir las specs de Spec Kit:** si un proyecto lo usa, la sección Specs enseña cada spec, sus documentos, cuánto va, qué falta aclarar y qué sigue, con la razón. Tiene tres vistas. En la terminal, `ai-orchestra specs`.
- **Preparar el siguiente paso:** la misma sección arma el texto para tu agente, con el comando de Spec Kit y las piezas que escojas. Se copia o se abre en el Cuaderno. En la terminal, `ai-orchestra specs 001 --next`.
- **Ajustes**, en el menú del proyecto: ahí están ahora el modo y la paleta, y ahí se apagan las specs.
- **Un prompt puede llevar un comando.** Una versión anterior no abre los prompts que lo llevan.

### 0.3.0 (2026-12-23)

- **Actualizar desde la ventana:** «Actualizar AI Orchestra», en la pantalla de inicio y en el menú del proyecto, busca una versión nueva, dice qué cambia y la instala, si aceptas.
- **En el navegador:** `ai-orchestra web` abre lo mismo que la ventana en el navegador de tu computadora. Solo lee proyectos que estén en la carpeta donde lo ejecutas.
- **Desde tu teléfono u otra computadora:** `ai-orchestra web --devices` los deja entrar con [Tailscale](https://tailscale.com/download). Cada dispositivo se acepta una vez en la terminal, y `ai-orchestra devices` le quita el permiso.
- **Pantallas para teléfono:** tres pestañas, y las piezas se ajustan en un panel que sube desde abajo. Todavía no se prueba en un teléfono real.
- **Piezas más libres:** ya no obligan a escoger una opción y aceptan un texto tuyo.
- **Piezas nuevas:** si una versión trae otras, la lista las ofrece y tú decides si las agregas.
- **Algo sin guardar:** la ventana pregunta antes de cerrarse o de abrir otro proyecto.

### 0.2.0 (2026-12-23)

**Cambian órdenes que ya se usaban.** La terminal ahora está en inglés. Si escribes un nombre anterior, te dice el nuevo.

- **Órdenes:** `piezas` es `pieces`, `validar` es `validate`, `armar` es `build`, `proponer` es `propose`, `propuestas` es `proposals`, `mapa` es `map`, `estructura` es `structure`, `arquitectura` es `architecture`, `mudar` es `migrate` y `ayuda` es `help`. También cambian las opciones, como `--motivo`, que es `--reason`, y los datos de `--json`.
- **La ventana** se abre desde la terminal con `ai-orchestra-window`, y el instalador es `install.sh`.

Lo nuevo:

- **`ai-orchestra update`:** busca una versión nueva, dice qué cambia y la instala, si aceptas.
- **Idioma por proyecto:** lo que la aplicación escribe en un proyecto puede ir en inglés, con `ai-orchestra init --lang en`.
- **Pieza `mejorar-prompts`:** para que un agente mejore un prompt y lo deje en Propuestas.

### 0.1.1 (2026-12-23)

- La versión se ve en la pantalla de inicio y con `ai-orchestra --version`.
- El instalador incluye las licencias de las bibliotecas que usa la aplicación.

### 0.1.0 (2026-12-23)

La primera versión, para Linux.

- **Explorador:** abre un proyecto en solo lectura y muestra sus archivos, cómo se conectan, qué instrucciones recibe Claude Code en cada carpeta y qué problemas tienen.
- **Estructura:** las clases, funciones y demás partes de un archivo de código, en quince lenguajes.
- **Cuaderno:** prompts que se arman con piezas reutilizables. Trae nueve.
- **Propuestas:** un agente propone cambios y una persona los compara y decide.
- **Preparar un proyecto:** crea una guía de entrada y un índice de dónde trabajar.
- **Arquitectura y bitácora:** el diagrama del proyecto y el registro de lo que se ha pedido.
- **Markdown con formato:** para leer y corregir los `.md` de un proyecto, viendo antes qué cambia.
- **Comando `ai-orchestra`:** casi todo lo anterior desde la terminal, también para agentes.
