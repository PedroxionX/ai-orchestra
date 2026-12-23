+++
formato = 1
nombre = "entrega-por-partes"
descripcion = "Avanzar por etapas y detenerse"
proposito = "instrucciones"

[opciones.partes]
tipo = "lista"
ejemplo = "Núcleo, con pruebas."
frase = """
Las partes van en este orden:
1. {{partes}}"""

[opciones.pruebas]
etiqueta = "Correr solo las pruebas necesarias"
tipo = "si_no"
inicial = true
frase = "Corre solo las pruebas de lo que cambiaste, y la suite completa una vez al final de cada parte."

[opciones.commit]
etiqueta = "Un commit local por parte"
tipo = "si_no"
frase = "Haz un commit local por parte."
+++

Trabaja por partes. Cada una queda funcionando y me la enseñas antes de seguir.

{{partes}}

{{pruebas}} {{commit}}
