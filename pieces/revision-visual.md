+++
formato = 1
nombre = "revision-visual"
descripcion = "Lista para revisar lo que se ve"

[opciones.preguntas]
tipo = "lista"
obligatoria = true
inicial = [
  "¿Todo se lee bien, sin nada cortado ni encimado?",
  "¿Se siente limpio, con lo importante primero?",
  "¿Se entiende cómo usarlo sin explicación?",
  "¿El español está correcto y la página abre sin errores?",
]

[opciones.modos]
tipo = "varias"
valores = ["claro", "oscuro"]
inicial = ["claro", "oscuro"]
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

Antes de enseñármelo, revisa esto:

- [ ] {{preguntas}}

{{modos}} {{tamanos}} {{capturas}}
