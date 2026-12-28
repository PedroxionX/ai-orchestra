+++
formato = 1
nombre = "logotipos"
descripcion = "Propuestas de logotipo e icono a partir de lo que el proyecto ya es"
proposito = "instrucciones"
se_ve_en = "vitrina"
principal = "cantidad"

[opciones.cantidad]
etiqueta = "Cuántas propuestas"
tipo = "numero"
minimo = 2
maximo = 6
inicial = 3
frase = "Haz {{cantidad}}."

[opciones.tipos]
etiqueta = "Qué tipos quiero ver"
tipo = "varias"
valores = ["logotipo (solo el nombre, en letras)", "isotipo (solo el símbolo)", "imagotipo (símbolo y nombre, que también funcionan separados)", "isologo (símbolo y nombre en una sola pieza)", "monograma (iniciales)", "emblema (nombre dentro de un sello o escudo)", "mascota (un personaje)", "icono de la aplicación"]
frase = "Quiero ver estos tipos en cada propuesta: {{tipos}}."

[opciones.pantallas]
etiqueta = "Pantallas que debe mirar"
tipo = "lista"
frase = "Empieza por estas pantallas: {{pantallas}}."

[opciones.conservar]
etiqueta = "Qué se conserva de la marca actual"
tipo = "lista"
frase = "Conserva de la marca actual: {{conservar}}."

[opciones.evitar]
etiqueta = "Qué no quiero ver"
tipo = "lista"
frase = "Evita: {{evitar}}."
+++

Diseña propuestas de marca para este proyecto: su logotipo y su icono. {{cantidad}} {{tipos}}

**Antes de dibujar**

- Lee el README, la guía para agentes y lo que enlacen sobre el producto: qué hace, para quién y con qué tono.
- Mira de una a tres pantallas principales, abiertas o en capturas, y el icono, los colores y las letras que ya usa. {{pantallas}} Si no pudiste ver alguna, dilo.
- Resume en pocas líneas qué debe transmitir la marca y en qué archivos o pantallas te basas. Ponlo al principio de la página. {{conservar}} {{evitar}}

**Las propuestas**

- Cada una parte de una idea distinta, no de otro color o letra para la misma. Explica la idea en una o dos frases y relaciónala con lo que hace el proyecto.
- Si no pedí tipos, escoge los que le convengan entre logotipo, isotipo, imagotipo, isologo, monograma, emblema y mascota, y di por qué. Incluye siempre un icono de aplicación.
- Dibuja en SVG, como formas y no como imagen incrustada. Convierte las letras a trazos o incluye la fuente, si su licencia lo permite; di cuál es.
- No imites marcas conocidas. Si alguna se parece a una que conoces, avísame.

**La página**

Reúne todas las propuestas en una sola página, con botones para cambiar de una a otra. De cada una muestra:

- Cada tipo en grande, sobre fondo claro y oscuro, y a una sola tinta.
- El icono a 16, 32, 64 y 256 píxeles. Si a 16 no se entiende, simplifícalo para ese tamaño.
- Cómo se ve en uso: en una pantalla del proyecto y en el encabezado de su README.
- Sus colores, con el código de cada uno.

Guarda también cada SVG como archivo suelto en la carpeta del mockup, con un nombre que diga propuesta y tipo.

**Está terminado cuando** abriste la página y revisaste cada propuesta en claro, en oscuro y a 16 píxeles, sin nada cortado ni ilegible, y la entregaste. Dime cuál recomiendas y por qué, y espera a que escoja. Hasta entonces, no cambies el icono, el README ni nada de la aplicación.
