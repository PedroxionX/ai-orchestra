+++
formato = 1
nombre = "partir-en-tarjetas"
descripcion = "Convertir una idea, una spec o un mockup en tarjetas de Trabajo"
proposito = "instrucciones"
principal = "origen"

[opciones.origen]
etiqueta = "De dónde salen"
tipo = "texto"
ejemplo = "specs/002-trabajo/spec.md"
frase = "Salen de esto: {{origen}}."

[opciones.maximo]
etiqueta = "Máximo de tarjetas"
tipo = "numero"
minimo = 1
frase = "Propón {{maximo}} como máximo; si hacen falta más, dime cuáles dejaste fuera."

[opciones.epica]
etiqueta = "Épica"
tipo = "texto"
ejemplo = "Reservas en línea"
frase = "Van en la épica «{{epica}}», con `--epic`. Si no existe, no la inventes: propónlas sin épica y dímelo, porque crearla me toca a mí."
+++

Parte el trabajo en tarjetas y proponlas en AI Orchestra. No empieces a hacerlas. {{origen}} {{maximo}}

1. Mira con `ai-orchestra work` las que ya hay. No repitas ninguna; si una se parece, dímelo.
2. Cada tarjeta es algo que se puede terminar y revisar por separado. El título dice qué se logra, no qué archivos se tocan.
3. Escoge su tipo: `story` si cambia algo para quien usa el proyecto, `task` si es trabajo interno y `bug` si algo no funciona como debe.
4. Ponle de uno a cinco criterios que se puedan comprobar con un sí o un no. Lo que no se sabe va como duda en `--about`, no inventado.
5. Proponlas en el orden en que conviene hacerlas:

```bash
ai-orchestra work --title "…" --kind story --about "…" --criterion "…" --criterion "…" --reason "por qué hace falta" --author "tu nombre"
```

{{epica}}

No escribas directo en `.ai-orchestra/trabajo/`. Al terminar, dime cuáles propusiste, cuál haría primero y qué dudas quedan. Yo decido cuáles acepto, en Trabajo.
