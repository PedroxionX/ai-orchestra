+++
formato = 1
nombre = "revision-visual"
descripcion = "Lista para revisar lo que se ve"
proposito = "terminado-cuando"

[opciones.preguntas]
tipo = "lista"
inicial = [
  "¿Todo se lee bien, sin nada cortado ni encimado?",
  "¿Se siente limpio, con lo importante primero?",
  "¿Se entiende cómo usarlo sin explicación?",
  "¿Los textos están correctos y abre sin errores?",
]
frase = """
Contesta esto:

- [ ] {{preguntas}}"""

[opciones.modos]
tipo = "varias"
valores = ["claro", "oscuro"]
frase = "Míralo en modo {{modos}}."

[opciones.tamanos]
etiqueta = "Tamaños de pantalla"
tipo = "lista"
ejemplo = "1440 × 900"
frase = "Pruébalo a {{tamanos}}."

[opciones.capturas]
etiqueta = "Máximo de capturas"
tipo = "numero"
minimo = 1
frase = "Haz como máximo {{capturas}} capturas para revisar y no te quedes puliendo sin fin."
+++

Antes de enseñármelo, revísalo tú.

{{preguntas}}

{{modos}} {{tamanos}} {{capturas}}
