# Diseño técnico

**Estado: aprobado.** Construidas las partes 1 a 4: el explorador y el cuaderno en escritorio, y el comando, `ai-orchestra`. De la parte 6, la web, está el navegador en la misma computadora. También el índice, la preparación de un proyecto, el [instalador para Linux](instalar.md) y la bandeja de propuestas.

## 1. Partes del sistema

| Parte | Qué hace | Qué no hace |
|---|---|---|
| **Núcleo** (Rust) | Escanea, clasifica, conecta, detecta problemas, valida y arma prompts. Todas las reglas viven aquí. | No sabe nada de pantallas. |
| **Escritorio** (Tauri 2) | Abre la ventana, pide la carpeta con el diálogo del sistema y pasa las peticiones al núcleo. | No tiene reglas propias. |
| **Terminal** | Lo mismo, para agentes y para ti. | No tiene reglas propias. |
| **Peticiones** (Rust) | Lo que la pantalla puede pedir al núcleo, igual en la ventana y en el navegador. | No tiene reglas propias. |
| **Servidor** (Rust) | Lo mismo que la ventana, en un navegador de esta computadora. | No abre carpetas fuera de la que le indiques ni responde sin la llave. |
| **Pantalla** (React) | Muestra y pide. Es la misma en escritorio y web. | No arma el texto final: lo pide al núcleo. |

Por eso el texto final es idéntico en los tres lados: lo produce una sola función.

```text
core/          el núcleo: reglas y pruebas
desktop/       la ventana, con Tauri 2
cli/           el comando
requests/      lo que la pantalla puede pedir, igual en la ventana y en el navegador
terminal/      lo único que corre algo de un proyecto; solo lo lleva la ventana
server/        la versión para el navegador; la abre `ai-orchestra web`
ui/            la pantalla, en React; `src/types` se genera desde Rust
config/
  tipos.toml   reglas generales de tipos de archivo
  lenguajes/   qué leer de cada lenguaje para los datos UML y la estructura, y cómo dice lo que importa
  tecnologias.toml   cómo se reconoce una tecnología, con qué se prueba y dónde se buscan scripts
  terminales.toml    qué terminales de la persona se saben abrir, y cómo
  red.toml           qué equipos y servicios puede haber en una red, y cómo se reconocen
  vitrina.toml       qué mockups se pueden mostrar, y cómo
installer/     el instalador para Linux
pieces/        las diez piezas iniciales
examples/      dos proyectos pequeños para las pruebas
docs/
```

**Dependencias principales**, todas estables hoy:

| Para qué | Elección | Por qué |
|---|---|---|
| Recorrer carpetas | `ignore` | Entiende `.gitignore` y es rápida. |
| Avisar de cambios | `notify` | La opción habitual en Rust. |
| Leer Markdown | `pulldown-cmark` | Distingue texto, código y enlaces de verdad. |
| Leer y guardar opciones | `toml`, `toml_edit` | Guarda sin perder tus comentarios. |
| Datos UML | `tree-sitter` | Lee código sin ejecutarlo. |
| Tipos para TypeScript | `ts-rs` | Estable e igual para escritorio y web. |
| Servir la pantalla | `axum`, con `tokio` | La opción habitual en Rust; casi todo lo que usa ya venía con Tauri. |
| Lienzo | Propio, en `ui/src/canvas` | `@xyflow/react` no fue fluida en esta computadora: 22 cuadros por segundo con 70 clases, contra 54 a 57 del propio. |
| Terminal | `portable-pty` y `xterm.js` | Una terminal de verdad en Linux y Mac, y la forma habitual de dibujarla. kitty no se puede incrustar: en Wayland una ventana no se mete en otra. |
| Editor de Markdown | CodeMirror 6 | Muestra fichas y formato dentro del texto, con deshacer y selección, y lo que guarda es el texto exacto. Lexical aún no llega a su versión 1. |

### Cómo aguanta 5,000 archivos
- El lienzo nunca dibuja todos. Una carpeta cerrada es **un** cuadro; al abrirla aparecen los suyos.
- Solo se crean los cuadros que están a la vista. De lejos se dibujan simples, con color y nombre; de cerca, completos y con datos UML.
- Con más de 120 conexiones se ven solo las del cuadro elegido, y la pantalla lo dice.
- Una carpeta con más de 60 archivos del mismo tipo se agrupa en un montón. El número se configura.
- Dónde dejaste los cuadros se guarda en tu carpeta personal, no en el proyecto.

**Medido** con 5,003 archivos en esta computadora, que usa gráficos Intel integrados. El detalle está en la [bitácora](../BITACORA.md).

## 2. Cómo se representa cada cosa

**Archivo**

| Dato | Ejemplo |
|---|---|
| ruta | `servicios/reservas/CLAUDE.md` |
| tipo | `contexto` |
| motivo | regla «Archivos de contexto», de las reglas generales |
| lenguaje | `java`, o vacío |
| origen | proyecto, o fuera del proyecto |
| huella | para saber si cambió por fuera |

**Tipo**: nombre, ícono, silueta, color y las reglas que lo asignan. Se lee de configuración.

**Conexión**

| Dato | Ejemplo |
|---|---|
| de / a | `CLAUDE.md` → `AGENTS.md` |
| clase | importa, menciona, prueba, hereda o usa |
| línea | 1 |
| existe | sí o no |

**Problema**

| Clase | Gravedad | Cuándo aparece |
|---|---|---|
| Enlace roto | error | Una conexión apunta a algo que no existe. |
| Guía que no se lee | aviso | Es contexto, pero la herramienta la ignora: un `AGENTS.md` junto a un `CLAUDE.md`, o una skill que no es el `SKILL.md` de su carpeta. |
| Guía sin menciones | aviso | Nadie lleva a ella. |
| Carpeta sin guía | aviso | Está marcada como importante, o tiene más de 25 archivos de código, y no tiene contexto propio. |
| Importación en círculo | error | Un archivo termina importándose a sí mismo. |

Cada problema dice archivo, línea, explicación y cómo resolverlo.

### Instrucciones de Claude Code
Un adaptador en el núcleo sigue la [documentación oficial](https://code.claude.com/docs/en/memory):

1. Instrucciones de la organización y luego `~/.claude/CLAUDE.md`.
2. Desde la carpeta más alta hasta la actual: `CLAUDE.md` o `.claude/CLAUDE.md`, y después `CLAUDE.local.md`.
3. Las importaciones `@ruta` entran donde se mencionan, con cuatro saltos como máximo. No cuentan dentro de código.
4. `.claude/rules/` sin `paths` entra siempre; con `paths`, solo al tocar archivos que coinciden.
5. Las subcarpetas entran después, cuando el agente trabaja en ellas.
6. `AGENTS.md` se lee solo si no hay `CLAUDE.md` ni `CLAUDE.local.md` en la carpeta o más arriba, o si uno lo importa.

Se muestra el comportamiento **de fábrica**. Claude Code permite cambiarlo en sus ajustes; la pantalla lo dirá. Las pruebas usan los ejemplos de la documentación.

`CLAUDE.local.md` suele estar en `.gitignore`. Se muestra igual, porque el agente sí lo recibe.

### Seguridad
- Los archivos con secretos (`.env`, llaves, credenciales) no se leen ni se muestran. Solo se dice cuántos se ocultaron.
- No se siguen accesos directos que salgan de la carpeta permitida.
- El contenido de un proyecto se muestra como texto: ni HTML ni imágenes remotas. Su código corre solo si una persona corre un script o escribe en la terminal, o si un agente tiene su permiso.
- Al guardar se compara la huella. Si el archivo cambió por fuera, no se pisa y se avisa.

### Corregir un `.md` del proyecto
La lógica está en `core/src/documents.rs`. Primero dice qué cambiaría; guardar es otra orden, que vuelve a revisar todo.

- Solo `.md` y `.markdown` que ya existen dentro del proyecto. No `.mdx`, que lleva código, ni las piezas, prompts, propuestas y usados del cuaderno, que tienen su pantalla.
- Si es un acceso directo, como `CLAUDE.md` hacia `AGENTS.md`, cambia el archivo al que lleva, y la pantalla dice cuál es.
- Cada línea conserva su salto, de Windows o de Linux. Un archivo con partes que no son texto no se edita.
- Lo que se está corrigiendo se conserva al ir a otra pantalla, no al cerrar la aplicación o cambiar de proyecto.

## 3. Formato del cuaderno

El mismo prompt en tres formatos. Los tres producen el mismo texto final.

### A. Markdown con bloques de pieza (recomendado)

````markdown
+++
formato = 1
titulo = "Rediseñar la pantalla de disponibilidad"
+++

Rediseña la pantalla de disponibilidad para que recepción vea
qué habitaciones quedan libres esta semana.

```pieza mockups
cantidad = 3
modos = ["claro", "oscuro"]
capturas = 6
```

La pantalla actual está en `web/src/pantallas/disponibilidad`.

```pieza limites
no_tocar = ["servicios/cobros"]
```

```pieza terminado-cuando
condiciones = [
  "Lo puedo abrir y usar. Un plan o un mockup no cuentan.",
  "Se ve como el mockup aprobado.",
]
```
````

- **A favor:** se lee como un documento normal. Los agentes ya escriben bloques así todo el tiempo. Un cambio de opción es una línea en Git. Las llaves del texto no significan nada.
- **Costo:** una pieza siempre ocupa su propio párrafo; no va a media frase. Los textos llevan comillas.

### B. Markdown con marcas en línea

```markdown
---
formato: 1
titulo: Rediseñar la pantalla de disponibilidad
---

Rediseña la pantalla de disponibilidad para que recepción vea
qué habitaciones quedan libres esta semana.

::mockups{cantidad=3 modos="claro,oscuro" capturas=6}

La pantalla actual está en `web/src/pantallas/disponibilidad`.

::limites{no_tocar="servicios/cobros"}

::terminado-cuando{condiciones="Lo puedo abrir y usar. Un plan o un mockup no cuentan.|Se ve como el mockup aprobado."}
```

- **A favor:** es el más corto y admite piezas a media frase.
- **Costo:** listas y textos largos quedan apretados en una línea, con separadores inventados. Git marca la línea entera. El texto normal con `::nombre{` hay que protegerlo.

### C. Todo en datos (YAML)

```yaml
formato: 1
titulo: Rediseñar la pantalla de disponibilidad
partes:
  - texto: |
      Rediseña la pantalla de disponibilidad para que recepción vea
      qué habitaciones quedan libres esta semana.
  - pieza: mockups
    opciones: { cantidad: 3, modos: [claro, oscuro], capturas: 6 }
  - texto: |
      La pantalla actual está en `web/src/pantallas/disponibilidad`.
  - pieza: limites
    opciones: { no_tocar: [servicios/cobros] }
  - pieza: terminado-cuando
    opciones:
      condiciones:
        - Lo puedo abrir y usar. Un plan o un mockup no cuentan.
        - Se ve como el mockup aprobado.
```

- **A favor:** es el más estricto y el más fácil de validar.
- **Costo:** escribir prosa dentro de datos es incómodo, y un espacio de más lo rompe. En YAML, palabras como `no` pueden leerse como falso.

### Recomendación: A
Es el que un agente acierta a la primera y tú puedes leer sin la aplicación. Reglas que lo completan:

- **Opción sencilla:** si la pieza declara una opción principal, basta con ```` ```pieza mockups 3 ````.
- **Mostrar un bloque sin usarlo:** se envuelve en uno con más comillas invertidas, como en cualquier Markdown.
- **Versión:** `formato = 1`. Una versión nueva sabe abrir las anteriores; nunca reescribe un archivo sin avisar.
- **Errores:** dicen línea, qué pasó y qué hacer. Ejemplo: «Línea 9: A `terminado-cuando` le falta `condiciones`. Agrega, por ejemplo, `condiciones = ["Lo puedo abrir y usar."]`».

### Una pieza por dentro

````markdown
+++
formato = 1
nombre = "mockups"
descripcion = "Propuestas visuales antes de programar"
proposito = "entrega"
principal = "cantidad"
se_ve_en = "vitrina"

[opciones.cantidad]
tipo = "numero"
minimo = 2
maximo = 6

[opciones.modos]
tipo = "varias"
valores = ["claro", "oscuro"]
frase = "Muéstralas en modo {{modos}}."

[opciones.capturas]
etiqueta = "Máximo de capturas"
tipo = "numero"
frase = "Haz como máximo {{capturas}} capturas para revisar y no te quedes puliendo sin fin."

[opciones.detenerse]
etiqueta = "Detenerse y esperar mi respuesta"
tipo = "si_no"
inicial = true
frase = "Detente y espera mi respuesta."
+++

Antes de la arquitectura y del código, enséñame {{cantidad}} propuestas
que de verdad sean distintas en acomodo y forma de usarse, no solo en
colores. {{modos}}

{{capturas}} Al terminar, recomienda una y dime por qué en pocas líneas.
{{detenerse}}
````

- `proposito` dice qué es la pieza para el agente. Los conocidos son `objetivo`, `contexto`, `instrucciones`, `restricciones`, `rol`, `herramientas`, `entrega` y `terminado-cuando`; cada uno tiene ícono y color. Se puede inventar otro, con minúsculas, números y guiones.
- `proposito` es opcional: las piezas anteriores se abren igual. Una pieza inicial guardada antes toma el de la actual, sin cambiar su archivo.
- El formulario sale de `[opciones]`. Agregar una opción es agregar un bloque.
- Tipos: `texto`, `texto_largo`, `numero`, `si_no`, `una`, `varias` y `lista`. En `una` y `varias`, los `valores` son sugerencias: se acepta otro texto.
- Dejar vacía una opción que trae `inicial` se escribe `opcion = ""`, o `[]` si es una lista. Sin escribirla, vale la inicial.
- `{{nombre}}` solo significa algo dentro de una pieza y solo si es una opción declarada. Cualquier otra llave es texto.
- Una lista se escribe según dónde esté. Dentro de una frase queda «a, b y c». Sola después de un marcador, como `- {{condiciones}}` o `3. {{ademas}}`, ocupa un renglón por elemento.
- `ejemplo` ayuda en el formulario y en los errores. No aparece en el texto.
- Una pieza va pegada al margen, no dentro de una lista, una cita o HTML.
- Una pieza puede incluir otra con el mismo bloque. Si se forma un círculo, el error muestra el camino: `a → b → a`.

**Condiciones y ciclos: no hacen falta.** Lo único que los pedía era que una frase desaparezca si su opción está vacía. Lo resuelve `frase`: aparece cuando la opción tiene valor y, si no, no deja rastro.

### Leer y escribir con formato

Un solo editor, en `ui/src/markdown`, para las propuestas, los prompts, las piezas y los `.md` del proyecto. El texto es siempre Markdown: el editor esconde los símbolos al dibujarlo, no los convierte ni los vuelve a escribir.

- **Qué hay en cada archivo:** `format.ts`, qué le hace al texto dar formato, `Enter` o borrar; `look.ts`, qué se esconde y qué se marca; `table.ts`, las tablas; `front.ts`, las opciones de una pieza. Esas reglas no dependen de la pantalla y tienen sus pruebas.
- **Tablas:** se escriben celda por celda y solo se reescribe el renglón de esa celda.
- **Nada escondido:** la dirección de un enlace se ve al pasar el cursor. Los comentarios, el HTML y las imágenes se ven como texto. Si las opciones de una pieza tienen algo que no se entiende, se muestran como están escritas.
- **Al comparar:** lo que cambia lo calcula el núcleo. Si el cambio cae en algo que no se ve, como a dónde lleva un enlace, se muestran sus símbolos.
- **Dentro de un prompt:** cada pieza propia lleva su editor, pero deshacer es uno solo para todo el prompt. En grande se escribe la misma pieza, no una copia.
- **No tiene** colores, tipos de letra ni imágenes: Markdown no los guarda.

### Una pieza propia de un prompt

Existe solo en ese prompt. Dice qué es, puede llevar título y su texto va ahí mismo, sin opciones:

````markdown
```pieza-propia contexto Lo que ya medí
Hoy va a 30 fps cuando hay mucha gente en pantalla.
```
````

- Su texto llega tal cual: ahí `{{nombre}}` no significa nada.
- Si el texto lleva código entre ```` ``` ````, el bloque se abre y se cierra con una comilla más.
- Se puede guardar como pieza reutilizable. Al revés, «Cambiar solo en este prompt» copia el texto de una reutilizable y no toca la original.

### Un archivo dentro de un prompt

Se suelta desde las carpetas de la computadora y queda aparte de lo que escribió la persona:

`````markdown
```archivo-externo notas.md
Lo que decía el archivo al soltarlo.
```

```archivo-proyecto docs/guia.md
```
`````

- **De fuera** lleva una copia, porque el navegador no dice dónde está el original. **Del proyecto** lleva solo la ruta: es el mismo si coinciden nombre y contenido. Si hay varios iguales, se copia como uno de fuera.
- Se ve como una hoja con la esquina doblada. Se puede ver, quitar o «Descomprimir»: entonces su contenido pasa a ser texto del prompt. El código entra en su propio bloque.
- Dentro de un archivo externo nada es pieza. Al descomprimirlo, un bloque de pieza que traiga sí empieza a funcionar.
- También va dentro de una pieza, propia o reutilizable. En un `.md` del proyecto no hay bloques de archivo: entra su texto, y se revisa antes de guardar.
- Lo revisa el núcleo, en `core/src/received.rs`: el nombre antes de leerlo, el tamaño y que sea texto. En el navegador lo lee la pantalla; en la ventana, el programa, porque en Linux su vista web no recibe los archivos. El resto es igual, en `ui/src/lib/drop.ts`.
- Una versión anterior abre el prompt, pero trata el bloque como código escrito por la persona.

### El texto que se copia

Cada parte va en una etiqueta que dice qué es, con su Markdown dentro. No hay más datos que esos:

```text
<tarea>
La pantalla actual está en `web/src/Calendario.tsx`.
</tarea>

<restricciones pieza="limites">
Haz lo que pido y nada más.
</restricciones>

<contexto titulo="Lo que ya medí">
Hoy va a 30 fps cuando hay mucha gente en pantalla.
</contexto>
```

- Lo que se escribe fuera de las piezas es la `tarea`. Si está en varios lugares, cada uno queda en el suyo.
- Una pieza que no dice qué es sale como `<pieza nombre="…">`: no se le inventa un propósito.
- Una pieza dentro de otra lleva su propia etiqueta, dentro de la primera.
- Lo que no dice nada no deja ni la etiqueta.
- El texto nunca se cambia. Si ya trae la misma etiqueta, cambia la nuestra: `<tarea-2>`. Solo en un título se escriben `"`, `&`, `<` y `>` como en HTML.
- «Copiar solo el texto» da lo mismo sin etiquetas.

## 4. Dónde vive cada cosa

La misma estructura en los dos cuadernos:

| | Personal | Del proyecto |
|---|---|---|
| Cuaderno | `~/.local/share/ai-orchestra/` | `.ai-orchestra/cuaderno/` |
| Se activa | Siempre está | Apruebas la carpeta una vez |

```text
piezas/       una por archivo
prompts/      uno por archivo
propuestas/   la bandeja; una carpeta por propuesta
vitrina/      dónde está cada mockup entregado, una copia de cada versión y tus comentarios
usados/       el texto exacto que se copió, con fecha; no se modifica
```

La carpeta de un proyecto tiene además, en su raíz, `ajustes.toml` y `arquitectura.toml`. La personal guarda también lo que la aplicación recuerda de ti: `state.toml` y `canvases/`.

### Lo que escribes sobre un proyecto

Va con él, para que llegue a tus otras computadoras: tarjetas de Trabajo, comentarios de specs, cambios de TDD, mockups y corridas. La lógica está en `core/src/kept.rs`.

- **Lo que ya estaba en la carpeta personal** se muda al abrir el proyecto, si tiene `.ai-orchestra/`. Lo que había en los dos lados se junta. El original se queda, con `.mudado` al final de su nombre.
- **Si no se puede escribir en el proyecto,** todo sigue funcionando desde la carpeta personal.
- **Otro `git worktree` del mismo proyecto** guarda lo suyo en la personal, porque habla de sus propios archivos.

### Mudanza desde el nombre anterior

Antes eran `~/.local/share/cuaderno/` y `.cuaderno/`, con todo junto. La lógica está en `core/src/places.rs`.

- Mientras no aceptes mudarla, la carpeta anterior se usa completa, para leer y para guardar.
- Primero se muestra de dónde a dónde va cada archivo. En la ventana sale al abrir; en la terminal, con `ai-orchestra migrate`. Sin una persona que conteste, solo se muestra.
- Se copia aparte, se compara byte por byte y se pone en su lugar. Solo entonces se borra lo anterior, archivo por archivo. Se conservan las fechas y los permisos.
- Si existen las dos carpetas, se usa la nueva, no se toca nada y se dice qué no está igual. Lo mismo si algo cambió durante la mudanza: ese archivo se queda donde estaba.
- Los accesos directos los muda la persona.

- **Piezas iniciales:** el cuaderno personal las trae desde el principio y se guardan como archivos la primera vez que cambias algo. Si una versión nueva trae otras, la lista de piezas las ofrece y tú decides: agregarlas nunca toca las tuyas, y con «No, gracias» no se vuelven a ofrecer. Una que ya tenías no se actualiza sola.
- **Algo sin guardar:** al cerrar la ventana o abrir otro proyecto se pregunta antes, y se dice qué se perdería. Cada pantalla avisa de lo suyo en `ui/src/lib/unsaved.ts`.
- **Mismo nombre:** gana la pieza del proyecto y la pantalla lo indica.
- **Permiso:** abrir un prompt del proyecto no escribe nada. Al primer cambio, la pantalla muestra la carpeta y pide activarla. Queda anotado en tu carpeta personal, y el núcleo rechaza guardar sin ese permiso.
- **Guardar:** un prompt se guarda solo, medio segundo después de escribir. Si cambió por fuera, no lo pisa: eliges cargar el de fuera o dejar el tuyo.
- **Archivar un prompt:** el que ya se usó sale de la lista y queda en «Archivados», donde se busca y se recupera. No se mueve ni se borra, porque otros lo enlazan: lo dice su encabezado, con `estado = "archivado"`. Con `estado = "conservado"` se puede usar muchas veces sin que se archive.
- **Quién lo archiva:** el agente al terminar, con `ai-orchestra archive`; la aplicación agrega esa instrucción al final del texto que se copia. También se archiva al marcarlo como usado, o con su botón. Copiarlo no lo archiva. La orden solo escribe en un proyecto cuyo cuaderno ya activaste, y si no lo está, el texto no la pide.
- **Editar una pieza:** dice qué prompts cambian. Con errores no se guarda.
- **Borradores:** lo que un agente va a proponer lo escribe en `.ai-orchestra/borradores/`. Al proponer, la carpeta recibe su `.gitignore`.
- **La guía:** `CUADERNO.md` se copia al preparar un proyecto. Si después queda vieja y nadie la cambió, preparar otra vez ofrece actualizarla. Se sabe por su huella, en `config/guias-anteriores.txt`. Una con cambios no se toca y se dice.
- **Git:** `propuestas/`, `vitrina/`, `usados/`, `borradores/`, `comentarios/`, `cambios/` y `pruebas/` llevan un `.gitignore`, para no mezclarse con tus commits de código. Con la sincronización prendida sí viajan, en la rama `ai-orchestra`.

### Bitácora

La vista Bitácora del cuaderno es el `BITACORA.md` de la raíz del proyecto, no una copia. La lógica está en `core/src/logbook.rs`.

- **Leer:** toma la primera tabla con columnas de fecha, qué pidió y qué se hizo; número, commit y notas son opcionales. Se muestra lo más nuevo arriba, sin importar el orden del archivo.
- **Marcar un prompt como usado:** agrega una fila, o enlaza el prompt a la última si el trabajo ya estaba anotado. Antes de escribir se ve la fila exacta. «Qué se hizo» puede quedar pendiente.
- **El enlace** va al prompt, en `prompts/`. El texto exacto se queda en `usados/`. Un prompt personal sale con su título y sin enlace, porque nadie más podría abrirlo.
- **Corregir:** cambia solo esa fila. El resto del archivo queda igual, byte por byte.
- **Si cambió por fuera** la fila que se corregía, no se pisa: se avisa y se puede copiar lo escrito.
- **Sin `BITACORA.md`**, se ofrece crearlo con las seis columnas. Si no se entiende su tabla, se muestra sin escribir en él.

### Propuestas

`ai-orchestra propose` valida y deja una carpeta en `propuestas/`, con el archivo completo y `propuesta.toml`. La lógica está en `core/src/notebook/proposals.rs`.

```toml
formato = 1
archivo = "piezas/mockups.md"
autor = "Claude Code"
motivo = "Seis propuestas son demasiadas."
creada = 1798000000000
huella = "…"
```

- **Qué se puede proponer:** `piezas/`, `prompts/`, `INDICE.md` y `contexto/`. Nada más: ni código, ni `AGENTS.md`.
- **Qué cambia:** lo dice el nombre del archivo, o `--target`. Si la pieza o el prompt ya existe, cambia ese, con la misma preferencia que el cuaderno: primero el del proyecto.
- **A qué bandeja va:** a la del proyecto, si lo que cambia es del proyecto y este tiene cuaderno. Si no, a la personal, que anota para qué proyecto es.
- **Confianza:** una propuesta que ya venía en un proyecto solo puede cambiar ese proyecto. Se revisa otra vez al mostrarla y al aceptarla.
- **Huella:** es la del archivo cuando se propuso. Si lo cambiaste después, no se puede aceptar. Al corregirla en la pantalla, viendo tu versión actual, pasa a ser un cambio sobre esa.
- **Lo que se rompería:** al cambiar una pieza se vuelven a armar los prompts y piezas que están a la vista, y se avisa cuáles dejarían de funcionar. No impide aceptar. Los prompts de otros proyectos no se revisan.
- **Aceptar:** reemplaza el archivo y borra la versión anterior y la propuesta. Si ya la habías guardado en Git, sigue en su historial. Solo se escribe lo que estaba en pantalla.
- **Varias para el mismo archivo** son una sola decisión: se escoge cuál, y al aceptarla se rechazan las demás.
- **Deshacer:** la última decisión se puede deshacer mientras el programa siga abierto y el archivo no haya cambiado. Vuelven el archivo y las propuestas, como estaban.
- **La pantalla** es una sola hoja con lo que cambia; lo que sigue igual sale doblado. Rechazar, Editar y Aceptar no se mueven de lugar. Con ↑ y ↓ se pasa de una a otra.
- **Origen:** la carpeta personal recuerda qué tareas del índice vinieron de un agente; en el archivo no se anota.
- **Guía:** `.ai-orchestra/cuaderno/CUADERNO.md` enseña a un agente a usar, diseñar y proponer piezas. `init` la copia de `config/CUADERNO.md`, y una prueba comprueba sus ejemplos y que la de este repositorio sea igual.

### Las secciones de la barra

Ajustes tiene una lista con todas: cada una se prende, se apaga y se mueve de lugar. El orden y lo apagado se guardan en `state.toml`, en la carpeta personal, y la lógica está en `core/src/personal.rs` y `ui/src/lib/order.ts`.

- **Proyecto** se puede mover, pero no apagar. **Propuestas** no es una sección: su botón siempre está.
- **Apagar** no borra nada. Specs, Pruebas, Mockups y Trabajo, apagadas, tampoco se leen, y la columna deja de contar los mockups y las tarjetas.
- **Si algo lleva a una apagada**, como «Abrir en el Cuaderno», se abre y sale en la barra mientras estás ahí.
- **Una versión nueva** con otra sección la pone al final, prendida. Lo que ya estaba apagado en una versión anterior sigue apagado.
- En el teléfono no cambia nada.

### Biblioteca de mockups

En la sección Mockups se ven los que entregan los agentes. Antes estaban en Propuestas, junto a los textos; en el teléfono siguen ahí. El mockup aprobado está en la etiqueta `mockup-biblioteca-aprobado`. Cada uno se abre tal como lo hizo el agente, con su propio estilo; AI Orchestra solo pone el marco. La lógica está en `core/src/notebook/showcase.rs` y `showcase/review.rs`; la pantalla, en `ui/src/proposals/`.

**De la idea a construirlo.** Cada mockup está en un estante según en qué va:

1. **Por revisar.** La persona escribe comentarios y, si quiere, señala un punto de la página. Con ellos se arma el prompt de corrección.
2. **En corrección.** Al copiar ese prompt. Los comentarios ya no cambian: son los que tiene el agente.
3. **Por revisar** otra vez, cuando el agente entrega la versión siguiente. Dice qué hizo con cada punto.
4. **Aprobado,** con el prompt para construir esa versión, o **Descartado,** con una razón opcional. Los dos se pueden recuperar.

Las versiones salen en una línea de tiempo: se recorren arrastrando, con sus flechas o con ← y →, y cada una se compara con la anterior.

**La marca.** Una pieza dice que su resultado se ve ahí con una línea en su encabezado:

```toml
se_ve_en = "vitrina"
```

Al armar el prompt, esa pieza termina con la indicación de cómo entregar. El texto sale de `config/vitrina.toml` y se ve en el resultado, como todo lo que se copia. Cualquier pieza puede llevar la marca: el código no busca ningún nombre.

**Cómo entrega un agente.** Trabaja en su propia carpeta, dentro de `.ai-orchestra/mockups/`, y, al terminar, avisa con una orden. Si el proyecto no tiene `.ai-orchestra/`, usa otra carpeta suya. Una entregada desde otro lugar también se ve, y el comando dice a dónde moverla. Al entregarla otra vez conserva su lugar en la lista.

```bash
ai-orchestra mockup .ai-orchestra/mockups/inicio --title "Pantalla de inicio" --about "Tres formas de acomodar lo pendiente" \
  --option "A. Lista" --option "B. Tablero" --author "Claude Code"
```

- **Una carpeta** se entrega con lo que tiene dentro y abre por su `index.html`. **Un archivo** se entrega solo. No se puede entregar el proyecto entero.
- **`--with archivo`** agrega uno que está en otra parte, como una letra que comparten varios. Se nombra uno por uno.
- **`--run "orden"`** dice cómo verlo por fuera. Es obligatoria si AI Orchestra no sabe mostrar ese tipo de archivo. Se enseña para copiarla; la aplicación no la ejecuta.
- **Se avisa al momento** si pide algo de internet o un archivo que no se entregó, y cómo arreglarlo.
- **`--corrects N`** entrega la corrección de la versión N, con un `--did "…"` por cada punto, en su orden. Si faltan puntos, no se entrega y se dice cuáles son. El prompt que se copia ya trae la orden.
- **Entregarlo otra vez** es una versión nueva si una persona ya dijo algo de la última. Si no, la reemplaza: el agente todavía la estaba preparando. Lo que no repite, como el título, se queda igual.
- `ai-orchestra mockup` sola explica todo esto, y `ai-orchestra mockups` dice cuáles hay y en qué van.

Quedan un archivo pequeño que dice dónde está el mockup, `vitrina/<nombre>.toml`, y una copia de cada versión, en `vitrina/<nombre>/<número>/`. Van en el cuaderno del proyecto o, si no tiene, en el personal. Es la misma regla que la de las propuestas. **Con la sincronización prendida, la biblioteca, sus versiones y los comentarios viajan a tus otras computadoras.** Una versión de la que no hay copia solo se ve donde estén sus archivos.

```toml
formato = 1
archivo = ".ai-orchestra/mockups/inicio/index.html"
carpeta = ".ai-orchestra/mockups/inicio"
titulo = "Pantalla de inicio"
trata = "Tres formas de acomodar lo pendiente"
opciones = ["A. Lista", "B. Tablero"]
estado = "por_revisar"
```

- **Estados:** `por_revisar`, `en_correccion`, `aprobado` y `descartado`. De antes quedan `revisado`, que conserva su estante, y `quitado`, que se lee como descartado. Los archivos del agente nunca se tocan.
- **La copia** lleva solo lo que ya se podía ver: ni secretos ni accesos directos hacia afuera. Con más de 64 MB o 5000 archivos no se hace, y esa versión solo se ve mientras es la última.
- **Señalar un punto:** la página dice qué hay ahí y cómo volver a encontrarlo. Es código ajeno, así que de ella solo se aceptan números y textos cortos. Si no contesta, queda el lugar en porcentaje.
- **El tamaño:** se dibuja tan ancho como la ventana y se achica para caber junto a los comentarios, así que no cambia de acomodo.
- **Varios proyectos:** si la carpeta abierta contiene otros proyectos, se ven también los suyos. No se busca fuera de ella.

**Cómo se aísla.** Un mockup es código ajeno. Se abre en un marco sin identidad propia para el navegador, y cada archivo suyo sale con reglas que ese marco no puede quitarse.

| No puede | Porque |
|---|---|
| Leer archivos del proyecto | Solo se le da lo que se entregó. Lo demás no existe para él: ni con `../`, ni por un acceso directo, ni si parece un secreto. |
| Llamar a AI Orchestra | Su origen es distinto al de la pantalla: no ve su página, su llave ni lo que guarda. En la ventana puede mandar un recado a la aplicación, pero se rechaza: cada vez que abre inventa una clave, y solo la pantalla la tiene. |
| Conectarse a internet | La política de cada respuesta solo permite su propia carpeta, y la de la pantalla impide que el marco se vaya a otra página. |
| Abrir ventanas, avisos o descargas | El marco no tiene ese permiso. |

- **En la ventana** se sirve por una dirección propia, `vitrina:`, y el motor completo queda sin red.
- **En el navegador** se sirve en `/mockup/<pase>/<mockup>/…`. Un marco no puede mandar la llave, así que lleva un pase que sale de ella, solo sirve para ver mockups y deja de valer al quitarle el permiso al dispositivo.
- **Dos salidas que la política normal no cubre** son la conexión anticipada, que piden muchas páginas con letras de Google, y WebRTC. En la ventana de Linux no salen, por no tener red. En la de Mac, WebKit abre la conexión anticipada y busca nombres sin pasar por ese camino, así que además se bloquean con una lista de contenido, `desktop/src/shut.rs`; sin ella no se entrega ningún mockup. En Chrome las cierra `Connection-Allowlist`, desde la versión 152. En Firefox y Safari se quita de la página lo que se puede; una hecha a propósito todavía podría abrir una conexión, sin nada tuyo que contar.
- **Un ayudante** pequeño va al principio de cada página, `showcase.js`: dice qué se bloqueó o qué faltó, pasa la tecla Esc, evita que la página mueva la pantalla de AI Orchestra y le presta un `localStorage` que se olvida al cerrar. Es comodidad, no seguridad: el aislamiento no depende de él.
- **La prueba** es `npm run test:isolation`, en `ui/`. Entrega un mockup hostil, que intenta todas las salidas, y lo abre en la aplicación real: en Chrome y en la ventana. Comprueba qué alcanzó, qué salió y que la aplicación sigue igual. La misma página, sin aislar, sí sale. En Mac no hay otro programa que maneje la ventana: se compila con la opción `driven`, que obedece lo que lee y nunca va en el instalador.
- **Lo que falta:** en la ventana, un mockup que se queda trabado puede trabar también la pantalla, porque Linux los corre juntos. En Chrome corren aparte.

**Nunca queda un cuadro vacío.** Si el tipo de archivo no se puede mostrar, si sus archivos ya no están, si la página abre en blanco, si no termina de abrir o si se va a otra parte, se dice qué pasó y se ofrece la orden para verlo por fuera y un recado para pedirle al agente otra versión.

**Cómo se agrega otro tipo.** En `config/vitrina.toml`, sin tocar el visor:

```toml
[tipos.imagen]
nombre = "Imagen"
extensiones = ["png", "jpg", "webp", "svg"]
pagina = '<!doctype html><img src="{{archivo}}">'
```

- Sin `pagina`, el archivo se abre tal cual, como una página web. Con ella, se abre esa página y `{{archivo}}` es la dirección del mockup: ahí cabe el código que sepa dibujarlo. Corre igual de aislada.
- Un proyecto no necesita esperar a que exista su tipo: todo lo que un navegador sepa dibujar, como voxeles o una aplicación exportada a web, se entrega como una carpeta con su `index.html`.

### Specs: seguir el trabajo hecho con Spec Kit

Aprobado; el mockup está en la etiqueta `mockup-specs-aprobado`. Ya se pueden ver, preparar el siguiente paso y comentar. Lo que falta está en **Partes**.

Una sección nueva, **Specs**, sale solo en los proyectos que usan [Spec Kit](https://github.com/github/spec-kit). Tiene tres vistas de lo mismo, con la barra de abajo: **Recorrido**, **Lista** y **Lado a lado**. Al cambiar de vista se conservan la spec, el documento y los comentarios. Todo sale de los archivos: la aplicación no ejecuta Spec Kit ni escribe en su carpeta.

**Prenderla y apagarla.** El menú del proyecto gana **Ajustes**, que reúne lo que ese menú ya tenía, modo y paleta, y «Mostrar las specs».

- Viene prendida, y vale para todos los proyectos. Se guarda en tu carpeta personal, en `state.toml`, junto a la apariencia: no escribe nada en el proyecto.
- Apagada, no hay sección ni enlaces hacia ella, y la pantalla no lee las specs. Los comentarios se conservan.
- `ai-orchestra specs` responde igual con ella apagada, porque solo corre cuando alguien lo pide.

**Qué es una spec.** Una carpeta dentro de `specs/`, a cualquier profundidad, con `spec.md`, `plan.md` o `tasks.md`. Si dentro de una spec hay otra carpeta con plan o tareas, pero sin `spec.md`, son documentos de la de arriba. También la que diga `.specify/feature.json`, si está en otra parte del proyecto.

**El siguiente paso.** Gana el primer renglón que se cumpla, y la pantalla dice la razón:

| Lo que hay | Siguiente paso | Comando |
|---|---|---|
| Falta `spec.md` | Escribir la spec | `specify` |
| Dudas marcadas y todavía sin plan | Aclarar las dudas | `clarify` |
| Falta `plan.md` | Hacer el plan | `plan` |
| Falta `tasks.md` | Dividir en tareas | `tasks` |
| `tasks.md` sin casillas | No se sabe: lo escoge la persona | |
| Quedan casillas sin marcar | Seguir con las tareas, y en cuál va | `implement` |
| Todas marcadas | Comprobar contra el código | `converge` |

Siempre se puede escoger otro paso; también «Revisar que todo cuadre», que es `analyze`. Lo que es de todo el proyecto, llenar la constitución y escribir una spec nueva, sale en «Nueva spec».

**Casos raros**

| Caso | Qué pasa |
|---|---|
| `specs/features/F13-nombre/` | Es una spec como las demás, con su clave: `F13`. |
| Falta `feature.json`, o apunta a una carpeta que no existe | No hay spec activa. Lo demás funciona igual. |
| Documentos sueltos en `specs/` | Se leen aparte. No cuentan como spec. |
| `tasks.md` es un índice | «Sin avance claro». Nunca 0 % ni terminada. |
| Marcas propias, títulos en español | Se muestran como están. Se cuentan casillas, no palabras. Las que están en un bloque de código o en un comentario no cuentan. Una marca como `[~]` o `[-]` cuenta como no terminada. |
| Documentos extra | Se listan todos, con su ruta. |
| `plan.md` o `tasks.md` es la plantilla sin llenar | Cuenta como que falta, y lo dice. Spec Kit copia la del plan antes de escribirlo. |
| La constitución es la plantilla | Se avisa y se ofrece preparar ese paso. |
| Hay `.specify/` y ninguna spec | Se ofrece escribir la primera. |
| Quedan dudas y ya hay plan | Se avisan; no cambian el siguiente paso. |
| Git ignora `specs/` o `.specify/` | Se leen y se vigilan igual. |
| La carpeta abierta tiene varios proyectos con Spec Kit | Se agrupan por proyecto, y el texto dice en qué carpeta trabajar. |

**El texto que se copia**

```text
/speckit-implement <tarea>
Trabaja en specs/002-apartado-por-telefono. Usa SPECIFY_FEATURE_DIRECTORY=specs/002-apartado-por-telefono, porque Spec Kit tiene activa otra.
</tarea>

<restricciones pieza="limites">
Haz lo que pido y nada más.
</restricciones>
```

- El comando va primero y sin etiqueta. Es la única excepción a la regla. La primera etiqueta queda en su mismo renglón, para no separar el comando de lo que lleva. Se comprobó con Claude Code: así reconoce el comando y recibe todo lo demás; dentro de una etiqueta no lo reconoce.
- La variable es de Spec Kit. Al usarla, sus comandos pueden dejar esa spec como la activa. No se escribe cuando la spec ya es la activa.
- Las rutas empiezan en la carpeta que tiene `.specify`. Si no es la raíz, el texto dice primero en cuál colocarse.
- Va en el idioma del proyecto, no en el del programa. Por eso la pantalla y la terminal dan el mismo.
- Para escribir una spec, la persona dice qué quiere construir. Sin eso no hay texto.
- Cómo se escribe el comando depende del agente: `/speckit-plan`, `/speckit.plan`, `$speckit-plan` o `/skill:speckit-plan`. Lo dice `.specify/integration.json`: qué agente es y, si Spec Kit lo anotó, con qué signo separa (`invoke_separator`). Si no se entiende, se escoge. La lista de agentes salió de Spec Kit 1.5.1.
- Un prompt puede llevar `comando = "/speckit-implement"` en su encabezado. Es una sola palabra que empieza con un signo. Así se guarda y se ajusta en el Cuaderno, y `ai-orchestra build` da el mismo texto. Una versión anterior de la aplicación no lo abre: dice que no conoce esa línea.

**Comentarios.** Se comenta una línea de cualquier documento de una spec. Se guardan en el proyecto, en `.ai-orchestra/comentarios/`; si no tiene esa carpeta, en la personal. Cada uno anota el documento, la línea, su texto exacto y el título bajo el que está.

- **Si el documento cambió**, se busca ese texto exacto. Si se movió, el comentario lo sigue; si hay varios iguales, va al que está bajo el mismo título y, entre esos, al más cercano.
- **Si ese texto ya no existe**, el comentario pasa a «Su línea cambió», con lo que decía antes. No entra al prompt hasta que lo confirmes o lo quites. Suele ser señal de que el agente ya lo corrigió.
- **Si el documento ya no está**, como al cambiar de rama, el comentario espera al final de la lista de specs. Si el documento vuelve, vuelve a su lugar.
- **El prompt** corrige un solo documento. Cita cada línea con tu comentario y pide avisar, sin tocarlos, si la corrección obliga a cambiar los demás. No lleva comando de Spec Kit. Lleva las mismas piezas que escogiste para el siguiente paso.
- **En las tres vistas** se comenta igual: con el botón que sale junto a la línea o, desde el teclado, con Enter. Cambia dónde se lee lo comentado: al margen en Recorrido, bajo su línea en Lista, y unido con un hilo a su lugar en el prompt en Lado a lado. En ventanas angostas, Recorrido los pone bajo su línea y Lado a lado quita los hilos.
- **Uno a medias** se conserva al cambiar de vista o de documento, y la aplicación pregunta antes de cerrarse.

**Qué guías recibe el agente.** Se toman las rutas que nombran el plan y las tareas, y con ellas la función que ya calcula las instrucciones de Claude Code. Por eso avisa si una guía no le va a llegar. Con las mismas rutas, Arquitectura dice qué specs cambian cada parte.

**Dónde va cada cosa**

| Parte | Nuevo | Se reutiliza |
|---|---|---|
| `core/` | `specs.rs`: reconocer, avance y paso. `specs/prepare.rs`: el texto de cada paso. `specs/comments.rs`: comentarios y el texto para corregir | Escaneo, vigilancia, instrucciones, armado del prompt y bitácora |
| `config/spec-kit.toml` | Rutas, nombres de documentos, marca de duda, señales de plantilla y cómo escribe los comandos cada agente | |
| `requests/` | Pedir las specs, preparar un paso, comentarios y el ajuste | Leer un documento, armar la vista previa y crear un prompt |
| `cli/` | `ai-orchestra specs` | `build` |
| `ui/` | `ui/src/specs/` y Ajustes | El editor de Markdown, las piezas y el resultado del Cuaderno |

```bash
ai-orchestra specs                              # todas, su avance y qué sigue
ai-orchestra specs 002                          # una: documentos, dudas, tareas, guías y comentarios
ai-orchestra specs 002 --next --piece limites   # el texto del siguiente paso; con --step, el de otro
ai-orchestra specs --step specify --ask "…"     # el de una spec nueva; con --agent codex, para otro agente
ai-orchestra specs 002 --fix spec.md            # el texto para corregirlo con los comentarios
```

Todas aceptan `--json`. Si dos specs tienen la misma clave, se escribe su carpeta.

**Partes.** Cada una se prueba, se guarda y se enseña antes de seguir.

1. **Ver** (hecha): reconocer las specs, `ai-orchestra specs`, Ajustes, las tres vistas con sus documentos y cómo llegar desde Proyecto. Los casos raros están en `examples/taller-ronda`, y una prueba comprueba que recorrer las specs no cambia ningún archivo.
2. **Preparar el siguiente paso** (hecha): el comando en un prompt, las piezas, otro paso u otro agente, copiar y abrir en el Cuaderno. Lo escogido se conserva al cambiar de vista, mientras el proyecto está abierto.
3. **Comentar** (hecha): los comentarios en las tres vistas y el prompt que los lleva, igual en la pantalla y en la terminal.
4. **Llegar** desde el Cuaderno, la Bitácora y Arquitectura.

**En teléfono** no se agrega nada en esta versión. Lista es la que mejor cabe; las columnas de Recorrido tendrían que volverse renglones.

### Varios proyectos en una columna

**Aprobado, con el camino A, y hecho en tres partes.** El mockup aprobado es «Columna», en la etiqueta `mockup-pestanas-aprobado`.

Con dos proyectos o más, sale una columna a la izquierda con todos los abiertos. Con uno solo no hay columna y todo se ve como hoy. Abrir otro proyecto ya no cierra el que tenías.

**Qué hace**

- **Cada renglón** dice el nombre y lo pendiente en palabras: propuestas, problemas y «Sin guardar». Si no hay nada, «Al día». Si dos se llaman igual, dice de qué carpeta es cada uno. Los problemas salen en rojo si alguno es un error. Llega solo, también de los que no estás viendo.
- **Al volver a un proyecto** todo sigue como estaba: la sección, el lugar, lo escrito a medias y hasta lo que se puede deshacer.
- **El mismo proyecto no se abre dos veces:** te lleva al que ya está.
- **Cerrar** es con su botón o con el de en medio del ratón. Si hay algo sin guardar, pregunta junto a la columna, sin sacarte de donde estás. Al cerrar la aplicación hay una sola pregunta, con lo de todos los proyectos.
- **Al volver a abrir la aplicación** regresan los mismos, en su orden, y quedas en el último. Primero se lee ese; los demás dicen «Leyendo» y se leen uno por uno. Si entras a uno que falta, se lee ya. Volver no cuenta como abrir: «Recientes» conserva su orden.
- **Angosta, con siglas:** así empieza en ventanas de menos de 1180. Se cambia con el botón de abajo, y se recuerda.
- **Teclado:** Ctrl T abre otro, Ctrl W cierra, Ctrl Tab cambia y Ctrl 1 a 9 va directo. En la columna, flechas y Supr. En el navegador, los tres primeros son del navegador y no se tocan. Con un diálogo abierto no hacen nada.

**Lo que el mockup no resolvía**

| Qué | Cómo queda |
|---|---|
| Con la columna ancha desaparece el menú del proyecto | «Ajustes» pasa a la columna, y «Actualizar AI Orchestra» queda dentro de Ajustes. La ruta y «Solo lectura» salen al pasar el ratón por el renglón. |
| Un mockup se ve a todo lo ancho | Mientras lo ves, la columna se esconde. |
| Las propuestas para tu cuaderno personal no son de un proyecto | No cuentan en la columna: saldrían repetidas en todos. Siguen en Propuestas, arriba. |
| En una laptop de 1366, las secciones quedan solo con su ícono | Es lo que cuestan los 240 puntos de la columna. Con ella angosta, regresan sus nombres. |

**Casos raros**

| Caso | Qué pasa |
|---|---|
| La carpeta ya no está | El renglón se queda y lo dice, también si desaparece con la aplicación abierta. Adentro se puede buscar otra vez o decir dónde está, y queda en su mismo lugar. No se quita solo. Al volver a la ventana se busca de nuevo. |
| La carpeta desaparece y tenías algo a medias | No se pierde: en esa página, «Ver lo que se leyó» te regresa a él. |
| No está y es el único abierto | Como no hay columna, la página también tiene «Cerrarlo». |
| Se cierra uno que todavía se está leyendo | Se cierra, y no regresa cuando termina de leerse. |
| Una carpeta que está dentro de otra ya abierta | Son dos proyectos distintos, cada uno con lo suyo. |
| Se abre por un acceso directo | Cuenta como la carpeta a la que lleva. |
| Un proyecto no se puede vigilar | Se avisa como hoy, y se lee de nuevo cada vez que entras a él. |
| La ventana y el navegador a la vez | Cada uno tiene sus proyectos abiertos. En el navegador, cada pestaña suya también. |
| Teléfono | Igual que hoy: un proyecto a la vez. |
| Un aviso llega de un proyecto que no se ve | Sale igual, y dice de cuál es. |
| Se abre un diálogo de un proyecto que ya no se ve | Espera ahí. Sale cuando vuelves a él, no encima de otro. |

**Cómo funciona**

- **Cada petición dice de qué proyecto es.** Así, algo que se guarda tarde llega al suyo aunque ya estés viendo otro. Los proyectos abiertos están en `requests/src/open.rs`, y la ventana y el servidor usan lo mismo. En la pantalla, lo que pide un proyecto sale de `useCore()`; lo común a todos, de `core`.
- **Un cambio por fuera** manda un aviso corto: qué proyecto cambió, qué tiene pendiente y si su carpeta ya no está. La pantalla pide el resto solo del que está a la vista, y de los demás cuando entras. El navegador espera los cambios de todos en una sola petición, porque permite pocas a la vez.
- **Lo pendiente** se cuenta en `core/src/pending.rs`, con el proyecto que ya está en memoria. La lista de propuestas lo lee completo otra vez, y con varios se notaría. Una propuesta que espera en tu carpeta personal no avisa sola: se cuenta al volver a la ventana, con la petición `news`.
- **Cada renglón** es una entrada de `ui/src/lib/entries.ts`: por leer, leído o con un problema. Un proyecto se arma en la pantalla la primera vez que entras a él, no al leerlo.
- **En la pantalla,** cada proyecto que visitas se queda armado y escondido, como ya hacen las secciones. Cada uno vive en `ui/src/views/Stage.tsx`. Escondido no lee, no escucha el teclado y no se puede tocar. Lo que está sin guardar anota de qué proyecto es.
- **El ancho** se mide en el espacio que deja la columna, no en la ventana. La pantalla lo calcula una vez y se lo dice a los estilos con `data-under`, que reemplaza a `@media`, y con `--vw`, que reemplaza a `vw`. El código lo toma de `useRoom()`. Lo que ocupa toda la ventana, como los diálogos, sigue midiendo la ventana.
- **Dónde se guarda:** qué proyectos están abiertos y si la columna está angosta, en `state.toml`, en tu carpeta personal. En el navegador, en su propia pestaña. En los proyectos no se escribe nada.
- **Para agentes** no cambia nada: lo pendiente de cada proyecto ya sale con `ai-orchestra proposals`, `mockups` y `map`.

**Dos caminos para lo que no está a la vista**

| | Cómo es | Costo |
|---|---|---|
| **A. Dejarlo armado** (recomendado) | Al volver no se vuelve a leer nada, y no se pierde ni lo que se podía deshacer. | Memoria por cada proyecto que visitas. |
| **B. Guardar el lugar y armarlo otra vez** | Menos memoria. | Cada pantalla tendría que anotar y recuperar lo suyo, y se pierde lo que se podía deshacer. Es más trabajo y más fácil que algo falte. |

Con ocho carpetas reales abiertas a la vez, de hasta 4,400 archivos, el programa ocupó 99 MB. La que más tardó abrió en 1.2 segundos. Con la columna ya hecha, la ventana entera con esas ocho pasó de 361 a 515 MB, contando el programa: unos 22 MB más por cada proyecto, con todas sus secciones visitadas. No hace falta el camino B.

Cambiar de proyecto tarda alrededor de 0.3 segundos en la ventana con cuatro carpetas grandes, medido en una pantalla sin tarjeta gráfica. Casi todo es el motor acomodando lo que se vuelve a ver, así que nada más debe medir ni animar en ese momento: por eso el lienzo no se mueve si ya está en su lugar, se ajusta de una vez cuando cambia su espacio, las instrucciones que llegan iguales no lo rehacen, y el recuadro con la ruta espera también cuando se llega con el teclado.

**Partes.** Cada una se prueba, se guarda y se enseña antes de seguir.

1. **La base** (hecha): varios proyectos abiertos por dentro, y cada petición con el suyo. En la pantalla no cambia nada. `requests/tests/two_projects.rs` abre dos proyectos iguales y comprueba que lo que se guarda en uno nunca llega al otro.
2. **La columna** (hecha): abrir, cambiar, cerrar, lo que está sin guardar, el teclado y el ancho.
3. **Lo pendiente y volver** (hecha): los avisos en cada renglón, regresar con los mismos, la carpeta que no está, y el navegador, donde cada pestaña recuerda los suyos al recargarla.

### Pruebas y TDD

**Aprobado y hecho.** El mockup está en la etiqueta `mockup-pruebas-aprobado`. Eran dos propuestas; se quedan las dos, conciliadas en una sola sección.

Una sección nueva, **Pruebas**, con tres vistas en la barra de abajo:

| Vista | Qué contesta | De dónde viene |
|---|---|---|
| **Corridas** | Qué falla, desde cuándo y qué cambió justo antes | Propuesta A |
| **Código** | Qué archivo está cuidado, y cuál no tiene pruebas | Propuesta B |
| **TDD** | Qué cambio sigue y en qué paso va. La lista muestra la historia de cada uno; al abrirlo, sus tres pasos | La lista es de la A y los pasos, de la B |

- Entre Corridas y Código se conserva lo elegido, y el panel de la derecha es el mismo: qué pasó, desde cuándo y el texto listo para copiar.
- Con una sola corrida por carpeta, la sección abre en Código, porque todavía no hay historia que ver. Después abre en la última vista que usaste.
- Sale en los proyectos con código. Se apaga en Ajustes, como Specs; apagada, la pantalla no lee los reportes, y se conservan.

**AI Orchestra no corre las pruebas por su cuenta.** Las corre el agente, la persona en su terminal o un script desde la ventana, y la aplicación lee el reporte que queda. Cómo se decidió que un script pueda correr está en [`specs/001-scripts-y-terminal/`](../specs/001-scripts-y-terminal/spec.md).

**De dónde sale un reporte**

| Herramienta | Qué se hace |
|---|---|
| Gradle y Maven | Nada: dejan su XML en `build/test-results/` o `target/surefire-reports/` |
| pytest | `PYTEST_ADDOPTS=--junitxml=/dev/stdout` |
| Vitest | `--reporter=junit --outputFile=/dev/stdout`. Desde su versión 5, sin lo segundo deja un archivo en `.vitest/` |
| Node | `NODE_OPTIONS=--test-reporter=junit` |
| `cargo test` | No deja ninguno: se lee lo que escribe en la terminal. Con `--no-fail-fast`, porque si no se detiene en la primera parte que falla |
| Otra que deje un XML de JUnit | Se lee igual, con `ai-orchestra tests --save reporte.xml` |
| Las demás | Se guarda la salida tal cual y se dice que no se entendió. No se adivina |

Las seis primeras se comprobaron en Linux, corriendo cada herramienta de verdad con la orden que da `ai-orchestra tests`. Los reportes de esas pruebas están en `core/tests/reports/`.

Son dos lectores: el XML de JUnit y el texto de `cargo test`. Cómo se le pide su reporte a cada herramienta va en `config/tecnologias.toml`, junto a la orden que ya está ahí. La persona y el agente nunca tienen que saberlo: `ai-orchestra tests` da la línea exacta de cada carpeta, y el texto que se copia también la trae.

```bash
cd servicios/tarifas
PYTEST_ADDOPTS=--junitxml=/dev/stdout pytest | ai-orchestra tests --save -
```

El reporte pasa directo de la herramienta al comando, sin un archivo de en medio. Así dos agentes no se lo pisan, y se ve igual en un proyecto que no tiene `.ai-orchestra/`. Como quien corre las pruebas ya no ve lo que escriben, el comando responde con las fallas, dónde están y desde cuándo.

**Qué guarda cada corrida.** `ai-orchestra tests --save` escribe en `.ai-orchestra/pruebas/`, con un `.gitignore`, como ya hace `propose` con la bandeja. Si el proyecto no tiene cuaderno, va a la carpeta personal.

- **Un `.md` para leer**, como `2026-12-25-1020-servicios-tarifas.md`: cuándo, con qué se prueba esa carpeta, sobre qué versión del código, qué archivos cambiaron desde la corrida anterior, cuántas pasaron y, de cada falla, dónde está y qué dijo la herramienta.
- **Un `.json` con lo mismo**, que es el que lee la aplicación. Así, cambiar el `.md` a mano no altera lo que se ve.
- **La huella de los archivos** de esa carpeta, solo la última. Con ella se sabe qué cambió entre dos corridas y si el reporte ya es viejo, aunque el proyecto no use Git.
- Se conservan las últimas 100 corridas de cada carpeta. Al guardar otra, se borra la más antigua.
- Lo que dice una herramienta puede traer datos privados. Por eso al agente solo va el mensaje de la prueba que falla, y se quitan la ruta del proyecto y la de tu carpeta personal.

**Qué quiere decir cada señal**

| Señal | Cuándo sale |
|---|---|
| Se rompió | Falla, y en una corrida anterior pasaba |
| Falla | Falla y nunca ha pasado. Es normal si todavía se construye |
| Pasa | Pasó la última vez que se corrió |
| Se salta | La herramienta la omitió. No cuenta como que pasa |
| No compiló | La corrida entera: no se corrió ninguna prueba |
| No se sabe | No hay reporte |

Si el código cambió después de la última corrida, las señales se dicen en pasado: «Fallaba», «Pasaba».

**El siguiente paso de un cambio.** Gana el primer renglón que se cumpla, y la pantalla dice la razón:

| Lo que hay | Siguiente paso |
|---|---|
| La persona dijo «Así se queda» | Terminado. Cambiar el código no lo regresa; si su prueba vuelve a fallar, sale en «Se rompió» y toca arreglarlo |
| No tiene prueba | Escribir la prueba. Si es una falla, una que la repita |
| No se sabe cuál es su prueba, o ya no está | Escogerla. Las que fallan salen primero |
| No hay reporte, o el código de su carpeta cambió después | Correr las pruebas |
| La última corrida no compiló | Arreglar lo que no compila. No cuenta como que la prueba falló |
| Su prueba falla | Hacer que pase |
| Su prueba se salta | Revisar la prueba: así no comprueba nada |
| Pasó desde la primera vez, y ya había corridas sin ella | Revisar la prueba: puede no estar comprobando nada |
| Pasa, y no se sabe si antes falló | Ordenar el código, y lo dice |
| Falló y después pasó | Ordenar el código |

Que una prueba falle no quiere decir que falle por lo que debe, y eso la aplicación no lo sabe. Dice cuándo falló, enseña lo que dijo la herramienta y te deja revisarlo.

**Los cambios.** Se agregan en la pantalla, con lo que debe pasar o con la falla que hay que arreglar. Se guardan en el proyecto, en `.ai-orchestra/cambios/tdd.toml`; si no tiene `.ai-orchestra/`, en la personal, como los comentarios de las specs. Se pueden corregir y quitar; quitar uno no toca su prueba ni su código. Un número que ya se usó no se repite, porque un texto copiado antes puede seguir diciéndolo.

Para unir un cambio con su prueba, el texto termina con `ai-orchestra tests --save --change 7`: la prueba que no estaba en ninguna corrida anterior es la suya. Si no aparece ninguna, si hay varias o si es la primera corrida, no se adivina: la pantalla pide escogerla. Si ese cambio ya no está, la corrida se guarda igual y se dice.

En «Se rompió» salen también las pruebas que dejaron de pasar y no son de ningún cambio. Se trabajan igual, directo en «Que pase».

**Qué prueba cuida cada archivo.** Se juntan tres pistas, y ninguna se adivina:

- **El nombre:** la relación «Lo prueba» que el explorador ya calcula.
- **Lo que la prueba importa.** Cómo se escribe en cada lenguaje está en `config/lenguajes/`, en `importa`. Si dos archivos se llaman igual y nada dice cuál es, no se une con ninguno.
- **Las pruebas escritas dentro del archivo**, como en Rust.

Si no encuentra ninguna, dice «Ninguna prueba lo nombra», no que falte: otra puede usarlo sin decirlo. Un archivo de pruebas que no se pudo unir sale como tarjeta propia. Las pruebas cuyo reporte no dice en qué archivo están salen en su propio grupo.

**Qué se ve primero.** Lo que más falta hace: lo que no compiló, si no la primera que falla, y si todo pasa, el último reporte. Lo que tú elegiste se queda aunque llegue otra corrida.

**Listas largas.** En Código, si una carpeta tiene más de seis archivos sin prueba, salen juntos y se abren. Las corridas que no caben se cuentan a la izquierda, y el hilo sigue desde ellas.

**Casos raros**

| Caso | Qué pasa |
|---|---|
| Java no compila, y el XML que hay es el de antes | No se guarda dos veces: dice que no hay reporte nuevo y que quizá no compiló. |
| Un archivo de pruebas no se pudo cargar | Sale aparte, como «no se pudo cargar». No es una prueba que falla. |
| Nada en el proyecto dice con qué se corren unas pruebas | Dice cuáles son, y la línea exacta para cada herramienta de ese lenguaje. |
| Las pruebas se corren desde otra carpeta | La corrida es de la carpeta donde están las pruebas. |
| Hay un XML más nuevo que la última corrida guardada | Sale como última columna, «Sin guardar». Así se ve aunque al agente se le olvide guardarlo. |
| El XML es de antes del último cambio en el código | Se guarda, y se dice que ya es viejo. |
| Se corrió solo una parte | Las demás quedan en blanco en esa columna, con lo último que se supo de ellas. |
| Falló y pasó sin que cambiara ningún archivo | Lo dice: puede ser una prueba que falla a veces. |
| Dos pruebas con el mismo nombre | Se distinguen por su archivo. |
| Una prueba cambió de nombre | Es otra. Si era de un cambio, se pide escogerla de nuevo. |
| Varias herramientas en el proyecto | Cada columna dice de qué carpeta es. Las corridas se comparan solo con las de su carpeta. |
| La salida de `cargo test` llega cortada, o con `-q` | Sin los nombres no se sabe cuál es cuál: se guarda la cuenta, y se dice. |
| Dos agentes guardan a la vez | Cada corrida es su propio archivo; ninguna pisa a otra. |
| Reportes en carpetas que Git ignora | Se buscan igual, solo donde dice la configuración. |
| No hay pruebas, o se llaman de otra forma | Lo dice, y el texto pide al agente proponer cómo empezar. Los nombres se agregan en `ajustes.toml`. |
| Un reporte enorme o mal hecho | Hay un límite de tamaño, y dice qué no pudo leer. Lo de adentro se muestra como texto, nunca se ejecuta. |

**Las piezas.** `tdd` y `sdd` vienen con la aplicación y sirven en cualquier proyecto, también sin Spec Kit. `tdd` viene escogida en el texto de estas vistas, y se puede quitar. La sección Specs no cambia: ahí `sdd` sale en la lista de piezas, como cualquier otra.

```text
tdd
Trabaja con pruebas primero, un cambio a la vez:
1. Escribe una prueba que diga qué debe pasar. Córrela y comprueba que falla por eso, no por un error al escribirla.
2. Haz lo mínimo para que pase, sin cambiar la prueba.
3. Ordena el código sin cambiar lo que hace. Las pruebas siguen pasando.

Para depurar, la primera prueba repite la falla. No corrijas nada antes de verla fallar.
Cada vez que corras las pruebas, guarda el reporte. `ai-orchestra tests` dice cómo.

sdd
La spec manda. Antes de cambiar código, lee qué dice sobre esto.
- Para construir, haz solo lo que la spec pide. Si falta algo, pregúntame y anótalo ahí primero.
- Para depurar, compara lo que pasa con lo que dice la spec. Si el código no la cumple, corrige el código. Si la spec está mal o no lo dice, corrígela conmigo antes.
```

**En la terminal**, lo mismo que en la pantalla:

```bash
ai-orchestra tests                          # cómo salieron, desde cuándo falla cada una y cómo guardar otra corrida
ai-orchestra tests cobra_por_noche --fix    # el texto para corregirla. Basta parte del nombre, o su archivo
ai-orchestra tests --fix                    # lo que no compiló, o la única que falla
ai-orchestra tests --save [ruta]            # guarda la corrida que se acaba de hacer; con -, la lee de la entrada
ai-orchestra tests --save - --change 7      # lo mismo, y dice cuál es la prueba de ese cambio
ai-orchestra tdd                            # los cambios, qué sigue en cada uno y lo que se rompió. Con un número, solo ese
ai-orchestra tdd 7 --next --piece limites   # el texto del siguiente paso
```

Todas aceptan `--json`. Las que dan un texto aceptan también `--plain` y `--piece`; en `tests` y `tdd`, las piezas que digas van en lugar de la pieza `tdd`. Los cambios se agregan, se corrigen y se terminan solo en la pantalla: eso lo decide la persona. `--save` escribe sin preguntar, igual que `propose`, y solo en su carpeta.

**Dónde va cada cosa**

| Parte | Nuevo | Se reutiliza |
|---|---|---|
| `core/` | `runs.rs`: qué es una corrida. `runs/junit.rs` y `runs/cargo.rs`: los dos lectores. `runs/place.rs`: en qué archivo está cada prueba. `runs/save.rs`: guardar. `runs/history.rs`: comparar. `runs/care.rs`: qué prueba cuida cada archivo. `runs/prepare.rs`: los textos. `runs/written.rs`: el `.md`. `runs/tdd.rs`: los cambios, el paso y su texto | La relación «Lo prueba», las órdenes de prueba que ya detecta, la vigilancia y el armado del prompt |
| `config/tecnologias.toml` | Cómo pedirle su reporte a cada herramienta y dónde lo deja | Las órdenes que ya están |
| `config/lenguajes/` | `importa`: cómo dice cada lenguaje lo que usa | Sus colores y marcas |
| `pieces/` | `tdd.md` y `sdd.md` | |
| `requests/` y `cli/` | Las corridas, los cambios y el ajuste. `tests` y `tdd` | Armar la vista previa y crear un prompt |
| `ui/` | `ui/src/tests/`: `tests.ts` y `tdd.ts`, lo que se dice; `Runs.tsx`, `CodeMap.tsx`, `Tdd.tsx` y `Panel.tsx`, lo que se ve | El texto exacto y el Cuaderno, los colores de los cuadros, y Ajustes |

Para leer el XML se usa `quick-xml`, que Tauri ya trae en la ventana, y para escribir la hora de tu reloj, `chrono`.

**Partes.** Cada una se prueba, se guarda y se enseña antes de seguir.

1. **Reportes y piezas** (hecha): `ai-orchestra tests`, guardar corridas, el `.md`, y las piezas `tdd` y `sdd`. Con las pruebas de este mismo repositorio, cada una quedó en su archivo.
2. **Corridas y Código** (hecha): las dos vistas, el panel, el texto para corregir y Ajustes. Con este repositorio y 100 corridas guardadas, la sección abre en 0.6 segundos.
3. **TDD** (hecha): los cambios, sus pasos, `--change` y `ai-orchestra tdd`.

**Falta en Windows:** ahí no existe `/dev/stdout`, y las órdenes de pytest, Vitest y Node se escriben distinto. Mientras, sirve `ai-orchestra tests --save reporte.xml`. **En teléfono** no se agrega nada en esta versión.

### Trabajo: HU, épicas, tareas y fallas

**Hecho.** Qué falta, qué va y qué está terminado en un proyecto. La spec está en [specs/002-trabajo/](../specs/002-trabajo/spec.md) y dice cómo es cada archivo. El mockup aprobado es la versión 2 de `kanban`, en `.ai-orchestra/mockups/`.

- **Tres vistas de las mismas tarjetas:** Columnas, Mesa y Lista. «Agrupar por» escoge estado o épica en cualquiera, y cada vista recuerda lo suyo.
- **Los archivos** están en `.ai-orchestra/trabajo/`: uno por tarjeta, uno por épica y `tablero.toml` con los estados y lo opcional. Viajan con la carpeta. Si el proyecto no la tiene, se guardan en la personal y la pantalla lo dice.
- **Dos papeles siempre tienen un estado:** hasta dónde llega un agente y qué es lo terminado. Lo demás se renombra, se ordena, se agrega y se quita.
- **Un agente** usa `ai-orchestra work`. Lo que propone espera a que la persona acepte, y no puede dejar una tarjeta en el estado de lo terminado: eso lo cuida el núcleo, no el comando. Si la deja a medias, `--note` dice en qué quedó: se ve en la tarjeta y va en el prompt de quien siga.
- **Escribir se guarda solo,** campo por campo. Si alguien cambió ese mismo dato por fuera, no se pisa: la pantalla enseña los dos caminos.
- **Enlaza, no copia.** Un enlace a algo que ya no está lo dice. En Specs, cada una dice cuántas de sus HU están hechas; en la tarjeta, cuántas tareas de su spec. Ninguna termina a la otra.
- **El teclado hace lo mismo que el ratón:** flechas para ir, Mayús con flechas para mover, Enter para abrir, N para agregar y / para buscar. En la Lista, un número la pasa a ese estado.
- **Medido en esta computadora:** con 500 tarjetas, la sección abre en 0.24 s y mover una se ve en 0.05 s.

**En el teléfono** todavía no sale.

### Scripts y terminal

**Hecho.** Correr desde la ventana los scripts que el proyecto ya tiene. La spec está en [specs/001-scripts-y-terminal/](../specs/001-scripts-y-terminal/spec.md), con lo que se investigó y lo que se descartó.

- **La lista** sale de los `.sh`, de `package.json`, `composer.json` y `Makefile`. Qué se busca está en `config/tecnologias.toml`. La aplicación no dice qué hace un script: enseña su comentario inicial y lo que escribió la persona, cada cosa con su nombre.
- **Lo que escribe la persona** de cada uno está en `.ai-orchestra/scripts/` y viaja con el proyecto. Lo que ya leyó y si los agentes pueden correrlos se quedan en su carpeta personal: nadie más puede aprobar por ella.
- **Correr:** la primera vez, y si cambió, se enseñan la orden, la carpeta y el contenido. Después se confirma cada vez. La pantalla manda el nombre del script y la huella de lo que se vio, nunca una orden.
- **Solo la ventana corre algo.** Lo hace `terminal/`, que ni el navegador ni el comando llevan dentro. En el navegador y en el teléfono se ven los scripts, y dice que ahí no se corren.
- **La terminal:** la persona abre las que quiera en cada proyecto, cada una en su pestaña, junto a las de los scripts. Cada pestaña dice qué corre o en qué carpeta está; cerrar una con algo corriendo pregunta una vez. Al cerrar la ventana o el proyecto se pregunta una vez y se termina todo lo que se abrió ahí. Lo que escriben se queda en la memoria.
- **Los secretos con forma conocida** se tapan en lo que se copia, se guarda o se le da a un agente. En la terminal se ven, como en cualquier otra.
- **En Pruebas:** un script marcado «Es de pruebas» sale como botón y, al terminar, su corrida aparece ahí.
- **Un agente** puede pedir uno con `ai-orchestra run`, si la persona prendió el permiso en ese proyecto. Le llega a la ventana por una conexión local que solo abre esa cuenta. Corre si ella ya lo leyó, no cambió y no es delicado. El permiso limita a la aplicación, no al agente: uno que ya usa la terminal de la persona puede correr lo que quiera ahí.
- **«Abrir en kitty»**, o en la terminal que la persona escoja en Ajustes, abre la carpeta de esa pestaña en su propia ventana. Las que conoce están en `config/terminales.toml`. Desde ahí ya no es de la aplicación: no la cierra ni la mira.
- **Medido en esta computadora:** 200 scripts entre 4,400 archivos salen en 0.1 s; detener uno que escribe sin parar, 0.06 s; 20 cierres con algo corriendo no dejaron nada. Sin abrir la terminal, la ventana usa unos 5 MB más que la `0.10.1`, con todo lo que se agregó desde entonces.

**Falta:** Windows, donde solo se ven. Lo que se suelta de la terminal, como un servicio, no se puede seguir ni detener.

### Una red

**Hecho.** Los equipos de una persona como un proyecto: qué hace cada uno, cómo se conectan, cómo están y correr algo en ellos. La spec está en [specs/003-red/](../specs/003-red/spec.md). El mockup aprobado es la versión 3 de `red`, en `.ai-orchestra/mockups/`.

- **Una red es una carpeta** con `.ai-orchestra/red.toml`. La crea la ventana en `~/redes/`, desde el inicio o con «Abrir otro». Qué equipos y servicios se conocen está en `config/red.toml`.
- **Lo anotado** son los equipos y una lista de cambios con fecha. De ahí sale qué hacía cada uno en cualquier día. Escribir en ese archivo respeta lo que ya decía, también los comentarios.
- **Lo leído** de cada equipo, con su hora, se queda en la carpeta personal, junto con los permisos y lo último que corrió. En la pantalla nunca se mezcla con lo anotado; lo que no se sabe, se dice.
- **Plano y Carriles** son dos formas de ver lo mismo. `ui/src/network/both.test.ts` compara sus datos.
- **Permisos por equipo:** solo ver, comprobar o actuar, y dentro de actuar, qué. Empiezan en solo ver. Se guardan en esa computadora: ni un archivo del proyecto ni un agente los pueden cambiar. Al quitarlos se cierran las terminales de ese equipo.
- **Se conecta con el `ssh` instalado** y la sesión que ya existe. Si pide contraseña, se detiene. Una huella nueva se acepta en la terminal; una que cambió detiene todo y enseña las dos.
- **Las órdenes las arma el núcleo,** en `core/src/network/orders.rs`, y se ven completas antes de aceptar. La pantalla manda qué script y en qué equipos, con la huella de lo que se vio, no la orden. Las corre `desktop/src/network.rs`; las terminales, `terminal/src/remote.rs`.
- **Reiniciar un servicio** comprueba después si volvió. Si la conexión se corta a la mitad, dice que no se sabe y no lo repite.
- **Buscar en la red** pregunta a cada dirección si hay alguien, sin entrar. Encuentra lo que no está anotado y reconoce por su MAC al equipo que cambió de dirección.
- **Un agente** la lee con `ai-orchestra network` y propone cambios a `red.toml`. También pide correr un script o reiniciar algo: queda a la espera, y la persona lo ve entero y lo acepta cada vez.
- **En el navegador y en el teléfono** solo se ve.

**Falta:** el rango, el internet y los puertos abiertos se escriben en `red.toml`, no en la pantalla. En Windows solo se ve. En Mac no se detectan el nombre, el rango ni el router. No se ha probado con equipos de verdad: las pruebas usaron una red aislada en una sola computadora.

### Al día con Git

**Aprobado, y se construye por partes.** Están hechas las dos primeras: el núcleo y la terminal, y el renglón con su cajón. Falta decidir los choques en la pantalla y «Todo el proyecto». El mockup es «Renglón», la A, en la etiqueta `mockup-git-aprobado`.

`.ai-orchestra/` se mantiene igual en tus computadoras y en todas las ramas, sin hacer `pull` y sin traer lo demás. Se maneja en un renglón fijo en la orilla de abajo; al tocarlo sube un cajón. Está apagado hasta que una persona lo prende, en cada proyecto y en cada computadora.

**Dónde vive la carpeta**

| | Cómo es | Costo |
|---|---|---|
| **A. Una rama aparte** (aprobado) | La rama `ai-orchestra` tiene solo lo de la carpeta, sin historia en común con tu código. En el proyecto, `.ai-orchestra/` es un `git worktree` de esa rama, y las demás la ignoran. | Hay que sacarla una vez de las ramas que ya la llevan. Quien clona no la ve, y los enlaces a ella no abren en GitHub. |
| **B. Seguir en cada rama** | La aplicación copiaría lo nuevo de una rama a otra. | No es una sola carpeta: cada rama tendría cambios sin commit que tú no hiciste. |
| **C. Otro repositorio** | Igual que A, pero separado. | Otro permiso y otra dirección por proyecto. |

Se usa un worktree y no una carpeta ignorada cualquiera porque `git clean -fdx` borra la ignorada y respeta el worktree.

**Al prenderla la primera vez**

1. Enseña qué se sube, qué no y qué ramas llevan la carpeta. No hace nada hasta que tocas «Prender».
2. Crea la rama con lo que hay y vuelve la carpeta un worktree en su lugar. Ningún archivo se mueve ni se reescribe: solo se agrega la marca de Git, `.git`. Si algo falla, se quita.
3. Si la rama ya existe en GitHub, junta las dos: lo que solo está en un lado se queda. Si tu archivo es igual a una versión anterior de allá, solo está viejo y se actualiza; lo demás que sea distinto sale como choque.
4. Ofrece sacar la carpeta de las ramas de esta computadora que todavía la llevan. Si la persona acepta, hace un commit en cada una, sin entrar a ella, sin tocar archivos y sin subirlo. Se puede dejar para después con `sync clean`.
5. Cuando ninguna la lleva, la ignora desde `.git/info/exclude`, que no se sube. Antes no: así es Git el que se niega a pasar a una rama con otra copia, en lugar de ponerla encima. Mientras tanto la carpeta sale como nueva en `git status`.

Mientras la rama en la que estás lleve su propia copia, queda en pausa: no se trae ni se sube nada, y se dice.

**Traer, subir y los choques**

- **Traer** baja solo esa rama y la compara con `git merge-tree`, que no toca ningún archivo. Si no hay choque, se aplica. Si lo hay, no cambia nada y se pregunta.
- **Lo guardado se anota al momento** en un commit local, que se rehace hasta que se sube. Así no queda un commit por cada letra.
- **Subir** nunca fuerza. Si alguien subió antes, primero trae.
- **Un choque** se decide parte por parte, línea contra línea. El resultado queda con las dos versiones como origen: la que no quedó sigue en el historial. Si uno borró el archivo y el otro lo cambió, se escoge entre borrarlo o dejarlo.
- **Automático** solo mientras AI Orchestra está abierta. Traer, al abrir el proyecto y cada 5 minutos; subir, un minuto después de lo último guardado.
- **Todo el proyecto:** además adelanta tu rama, solo si puede hacerlo sin mezclar (`--ff-only`). Git se niega si estorba algo a medias. La aplicación también se niega si lo que llega trae su propia `.ai-orchestra/`.

**Lo que el mockup no resolvía**

| Qué | Cómo queda |
|---|---|
| La aplicación se salta lo que Git ignora, así que la carpeta desaparecería del lienzo | `.ai-orchestra/` se lee y se vigila siempre, menos sus carpetas con `.gitignore`. |
| Las órdenes del mockup no tocan `.gitignore` | Se sugiere agregar `/.ai-orchestra`, sin diagonal al final, que no vale para un acceso directo. Sin ella, en un clon ajeno la carpeta sale como nueva y `git add .` la agrega mal. |
| Un archivo que puede tener secretos | No se sube, y el cajón dice cuál. Se reconoce por su nombre, con la lista de `ajustes.toml`. |
| Una contraseña o llave escrita dentro de un archivo | Se buscan formas conocidas, las de `config/secretos.toml`. Ese archivo no se sube y se dice en qué línea; la persona puede contestar que no es un secreto. Antes de subir se revisa otra vez todo lo que saldría, también los commits hechos a mano. No las encuentra todas. |
| Los ganchos de Git del proyecto | No corren en esta rama: son código del proyecto y están hechos para él. |
| Git pide una contraseña | Nunca se queda esperando ni abre una ventana. Dice «Sin permiso» y qué revisar. |
| Quien clona sin AI Orchestra | La trae con `git worktree add .ai-orchestra ai-orchestra`. Lo dice el commit que la saca, y se sugiere ponerlo en `AGENTS.md`. |

**Casos raros**

| Caso | Qué pasa |
|---|---|
| Pasas a una rama que todavía lleva la carpeta | Si la rama es de esta computadora, Git se niega. Si la fuerzas, o la rama llega de GitHub cuando ya se ignora la carpeta, Git pone su copia encima. Esa copia no se sube y, al salir de esa rama, vuelve la tuya. Se puede perder lo que se guardó después de la última vez que AI Orchestra miró. |
| Otra persona trae el commit que saca la carpeta | Desaparece de su computadora. Con AI Orchestra se la vuelve a poner al prender; sin ella, con la orden de arriba. |
| Otro `git worktree` del mismo proyecto, como los que usan algunos agentes | Git no deja abrir la misma rama dos veces: recibe un acceso directo a la carpeta. Piezas, prompts y propuestas son los mismos; sus mockups y sus corridas se guardan aparte, en tu carpeta personal, porque hablan de sus propios archivos. En Windows todavía no se pone. Si esa copia se abre en la ventana, no se ve la carpeta. |
| El proyecto abierto está dentro de un repositorio más grande | Por ahora no se puede prender, y dice por qué. |
| La ventana y el navegador a la vez | Uno espera al otro, con un candado en `.git/`. |
| Alguien borra la rama en GitHub | Se detiene y pregunta. No la vuelve a crear sola. |
| Git anterior a 2.38 | Dice qué versión hace falta. |
| Teléfono y otros dispositivos | No está: el mockup no los cubre. En el navegador de esta computadora, igual que en la ventana. |

**Cómo funciona**

- **Qué viaja:** toda la carpeta, también lo que su `.gitignore` aparta del código. Se quedan dos cosas que la aplicación escribe para sí misma: `pruebas/huella-*.json`, que se reescribe en cada corrida y chocaría siempre, y las copias de mockups a medio hacer. Si lo que llega estorba con un archivo de aquí, Git se niega en lugar de ponerlo encima.
- **Con el Git instalado,** como `update` usa `curl`: así vale tu sesión y no se guarda ninguna llave. Todo está en `core/src/sync.rs`. Solo ahí se ejecuta Git, y apagada no se ejecuta.
- **Peticiones** en `requests/src/sync.rs`. Apagada, ninguna ejecuta Git, y a otro dispositivo no se le contestan: Git usa la sesión de la computadora donde está el proyecto. La pantalla, en `ui/src/sync/`.
- **Lo automático** lo lleva la pantalla: revisa al abrir el proyecto, cada 5 minutos y cuando vuelve la red; sube un minuto después de lo último guardado. No trae mientras haya algo sin guardar en el proyecto, y no sube si hay un choque, si está en pausa o si no hay permiso. Que se pueda traer sin preguntar lo decide el núcleo según lo que escogió la persona, no la pantalla.
- **Lo que llegó** queda señalado hasta tocar «Ya lo vi». Se guarda en `.git/ai-orchestra/`, que no se sube.
- **Con Traer en «Nunca»,** si en línea hay algo que no tienes, Subir se detiene y lo dice. Con las dos en «Nunca» no se conecta ni al prender.
- **Las specs no van en esta rama,** sino con el código. Al decir cómo va, también se mira, sin tocar nada, qué hay de `specs/` y `.specify/` sin commit, en commits que ninguna rama en línea tiene, o ignorado por Git. Mientras falte algo, el renglón dice «Specs sin respaldo», nunca «Al día», y el cajón, la sección Specs y `ai-orchestra sync` dicen cuáles y qué falta. Vale para el Spec Kit de la raíz, no para el de una carpeta de adentro. Apagada, no se sabe y no se dice.
- **Dónde se guarda:** si está prendida y los tres ajustes, en `state.toml`, en tu carpeta personal.
- **Para agentes:** `ai-orchestra sync` dice en qué va. `sync on`, `off`, `pull`, `push` y `clean` preguntan antes a una persona; sin ella no se conectan ni escriben. Los choques se deciden en la ventana o en el navegador.

**En este repositorio.** El programa se compila con la guía del cuaderno, así que ahora está en `config/CUADERNO.md`, junto a la de inglés: la carpeta puede salir de `main`. Si sale, dejan de abrir en GitHub los enlaces de `AGENTS.md`, `REGLAS.md` y `BITACORA.md` a esa carpeta.

**Reglas que cambian al construirlo.** Cada una se edita en `REGLAS.md` con la parte que la necesita.

| Hoy | Quedaría |
|---|---|
| Solo se conecta para actualizarse y cuando una persona lo pide. No manda nada a internet | También para mantener al día `.ai-orchestra/`, si una persona lo prendió en ese proyecto. Sube solo esa carpeta, al repositorio que ya tiene el proyecto |
| Nada se escribe en un proyecto sin aprobación | Prender «Traer: automático» es la aprobación, y vale solo para `.ai-orchestra/` |
| De un proyecto se corrigen sus `.md`, y nada más | «Todo el proyecto» puede adelantar la rama, sin mezclar |
| Al aceptar una propuesta, la versión anterior se borra por completo | Se borra de la carpeta. Con Git prendido, sigue en su historial |

**Partes.** Cada una se prueba, se guarda y se enseña antes de seguir.

1. **El núcleo y la terminal** (hecha)**:** prender, apagar, traer y subir con `ai-orchestra sync`, con pruebas contra repositorios de verdad en carpetas temporales. Si hay un choque, se detiene y lo dice. Incluye mover la guía.
2. **El renglón y el cajón** (hecha)**:** todo lo del mockup menos los choques, en la ventana y en el navegador. Traer y subir en automático.
3. **Los choques,** parte por parte, y «Todo el proyecto».

**Comprobado con Git 2.56 en repositorios de prueba:** traer no toca la rama ni lo que está a medias; `merge-tree` encuentra el choque sin cambiar archivos; lo decidido se sube sin forzar; `--ff-only` se niega si estorba algo a medias, pero sí deja entrar una `.ai-orchestra/` ajena, y por eso se revisa antes; y sin sesión, Git termina en lugar de esperar. **Sin comprobar:** GitHub de verdad, SSH, Windows y Mac, y la versión mínima de Git.

### Comando para agentes

| Orden | Qué hace |
|---|---|
| `ai-orchestra pieces [nombre]` | Lista piezas y opciones, también las personales. |
| `ai-orchestra validate archivo.md` | Dice si está bien y, si no, qué corregir. |
| `ai-orchestra build archivo.md` | Muestra el texto final, igual al que copia la pantalla. Con `--plain`, sin etiquetas. |
| `ai-orchestra propose archivo.md --reason "…"` | Valida y lo deja en la bandeja, sin tocar el original. También recibe `--author` y `--target`. |
| `ai-orchestra proposals` | Lo que hay en la bandeja, quién lo propuso y por qué. |
| `ai-orchestra mockup ruta --title "…"` | Entrega un mockup para verlo en la sección Mockups. Ver arriba. |
| `ai-orchestra mockups` | Los mockups que hay, dónde están y cuáles faltan por revisar. |
| `ai-orchestra specs [spec]` | Las specs de Spec Kit, su avance y qué sigue; con una, sus documentos, dudas, tareas y guías. Con `--next` o `--step`, el texto que prepara ese paso; recibe `--piece`, `--ask` y `--agent`. Con `--fix documento`, el que lo corrige con los comentarios. |
| `ai-orchestra tests` | Cómo salieron las pruebas la última vez, desde cuándo falla cada una y la línea exacta para guardar otra corrida. Con `--save`, la guarda. Con `nombre --fix`, el texto para corregir esa prueba. Ver arriba. |
| `ai-orchestra tdd [número]` | Los cambios con pruebas primero, en qué paso va cada uno y las pruebas que se rompieron. Con `--next`, el texto de lo que sigue; recibe `--piece`. |
| `ai-orchestra work [número]` | Las tarjetas y su estado; con un número, lo que dice una. Con `--next`, el texto para trabajar en ella. Con `--to` y `--author`, un agente la mueve, hasta donde llega; `--note` agrega en qué quedó. Con `--title`, propone una; recibe `--reason`, `--about`, `--criterion`, `--epic` y `--kind`. |
| `ai-orchestra scripts` | Los scripts del proyecto, lo que la persona dice de cada uno y cuáles puede correr un agente. |
| `ai-orchestra run script` | Le pide a la ventana que corra uno, y da lo que escribió. Solo con permiso de la persona. Ver arriba. |
| `ai-orchestra run script --on equipo` | En una red, lo deja a la espera de que la persona lo acepte. Recibe `--author` y `--reason`. |
| `ai-orchestra network` | Los equipos de una red, qué hace cada uno, qué cambió y lo que se leyó de ellos. No se conecta. Con `--restart servicio --on equipo`, pide reiniciarlo. |
| `ai-orchestra map [carpeta]` | Lo que se ve en el explorador, en texto. |
| `ai-orchestra structure archivo` | Lo que declara un archivo de código, con su línea y quién puede usarlo. |
| `ai-orchestra web [carpeta]` | Lo mismo que la ventana, en el navegador de esta computadora. Ver abajo. |
| `ai-orchestra init` | Prepara el proyecto, si una persona acepta. Con `--lang en`, sus documentos van en inglés. Ver abajo. |
| `ai-orchestra migrate` | Pasa las carpetas con el nombre anterior al nuevo, si una persona acepta. |
| `ai-orchestra sync` | Cómo va `.ai-orchestra/` con Git, sin conectarse. `on`, `off`, `pull`, `push` y `clean` hacen el cambio, si una persona acepta. Ver arriba. |
| `ai-orchestra update` | Busca en GitHub una versión nueva, dice qué cambia y la instala, si una persona acepta. |

Las órdenes, sus mensajes y los datos de `--json` van en inglés. A quien use un nombre anterior, como `proponer`, le dice el nuevo. Todas aceptan `--json`. Ninguna escribe sin que una persona lo acepte. La aplicación no puede impedir que un agente escriba directo en tus prompts con sus propias herramientas; la guía le indica usar `proponer`.

### Revisar que todo esté en su lugar

`ai-orchestra check` junta lo que un proyecto tiene fuera de lugar. Solo mira. La lógica está en `core/src/check.rs`.

| Qué revisa | Cómo lo dice |
|---|---|
| Enlaces rotos e importaciones en círculo en las guías | Por corregir |
| Piezas, prompts o diagrama que no se pueden leer | Por corregir |
| Guías que nadie lee o a las que nadie lleva, carpetas grandes sin guía, índice viejo | Aviso |
| Falta el índice o la guía del cuaderno, o la guía es de una versión anterior | Aviso |
| Borradores en la raíz; mockups fuera de `.ai-orchestra/mockups/` o que ya no están | Aviso |
| Un prompt sin archivar que no se puede armar; un diagrama con fuentes que cambiaron | Aviso |
| Filas de la bitácora que dicen qué se pidió, pero no qué se hizo | Aviso |

- Termina con 1 solo si hay algo por corregir, así que puede ir antes de un commit. `--json` da lo mismo como datos.
- Otro proyecto que esté dentro se revisa desde su carpeta, y se dice cuáles son. Lo que escribió alguien más, como `node_modules` o `addons`, no cuenta.
- No ejecuta Git, así que no sabe si a un commit le falta su fila. En este repositorio lo avisa `push-release.sh`.

### En el navegador
`ai-orchestra web [carpeta]` da un enlace y responde hasta que se cierra con Ctrl+C. Sin carpeta, usa el proyecto en el que estás. Con `--port` se cambia el puerto, que es el 4180.

- **Solo esta computadora.** Escucha en `127.0.0.1`: otro dispositivo no puede ni conectarse, salvo con `--devices`.
- **Con llave.** Cualquier página abierta en el navegador puede intentar hablarle a `localhost`, así que sin la llave no responde nada. Es distinta cada vez y va en el enlace después de `#`, la parte que los navegadores no mandan. No se usa una cookie porque le llegaría a los demás servidores de la computadora.
- **Solo la carpeta indicada.** No se abre nada fuera de ella, tampoco por un acceso directo.
- **Cada pestaña dice en qué proyecto está** en cada petición. Así, dos pestañas con proyectos distintos nunca escriben en el equivocado.
- **Los cambios por fuera** llegan solos mientras la pestaña está a la vista.
- **Lo que cambia frente a la ventana:** no hay diálogo del sistema para escoger carpeta, así que la ruta se escribe; el resultado se descarga; y al salir con algo sin guardar pregunta el navegador, con sus palabras.
- **Sin contenedor**, que estaba en el plan: obligaba a instalar otro programa y a repetirle qué carpetas puede ver, y aquí eso ya lo limita el servidor.

La ventana, el navegador y la terminal pueden estar abiertos a la vez: las preferencias se leen de nuevo en cada petición.

**Otros dispositivos**, con `ai-orchestra web --devices`:

- **Entran por Tailscale**, instalado en los dos lados con la misma cuenta. La aplicación sigue escuchando solo en esta computadora: ejecuta `tailscale serve`, que recibe al dispositivo por una conexión cifrada y le pasa lo que pide. Termina con el mismo Ctrl+C.
- **Cada dispositivo se acepta una vez.** Enseña un número; la terminal pregunta con ese número, su nombre y su cuenta. Solo se responde ahí, y sin respuesta no entra.
- **Cada uno tiene su llave**, que solo vale con su cuenta de Tailscale. La computadora guarda su huella en `state.toml`, no la llave. `ai-orchestra devices` los enseña y `devices remove` les quita el permiso, también si están dentro.
- **Lo demás se rechaza:** lo que llega de internet, si alguien activó Funnel, no trae cuenta; y una página que se disfrace no puede tener un nombre que termine en `.ts.net`. Los dispositivos con etiqueta de Tailscale tampoco traen cuenta y no entran.
- **Lo que se ve por fuera:** para dar el candado de `https`, Tailscale anota el nombre de la computadora y el de la red en un registro público de certificados. No anota nada de los proyectos.

**En un teléfono** cambia el acomodo, no lo que hace. Usa las mismas piezas de la pantalla, y lo suyo está en `ui/src/phone/`:

- **Cuándo:** con menos de 640 px de ancho, o acostado y con el dedo. No cambia de acomodo mientras hay algo sin guardar.
- **Tres pestañas abajo:** Proyecto, Cuaderno y Propuestas. Lo demás se abre como una pantalla encima, también los scripts, que ahí solo se ven; y el botón «atrás» del teléfono regresa una. Al recargar sigue en la misma.
- **Las piezas se ajustan en un panel** que sube desde abajo y se arrastra a tres alturas. El prompt se ve atrás y cambia al momento.
- **Los cambios van en una columna:** lo que se quita y lo que se agrega, en su lugar, con lo que sigue igual guardado aparte.
- **Solo en la computadora:** el lienzo, la arquitectura, correr scripts, preparar el índice, corregir una propuesta antes de aceptarla, marcar un prompt como usado y, de un mockup, señalar un punto o ver sus versiones anteriores.

### Idiomas

Lo que la aplicación **dice** y lo que **escribe** en un proyecto van aparte. La lógica está en `core/src/language.rs`.

- **Lo que dice:** cada programa escoge su idioma al iniciar. La ventana usa español; el comando, inglés. Cada mensaje del núcleo tiene en el código sus dos textos, uno junto al otro.
- **Lo que escribe:** depende de `idioma` en el `ajustes.toml` del proyecto, `es` o `en`; si no está, español. Vale para `AGENTS.md`, el índice, `CUADERNO.md`, una bitácora nueva y los encargos para copiar.
- **Cómo se escoge:** `ai-orchestra init --lang en`, que muestra el ajuste con los demás archivos antes de escribirlo, o a mano.
- **Al leer** entiende los dos: un índice o una bitácora en el otro idioma siguen funcionando.
- **No cambia con el idioma:** nombres de carpetas y archivos, opciones de piezas y ajustes, ni las etiquetas de lo que se copia. Son parte del formato.
- **Decidido:** las piezas iniciales se quedan solo en español.
- **A futuro:** escoger desde la ventana el idioma del proyecto y el de la propia ventana.

### Actualizar

La lógica está en `core/src/update.rs`, y la usan la terminal, con `ai-orchestra update`, y la ventana, con «Actualizar AI Orchestra» en la pantalla de inicio, en el menú del proyecto y en Ajustes. Se conecta a internet solo cuando una persona lo pide. Lo otro que se conecta es [mantener la carpeta al día](#al-día-con-git), donde una persona lo prendió.

- **Cuál es la última:** la dirección a la que lleva `releases/latest` termina en la versión. Se compara número por número y nunca se baja.
- **Qué cambia:** sale del historial de `VERSIONADO.md` de la versión nueva, solo lo posterior a la instalada. Si no se puede leer, se da la página.
- **Qué descarga:** el instalador publicado para ese procesador y `SHA256SUMS.txt`. Si no coinciden, no instala. Eso detecta una descarga dañada; no protege si alguien entrara a la cuenta de GitHub, porque los dos salen de ahí.
- **Cómo instala:** con el `install.sh` que viene dentro, el mismo de siempre. Al final comprueba que quedó la versión nueva.
- **Qué copia cambia:** solo la que puso el instalador en `~/.local/bin`. Una compilada desde el repositorio se actualiza con `git pull`.
- **En la ventana:** la nueva queda instalada mientras la anterior sigue abierta. Para usarla se cierra y se abre otra vez, y antes pregunta si hay algo sin guardar. Si se deja para después, el botón lo recuerda.
- **En el navegador no está:** una página no debe poder instalar programas en la computadora.
- **Con qué se conecta:** con el `curl` del sistema, que ya conoce sus certificados y su proxy. Así el programa no lleva bibliotecas de red.

### Preparar un proyecto

`ai-orchestra init` y la pantalla «Preparar el proyecto» hacen lo mismo; la lógica está en `core/src/prepare.rs` y `core/src/detect.rs`. Se muestra lo que se encontró, con el archivo del que sale, y cada archivo completo. Nada se escribe hasta que una persona acepta.

| Archivo | Si no existe | Si ya existe |
|---|---|---|
| `.ai-orchestra/INDICE.md` | Se crea con las carpetas que importan | Se agregan solo las que falten |
| `AGENTS.md` | Se crea corto: enlaces al índice y al cuaderno, órdenes y documentos | Se agregan solo los enlaces que falten, antes de cualquier otro |
| `.ai-orchestra/cuaderno/CUADERNO.md` | Se crea | No se toca |
| `CLAUDE.md` | No se crea | Si no importa `AGENTS.md`, se agrega `@AGENTS.md`: con un `CLAUDE.md`, Claude Code no lee el otro |

- **Qué carpetas:** las que tienen guía propia, las que son un módulo (`package.json`, `Cargo.toml`…), las marcadas como importantes y las que tienen archivos de trabajo. Como mucho diez.
- **No inventa:** una tarea detectada dice «Cambiar algo de…» con el nombre de la carpeta, y una orden para probar solo se anota si sirve para lo que hay ahí. Los límites los pone una persona.
- **Lo que pide criterio** va en un encargo para copiar. `.ai-orchestra/contexto/` no se crea solo: lo propone el agente, con `propose`, si hay algo que otro no descubriría.
- **Al aceptar** se vuelve a calcular todo. Si algo cambió desde que se mostró, no se escribe nada.

El índice es Markdown y se puede escribir a mano. Lo que la aplicación no entiende se queda como está:

```markdown
## Escribir diálogos
- Entra a: dialogos/
- Lee antes: docs/tono.md
- Prueba: Abrir escenas/faro.tscn y hablar con la farera
- Límite: No cambies los nombres de las columnas del CSV.
```

Avisa en «Problemas» si una ruta del índice ya no existe o si una carpeta importante no está. Importante es la que tiene guía, es un módulo, está marcada o pasa de `codigo_sin_guia` archivos.

### Arquitectura
La escribe un agente en `.ai-orchestra/arquitectura.toml` y entra por la bandeja, como todo:

```toml
formato = 1

[[capas]]                  # opcional: el orden, de arriba abajo, y qué hay que saber de cada una
nombre = "Servicios"
descripcion = "Reservas manda."

[[partes]]
id = "reservas"
nombre = "Reservas"
capa = "Servicios"
tecnologia = "Java, Spring Boot"
fuente = "servicios/reservas/build.gradle.kts"

[[conexiones]]
de = "web"
a = "reservas"
texto = "pide y reserva"

[[tecnologias]]
nombre = "Spring Boot"
version = "4"
fuente = "servicios/reservas/build.gradle.kts"

[hecho]                    # lo anota la aplicación al proponerlo
autor = "Claude Code"
fecha = 2026-12-22T18:00:00Z
[hecho.huellas]
"servicios/reservas/build.gradle.kts" = "09e794adfb2b"
```

- `tipo` de una parte: `propio`, que es lo normal, `datos`, `externo` o `usuario`. `icono` es opcional, de lucide.dev.
- Para que el agente no invente: una parte propia necesita `fuente`, la fuente tiene que existir y no ser secreta, y la versión tiene que estar escrita en ella. Si algo falla, `propose` dice qué corregir y no deja nada en la bandeja.
- La aplicación acomoda el diagrama: cada capa es una franja, y dentro pone cerca lo que se habla.
- Si una `fuente` cambia o desaparece después, avisa que puede estar desactualizado. Proponer el mismo diagrama otra vez, ya revisado, quita el aviso.
- `ai-orchestra architecture` lo muestra como texto. Si no hay, da el encargo para hacerlo, el mismo que se copia desde la ventana.

## 5. Dos proyectos muy distintos

Las reglas generales ya reconocen lo común: `CLAUDE.md`, `AGENTS.md`, documentos, pruebas, datos y lenguajes. Cada proyecto solo escribe lo que lo distingue, en `.ai-orchestra/ajustes.toml`. Sin ese archivo también funciona.

**Videojuego** (Godot y C#)

```toml
formato = 1
importantes = ["escenas", "scripts/combate"]
ignorar = [".godot/"]

[tipos.escena]
nombre = "Escena"
icono = "clapperboard"
color = "ciruela"
archivos = ["**/*.tscn"]

[tipos.contexto]
agregar = ["docs/biblia-del-mundo.md"]

[tipos.datos]
agregar = ["dialogos/**/*.csv"]
```

**Aplicación web** (Java, Python y TypeScript)

```toml
formato = 1
importantes = ["servicios/*", "web"]

[tipos.decision]
agregar = ["docs/decisiones/*.md"]

[tipos.migracion]
nombre = "Migración"
icono = "database-zap"
color = "ocre"
archivos = ["**/db/migration/*.sql"]
```

Gana la regla más específica del proyecto y después las generales. Al tocar un archivo se ve cuál ganó.

### Datos UML y estructura
El cuadro de un archivo muestra su primera clase. La **estructura** es todo lo que declara, como árbol: se ve en el panel del lienzo y con `ai-orchestra structure archivo`.

Leer clases exige una gramática por lenguaje, y esas sí van dentro de la aplicación. **Qué** se lee de cada una es configuración, en `config/lenguajes/`.

- **Se leen:** C, C++, C#, Dart, GDScript, Go, Java, JavaScript, Kotlin, PHP, Python, Ruby, Rust, Swift y TypeScript. Un `.h` se lee como C++, que también entiende C.
- Un lenguaje sin gramática funciona en todo lo demás; solo no muestra datos UML ni estructura.
- **Solo lo escrito:** no adivina tipos. Las macros complicadas de C y C++ pueden esconder partes, y en Kotlin no se lee un `object` con su contenido en una sola línea.
- **Cuándo se lee:** la estructura, al elegir el archivo. Las clases, al abrir el proyecto, y después solo las de los archivos que cambian. Los de más de 512 KB casi siempre los genera una máquina: su cuadro no muestra clases, pero su estructura sí se puede ver.
- **Medido en esta computadora:** 5,000 clases de Java abren en 1.3 s, igual que antes de sumar lenguajes. Un caso extremo, 4,094 archivos con 65 MB de código en Rust, C y JavaScript, tarda 6 s la primera vez.
- Agregar uno requiere una versión nueva de la aplicación. Es la única excepción a «sin programar».

## 6. Liquid glass

Probé el mockup aprobado en WebKitGTK 2.54.5, el motor que Tauri usa en este Linux. El vidrio hecho con CSS se ve igual que en Chrome.

| | Codrops Liquid Glass UI | Liquefy UI | shadcn-glass-ui | Solo CSS |
|---|---|---|---|---|
| Licencia | MIT, según su página | MIT | MIT en npm; el repositorio indica Apache-2.0 | Propia |
| Mantenimiento | No lo pude comprobar | Activo, muy nuevo (8 estrellas) | npm sin cambios desde diciembre de 2025 (39 estrellas) | Nuestro, unas 10 líneas |
| Accesibilidad | No la pude comprobar | Buena en teclado; **ignora por defecto** la preferencia de menos movimiento o transparencia | Sin datos claros en su README | Ya respeta ambas |
| En Tauri con Linux | Sin comprobar | Efecto completo solo en Chromium; en otros, versión reducida | Sin comprobar | **Comprobado** |

**Recomendación: ninguna.** El vidrio sutil que aprobaste ya está hecho con CSS. Una colección agregaría peso y efectos que este motor no muestra completos.

Un fallo conocido: con algunas tarjetas NVIDIA, el desenfoque [puede no aparecer](https://bugs.webkit.org/show_bug.cgi?id=303811). Por eso las barras deben verse bien sin él. Esta computadora no usa NVIDIA.

Fuentes: [memoria de Claude Code](https://code.claude.com/docs/en/memory), [gráficos de Tauri en Linux](https://v2.tauri.app/develop/debug/linux-graphics/), [Codrops Liquid Glass UI](https://tympanus.net/codrops/discover/liquid-glass-ui/), [Liquefy UI](https://github.com/liquefy-ui/liquefy-ui), [shadcn-glass-ui](https://github.com/artyhoo/shadcn-glass-ui-library).
