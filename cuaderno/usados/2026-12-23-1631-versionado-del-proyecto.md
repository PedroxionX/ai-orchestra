<instrucciones pieza="versionado">
Lleva el versionado de este proyecto, con versiones que una persona pueda leer, recordar y comparar.

- Formato: 1.0.0.
- Quién decide: yo, con una propuesta del agente.
- Cuándo sube: al terminar cada encargo. Si no cambió nada que note quien usa el proyecto, déjala igual, salvo que yo la pida.

Antes de empezar, revisa si ya hay versiones: en archivos del proyecto, etiquetas de git o un historial. Si las hay, continúa desde la última y nunca bajes ni repitas un número. Si su formato es distinto al pedido, cambiarlo cuenta como un cambio grande.

Si no hay ninguna, la primera depende del formato: con `1.0` o `1.0.0`, empieza en 0 si el proyecto todavía se prepara, como `0.1`, o en 1 si ya se usa; con `2026.12`, la fecha de hoy.

Cómo sube, según el formato:

- `1.0`: el primer número, con un cambio grande o que obliga a hacer algo distinto; el segundo, con todo lo demás.
- `1.0.0`: el primero, cuando algo que ya se usaba deja de funcionar igual; el segundo, con algo nuevo; el tercero, con arreglos.
- `2026.12`: el año y el mes, sin cero delante. Si hay otra en el mismo mes, `2026.12.1`.

Al subir un número, los que siguen vuelven a cero. Si el formato queda a tu criterio, escoge uno de estos, dime por qué en una línea y no lo cambies después. En un proyecto sin código, piensa en quien lo lee o lo recibe: qué cambia para esa persona.

La versión se escribe en un solo lugar: el que ya use el proyecto, como `package.json` o `Cargo.toml`; si no tiene, `VERSIONADO.md` si lo lleva, o un archivo `VERSION`. Lo demás la toma de ahí o se actualiza en el mismo cambio. Si una herramienta exige tres números, completa con ceros solo ahí. Un código de commit o de compilación puede acompañar a la versión como dato técnico, nunca reemplazarla.

Lleva un archivo `VERSIONADO.md` en la raíz del proyecto, corto y para personas:

1. La versión actual y su fecha.
2. Cómo se numera y quién decide, en pocas líneas.
3. El historial, con lo más nuevo arriba: versión, fecha y qué cambió para quien usa el proyecto, sin nombres de archivos ni mensajes de commits.

Si ya hay un historial, como `CHANGELOG.md`, síguelo ahí y enlázalo desde `VERSIONADO.md`; no lo dupliques.

Si el proyecto tiene una guía para agentes, como `AGENTS.md` o `CLAUDE.md`, agrégale un renglón que diga cuándo sube la versión y dónde están las reglas, para que el siguiente agente las siga.

Si el proyecto usa git, crea una etiqueta por versión en el commit que la cambia, con el mismo estilo que las anteriores o, si no hay, como `v` y el número. No muevas ni borres etiquetas que ya existan.

Subir la versión no es publicar: no saques paquetes ni instaladores por eso. Al terminar, dime de qué versión a cuál pasó y por qué, en una línea.

Estas reglas mandan sobre todo lo anterior:

- investiga si ya se utiliza algun sistema de versionado integrado de algun framework o algo parecido, para que nuestro sistema coincida con ese.
</instrucciones>

<tarea>
Quiero comenzar a llevar el versionado de este proyecto
</tarea>

<entrega pieza="primer-mensaje">
Todavía sin hacer nada, contéstame solo esto y espera mi respuesta:

1. Lo que entendiste, en pocas líneas.
2. Tus dudas, 3 como máximo, cada una con lo que recomiendas.
3. Considera la propuesta y dime (por la naturaleza del proyecto) que propones tu
</entrega>
