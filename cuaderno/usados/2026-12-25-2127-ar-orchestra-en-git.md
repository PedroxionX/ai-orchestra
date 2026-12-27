<tarea>
Estaba usando tolaria y me gusto mucho que enla parte inferior tiene algo como git para las versiones me gustaria que ai orchestra llo integrara, si embargo quiero que sae configurable, y puedas simplemente activar o desactivar esa opcion para que se jale solo la carpeta de ai orchestra (y este practicamente actualizada en cada momoento conciliada con TODAS las branches) o algo de ese tipo igual de funcional para que no sea necesario estar haciendo pull, y en caso de qu eel usuario lo desee que no se haga pull de todo el proyecto
</tarea>

<instrucciones pieza="mejorar-prompts">
Mejora los prompts de este encargo. Solo reescríbelos: no hagas lo que piden.

- Conserva el objetivo, los límites y las decisiones. Si algo se contradice o falta un dato que solo yo sé, pregúntame; no lo inventes.
- Quita lo repetido y lo que no cambia el resultado. Que quede claro qué se quiere, qué no se toca y cuándo está terminado.
- Si una pieza de `ai-orchestra pieces` ya dice algo del prompt, úsala en lugar de repetirlo.

Déjalos siempre en AI Orchestra. No basta con escribirlos en el chat ni en un archivo suelto:

1. Escribe cada uno completo en un archivo aparte, fuera de `.ai-orchestra/`. Si ya estaba en el cuaderno, parte de una copia con el mismo nombre. El formato está en `.ai-orchestra/cuaderno/CUADERNO.md`; si no existe, en `ai-orchestra pieces` ves cómo se escribe cada pieza.
2. Revísalo con `ai-orchestra validate archivo.md` y corrige lo que diga.
3. Entrégalo con `ai-orchestra propose archivo.md --author "tu nombre" --reason "qué mejoraste"`.
4. Comprueba con `ai-orchestra proposals` que llegó. Dime cómo se llama y qué cambió, en pocas líneas. Yo lo reviso y decido en Propuestas.

Si el comando no está instalado o falla, dime el error y dónde quedó el archivo. No escribas directo en `.ai-orchestra/` ni des el prompt por entregado.
</instrucciones>

<entrega pieza="mockups">
Antes de la arquitectura y del código, enséñame 2 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores.

Al terminar, recomienda una y dime por qué en pocas líneas.

Lo que hagas va en una carpeta del proyecto. Antes de avisar, entrégalo con `ai-orchestra mockup`: así se ve en AI Orchestra, en Propuestas. Esa orden sola, sin nada más, explica cómo.
</entrega>
