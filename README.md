<div align="center">

<h1>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/marca-oscuro.svg">
  <img src="docs/imagenes/marca-claro.svg" alt="AI Orchestra" width="420">
</picture>
</h1>

**Mira qué contexto recibe un agente de IA en tu proyecto y arma prompts con piezas reutilizables.**

[![Versión](https://img.shields.io/github/v/release/PedroxionX/ai-orchestra?label=versi%C3%B3n&color=64122F)](https://github.com/PedroxionX/ai-orchestra/releases)
[![Licencia](https://img.shields.io/badge/licencia-Apache%202.0-64122F)](LICENSE)
![Sistema](https://img.shields.io/badge/sistema-Linux-64122F)

[Instalar](#instalar) · [Primeros pasos](#primeros-pasos) · [Comando](#el-comando) · [Privacidad](#privacidad-y-seguridad) · [Desarrollo](#desarrollo) · [Versiones](VERSIONADO.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/explorador-oscuro.png">
  <img src="docs/imagenes/explorador-claro.png" alt="Un proyecto en el lienzo: sus archivos conectados y, a la derecha, las instrucciones que recibe un agente, en orden, y los problemas encontrados">
</picture>

</div>

Un agente como Claude Code trabaja con lo que le dicen archivos repartidos por el proyecto: `CLAUDE.md`, `AGENTS.md`, reglas por carpeta. Es difícil saber cuáles lee, en qué orden y cuáles ignora. AI Orchestra lo muestra, avisa de lo que está roto y te ayuda a escribir mejores encargos.

La aplicación **no ejecuta agentes ni llama a modelos de IA**. Tú copias el prompt y se lo das a tu agente; él te responde con archivos, y tú decides qué se queda.

> [!NOTE]
> Es una versión temprana, probada en Linux (Fedora, x86_64) y, con menos uso, en una Mac con procesador de Apple. La ventana está en español y el comando de terminal, en inglés. El orden en que se leen las instrucciones es el de Claude Code; los prompts sirven para cualquier agente.

## Qué puedes hacer

**Entender el proyecto**

- **Ver el contexto real.** Qué instrucciones recibe Claude Code en cada carpeta, en qué orden y cuáles entran después.
- **Encontrar problemas.** Enlaces rotos y guías que nadie menciona o que el agente ignora, con la línea y cómo resolverlo.
- **Recorrerlo.** Archivos y conexiones en un lienzo, con la estructura del código en quince lenguajes.
- **Ver su arquitectura.** Un diagrama que escribe tu agente. La aplicación lo dibuja y avisa si una de sus fuentes cambió.

**Organizar el trabajo**

- **Ver qué falta, qué va y qué está hecho.** HU, épicas, tareas y fallas, en columnas, sobre una mesa o en una lista. Con un título basta; el orden del backlog, los sprints, los puntos y los límites son opcionales.
- **Repartirlo con tu agente.** Propone tarjetas y tú aceptas. Las que toma las deja «Por revisar»; a «Hecho» las pasas tú. Cada una se copia como prompt, con su spec y sus criterios.

**Preparar el trabajo del agente**

- **Armar prompts con piezas.** Límites, entregas o condiciones que se escriben una vez y se ajustan en cada encargo.
- **Preparar un proyecto.** Una guía de entrada y un índice que le dicen a un agente dónde trabajar.
- **Seguir sus specs.** Si el proyecto usa [Spec Kit](https://github.com/github/spec-kit), cuánto va cada spec y qué sigue, con el prompt para el siguiente paso. También se comentan línea por línea.

**Revisar lo que hizo**

- **Decidir sobre sus propuestas.** Tu agente propone cambios a piezas, prompts o al índice; tú los comparas y aceptas o no.
- **Ver y corregir sus mockups.** Se abren dentro de la aplicación, aislados y sin internet. Escribes qué cambiarías, copias el prompt y la versión siguiente llega junto a las anteriores.
- **Seguir las pruebas.** Qué falla, desde cuándo, qué cambió justo antes y qué archivos no tienen ninguna. También los cambios que se hacen con pruebas primero. Las corre tu agente, o tú con un script del proyecto; la aplicación lee el reporte.

**Cuidar tus equipos**

- **Una red como proyecto.** Anotas tus equipos y qué hace cada uno, y ves su IP, sus servicios, quién los usa y cómo era antes. En un plano o en una tabla, con los mismos datos.
- **Comprobar y correr por SSH.** Solo en los equipos que permitas y cuando lo pidas: si responden, su disco y memoria, un script en varios a la vez, una terminal o reiniciar un servicio. Antes ves la orden completa.

**Correr lo que ya tienes**

- **Tus scripts, a la vista.** Los `.sh`, `package.json`, `composer.json` y `Makefile` del proyecto en una lista, con lo que escribas de cada uno. Antes de la primera vez ves qué va a correr, y se confirma siempre.
- **Terminales abajo.** Abre las que quieras, y cada script corre en su pestaña: cómo va, cuánto lleva y si te espera. «Abrir en…» lleva esa carpeta a kitty o a la terminal que uses.
- **Tu agente también, si quieres.** Apagado de inicio y por proyecto. Solo corre los que ya leíste y no son delicados, frente a ti.

Se pueden tener varios proyectos abiertos a la vez. En Ajustes escoges qué secciones se ven, el modo claro u oscuro y la paleta.

| Cuaderno | Arquitectura |
|---|---|
| ![Un prompt armado con piezas y, al lado, el texto que recibe el agente](docs/imagenes/cuaderno.png) | ![Diagrama de las partes de un proyecto, con sus tecnologías](docs/imagenes/arquitectura.png) |

## Instalar

En Linux x86_64:

```sh
git clone https://github.com/PedroxionX/ai-orchestra.git
cd ai-orchestra
./install.sh
```

Descarga la última versión publicada, comprueba que llegó completa y la instala en tu carpeta de usuario. No pide contraseña, Rust ni Node. Si prefieres no clonar el repositorio, descarga el `.tar.gz` de la [última versión](https://github.com/PedroxionX/ai-orchestra/releases), ábrelo y ejecuta el `install.sh` que trae dentro.

- **Necesita** glibc 2.34 o más nueva y, para la ventana, WebKitGTK 4.1. Si falta, el instalador te dice cómo agregarlo.
- **Actualizar:** `ai-orchestra update`, o **Actualizar AI Orchestra** en la ventana. Antes de instalar te dice qué cambia.
- **Quitar:** `./install.sh --uninstall`. Tus prompts y piezas se quedan.

En una Mac con procesador de Apple y macOS 14 o más nuevo se instala desde el `.dmg` de [Releases](https://github.com/PedroxionX/ai-orchestra/releases), a partir de la `0.13.1`. No lleva firma de Apple: la primera vez hay que autorizarla. Para Windows no hay instalador y nadie lo ha probado. Los pasos están en [Instalar AI Orchestra](docs/instalar.md).

## Primeros pasos

1. Abre **AI Orchestra** desde el menú de aplicaciones, o con `ai-orchestra-window`.
2. Elige la carpeta de un proyecto. Se abre en solo lectura.
3. A la derecha está lo que recibe un agente y, debajo, los problemas encontrados.
4. En **Cuaderno**, escribe tu encargo, agrega piezas y copia el resultado para tu agente.

¿No tienes un proyecto a la mano? Este repositorio trae dos para probar: `examples/central-reservas-mirador`, con errores a propósito, y `examples/taller-ronda`, con specs.

## El comando

`ai-orchestra` hace casi todo lo mismo desde la terminal, para ti y para tus agentes. Estas son las órdenes más usadas; `ai-orchestra help` las muestra todas.

| Para | Orden | Qué hace |
|---|---|---|
| Entender | `ai-orchestra map` | Qué hay en una carpeta y qué instrucciones recibe ahí un agente |
| | `ai-orchestra structure archivo` | Lo que declara un archivo de código, con su línea |
| | `ai-orchestra check` | Qué quedó fuera de lugar, como enlaces rotos o guías viejas. Solo mira |
| Preparar | `ai-orchestra init` | Prepara el proyecto, si aceptas lo que te muestra. Con `--lang en`, sus documentos van en inglés |
| | `ai-orchestra pieces` | Las piezas que hay y sus opciones |
| | `ai-orchestra build prompt.md` | El texto final de un prompt |
| | `ai-orchestra specs` | Cómo va cada spec y qué sigue |
| Entregar | `ai-orchestra propose pieza.md --reason "…"` | Deja un cambio en la bandeja para que una persona decida |
| | `ai-orchestra mockup carpeta --title "…"` | Entrega un mockup para que se vea en la aplicación |
| | `ai-orchestra tests` | Cómo salieron las pruebas y cómo guardar otra corrida |
| Correr | `ai-orchestra scripts` | Los scripts del proyecto y qué hace cada uno |
| | `ai-orchestra run script` | Pide a la ventana que corra uno, si diste permiso |
| | `ai-orchestra network` | En una red, sus equipos y lo que se sabe de cada uno. No se conecta |
| Abrir en otro lado | `ai-orchestra web` | Lo mismo que la ventana, en el navegador de esta computadora |
| | `ai-orchestra web --devices` | También desde tu teléfono u otra computadora, con [Tailscale](https://tailscale.com/download) |
| | `ai-orchestra sync` | Cómo va `.ai-orchestra/` con Git. Con `on`, la mantiene igual en tus ramas y computadoras |

Un prompt es un archivo Markdown con bloques de pieza:

````markdown
+++
formato = 1
titulo = "Ordenar la página de inicio"
+++

Ordena la página de inicio.

```pieza limites
no_tocar = ["el menú"]
```
````

Cómo usar, diseñar y proponer piezas: [guía del cuaderno](config/CUADERNO.md).

## Privacidad y seguridad

**Internet.** Todo ocurre en tu computadora. Solo se conecta a GitHub en dos casos: cuando le pides actualizarse, y si prendes la sincronización de un proyecto. Esa viene apagada y usa tu sesión de Git. En un proyecto de red se conecta a tus equipos por SSH, solo a los que permitiste y cuando lo pides. Usa la sesión que ya tienes: no pide ni guarda contraseñas.

> [!WARNING]
> La sincronización sube toda la carpeta `.ai-orchestra/` del proyecto: prompts, propuestas, mockups con sus comentarios y pruebas. Si el repositorio es público, cualquiera los puede ver. Lo que parece una contraseña no se sube.

**Tus archivos.**

- Los archivos del proyecto no cambian sin que lo apruebes, y antes ves qué cambia.
- Dentro de `.ai-orchestra/` hay tres cosas que sí se guardan sin preguntar: lo que entrega un agente para que lo revises, las corridas de pruebas y, si escogiste «Traer: automático», lo que llega de Git.
- Los archivos con secretos, como `.env` o llaves, no se leen ni se muestran.
- Las instrucciones de fuera del proyecto, como `~/.claude/CLAUDE.md`, se leen solo si das permiso.

**Código ajeno.** El contenido de un proyecto se muestra como texto y no se cargan imágenes remotas. Su código corre solo si tú corres un script o escribes en la terminal, o si un agente tiene tu permiso. Lo que escriben no se guarda, y lo que parece un secreto va tapado en lo que copias. Los mockups sí se ejecutan: se abren aislados, sin internet y sin poder pedirle nada a la aplicación.

**Otros dispositivos.** En el navegador solo responde a quien tiene la llave, y solo abre proyectos dentro de la carpeta que indiques. Con `--devices`, lo que ves viaja cifrado entre tus dispositivos y cada uno se acepta una vez en la terminal. `ai-orchestra devices` muestra cuáles pueden entrar y les quita el permiso.

## Desarrollo

Hacen falta Rust, Node con npm y las bibliotecas de desarrollo de WebKitGTK 4.1. Se compila con Rust 1.100 y Node 26; no se han probado versiones anteriores.

```sh
git clone https://github.com/PedroxionX/ai-orchestra.git
cd ai-orchestra
./run.sh
```

Pruebas:

```sh
cargo test
cd ui && npm test
```

| Carpeta | Qué contiene |
|---|---|
| `core/` | El núcleo, en Rust: todas las reglas |
| `requests/` | Lo que la pantalla puede pedir al núcleo |
| `desktop/` | La ventana, con Tauri 2 |
| `terminal/` | Lo único que corre algo de un proyecto; solo lo lleva la ventana |
| `server/` | La versión para el navegador |
| `cli/` | El comando `ai-orchestra` |
| `ui/` | La pantalla, con React y TypeScript |
| `config/` | Tipos de archivo, lenguajes y tecnologías que se reconocen, y la guía del cuaderno |
| `pieces/` | Las piezas iniciales |
| `examples/` | Proyectos inventados para las pruebas |
| `installer/` | Los instaladores para Linux y Mac |

Para saber más: [diseño técnico](docs/diseno.md), [reglas y decisiones](REGLAS.md) y [bitácora](BITACORA.md) de cómo se ha construido con agentes.

## Contribuir

Los errores y las ideas van en [Issues](https://github.com/PedroxionX/ai-orchestra/issues). Si es un error, di qué versión usas (`ai-orchestra --version`, o la pantalla de inicio), tu sistema y cómo repetirlo, sin incluir secretos.

Para cambiar código, abre primero un issue y lee [REGLAS.md](REGLAS.md). El código va en inglés; los textos y documentos, en español. Las pruebas tienen que pasar.

Lo que más ayuda ahora es probarlo en Windows y en más computadoras Mac.

## Licencia

[Apache 2.0](LICENSE). Puedes usarla, cambiarla y compartirla conservando los avisos. Las licencias de las bibliotecas que incluye van dentro del instalador, en `THIRD-PARTY-LICENSES.txt`.
