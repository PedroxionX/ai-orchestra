+++
formato = 1
titulo = "Seguir las specs de Spec Kit desde AI Orchestra"
+++

Agrega a AI Orchestra una parte para seguir el trabajo hecho con [Spec Kit](https://github.com/github/spec-kit): ver las specs de un proyecto, leerlas cómodo, saber en qué paso va cada una y preparar el siguiente. La idea viene de [SpecKit Companion](https://github.com/alfredoperez/speckit-companion), una extensión de VS Code, pero adaptada a cómo funciona AI Orchestra.

Va en tres etapas: mockups, diseño técnico y construcción. **En esta primera solo quiero los mockups.**

```pieza-propia contexto Lee antes
- `AGENTS.md` y `REGLAS.md`. Las decisiones de `REGLAS.md` mandan sobre este prompt; si algo choca, dímelo.
- El mockup aprobado, con el comando que da `AGENTS.md`: es la base visual.
- El README de SpecKit Companion y, de su documentación, solo las páginas de lo que vayas a adaptar.
- Las plantillas y los comandos de Spec Kit, de su repositorio o de un proyecto que ya lo use. Al escribir esto, la versión instalada era la 1.2.0; confirma los nombres de comandos y archivos.
```

````pieza-propia instrucciones Qué tomar de Companion y cómo adaptarlo
| En Companion | En AI Orchestra |
|---|---|
| Lista de specs, agrupadas por avance | Igual. El avance sale de los archivos, no de un registro aparte. |
| Spec, plan y tareas se leen como páginas | Igual, con el editor de Markdown que ya existe. Se puede ver siempre el texto exacto. |
| Un botón manda el siguiente paso al agente | El botón prepara el siguiente paso y lo **copia**. Yo lo pego en mi agente. |
| Comentarios en una línea y «Refine» | Los comentarios se juntan en un prompt del Cuaderno, donde agrego piezas antes de copiarlo. |
| Las tareas se marcan mientras el agente trabaja | La pantalla se actualiza sola cuando cambia `tasks.md`. |

Lo propio de AI Orchestra es unir las specs con lo que ya tiene: piezas, bitácora, propuestas e instrucciones que recibe el agente. Busca ahí lo que Companion no puede dar.

## Lo que debe poder hacer

1. Reconocer si un proyecto usa Spec Kit y listar sus specs. Si no lo usa, no estorba.
2. Decir de cada spec qué documentos tiene, cuántas tareas van hechas, qué falta por aclarar y cuál es el siguiente paso, con la razón.
3. Leer sus documentos y pasar de uno a otro, incluida la constitución del proyecto.
4. Preparar el siguiente paso como prompt, con el comando correcto y las piezas que yo escoja.
5. Comentar partes de un documento y convertir los comentarios en un prompt para corregirlo.
6. Dar lo mismo en la terminal, también con `--json`, para que lo lea un agente.

## Proyectos reales, no solo la plantilla

- Las specs pueden estar en `specs/001-nombre/` o más adentro, como `specs/features/F13-nombre/`.
- `.specify/feature.json` puede decir cuál es la spec activa, y puede faltar.
- La carpeta `specs/` puede tener documentos sueltos que no son una spec.
- Un `tasks.md` puede ser solo un índice, sin casillas: eso no es «0 % hecho» ni «terminado».
- Las tareas llevan marcas distintas a `[P]` y `[US1]`, y los títulos pueden estar en español.
- Hay documentos extra, como `research.md`, `contracts/` o notas propias. Se muestran, no se esconden.
- La constitución puede seguir siendo la plantilla sin llenar: avísalo.
- Un proyecto recién preparado tiene `.specify/` y ninguna spec.

Lo que no se pueda saber con los archivos se dice así. No se adivina.
````

## Etapa 1. Mockups

```pieza mockups
cantidad = 3
modos = ["claro", "oscuro"]
capturas = 6
cubrir = [
  "La lista de specs: una terminada, una a medias, una recién escrita y una con tareas sin casillas.",
  "Una spec abierta: sus documentos, su avance y el siguiente paso.",
  "Comentar una línea y ver cómo se vuelve un prompt en el Cuaderno.",
  "Preparar el siguiente paso, agregar una pieza y copiarlo.",
  "Un proyecto con Spec Kit y sin specs, y uno que no usa Spec Kit.",
  "Cómo se llega desde Proyecto, Cuaderno y Arquitectura: sección nueva o dentro de una que ya existe.",
]
detenerse = true
```

- Cada propuesta es una página HTML que se recorre con clics, con datos inventados y creíbles.
- Las tres parten de la base visual aprobada. Lo que cambia es dónde vive esto y cómo se usa.
- Junto a la recomendación, dime qué partes de las otras dos conviene combinar.

## Etapa 2. Diseño técnico, con el mockup que apruebe

Preséntalo corto, como sección de `docs/diseno.md`, y espera mi aprobación. Debe decir:

- Cómo se reconoce una spec, su avance y su siguiente paso, y qué pasa en cada caso raro de la lista.
- Qué va en `core/`, qué en `requests/`, qué órdenes nuevas tiene `cli/` y qué se reutiliza de lo que ya existe.
- Dónde se guardan los comentarios y qué pasa si el documento cambió después de comentarlo.
- Qué nombres y rutas de Spec Kit van en `config/`, para que una versión nueva no obligue a cambiar código.
- En qué partes se construye. La primera ya debe servir sola.

## Etapa 3. Construcción

Por partes, según el diseño aprobado. Cada una se prueba, se guarda en un commit y me la enseñas antes de seguir. Agrega a `examples/` un proyecto pequeño con los casos raros, para las pruebas.

```pieza limites
no_tocar = [
  "la regla de que la aplicación no ejecuta agentes, no llama a modelos y no corre `specify` ni los scripts del proyecto",
  "la regla de escribir en un proyecto solo con mi aprobación y viendo antes qué cambia; marcar tareas le toca al agente",
  "los archivos de Spec Kit en `.specify/` y sus skills: se leen, no se modifican",
  "las secciones que ya existen, salvo lo necesario para llegar a las specs",
]
```

También queda fuera de esta versión:

- Instalar Spec Kit, crear flujos propios o tener un editor de flujos.
- Las pantallas para teléfono. Si algo del diseño las complicaría después, dímelo.
- Copiar el nombre, los íconos o los textos de Companion. Si conviene reutilizar código suyo, propónmelo antes, con el aviso de su licencia MIT.

```pieza terminado-cuando
condiciones = [
  "Etapa 1: puedo abrir y recorrer las tres propuestas, tengo tu recomendación y te detuviste a esperar mi respuesta.",
  "Etapa 2: aprobé el diseño y cada caso raro de la lista tiene su respuesta.",
  "Etapa 3: abro un proyecto real con Spec Kit y veo sus specs, su avance y el siguiente paso, sin configurar nada.",
  "Etapa 3: comento una spec, armo el prompt con una pieza y lo copio; el texto es idéntico al de la terminal.",
  "Etapa 3: cambio `tasks.md` por fuera y la pantalla se actualiza sola.",
  "Etapa 3: abrir y recorrer las specs no cambia ningún archivo del proyecto, y hay una prueba de eso.",
  "Etapa 3: un proyecto sin Spec Kit se ve igual que antes y todas las pruebas pasan.",
]
```

```pieza forma-de-hablar
```
