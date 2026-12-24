# Versiones

**Versión actual: 0.2.0**, del 2026-12-23.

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
