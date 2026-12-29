# Cuaderno

Un prompt se arma con texto libre y piezas: partes que se reutilizan y dicen qué son. Aquí está cómo usarlas, cómo diseñar una y cómo proponerla. No escribas directo en `piezas/`, `prompts/`, `INDICE.md`, `arquitectura.toml` ni `contexto/`: propón, y una persona decide.

## Usar una pieza

`ai-orchestra pieces` muestra las que hay, con sus opciones y un ejemplo para copiar. En el prompt, cada una va en su propio bloque, pegado al margen:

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

`ai-orchestra build prompt.md` enseña el texto final.

Si el prompt es para un comando de tu agente, ponlo en el encabezado: `comando = "/speckit-plan"`. Sale primero y sin etiqueta, para que lo reconozca.

## Cuándo conviene una pieza

- **Reutilizable:** la misma indicación sirve en varios prompts.
- **Propia de un prompt:** solo sirve ahí. Va dentro del prompt, en un bloque `pieza-propia`, con qué es, un título y su texto:

````markdown
```pieza-propia contexto Lo que ya medí
La página tarda 4 segundos en abrir.
```
````

- **Texto libre:** el encargo mismo. No lo conviertas en pieza.
- **Un archivo:** va en su propio bloque, como los de pieza, para que no se confunda con lo que escribió la persona. ```` ```archivo-externo notas.md ```` lleva dentro su contenido; ```` ```archivo-proyecto docs/guia.md ```` va vacío, y quien recibe el prompt lee el archivo del proyecto. Nunca uno con contraseñas o llaves.

## Diseñar una pieza

1. Una sola idea. Si dice dos cosas, son dos piezas.
2. `proposito` dice qué es: `objetivo`, `contexto`, `instrucciones`, `restricciones`, `rol`, `herramientas`, `entrega` o `terminado-cuando`. Si ninguno queda, inventa otro en minúsculas, con guiones.
3. Agrega una opción solo si de verdad cambia entre prompts. Lo fijo va en el texto.
4. `{{opcion}}` pone su valor. Con `frase`, la frase aparece solo si la opción tiene valor.
5. El nombre va en minúsculas sin acento, con guiones, y es el del archivo.
6. No obligues a escoger. La persona puede dejar vacía cualquier opción y, en `una` y `varias`, escribir algo distinto a los `valores`. Con `frase`, el texto se lee bien aunque falte.

Ejemplo completo, `resumen-corto.md`:

````markdown
+++
formato = 1
nombre = "resumen-corto"
descripcion = "Cómo quiero el resumen al terminar"
proposito = "entrega"
principal = "renglones"

[opciones.renglones]
etiqueta = "Máximo de renglones"
tipo = "numero"
minimo = 3
maximo = 20
inicial = 8
frase = "en {{renglones}} renglones o menos"

[opciones.pendientes]
etiqueta = "Decir primero lo que falta"
tipo = "si_no"
inicial = true
frase = "Di primero lo que no probaste o quedó a medias."
+++

Al terminar, resume {{renglones}} qué cambió y cómo lo reviso. {{pendientes}}
````

Tipos de opción: `texto`, `texto_largo`, `numero` (con `minimo` y `maximo`), `si_no`, `una` y `varias` (con `valores`), y `lista`. `obligatoria = true` es solo para una opción sin la que la pieza no diría nada. La `principal` se puede escribir junto al nombre: `pieza resumen-corto 5`.

## Validar y proponer

1. Escribe la versión completa en `.ai-orchestra/borradores/`; si el proyecto no tiene `.ai-orchestra/`, en una carpeta temporal. Para cambiar algo que ya existe, parte de una copia con el mismo nombre.
2. `ai-orchestra validate .ai-orchestra/borradores/resumen-corto.md` dice qué corregir, con su línea.
3. `ai-orchestra propose .ai-orchestra/borradores/resumen-corto.md --author "tu nombre" --reason "por qué hace falta"` la deja en la bandeja.
4. Avisa a la persona y espera. La revisa en AI Orchestra, en Propuestas. `ai-orchestra proposals` dice cuáles siguen ahí.

También se proponen así el índice, con un archivo `INDICE.md`, y el contexto del proyecto: `--target contexto/nombre.md`. Enlaza el contexto desde «Lee antes» en el índice; si no, nadie lo va a encontrar.

## Entregar un mockup

Una persona ve tus mockups en AI Orchestra, en la sección Mockups, tal como los hiciste. Ponlos en su propia carpeta, dentro de `.ai-orchestra/mockups/`, con un `index.html` que los abra, y entrégala:

```bash
ai-orchestra mockup .ai-orchestra/mockups/inicio --title "Pantalla de inicio" --about "Tres formas de acomodar lo pendiente"
```

La carpeta lleva todo lo que usan, porque ahí no hay internet. Si algo va a faltar, el comando dice qué y cómo arreglarlo. `ai-orchestra mockup`, sin nada más, explica el resto, también qué hacer si no es una página. `ai-orchestra mockups` dice en qué va cada uno. Si te piden corregirlo, trabaja en la misma carpeta y entrégalo con la orden que trae ese texto, con `--corrects`: es su versión siguiente, no otro mockup.

Para que una pieza pida entregar así su resultado, pon `se_ve_en = "vitrina"` en su encabezado.

## Arquitectura y scripts

- `ai-orchestra architecture` dice qué partes tiene el proyecto, cómo se hablan y si el diagrama puede estar desactualizado. Si todavía no hay, explica cómo escribirlo. Se propone igual, con un archivo `arquitectura.toml`.
- `ai-orchestra scripts` dice qué scripts hay y cuáles puedes correr: los que una persona ya leyó y no son delicados, si lo permitió. `ai-orchestra run nombre` lo corre en la ventana, a su vista, y te da lo que escribió. Si dice que no, díselo a la persona y espera; no lo corras por otro lado.
- Si el proyecto tiene `.ai-orchestra/red.toml`, es una red de equipos. `ai-orchestra network` dice qué hay, qué hace cada uno y lo último que se leyó; no se conecta. Un cambio a `red.toml` se propone, con `ai-orchestra propose`. Para correr algo en un equipo: `ai-orchestra run nombre --on equipo --author "tu nombre" --reason "por qué"`. Queda a la espera de la persona, y cómo salió se ve en `ai-orchestra network`. No entres tú por SSH.

## Al terminar: bitácora y archivo

- `ai-orchestra work` dice qué hay por hacer, y `ai-orchestra work 21 --next` da el texto para trabajar en una tarjeta. Al terminarla, déjala por revisar con la orden que trae ese texto: pasarla a terminado le toca a la persona. Si no la terminas, el mismo texto trae la orden para decir, con `--note`, qué está hecho, qué falta y el paso siguiente: lo recibe quien siga. No escribas en `.ai-orchestra/trabajo/`. Si encuentras algo que falta, propón una tarjeta: `ai-orchestra work --title "…" --reason "por qué" --author "tu nombre"`.
- Si el proyecto tiene `BITACORA.md`, busca al terminar la fila de tu encargo: la que enlaza a tu prompt y no dice qué se hizo. Complétala en lugar de agregar otra. Si no hay, sigue lo que pida la guía del proyecto.
- Al terminar el encargo de un prompt del cuaderno, archívalo: `ai-orchestra archive su-nombre`; si es personal, con `--personal`. Sale de la lista sin moverse ni borrarse. Si va a servir varias veces, lleva `estado = "conservado"` en el encabezado y no se archiva.
