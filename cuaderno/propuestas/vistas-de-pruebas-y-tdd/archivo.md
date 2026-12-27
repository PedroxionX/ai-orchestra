+++
formato = 1
titulo = "Vistas de Pruebas y TDD, con las piezas tdd y sdd"
+++

Agrega a AI Orchestra dos vistas, Pruebas y TDD, y dos piezas, `tdd` y `sdd`. Quiero que ayuden a construir proyectos y a depurarlos.

La referencia es la sección Specs, que es la de SDD: enseña cómo va cada cosa, dice qué sigue y por qué, arma el texto para el agente y se apaga en Ajustes. Las nuevas hacen lo mismo, pero adaptadas a lo suyo: no copies de Specs lo que ahí no sirva.

- **Pruebas:** qué pruebas tiene el proyecto, qué comprueba cada una, cómo salió la última vez y cuáles fallan. Con una que falla se arma el texto para que el agente la corrija.
- **TDD:** en qué paso va cada cambio: escribir una prueba que falle, hacer que pase u ordenar el código. Dice qué sigue y arma el texto de ese paso.
- **Piezas:** cada una le explica al agente cómo trabajar así, tanto para construir algo nuevo como para depurar una falla. Con `tdd`, depurar empieza por una prueba que repita la falla; con `sdd`, por comparar lo que pasa con lo que dice la spec. Sirven en cualquier proyecto, también sin Spec Kit.

AI Orchestra no corre las pruebas. Las corre el agente o la persona, y la aplicación lee los resultados que quedan en archivos. Si no hay, o son de antes del último cambio, lo dice; no lo adivina.

Antes de empezar, lee `REGLAS.md` y la parte «Specs» de `docs/diseno.md`. Para los mockups y para probar usa `examples/central-reservas-mirador`, que ya tiene pruebas en Java, Python y TypeScript.

```pieza mockups 2
cubrir = [
  "Las dos vistas, Pruebas y TDD, y cómo se pasa de una a otra.",
  "Una prueba que falla, desde que la veo hasta que copio el texto para el agente.",
  "Un proyecto sin pruebas y uno sin resultados todavía.",
]
```

Cuando escoja una, escribe el diseño técnico en `docs/diseno.md` y espera mi visto bueno. Después construye por partes.

```pieza limites
no_tocar = ["la sección Specs ni las piezas que ya existen"]
```

```pieza terminado-cuando
condiciones = [
  "Puedo abrir y usar las dos vistas con pruebas que pasan, con pruebas que fallan y sin resultados. Un plan o un mockup no cuentan.",
  "La terminal da la misma información y los mismos textos que la pantalla.",
  "`tdd` y `sdd` salen en `ai-orchestra pieces`, y cada una sirve para construir y para depurar.",
]
```
