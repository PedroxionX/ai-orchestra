+++
formato = 1
titulo = "Dos mockups para administrar una red como proyecto"
estado = "archivado"
+++

AI Orchestra administra hoy proyectos de software. Quiero que también pueda administrar una infraestructura de red, como la de mi casa, aunque no sea un «proyecto» en sentido estricto: sus equipos, qué hace cada uno, cómo se conectan y qué ha cambiado.

En este encargo haz solo los mockups. No escribas código de la aplicación ni el diseño técnico, ni cambies `REGLAS.md`.

```pieza-propia contexto Mi caso
- Una Raspberry que fue NAS y luego DNS. Hoy guarda los repositorios Git de algunos proyectos, y solo los uso desde una laptop.
- Varias PC, una Mac y un VPS.
- Vercel, a veces, para ciertos servicios: no es un equipo mío, pero es parte de la red.

Lo que un equipo hace cambia con el tiempo, y un proyecto de software puede depender de uno de ellos.
```

```pieza-propia restricciones Hasta dónde llega la aplicación
- Yo decido cuánto puede hacer: solo mostrar lo anotado, comprobar cómo está un equipo o también actuar en él, por ejemplo reiniciar un servicio. Empieza en lo mínimo, y siempre se ve qué permití y cómo quitarlo.
- Antes de actuar veo qué va a hacer y en qué equipo, y lo acepto. Nada se ejecuta porque lo pida un agente o un archivo.
- Se distingue lo anotado de lo comprobado, y de cuándo es cada dato. Lo que no se sabe se dice así.
- No muestra ni guarda contraseñas o llaves.
- Los proyectos de software siguen funcionando igual. Un proyecto de red no enseña secciones que no le sirven, como Pruebas.
- Red es la primera categoría nueva, no la única posible: deja lugar para otras, sin diseñarlas.
```

Lee antes `AGENTS.md` y `REGLAS.md`. Sigue el estilo de los mockups aprobados, sobre todo `mockup-aprobado` y `mockup-pestanas-aprobado`. Usa una red parecida a la mía, con nombres y direcciones inventados.

```pieza mockups
cantidad = 2
cubrir = [
  "cómo se empieza un proyecto de red y cómo se distingue de uno de software en la columna",
  "la red completa: equipos, servicios externos y conexiones",
  "un equipo: qué hace hoy, qué hizo antes y qué proyectos dependen de él",
  "anotar un cambio, como pasar la Raspberry de DNS a servidor de Git",
  "escoger cuánto puede hacer la aplicación",
  "una acción en un equipo: lo que se revisa antes, cuando sale bien y cuando falla",
  "un equipo que no responde",
]
```

Ponlos en `.ai-orchestra/mockups/red/`, con un `index.html` que los abra, y entrégalos con `ai-orchestra mockup`.

```pieza terminado-cuando
condiciones = [
  "Los dos se pueden recorrer, no son imágenes sueltas, y se leen bien a 1440 × 900 y a 900 × 600.",
  "Me dices qué reglas de `REGLAS.md` habría que cambiar y cómo quedarían, al menos la de internet y la de solo lectura.",
  "La fila de este encargo en `BITACORA.md` dice qué se hizo, el commit y lo que no probaste. Si no hay una, la agregas.",
]
```
