+++
formato = 1
nombre = "limites"
descripcion = "Qué no se toca y qué hacer con las ideas extra"
proposito = "restricciones"
principal = "no_tocar"

[opciones.no_tocar]
etiqueta = "No tocar"
tipo = "lista"
ejemplo = "carpeta/que-no-se-toca"
frase = "No toques {{no_tocar}}."

[opciones.ideas_extra]
etiqueta = "Proponer aparte las ideas extra"
tipo = "si_no"
inicial = true
frase = "Si se te ocurre algo extra, proponlo aparte."

[opciones.dudas]
etiqueta = "Mostrarme ambos caminos si duda"
tipo = "si_no"
inicial = true
frase = "Si dudas entre dos caminos, muéstrame ambos con su costo y tu recomendación."

[opciones.subagentes]
etiqueta = "Pedir permiso para usar subagentes"
tipo = "si_no"
inicial = true
frase = "No uses subagentes sin preguntarme."

[opciones.publicar]
etiqueta = "Pedir permiso para publicar"
tipo = "si_no"
inicial = true
frase = "No publiques ni subas nada sin preguntarme."
+++

Haz lo que pido y nada más. {{ideas_extra}} {{no_tocar}}

{{dudas}} {{subagentes}} {{publicar}}
