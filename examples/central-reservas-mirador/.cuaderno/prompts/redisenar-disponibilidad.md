+++
formato = 1
titulo = "Rediseñar la pantalla de disponibilidad"
+++

Rediseña la pantalla de disponibilidad para que recepción vea de un vistazo qué habitaciones quedan libres esta semana.

```pieza mockups
cantidad = 3
modos = ["claro", "oscuro"]
capturas = 6
```

La pantalla actual está en `web/src/Calendario.tsx`. Conserva los atajos de teclado que ya usa recepción.

```pieza limites
```

```pieza terminado-cuando
condiciones = [
  "Lo puedo abrir y usar. Un plan o un mockup no cuentan.",
  "Se ve como el mockup aprobado.",
  "Recepción encuentra una habitación libre sin ayuda.",
]
```
