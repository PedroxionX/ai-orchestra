# Reglas y decisiones

Cada regla vive solo aquí. Si algo cambia, se edita la regla; el historial queda en [BITACORA.md](BITACORA.md).

## Producto
- La aplicación nunca ejecuta agentes ni llama a modelos de IA. Todo se comunica por archivos.
- Un proyecto se abre en solo lectura. Nada se escribe en él sin aprobación. Escoger «Traer: automático» es la aprobación para lo que llegue de Git, y vale solo para `.ai-orchestra/` de ese proyecto, en esa computadora. En un equipo de una red tampoco cambia nada sin que la persona vea la orden y la acepte; en su terminal escribe ella.
- De un proyecto se pueden corregir sus `.md`, y nada más. Antes de guardar se ve qué archivo es y qué cambia; si cambió por fuera, no se pisa. Las piezas y los prompts se editan en el Cuaderno.
- No muestra archivos con secretos. Solo se conecta para tres cosas:
  - Actualizarse, únicamente a GitHub y cuando una persona lo pide: con `ai-orchestra update` o con el botón «Actualizar AI Orchestra» de la ventana. Nunca busca por su cuenta, y desde el navegador no se puede.
  - Entrar por SSH a los equipos de un proyecto de red, solo los que la persona permitió en esa computadora y cuando ella lo pide. Usa la sesión SSH que ya tiene: nunca pide, enseña ni guarda contraseñas o llaves. Buscar qué hay en la red también espera a que lo acepte.
  - Mantener al día `.ai-orchestra/` con Git, solo en los proyectos donde una persona lo prendió. Sube únicamente esa carpeta, al repositorio que el proyecto ya tiene y con la sesión de Git de la computadora. Nunca fuerza, y apagado no ejecuta Git. Se maneja desde la computadora donde está el proyecto, no desde otro dispositivo.
- En el navegador responde solo a esta computadora, con llave y dentro de la carpeta indicada. Con `ai-orchestra web --devices` también a los dispositivos de la misma persona, por Tailscale: lo que ven viaja cifrado entre ellos, y cada uno se acepta antes en la terminal. Nunca se abre a internet.
- Tipos de archivo, piezas y opciones son configuración, no código.
- Lo que trae la aplicación sirve para cualquier proyecto. Lo propio de un proyecto inventado vive solo en `examples/`, en las pruebas y en los documentos.
- Las instrucciones que están fuera del proyecto, como `~/.claude/CLAUDE.md`, se muestran en solo lectura, marcadas y con un permiso que se da una vez.
- Si el proyecto no tiene cuaderno, las propuestas de agentes van a la bandeja personal.
- Lo de la aplicación vive en `.ai-orchestra/`, dentro del proyecto. Lo guardado con el nombre anterior, `.cuaderno/`, sigue abriendo y se muda solo con permiso.
- El índice dice dónde trabajar por tarea y cabe en una pantalla. Lo que detecta la aplicación dice de dónde sale; lo que no encontró, lo dice. Un límite solo lo pone una persona o una guía del proyecto.
- Un agente propone cambios a piezas, prompts, índice y contexto con `ai-orchestra propose`; una persona los compara y decide. La guía para hacerlo es `config/CUADERNO.md`, y se cambia ahí: `init` copia ese archivo. La de `.ai-orchestra/cuaderno/` es su copia en este repositorio.
- Un mockup es código ajeno: se abre aislado, sin internet, sin leer nada que no se haya entregado y sin poder pedirle nada a la aplicación. `npm run test:isolation` lo comprueba en Chrome y en la ventana.
- Un mockup se ve tal como lo hizo el agente; la aplicación solo pone el marco. Si no se puede ver, dice por qué y qué hacer: nunca queda un cuadro vacío.
- Qué pieza se ve en la vitrina lo dice su encabezado, y qué tipos de archivo se pueden mostrar, `config/vitrina.toml`. El código no busca nombres.
- Los archivos de Spec Kit y las specs se leen, no se modifican: marcar tareas le toca al agente. Lo que no se pueda saber con ellos se dice así, no se adivina. Sus rutas y nombres están en `config/spec-kit.toml`.
- Qué secciones salen en la barra de arriba, y en qué orden, lo escoge la persona en Ajustes. Vale para todos sus proyectos. Proyecto siempre está, y apagar una no borra nada.
- El diagrama de arquitectura se guarda en `.ai-orchestra/arquitectura.toml` y se versiona, igual que el índice, el contexto, las piezas, los prompts y los mockups. No se rehace: se corrige cuando una de sus fuentes cambia.
- Los mockups se guardan en `.ai-orchestra/mockups/`, cada uno en su carpeta. Si el proyecto no tiene `.ai-orchestra/`, en otra carpeta suya.
- Los mockups tienen su sección, Mockups. En Propuestas solo están los textos por aceptar.
- Corregir un mockup es hacer su versión siguiente, no otro mockup. Las anteriores se conservan con sus comentarios, y el agente dice qué hizo con cada punto.
- Un mockup descartado se queda en la biblioteca con su razón y se puede recuperar.
- Las specs se quedan en `specs/` y `.specify/`, y viajan con el código, como espera Spec Kit: no se mueven ni se copian a `.ai-orchestra/`. El índice lleva a ellas y, con la sincronización prendida, la aplicación avisa cuáles no están en línea. Subirlas le toca a la persona.
- La sección Specs sale solo en los proyectos que usan Spec Kit, y se apaga en Ajustes.
- Lo que una persona escribe sobre un proyecto vive en su `.ai-orchestra/`: comentarios de specs, cambios de TDD, mockups y corridas. En la carpeta personal queda solo lo de esa computadora, como la apariencia, los permisos, los dispositivos y la vista del lienzo, y lo de proyectos que no tienen `.ai-orchestra/`. Al abrir uno que ya la tiene, lo suyo se muda y no se borra nada. Las guías del proyecto, como `AGENTS.md`, `CLAUDE.md` y `BITACORA.md`, siguen en su lugar.
- Un comentario cuya línea cambió no va en el prompt hasta que la persona lo confirme.
- El trabajo de un proyecto, sus HU, épicas, tareas y fallas, vive en `.ai-orchestra/trabajo/`, un archivo por tarjeta. Un agente propone tarjetas y mueve las aceptadas hasta el estado que la persona escogió; pasar a terminado le toca solo a ella. Specs, prompts, mockups y cambios de TDD se enlazan, no se copian, y la bitácora sigue siendo el registro.
- Una red es un proyecto con `.ai-orchestra/red.toml`. Lo anotado viaja con él; los permisos, lo leído de cada equipo y lo último que corrió se quedan en esa computadora. Lo anotado y lo leído nunca se mezclan, y lo que no se sabe se dice.
- Plano y Carriles enseñan los mismos datos de una red. Uno nuevo se agrega a las dos en el mismo cambio, y una prueba las compara.
- Una HU terminada no termina su spec, ni al revés: cada una dice cómo va la otra.
- La sección Pruebas sale solo en los proyectos con código, y se apaga en Ajustes. Si no se sabe qué prueba cuida un archivo, dice «Ninguna prueba lo nombra», no que le falte.
- La aplicación corre las pruebas solo si una persona corre su script, o un agente con permiso. Cómo salieron lo sigue leyendo del reporte que deja la herramienta o de lo que escribió en la terminal, nunca de lo que un agente cuente. Lo que no se entiende se guarda tal cual y se dice.
- Un script del proyecto corre solo desde la ventana y cuando una persona lo pide, o un agente si ella lo permitió en esa computadora. Antes de la primera vez, y si cambió, se enseña completo. Lo que escribe no se guarda sin pedirlo. En otro equipo, solo la persona: un agente puede proponerlo y ella lo acepta cada vez.
- La terminal es de la persona: lo que escribe ahí corre sin preguntar, también un script delicado, y la pantalla no lo avisa. Los agentes no la usan.
- En TDD, el paso de un cambio sale de las corridas, no de lo que diga un agente. Si no se sabe cuál es su prueba, se le pide a la persona. Terminarlo también le toca a ella.
- `.ai-orchestra/` viaja completa entre computadoras: si una persona prendió la sincronización, se sube todo lo que tiene, menos lo que parece un secreto y lo que la aplicación escribe para sí misma, como `pruebas/huella-*.json`.
- Cada corrida se guarda en `.ai-orchestra/pruebas/`; sin esa carpeta, en la personal. Es lo único que se escribe ahí sin preguntar, como la bandeja de propuestas. Cómo se le pide su reporte a cada herramienta está en `config/tecnologias.toml`.
- Preparar un proyecto agrega, nunca reemplaza, y no escribe nada distinto a lo que se mostró. La única excepción es la guía del cuaderno, `CUADERNO.md`: si es la copia de una versión anterior y nadie la cambió, ofrece actualizarla.
- Un agente escribe lo que va a proponer en `.ai-orchestra/borradores/`.
- `ai-orchestra check` solo mira: no escribe, no corrige y no ejecuta nada, tampoco Git. Falla si hay algo roto; lo demás lo avisa y una persona decide. `push-release.sh` lo corre antes de subir.
- Lo que se ve en pantalla también existe en texto que un agente pueda leer.
- Lo que se copia lleva cada parte en una etiqueta en español que dice qué es. Nunca cambia lo que escribió la persona. La única excepción es el comando de un prompt, como `/speckit-plan`: va primero y sin etiqueta, porque si no el agente no lo reconoce.

## Pantallas
Mockups aprobados, en las etiquetas `mockup-aprobado`, `mockup-piezas-aprobado` (piezas con propósito, resultado por secciones, índice y preparar el proyecto), `mockup-bitacora-aprobado`, `mockup-estructura-aprobado`, `mockup-editor-aprobado`, `mockup-vitrina-aprobado`, `mockup-specs-aprobado`, `mockup-pestanas-aprobado`, `mockup-pruebas-aprobado`, `mockup-git-aprobado`, `mockup-biblioteca-aprobado` y `mockup-marca-aprobado`. Base visual: la propuesta **Mesa**. Las vistas se alternan con una barra abajo, al centro.

| Pantalla | Vistas |
|---|---|
| Escoger proyecto | Hilo |
| Archivo de contexto | Lienzo (Mesa) y Lectura (Hilo) |
| Índice y preparar el proyecto | Índice |
| Carpeta e instrucciones | Lienzo (Mesa), Cuadros (Taller) y Lectura (Hilo) |
| Armar un prompt | Lienzo (Mesa), Documento (Taller) y Bitácora |
| Revisar una propuesta | Mesa |
| Ver mockups | Vitrina |
| Arquitectura | Hilo |
| Specs de Spec Kit | Recorrido, Lista y Lado a lado |
| Pruebas y TDD | Corridas, Código y TDD |
| Varios proyectos abiertos | Columna |
| `.ai-orchestra/` al día con Git | Renglón |
| Scripts y terminal | Tablero |
| Trabajo | Columnas, Mesa y Lista |
| Una red | Plano y Carriles |

- Insertar una pieza es parte de armar un prompt, no otra pantalla. El panel de piezas cambia y el texto no se mueve.
- Cada pieza muestra qué es con ícono, nombre y color, siempre los tres. Una pieza se puede escribir en el prompt sin catálogo ni campos.
- Una pieza nunca obliga a escoger: cualquier opción se puede dejar vacía y, si sugiere valores, se puede escribir otro. Es obligatoria solo la opción sin la que la pieza no diría nada.
- El Markdown se lee y se escribe con formato, con el mismo editor en todas las pantallas. Lo que se guarda es el texto exacto, y siempre se puede ver. Abrirlo no cambia nada, y lo que no se puede mostrar con formato, como un comentario, se ve tal cual: nada queda escondido.
- Un archivo que se suelta en el Cuaderno queda en su propio bloque, marcado como externo y con forma de hoja, no de pieza. Volverlo texto, «Descomprimir», es opcional. Si ya está en el proyecto, el prompt lleva solo su ruta.
- Un archivo se suelta solo donde se está escribiendo: un prompt, una pieza, un `.md` del proyecto que se edita y «Lee antes» del índice. En los demás lugares la pantalla dice por qué no. Entran archivos de texto de hasta 256 KB, nunca los que pueden tener secretos, y el original no se toca.
- Cada tipo de archivo se distingue por silueta, ícono y color. Las clases llevan además la marca de su lenguaje.
- Los datos UML se prenden y se apagan.
- El panel derecho del lienzo se oculta y vuelve con su botón, en la barra izquierda. En Cuadros siempre se ve.
- Al elegir un archivo de código en el lienzo, el panel abre en Estructura: un árbol en el orden del archivo. Elegir algo lleva a su línea. Detalles queda en la otra pestaña.
- El lienzo es propio. Si hay muchas conexiones, se ven solo las del cuadro elegido y la pantalla lo dice.
- El diagrama de arquitectura lo hace un agente, por fuera; la aplicación lo muestra y avisa si una de sus fuentes cambió. Cada parte propia y cada versión se comprueban contra un archivo del proyecto.
- Pensada para pantallas de alta resolución.
- En modo oscuro ningún archivo se muestra con fondo claro.
- Hay paletas opcionales: Laguna (inicial), Cobalto, Ciruela y Grafito.

## Marca
- Es «Calderón»: el signo que detiene a la orquesta hasta que quien dirige da la entrada. Se aprobó el 2026-12-27.
- Vino `#64122F` sobre claro y en el fondo del icono; rosa palo `#F7DFD8` sobre oscuro y en el icono. Sin efectos ni degradados.
- El icono de 16 y el de 32 píxeles tienen su propio dibujo: no se encoge el grande.
- El nombre va en trazos, a partir de Gloock, de licencia SIL Open Font 1.1. No se escribe con otra letra.

## Versiones de un prompt
- Al aceptar una propuesta, la versión anterior se borra de la carpeta por completo. La pantalla lo avisa antes de aceptar. Si `.ai-orchestra/` se mantiene al día con Git, sigue en su historial.
- Un prompt usado se archiva cuando el agente termina o al marcarlo como usado, no al copiarlo. Nunca se mueve ni se borra, y los que se conservan no se archivan.
- Un prompt marcado como «usado» guarda el texto exacto que se copió, con o sin etiquetas, y no cambia. Se sube solo con la sincronización de `.ai-orchestra/`.
- Marcarlo lo anota en el `BITACORA.md` del proyecto, con enlace al prompt. La aplicación no lleva otro registro aparte ni toca el resto del archivo.

## Idioma
- El código va en inglés: nombres, comentarios, pruebas, archivos y carpetas de código.
- En inglés también el comando de terminal y el instalador: órdenes, opciones, mensajes y datos de `--json`.
- En español: los textos de la ventana, los documentos y los archivos de configuración que escriben las personas, como `ajustes.toml`.
- Los `.md` que la aplicación escribe en un proyecto van en español, o en inglés si su `ajustes.toml` dice `idioma = "en"`. Cambiarlo no traduce ni toca lo que ya está escrito. Los nombres de archivos y de opciones no cambian con el idioma.

## Forma de trabajar
- Respuestas en español, cortas y sin tecnicismos innecesarios.
- Se hace lo pedido y nada más. Las ideas extra se proponen aparte.
- Sin subagentes sin permiso.
- Al cerrar cada parte se hace commit, sin preguntar cada vez y solo con las pruebas en verde. **No se hace push.**
- Subir a GitHub y publicar versiones lo hace PedroxionX con `./push-release.sh`. Un agente lo ejecuta solo si se lo pide en ese momento.
- Cuidar el gasto de tokens: leer solo lo necesario y hacer pocas rondas de retoques.
- Lo que quedó a medias o sin probar se dice en la primera línea.
- Se trabaja por etapas y se espera aprobación entre una y otra. Con la aprobación se sigue a la siguiente sin volver a preguntar.
- Al terminar cada encargo se propone si sube la versión, y PedroxionX decide. Cómo se numera está en [VERSIONADO.md](VERSIONADO.md).
- Cada encargo deja sus commits y una fila en la bitácora, con el prompt sanitizado.
- Los commits llevan de autor a PedroxionX, con el correo privado de GitHub.
