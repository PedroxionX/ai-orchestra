+++
formato = 1
nombre = "mejorar-prompts"
descripcion = "Mejorar un prompt y dejarlo en AI Orchestra para revisarlo"
proposito = "instrucciones"

[opciones.cuales]
etiqueta = "Qué prompts"
tipo = "lista"
ejemplo = "ordenar-la-pagina-de-inicio"
frase = """
Son estos:

- {{cuales}}"""

[opciones.mejorar]
etiqueta = "Qué quiero que mejore"
tipo = "lista"
ejemplo = "Que diga cuándo está terminado."
frase = """
Fíjate sobre todo en esto:

- {{mejorar}}"""
+++

Mejora los prompts de este encargo. Solo reescríbelos: no hagas lo que piden.

{{cuales}}

- Conserva el objetivo, los límites y las decisiones. Si algo se contradice o falta un dato que solo yo sé, pregúntame; no lo inventes.
- Quita lo repetido y lo que no cambia el resultado. Que quede claro qué se quiere, qué no se toca y cuándo está terminado.
- Si una pieza de `ai-orchestra pieces` ya dice algo del prompt, úsala en lugar de repetirlo.

{{mejorar}}

Déjalos siempre en AI Orchestra. No basta con escribirlos en el chat ni en un archivo suelto:

1. Escribe cada uno completo en `.ai-orchestra/borradores/`; si el proyecto no tiene `.ai-orchestra/`, en una carpeta temporal. Si ya estaba en el cuaderno, parte de una copia con el mismo nombre. El formato está en `.ai-orchestra/cuaderno/CUADERNO.md`; si no existe, en `ai-orchestra pieces` ves cómo se escribe cada pieza.
2. Revísalo con `ai-orchestra validate archivo.md` y corrige lo que diga.
3. Entrégalo con `ai-orchestra propose archivo.md --author "tu nombre" --reason "qué mejoraste"`.
4. Comprueba con `ai-orchestra proposals` que llegó. Dime cómo se llama y qué cambió, en pocas líneas. Yo lo reviso y decido en Propuestas.

Al terminar el encargo de un prompt, se archiva con `ai-orchestra archive su-nombre`. AI Orchestra ya lo pide al copiarlo: no lo escribas dentro. Si uno se va a usar varias veces, ponle `estado = "conservado"` en el encabezado y dímelo.

Si el comando no está instalado o falla, dime el error y dónde quedó el archivo. Fuera de `borradores/`, no escribas directo en `.ai-orchestra/`, ni des el prompt por entregado.
