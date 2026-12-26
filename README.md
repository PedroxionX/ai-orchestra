<div align="center">

# AI Orchestra

**Mira qué contexto recibe un agente de IA en tu proyecto y arma prompts con piezas reutilizables.**

[![Versión](https://img.shields.io/github/v/release/PedroxionX/ai-orchestra?label=versi%C3%B3n&color=00756f)](https://github.com/PedroxionX/ai-orchestra/releases)
[![Licencia](https://img.shields.io/badge/licencia-Apache%202.0-00756f)](LICENSE)
![Sistema](https://img.shields.io/badge/sistema-Linux-00756f)

[Instalar](#instalar) · [Primeros pasos](#primeros-pasos) · [Comando](#el-comando) · [Desarrollo](#desarrollo) · [Versiones](VERSIONADO.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/explorador-oscuro.png">
  <img src="docs/imagenes/explorador-claro.png" alt="Un proyecto en el lienzo: sus archivos conectados y, a la derecha, las instrucciones que recibe un agente, en orden, y los problemas encontrados">
</picture>

</div>

Un agente como Claude Code trabaja con lo que le dicen archivos repartidos por el proyecto: `CLAUDE.md`, `AGENTS.md`, reglas por carpeta. Es difícil saber cuáles lee, en qué orden y cuáles ignora. AI Orchestra lo muestra, avisa de lo que está roto y te ayuda a escribir mejores encargos.

Todo ocurre en tu computadora. La aplicación **no ejecuta agentes, no llama a modelos de IA y no manda nada a internet**. Solo se conecta a GitHub en dos casos: si le pides actualizarse, para buscar y descargar una versión nueva, y si prendes la sincronización de un proyecto, que sube y trae su `.ai-orchestra/` con tu sesión de Git. Viene apagada. Si quieres entrar desde tu teléfono, lo que ves viaja cifrado entre tus dispositivos con [Tailscale](https://tailscale.com/download).

> [!NOTE]
> Es una versión temprana. Está probada solo en Linux (Fedora, x86_64) y la aplicación está en español.

## Qué puedes hacer

- **Ver el contexto real.** Qué instrucciones recibe Claude Code en cada carpeta, en qué orden y cuáles entran después.
- **Encontrar problemas.** Enlaces rotos, guías que nadie menciona o que el agente ignora, con la línea y cómo resolverlo.
- **Recorrer el proyecto.** Archivos y conexiones en un lienzo, con la estructura del código en quince lenguajes.
- **Armar prompts con piezas.** Límites, entregas o condiciones que se escriben una vez y se ajustan en cada encargo.
- **Recibir propuestas de un agente.** Propone cambios a piezas, prompts o al índice; tú los comparas y decides.
- **Ver y corregir sus mockups.** Lo que diseña un agente se abre dentro de la aplicación, tal como lo hizo, aislado y sin internet. Escribes qué cambiarías, copias el prompt y su versión siguiente llega junto a las anteriores.
- **Seguir sus specs.** Si el proyecto usa [Spec Kit](https://github.com/github/spec-kit), se ve cada spec, cuánto va y qué sigue, y se prepara el siguiente paso como prompt para tu agente. También se comentan sus documentos, línea por línea, y los comentarios se vuelven un prompt para corregirlos. Se apaga en Ajustes.
- **Seguir sus pruebas.** Qué falla, desde cuándo, qué cambió justo antes y qué archivos no tienen ninguna. Los cambios que se hacen con pruebas primero se siguen paso por paso, con el texto de cada uno para tu agente. La aplicación no las corre: lee el reporte. Se apaga en Ajustes.
- **Preparar un proyecto.** Una guía de entrada y un índice que le dicen a un agente dónde trabajar.
- **Ver la arquitectura.** Un diagrama que escribe tu agente; la aplicación lo dibuja y avisa si una de sus fuentes cambió.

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

Descarga la última versión publicada, comprueba que llegó completa y la instala. Si prefieres no clonar el repositorio, descarga el `.tar.gz` de la [última versión](https://github.com/PedroxionX/ai-orchestra/releases), ábrelo y ejecuta el `install.sh` que trae dentro.

Se instala en tu carpeta de usuario, sin contraseña, y no necesita Rust ni Node. Pide glibc 2.34 o más nueva y, para la ventana, WebKitGTK 4.1; si falta, el instalador te dice cómo agregarlo.

Para actualizarlo: `ai-orchestra update`. Te dice qué cambia antes de instalar.

Para quitarlo: `./install.sh --uninstall`. Tus prompts y piezas se quedan.

En Windows y Mac hay que compilarlo y nadie lo ha probado todavía. Los pasos están en [Instalar AI Orchestra](docs/instalar.md).

## Primeros pasos

1. Abre **AI Orchestra** desde el menú de aplicaciones, o con `ai-orchestra-window`.
2. Elige la carpeta de un proyecto. Se abre en solo lectura.
3. A la derecha verás lo que recibe un agente y los problemas encontrados.
4. En **Cuaderno**, escribe tu encargo, agrega piezas y copia el resultado para tu agente.

¿No tienes un proyecto a la mano? Clona este repositorio y abre `examples/central-reservas-mirador`. Sus errores son a propósito.

## El comando

`ai-orchestra` hace casi todo lo mismo desde la terminal, para ti y para los agentes. Estos son los más usados; `ai-orchestra help` muestra todos. La terminal habla en inglés; lo que escribe en tu proyecto, en español o en inglés, según el ajuste `idioma`.

| Orden | Qué hace |
|---|---|
| `ai-orchestra map` | Qué hay en una carpeta y qué instrucciones recibe ahí un agente |
| `ai-orchestra init` | Prepara el proyecto, si aceptas lo que te muestra. Con `--lang en`, sus documentos van en inglés |
| `ai-orchestra check` | Qué quedó fuera de lugar: enlaces rotos, guías viejas, borradores y mockups en otra carpeta, filas de la bitácora sin resultado |
| `ai-orchestra pieces` | Las piezas que hay y sus opciones |
| `ai-orchestra build prompt.md` | El texto final de un prompt |
| `ai-orchestra propose pieza.md --reason "…"` | Deja un cambio en la bandeja para que una persona decida |
| `ai-orchestra structure archivo` | Lo que declara un archivo de código, con su línea |
| `ai-orchestra web` | Lo mismo que la ventana, en el navegador de esta computadora |
| `ai-orchestra web --devices` | También desde tu teléfono u otra computadora, con Tailscale. Cada dispositivo se acepta una vez en la terminal |
| `ai-orchestra devices` | Los dispositivos que pueden entrar. `devices remove "nombre"` le quita el permiso a uno |
| `ai-orchestra sync` | Dice cómo va `.ai-orchestra/` con Git. Con `on`, la mantiene igual en tus ramas y computadoras, si aceptas. En la ventana es el renglón de abajo |
| `ai-orchestra update` | Busca una versión nueva y la instala, si aceptas |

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

- Nada se escribe en un proyecto sin que lo apruebes, y antes ves qué cambia.
- Los archivos con secretos, como `.env` o llaves, no se leen ni se muestran.
- El contenido de un proyecto se muestra como texto: no se ejecuta su código ni se cargan imágenes remotas.
- En el navegador, solo responde a quien tiene la llave: esta computadora y los dispositivos que hayas aceptado, y solo abre proyectos dentro de la carpeta que indiques.
- Las instrucciones de fuera del proyecto, como `~/.claude/CLAUDE.md`, se leen solo si das permiso.

## Desarrollo

Hacen falta Rust, Node con npm y las bibliotecas de desarrollo de WebKitGTK 4.1. Se ha compilado con Rust 1.100 y Node 26; no se han probado versiones anteriores.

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
| `desktop/` | La ventana, con Tauri 2 |
| `requests/` | Lo que la pantalla puede pedir al núcleo |
| `server/` | La versión para el navegador |
| `cli/` | El comando `ai-orchestra` |
| `ui/` | La pantalla, con React y TypeScript |
| `config/` | Tipos de archivo, lenguajes y tecnologías que se reconocen |
| `pieces/` | Las piezas iniciales |
| `examples/` | Proyectos inventados para las pruebas |

Para saber más: [diseño técnico](docs/diseno.md), [reglas y decisiones](REGLAS.md) y [bitácora](BITACORA.md) de cómo se ha construido con agentes.

## Contribuir

Los errores y las ideas van en [Issues](https://github.com/PedroxionX/ai-orchestra/issues). Si es un error, di qué versión usas (`ai-orchestra --version`, o la pantalla de inicio), tu sistema y cómo repetirlo, sin incluir secretos.

Para cambiar código, abre primero un issue y lee [REGLAS.md](REGLAS.md). El código va en inglés; los textos y documentos, en español. Las pruebas tienen que pasar.

Lo que falta: probar en Windows y Mac, y entrar desde otros dispositivos.

## Licencia

[Apache 2.0](LICENSE). Puedes usarla, cambiarla y compartirla conservando los avisos. Las licencias de las bibliotecas que incluye van dentro del instalador, en `THIRD-PARTY-LICENSES.txt`.
