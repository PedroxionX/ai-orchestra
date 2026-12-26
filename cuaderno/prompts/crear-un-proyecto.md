+++
formato = 1
titulo = "Tres mockups para crear un proyecto nuevo"
+++

Quiero crear un proyecto desde AI Orchestra, no solo abrir uno que ya existe. El modo «Crear proyecto» me ayuda a decidir qué voy a hacer, con qué tecnologías y dónde debe funcionar, y deja la carpeta lista para que un agente empiece a construir.

En este encargo haz solo los mockups. No escribas código de la aplicación ni el diseño técnico.

```pieza-propia instrucciones Qué puedo configurar
- **Lo básico:** nombre, carpeta, de qué trata y qué tipo de proyecto es: página, aplicación de escritorio, de teléfono, comando, servidor, juego u otro.
- **Tecnologías:** lenguaje, pantalla, servidor, base de datos, pruebas y herramientas, solo lo que aplique a ese tipo. Puedo escribir una que no esté en la lista.
- **Compatibilidad:** sistemas, procesadores, navegadores o teléfonos, y versiones mínimas. Si dos decisiones chocan, me dice cuáles, por qué y qué puedo cambiar.
- **Forma de trabajar:** Git, licencia, versiones, idioma, bitácora, Spec Kit, TDD y las piezas que quiero desde el inicio.
- Nada me obliga a saberlo todo: puedo dejar algo en «que lo proponga el agente» o empezar con una combinación ya hecha.
```

```pieza-propia contexto Cómo se crea
1. Al final veo un resumen: las decisiones, cada archivo completo que se va a escribir y dónde. Nada se escribe hasta que acepto.
2. La aplicación crea la carpeta y sus documentos: la guía para agentes, el índice y las decisiones con su razón. Aprovecha lo que ya hace «Preparar el proyecto».
3. El código inicial lo hace mi agente, con un prompt que la aplicación arma con mis decisiones y deja listo para copiar.
```

```pieza-propia restricciones Lo que debe respetar
- La aplicación no llama a modelos, no ejecuta agentes, no instala nada y no se conecta a internet.
- Las tecnologías y sus reglas de compatibilidad son configuración, no código.
- No inventa compatibilidades. Distingue lo que sabe, y de cuándo es ese dato, de lo que el agente debe comprobar en la documentación oficial antes de construir.
- Cada proyecto nuevo empieza aislado: no lee ni copia nada de mis otros proyectos.
- Nunca pide ni guarda contraseñas o llaves.
- Si la carpeta ya existe y tiene algo, no lo pisa: lo dice y ofrece abrirla.
```

Lee antes `AGENTS.md`, `REGLAS.md` y, en `docs/diseno.md`, «Preparar un proyecto». Sigue el estilo de los mockups aprobados, sobre todo `mockup-aprobado` y `mockup-piezas-aprobado`. Usa proyectos inventados.

```pieza mockups
cantidad = 3
modos = ["claro", "oscuro"]
capturas = 12
cubrir = [
  "cómo se llega desde la pantalla de inicio y desde la columna de proyectos",
  "un proyecto sencillo, creado con pocas decisiones",
  "uno con más partes: aplicación de escritorio con base de datos, para Linux, Windows y Mac",
  "dos decisiones que chocan, y cómo se resuelve",
  "algo que no sé y dejo para que lo proponga el agente",
  "el resumen antes de aceptar, con los archivos completos",
  "el proyecto ya creado, con el prompt listo para copiar",
  "una carpeta que ya existe y tiene archivos",
]
detenerse = true
```

Pon los tres en `mockups/crear-proyecto/`, con un `index.html` que los abra.

```pieza terminado-cuando
condiciones = [
  "Los tres se abren desde Propuestas y se pueden recorrer de principio a fin, no son imágenes sueltas.",
  "Se leen bien a 1440 × 900 y a 900 × 600.",
  "Me dices qué reglas de `REGLAS.md` habría que cambiar o agregar, sin cambiarlas.",
  "La fila de este encargo en `BITACORA.md` dice qué se hizo, el commit y lo que no probaste. Si no hay una para este prompt, la agregas.",
]
```
