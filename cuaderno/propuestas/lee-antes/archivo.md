+++
formato = 1
nombre = "lee-antes"
descripcion = "Qué leer antes de empezar y qué hacer si algo choca"
proposito = "contexto"
principal = "archivos"

[opciones.archivos]
etiqueta = "Archivos o secciones"
tipo = "lista"
ejemplo = "En `docs/diseno.md`, «Pruebas y TDD»"
frase = """
También esto:

- {{archivos}}"""

[opciones.estilo]
etiqueta = "Mockups o pantallas que marcan el estilo"
tipo = "lista"
ejemplo = "mockup-aprobado"
frase = "Sigue el estilo de {{estilo}}."

[opciones.manda]
etiqueta = "Cuál manda si chocan"
tipo = "texto"
ejemplo = "REGLAS.md"
frase = "Si dos de estos textos se contradicen, manda {{manda}}."
+++

Antes de empezar, lee la guía del proyecto para agentes, como `AGENTS.md` o `CLAUDE.md`, y lo que ella pida leer para este encargo.

{{archivos}}

{{estilo}} {{manda}}

Lee solo lo que haga falta. Si algo de ahí choca con este encargo, o si un archivo ya no está, dímelo antes de seguir.
