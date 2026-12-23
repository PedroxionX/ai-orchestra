+++
formato = 1
nombre = "mockups"
descripcion = "Propuestas visuales antes de programar"
principal = "cantidad"

[opciones.cantidad]
tipo = "numero"
obligatoria = true
minimo = 2
maximo = 6

[opciones.capturas]
etiqueta = "Máximo de capturas"
tipo = "numero"
minimo = 1
frase = "Haz como máximo {{capturas}} capturas para revisar y no te quedes puliendo sin fin."

[opciones.modos]
tipo = "varias"
valores = ["claro", "oscuro"]
inicial = ["claro", "oscuro"]
frase = "Muéstralas en modo {{modos}}."

[opciones.cubrir]
etiqueta = "Qué deben cubrir"
tipo = "lista"
ejemplo = "la pantalla sin datos"
frase = """
Todas cubren:
- {{cubrir}}"""

[opciones.detenerse]
etiqueta = "Detenerse y esperar mi respuesta"
tipo = "si_no"
inicial = true
frase = "Detente y espera mi respuesta."
+++

Antes de la arquitectura y del código, enséñame {{cantidad}} propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores. {{modos}}

{{cubrir}}

{{capturas}} Al terminar, recomienda una y dime por qué en pocas líneas. {{detenerse}}
