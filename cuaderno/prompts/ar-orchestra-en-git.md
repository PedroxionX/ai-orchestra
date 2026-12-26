+++
formato = 1
titulo = "Mantener .ai-orchestra al día con Git, sin hacer pull"
+++

Quiero que AI Orchestra mantenga al día la carpeta `.ai-orchestra/` con Git, sin que yo tenga que hacer pull y sin traer el resto del proyecto si no quiero. Que se vea y se maneje en una barra en la parte inferior, como la de Tolaria.

En este encargo haz solo los mockups. No escribas código de la aplicación ni el diseño técnico.

```pieza-propia instrucciones Cómo debe funcionar
- **Se prende y se apaga** con un solo control. Apagada, la aplicación no usa Git ni se conecta por esto.
- **Una sola carpeta para todas las ramas:** prompts, piezas e índice son los mismos en cualquier rama. Cambiar de rama no los cambia.
- **Traer y subir se configuran por separado:** cada uno puede ser automático, con un botón o nunca.
- **Qué se trae:** solo `.ai-orchestra/` o todo el proyecto. Al inicio, solo la carpeta.
- **La barra de abajo** dice de un vistazo si está al día, qué falta traer o subir y si algo falló. Desde ahí se actúa y se llega a la configuración.
```

```pieza-propia restricciones Lo que debe respetar
- Con «solo la carpeta», no cambia ningún otro archivo, ni la rama en la que estoy, ni lo que tengo sin guardar en Git.
- Nunca pisa un cambio en silencio. Si lo mío y lo de GitHub chocan, muestra las dos versiones y yo decido.
- `propuestas/`, `usados/`, `vitrina/` y `pruebas/` siguen sin subirse.
- Usa la sesión de Git que ya tiene la computadora. No pide ni guarda contraseñas o llaves.
```

Lee antes `AGENTS.md`, `REGLAS.md` y, en `docs/diseno.md`, lo que dice de Git. Sigue el estilo de los mockups aprobados, sobre todo `mockup-aprobado` y `mockup-pestanas-aprobado`; las vistas ya se alternan con una barra abajo, al centro, y la nueva debe convivir con ella. De Tolaria, revisa cómo es su barra en https://github.com/refactoringhq/tolaria: toma la idea, no la copies. Usa proyectos inventados.

```pieza mockups
cantidad = 2
cubrir = [
  "prenderla por primera vez y configurarla",
  "todo al día",
  "llegó algo nuevo de GitHub",
  "tengo cambios sin subir, con subida automática y con botón",
  "un choque entre dos versiones, y cómo se resuelve",
  "sin internet o sin permiso para subir",
  "un proyecto sin Git o sin un repositorio en línea",
  "apagada",
]
detenerse = false
```

Ponlos en `mockups/git/`, con un `index.html` que los abra.

```pieza terminado-cuando
condiciones = [
  "Los dos se abren desde Propuestas y se pueden recorrer, no son imágenes sueltas.",
  "Me dices en pocas líneas cómo se lograría una sola carpeta para todas las ramas, y qué pasa con quien clona el proyecto sin AI Orchestra.",
  "Me dices qué reglas de `REGLAS.md` habría que cambiar, sin cambiarlas. Al menos la de internet: hoy la aplicación solo se conecta para actualizarse y cuando una persona lo pide.",
  "La fila de este encargo en `BITACORA.md` dice qué se hizo, el commit y lo que no probaste.",
]
```
