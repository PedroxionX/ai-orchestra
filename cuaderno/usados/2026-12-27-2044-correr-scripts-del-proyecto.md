<tarea>
Quiero correr desde AI Orchestra los scripts que ya tiene cada proyecto: el que lo abre, como `run.sh`, install sh o alguno otro dependiendo las necesidades del proyecto, los que llenan la base de datos, los que corren pruebas automatizadas y los demás. Hoy tengo que recordar cuáles hay y abrir una terminal para cada uno.

En este encargo haz solo dos mockups. No escribas código de la aplicación, ni el diseño técnico, ni cambies `REGLAS.md`.
</tarea>

<contexto titulo="Lo que ya existe">
- `core/src/detect.rs` y `config/tecnologias.toml` ya reconocen órdenes de un proyecto, como las de `package.json`. Revisa qué encuentran y qué les falta, por ejemplo los `.sh`.
- Hoy la aplicación no ejecuta nada del proyecto: lo dicen `REGLAS.md`, `README.md` y `docs/diseno.md`. Esta función cambia esa decisión, y lo sé. Al entregar, dime qué frases habría que cambiar y cómo quedarían.
- La sección Pruebas lee reportes y no corre nada. Propón cómo se conectaría con un script de pruebas, sin rehacerla.
</contexto>

<restricciones titulo="Cómo debe comportarse">
- Un script corre solo cuando una persona lo pide. Nunca al abrir un proyecto, ni porque lo pida un agente (a no ser que tenga permiso de hacerlo, podriamos agregar un interruptor en la vista para activar o desactivar eso
- Antes de la primera vez se ve la orden exacta, su carpeta y el contenido del script. Si el script cambió desde entonces, se vuelve a mostrar.
- La aplicación no adivina qué hace un script. Muestra su nombre, de qué archivo sale y su comentario inicial, si tiene. Yo puedo ponerle nombre, grupo y si es delicado. Tambien me gustaria una descripcion propia dentro de ai orchesta personaliza en la que puedas entender bien que hace el script
- El script pide confirmar cada vez y dice qué va a correr.
- Se ve lo que escribe mientras corre, cuánto lleva y cómo terminó. Se puede detener, y uno que se queda abierto, como un servidor, se distingue de uno que termina.
- Si pide escribir algo, como una contraseña o un «sí», no se queda trabado en silencio: la pantalla lo dice.
- Lo que escribe un script puede traer secretos: no se guarda sin que yo lo pida.
- Solo desde la ventana. En el navegador y en el teléfono se dice que ahí no se puede.
</restricciones>

<tarea>
Lee antes `AGENTS.md`, `REGLAS.md` y, en `docs/diseno.md`, «Seguridad», «Varios proyectos en una columna» y «Pruebas y TDD». Sigue el estilo de `mockup-pruebas-aprobado` y `mockup-pestanas-aprobado`. Usa un proyecto inventado de `examples/`.
</tarea>

<entrega pieza="mockups">
Antes de la arquitectura y del código, enséñame 2 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores. Muéstralas en modo claro y oscuro.

Todas cubren:
- la lista de scripts, con uno que abre el proyecto, uno que llena la base de datos y uno de pruebas
- la primera vez que se corre uno, con lo que se revisa antes
- uno corriendo, uno que terminó bien y uno que falló, con el error a la vista y listo para copiar a un agente
- uno delicado, al confirmar
- uno que sigue abierto mientras uso otra sección u otro proyecto, y qué pasa al cerrar la ventana
- un proyecto sin scripts

Al terminar, recomienda una y dime por qué en pocas líneas. Detente y espera mi respuesta.

Lo que hagas va en su propia carpeta, dentro de `.ai-orchestra/mockups/`; si el proyecto no tiene `.ai-orchestra/`, en otra del proyecto. Antes de avisar, entrégalo con `ai-orchestra mockup`: así se ve en AI Orchestra, en Mockups. Esa orden sola, sin nada más, explica cómo.
</entrega>

<tarea>
Pon los dos en `mockups/scripts/`, con un `index.html` que los abra, y entrégalos en la Vitrina con `ai-orchestra mockup`.
</tarea>

<terminado-cuando pieza="revision-visual">
Antes de enseñármelo, revísalo tú.

Contesta esto:

- [ ] ¿Todo se lee bien, sin nada cortado ni encimado?
- [ ] ¿Se siente limpio, con lo importante primero?
- [ ] ¿Se entiende cómo usarlo sin explicación?
- [ ] ¿Los textos están correctos y abre sin errores?

Míralo en modo claro y oscuro. Pruébalo a 1440 × 900 y 900 × 600. Haz como máximo 10 capturas para revisar y no te quedes puliendo sin fin.
</terminado-cuando>

<tarea>
Al terminar, completa la fila de este encargo en `BITACORA.md`, con qué se hizo, el commit y lo que no probaste. Si no hay una fila para este prompt, agrégala.
</tarea>

<al-terminar>
Cuando termines este encargo, archiva su prompt con `ai-orchestra archive correr-scripts-del-proyecto`. Si falla, dímelo.
</al-terminar>
