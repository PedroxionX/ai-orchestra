+++
formato = 1
titulo = "Mockup de «Revisar la entrega»"
+++

Diseña **un solo mockup** de una sección nueva, «Revisar la entrega»: compara lo que pedí en un prompt con lo que hizo el agente. Hoy AI Orchestra ayuda antes del trabajo, pero no dice si se respetó el encargo.

Es una sola propuesta, bien resuelta. Donde la pieza `mockups` habla de varias y de recomendar una, haz solo esta y dime por qué la acomodaste así. No escribas código de la aplicación ni el diseño técnico todavía.

```pieza-propia contexto Cómo funciona
1. Al marcar un prompt como «usado», se guarda una huella de los archivos del proyecto.
2. Al terminar, el agente completa la fila de ese encargo en `BITACORA.md`: qué hizo, el commit y qué quedó sin probar. También contesta cada condición de `terminado-cuando`: cumplida o no, y cómo lo comprobó. Así nada se queda en «pendiente» esperando a que yo lo llene.
3. La sección junta tres cosas: los archivos que cambiaron desde la huella, lo que el agente contestó y la última corrida de pruebas.
4. Yo confirmo o marco lo que no quedó bien, y con eso se arma un prompt de corrección para copiar.
```

```pieza-propia restricciones Lo que la pantalla debe respetar
- Se distingue lo que comprobó la aplicación, como un archivo tocado que estaba en `no_tocar`, de lo que solo dice el agente.
- Si el agente no contestó algo, dice «El agente no lo contestó» y ofrece un texto para pedírselo. No me deja a mí el trabajo de llenarlo.
- La aplicación no ejecuta agentes ni pruebas, y no adivina. Si no puede saber quién hizo un cambio, porque también edité yo, lo dice.
- Si un límite no es una ruta, como «el menú», no se puede comprobar solo con los archivos: lo dice.
```

Lee antes `AGENTS.md`, `REGLAS.md` y, en `docs/diseno.md`, «Bitácora» y «Pruebas y TDD». Sigue el estilo de los mockups aprobados, sobre todo `mockup-bitacora-aprobado` y `mockup-pruebas-aprobado`. Usa datos inventados de un proyecto de `examples/`.

```pieza mockups
modos = ["claro", "oscuro"]
cubrir = [
  "una entrega con problemas: un archivo tocado que estaba en `no_tocar`, una condición sin cumplir y una prueba que antes pasaba",
  "una entrega en la que todo salió bien",
  "una entrega que el agente dejó sin contestar, con el texto para pedírselo",
  "el prompt de corrección, listo para copiar",
  "cómo se llega desde la Bitácora, con la fila que completó el agente",
]
```

Ponlo en `mockups/entrega/` y entrégalo en la Vitrina con `ai-orchestra mockup`.

```pieza revision-visual
modos = ["claro", "oscuro"]
tamanos = ["1440 × 900", "900 × 600"]
capturas = 8
```

Al terminar, completa la fila de este encargo en `BITACORA.md`, con qué se hizo, el commit y lo que no probaste. Si no hay una fila para este prompt, agrégala. No dejes nada en «pendiente».
