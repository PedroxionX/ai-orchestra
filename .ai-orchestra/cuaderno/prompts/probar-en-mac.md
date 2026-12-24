+++
formato = 1
titulo = "Probar e instalar en Mac"
+++

Confirma que AI Orchestra compila, pasa sus pruebas y se instala en Mac, y déjalo publicado para quien use Mac. Se ha hecho y probado en Linux; en Mac ya se abrió, pero nadie lo ha revisado con orden.

Trabaja en esta Mac, en `main` y con lo último de GitHub. Lee primero `AGENTS.md` y `REGLAS.md`.

```pieza-propia instrucciones Qué hacer
1. **Anota el equipo:** versión de macOS, procesador, Rust y Node. Si falta una herramienta, pregúntame antes de instalarla.
2. **Corre todas las pruebas**, las mismas que `check` en `push-release.sh`. Arregla lo que falle solo en Mac sin cambiar cómo funciona en Linux, y agrega una prueba de cada arreglo.
3. **Arma el instalador** en `installer/mac/pack.sh`, siguiendo a `installer/linux/pack.sh`: un `.dmg` llamado `ai-orchestra-VERSIÓN-macos-PROCESADOR.dmg`, con las licencias y sin rutas de esta computadora. `docs/instalar.md` tiene los pasos escritos sin probar: corrige lo que no sea cierto. Incluye también el comando `ai-orchestra`, o una forma sencilla de instalarlo.
4. **Instálalo como lo haría otra persona**, desde el `.dmg`. Abre un proyecto de `examples/`, arma y copia un prompt, manda una propuesta con el comando y acéptala, corrige un `.md`, y mira claro y oscuro. Con una corrección a medias, cierra la ventana y sal con ⌘Q: las dos veces debe preguntar antes de perderla. Después quítalo y comprueba que los prompts y piezas se quedan.
5. **Haz que `push-release.sh` funcione en Mac:** que agregue el `.dmg` a una versión ya publicada sin tocar el archivo de Linux, y que `SHA256SUMS.txt` conserve su renglón. Hoy, para publicar, solo acepta Linux.
6. **Actualiza los documentos:** en `README.md`, cómo se instala en Mac y qué falta; en `docs/instalar.md`, los pasos reales y con qué equipo se probó cada cosa; en `BITACORA.md`, la fila de este encargo.
```

```pieza-propia restricciones Cuidado con esto
- En esta Mac ya se usa la aplicación. Prueba con una copia de los ejemplos y con `HOME` y `XDG_DATA_HOME` aparte; no abras, muevas ni borres mis prompts y piezas de `~/.local/share/ai-orchestra`.
- Sin firma de Apple, macOS avisa que el autor es desconocido. No compres ni uses certificados: explica en `docs/instalar.md` cómo abrirla, con los pasos que de verdad funcionaron.
- No subas datos personales, contraseñas ni rutas de esta computadora.
```

```pieza-propia entrega Qué puedes subir
Este encargo sí te autoriza a subir, sin preguntar otra vez:

- Los commits a `main`, con las pruebas en verde. Si GitHub tiene cambios nuevos, intégralos primero, sin forzar ni reescribir el historial.
- El `.dmg` a la última versión publicada, y una línea en sus notas que diga que ya hay para Mac. Solo si se armó con el código exacto de su etiqueta, más los archivos del instalador.

Si para Mac tuviste que cambiar el código de la aplicación, no lo subas a esa versión: deja los commits y propónme un número nuevo.
```

```pieza terminado-cuando
condiciones = [
  "Todas las pruebas pasan en Mac, y lo que cambiaste no afecta a Linux.",
  "La aplicación y el comando se instalan desde el `.dmg` descargado de GitHub, abren y se pueden quitar.",
  "`README.md` y `docs/instalar.md` dicen lo que se comprobó y en qué equipo, y nada que no se haya probado.",
]
```

Al terminar dime, en pocas líneas y con lo que no probaste primero, qué falló, qué arreglaste y dónde está el instalador.
