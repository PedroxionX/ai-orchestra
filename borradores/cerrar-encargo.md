+++
formato = 1
nombre = "cerrar-encargo"
descripcion = "Qué dejar anotado y qué contestar al terminar"
proposito = "entrega"
principal = "reglas"

[opciones.reglas]
etiqueta = "Archivo de reglas que podría cambiar"
tipo = "texto"
ejemplo = "REGLAS.md"
frase = "Qué reglas de `{{reglas}}` habría que cambiar o agregar, y cómo quedarían. No las cambies tú."

[opciones.version]
etiqueta = "Decir si sube la versión"
tipo = "si_no"
inicial = true
frase = "Si el proyecto lleva versiones, si toca subir la versión y por qué, según sus reglas."

[opciones.ademas]
etiqueta = "También quiero que me diga"
tipo = "lista"
ejemplo = "Cómo lo reviso en dos minutos."
+++

Al terminar, deja anotado el encargo. Si el proyecto tiene una bitácora, como `BITACORA.md`, completa la fila que ya enlaza a este prompt; si no hay una, agrégala con el mismo formato que las demás. Escribe qué se hizo, el commit y qué no se probó. No dejes nada en «pendiente».

Después contéstame, en este orden:

- Lo que quedó a medias o no probaste. Si no hay nada, dilo.
- Qué cambió para quien usa el proyecto, en pocas líneas.
- {{reglas}}
- {{version}}
- {{ademas}}

Di que algo funciona solo si lo comprobaste, y cómo.
