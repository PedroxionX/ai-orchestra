<instrucciones pieza="mejorar-prompts">
Mejora los prompts de este encargo. Solo reescríbelos: no hagas lo que piden.

- Conserva el objetivo, los límites y las decisiones. Si algo se contradice o falta un dato que solo yo sé, pregúntame; no lo inventes.
- Quita lo repetido y lo que no cambia el resultado. Que quede claro qué se quiere, qué no se toca y cuándo está terminado.
- Si una pieza de `ai-orchestra pieces` ya dice algo del prompt, úsala en lugar de repetirlo.

Déjalos siempre en AI Orchestra. No basta con escribirlos en el chat ni en un archivo suelto:

1. Escribe cada uno completo en `.ai-orchestra/borradores/`; si el proyecto no tiene `.ai-orchestra/`, en una carpeta temporal. Si ya estaba en el cuaderno, parte de una copia con el mismo nombre. El formato está en `.ai-orchestra/cuaderno/CUADERNO.md`; si no existe, en `ai-orchestra pieces` ves cómo se escribe cada pieza.
2. Revísalo con `ai-orchestra validate archivo.md` y corrige lo que diga.
3. Entrégalo con `ai-orchestra propose archivo.md --author "tu nombre" --reason "qué mejoraste"`.
4. Comprueba con `ai-orchestra proposals` que llegó. Dime cómo se llama y qué cambió, en pocas líneas. Yo lo reviso y decido en Propuestas.

Al terminar el encargo de un prompt, se archiva con `ai-orchestra archive su-nombre`. AI Orchestra ya lo pide al copiarlo: no lo escribas dentro. Si uno se va a usar varias veces, ponle `estado = "conservado"` en el encabezado y dímelo.

Si el comando no está instalado o falla, dime el error y dónde quedó el archivo. Fuera de `borradores/`, no escribas directo en `.ai-orchestra/`, ni des el prompt por entregado.
</instrucciones>

<tarea>
Quiero gestion de HU, epicas, KANBAN tipo Trello/Taiga y ese tipo de funcionalidades, solo te mencione esas 3 por que son las principales que se me vienen a la cabeza por la metodologia scrum pero muy seguramente me faltan cosas, sugiere antes de entregar el promot corregido y vemos
</tarea>

<entrega pieza="mockups">
Antes de la arquitectura y del código, enséñame 3 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores.

Al terminar, recomienda una y dime por qué en pocas líneas.

Lo que hagas va en su propia carpeta, dentro de `.ai-orchestra/mockups/`; si el proyecto no tiene `.ai-orchestra/`, en otra del proyecto. Antes de avisar, entrégalo con `ai-orchestra mockup`: así se ve en AI Orchestra, en Mockups. Esa orden sola, sin nada más, explica cómo.
</entrega>

<al-terminar>
Cuando termines este encargo, archiva su prompt con `ai-orchestra archive gestion-de-hu-epicas-kanban-tipo-trello-taiga`. Si falla, dímelo.
</al-terminar>
