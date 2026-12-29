+++
formato = 1
nombre = "spec-desde-mockup"
descripcion = "Escribir la spec a partir del mockup que aprobé"
proposito = "instrucciones"
principal = "mockup"

[opciones.mockup]
etiqueta = "Mockup aprobado"
tipo = "texto"
ejemplo = ".ai-orchestra/mockups/kanban"
frase = "El mockup es {{mockup}}."

[opciones.decidido]
etiqueta = "Lo que ya decidí"
tipo = "lista"
ejemplo = "Se quedan las dos vistas."
frase = """
Esto ya está decidido y va al principio de la spec:

- {{decidido}}"""

[opciones.fuera]
etiqueta = "Lo que queda fuera"
tipo = "lista"
ejemplo = "el teléfono"
frase = "Queda fuera {{fuera}}; anótalo en la spec."
+++

Escribe la spec de lo que aprobé en el mockup. Solo la spec: sin plan, sin tareas y sin código. {{mockup}}

{{decidido}}

Para escribirla:

- Parte de su última versión y de lo que comenté en ella. `ai-orchestra mockups` dice cuál es y si está aprobada; si no lo está, pregúntame antes.
- Recorre todas sus pantallas y situaciones. Cada una queda en la spec, o dices por qué no.
- Escribe qué puede hacer la persona y qué debe pasar, no con qué se programa. Cada historia sirve sola y dice cómo se comprueba.
- Agrega lo que un mockup no enseña: sin datos, con muchos, cuando algo falla y qué se guarda.
- Los datos del mockup son inventados: no los tomes como requisitos.
- Lo que no se sabe se marca con `[NEEDS CLARIFICATION: la pregunta]`. No lo inventes.
- Si algo choca con las reglas del proyecto, dime cuál y cómo quedaría. No la cambies.

{{fuera}}

Si el proyecto usa Spec Kit, ponla en `specs/`, en una carpeta con el número siguiente y con su plantilla. Si no, donde el proyecto guarde sus documentos. Anota en ella que, si algo se ve distinto en el mockup, manda la spec.

Al terminar, enséñame las dudas y lo que cambiaste respecto al mockup. Detente y espera mi respuesta.
