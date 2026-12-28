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
Creame un prompt para que un agente de ia (con cli) analice mi readme, el contexto de mi proyecto y una que otra pantalla principal para crear logotipos, imagotipos, (y que otros tipos hay?) directamente en los mockups de ai-orchestra/ 

La finalidad de esto es convertir ese prompt en una pieza, pero quiero analizarla primero en mi buzon
</tarea>

<al-terminar>
Cuando termines este encargo, archiva su prompt con `ai-orchestra archive locotipos-e-iconografia-publica`. Si falla, dímelo.
</al-terminar>
