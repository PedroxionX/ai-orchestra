+++
formato = 1
nombre = "primer-mensaje"
descripcion = "Qué contestar antes de empezar"
proposito = "entrega"
principal = "dudas"

[opciones.dudas]
etiqueta = "Máximo de dudas"
tipo = "numero"
inicial = 5
minimo = 1
maximo = 10
frase = ", {{dudas}} como máximo"

[opciones.ademas]
etiqueta = "También quiero que conteste"
tipo = "lista"
ejemplo = "Qué archivos piensas cambiar."
+++

Todavía sin hacer nada, contéstame solo esto y espera mi respuesta:

1. Lo que entendiste, en pocas líneas.
2. Tus dudas{{dudas}}, cada una con lo que recomiendas.
3. {{ademas}}
