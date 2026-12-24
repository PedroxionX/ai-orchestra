+++
formato = 1
nombre = "versionado"
descripcion = "Llevar versiones que una persona entienda, en cualquier proyecto"
proposito = "instrucciones"
principal = "formato"

[opciones.formato]
etiqueta = "Cómo se ve la versión"
tipo = "una"
valores = ["1.0", "1.0.0", "2026.12", "el que mejor le quede al proyecto"]
inicial = "1.0.0"
frase = "- Formato: {{formato}}."

[opciones.decide]
etiqueta = "Quién decide cada versión"
tipo = "una"
valores = [
  "el agente, sin preguntar",
  "el agente, pero los cambios grandes los apruebo yo",
  "yo, con una propuesta del agente",
]
inicial = "el agente, pero los cambios grandes los apruebo yo"
frase = "- Quién decide: {{decide}}."

[opciones.cuando]
etiqueta = "Cuándo sube"
tipo = "una"
valores = [
  "al terminar cada encargo",
  "al publicar",
  "solo cuando yo lo pida",
  "cuando el agente lo vea necesario",
]
inicial = "al terminar cada encargo"
frase = "- Cuándo sube: {{cuando}}."

[opciones.empezar_en]
etiqueta = "Empezar en"
tipo = "texto"
ejemplo = "0.1.0"
frase = "Para este proyecto, la primera es {{empezar_en}}."

[opciones.archivo]
etiqueta = "Agregar VERSIONADO.md"
tipo = "si_no"
inicial = true
frase = """
Lleva un archivo `VERSIONADO.md` en la raíz del proyecto, corto y para personas:

1. La versión actual y su fecha.
2. Cómo se numera y quién decide, en pocas líneas.
3. El historial, con lo más nuevo arriba: versión, fecha y qué cambió para quien usa el proyecto, sin nombres de archivos ni mensajes de commits.

Si ya hay un historial, como `CHANGELOG.md`, síguelo ahí y enlázalo desde `VERSIONADO.md`; no lo dupliques."""

[opciones.guia]
etiqueta = "Dejar la regla en la guía para agentes"
tipo = "si_no"
inicial = true
frase = "Si el proyecto tiene una guía para agentes, como `AGENTS.md` o `CLAUDE.md`, agrégale un renglón que diga cuándo sube la versión y dónde están las reglas, para que el siguiente agente las siga."

[opciones.etiqueta_git]
etiqueta = "Crear una etiqueta de git por versión"
tipo = "si_no"
frase = "Si el proyecto usa git, crea una etiqueta por versión en el commit que la cambia, con el mismo estilo que las anteriores o, si no hay, como `v` y el número. No muevas ni borres etiquetas que ya existan."

[opciones.mostrar_en]
etiqueta = "Mostrarla también en"
tipo = "lista"
ejemplo = "la ventana Acerca de"
frase = "Muestra la versión también en {{mostrar_en}}."

[opciones.reglas_propias]
etiqueta = "Reglas propias"
tipo = "lista"
ejemplo = "Las versiones de prueba terminan en -beta."
frase = """
Estas reglas mandan sobre todo lo anterior:

- {{reglas_propias}}"""
+++

Lleva el versionado de este proyecto, con versiones que una persona pueda leer, recordar y comparar.

{{formato}}
{{decide}}
{{cuando}}
- Si no cambió nada que note quien usa el proyecto, la versión se queda igual, salvo que yo pida subirla.

Si arriba no digo el formato, quién decide o cuándo sube, escógelo tú y dime por qué en una línea.

Antes de empezar, revisa si ya hay versiones: en archivos del proyecto, etiquetas de git o un historial. Si las hay, continúa desde la última y nunca bajes ni repitas un número. Si su formato es distinto al pedido, cambiarlo cuenta como un cambio grande.

Si no hay ninguna, la primera depende del formato: con `1.0` o `1.0.0`, empieza en 0 si el proyecto todavía se prepara, como `0.1`, o en 1 si ya se usa; con `2026.12`, la fecha de hoy. {{empezar_en}}

Cómo sube, según el formato:

- `1.0`: el primer número, con un cambio grande o que obliga a hacer algo distinto; el segundo, con todo lo demás.
- `1.0.0`: el primero, cuando algo que ya se usaba deja de funcionar igual; el segundo, con algo nuevo; el tercero, con arreglos.
- `2026.12`: el año y el mes, sin cero delante. Si hay otra en el mismo mes, `2026.12.1`.

Al subir un número, los que siguen vuelven a cero. Si el formato queda a tu criterio, escoge uno de estos y no lo cambies después. Si te pido otro, sigue la misma idea: lo grande sube lo de más a la izquierda. En un proyecto sin código, piensa en quien lo lee o lo recibe: qué cambia para esa persona.

La versión se escribe en un solo lugar: el que ya use el proyecto, como `package.json` o `Cargo.toml`; si no tiene, `VERSIONADO.md` si lo lleva, o un archivo `VERSION`. Lo demás la toma de ahí o se actualiza en el mismo cambio. Si una herramienta exige tres números, completa con ceros solo ahí. Un código de commit o de compilación puede acompañar a la versión como dato técnico, nunca reemplazarla.

{{archivo}}

{{guia}}

{{etiqueta_git}}

{{mostrar_en}}

Subir la versión no es publicar: no saques paquetes ni instaladores por eso. Al terminar, dime de qué versión a cuál pasó y por qué, en una línea.

{{reglas_propias}}
