# Guía para agentes

Aplicación local para ver qué contexto recibe un agente y armar prompts con piezas reutilizables.

- Antes de cambiar algo, lee [REGLAS.md](REGLAS.md): decisiones tomadas y forma de trabajar.
- Al terminar un encargo, agrega una fila a [BITACORA.md](BITACORA.md).
- La referencia visual es el mockup aprobado. Está en la etiqueta `mockup-aprobado`; para abrirlo: `git show mockup-aprobado:mockups/combinado.html > /tmp/mockup.html`.
- El diseño técnico aprobado está en [docs/diseno.md](docs/diseno.md). Se construye por partes; cada una se muestra antes de seguir.
- Pruebas del núcleo: `cargo test -p nucleo`. Para ver lo que entiende de un proyecto: `cargo run --release --example mapa -- carpeta`.
- Los errores de `ejemplos/` (enlaces rotos, guías sin leer) son a propósito: las pruebas los buscan.
