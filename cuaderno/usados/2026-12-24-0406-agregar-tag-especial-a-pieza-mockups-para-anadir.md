<tarea>
Quiero ver los mockups que hacen los agentes dentro de AI Orchestra, en una sección propia de Propuestas, sin abrirlos por fuera. Para eso, la pieza `mockups` lleva una marca especial que le dice a la aplicación que su resultado se ve en ese visor.

Va en dos etapas: primero los mockups del visor; con mi aprobación, el diseño técnico y el código.
</tarea>

<contexto titulo="Lo que ya existe">
- Hoy cada agente entrega sus mockups en un `index` propio, con el estilo de la aplicación que está diseñando. Eso me gusta y se queda.
- La bandeja solo recibe un archivo de texto por propuesta (`core/src/notebook/proposals.rs`). Un mockup puede ser una carpeta con imágenes y código.
- La ventana y el navegador bloquean hoy las páginas incrustadas y el código ajeno (`desktop/tauri.conf.json` y `server/src/lib.rs`).
</contexto>

<instrucciones titulo="Cómo debe ser el visor">
- Muestra el `index` del agente tal como lo hizo, con el estilo de la aplicación que se está diseñando. AI Orchestra solo pone el marco alrededor.
- No depende de una tecnología. HTML, voxeles o React Native son ejemplos de lo que podría llegar, no la lista de lo que se acepta. Agregar otro tipo no debe obligar a rehacer el visor.
- Si algo no se puede ver ahí, lo dice y ofrece otra forma de verlo. Nunca queda un cuadro vacío.
- La marca es configuración de la pieza: otra pieza también podría llevarla. El código no busca el nombre `mockups`.
- Un mockup es código ajeno: se abre aislado, sin internet y sin alcanzar mis archivos ni los permisos de AI Orchestra.
</instrucciones>

<tarea>
## Etapa 1: mockups del visor
</tarea>

<entrega pieza="mockups">
Antes de la arquitectura y del código, enséñame 3 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores.

Todas cubren:
- la sección de mockups dentro de Propuestas, con mockups de los tres proyectos de abajo
- un mockup abierto en el visor, y cómo se pasa de una de sus opciones a otra
- un mockup que no se puede ver ahí

Al terminar, recomienda una y dime por qué en pocas líneas. Detente y espera mi respuesta.
</entrega>

<tarea>
Cada propuesta usa muestras de los tres. Son solo ejemplos: AI Orchestra no está amarrado a estos proyectos ni a sus tecnologías, y el visor debe servir igual para cualquier otro.

- **Trompo Tycoon**, mi juego de la taquería (`~/git/trompo-tycoon`): `docs/02-arte/mockups/tarja/`, una página con imágenes; `docs/02-arte/mockups/construccion/`, con voxeles; y el del mandado, hecho en Godot (commit `f883b58`), como el que no se abre como página.
- **AI Orchestra**: el de las pantallas para teléfono, en la etiqueta `mockup-telefono-aprobado`.
- **Dicta** (`~/git/Dicta`): `docs/diseno-final.html`.

## Etapa 2: construirlo

Con el mockup aprobado, escribe en `docs/diseno.md` cómo entrega un agente un mockup, cómo se aísla y cómo se agrega otro tipo. Enséñamelo antes de programar.
</tarea>

<restricciones pieza="limites">
Haz lo que pido y nada más. No toques Trompo Tycoon ni Dicta: solo se leen.

Si dudas entre dos caminos, muéstrame ambos con su costo y tu recomendación.
</restricciones>

<terminado-cuando pieza="terminado-cuando">
Está terminado cuando:

- Un agente entrega un mockup siguiendo solo la pieza y la guía del cuaderno, y aparece en su sección de Propuestas.
- Las muestras de los tres proyectos se abren en la ventana y en el navegador, con su propio estilo. La de Godot dice por qué no se ve ahí y qué hacer.
- Una prueba comprueba que un mockup no puede leer archivos del proyecto, llamar a AI Orchestra ni conectarse a internet.
- También se abre un mockup de un proyecto distinto a esos tres, sin cambiar código. Ni el código ni las piezas mencionan a Trompo Tycoon, Dicta o sus tecnologías como casos especiales.
- Las propuestas de texto siguen funcionando igual.
</terminado-cuando>
