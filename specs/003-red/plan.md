# Implementation Plan: Una red como proyecto

**Branch**: `main` | **Date**: 2026-12-29 | **Spec**: [spec.md](spec.md)

## Summary

El núcleo aprende a leer y escribir `.ai-orchestra/red.toml`, a decir cómo estaba la red en una fecha, a guardar en esa computadora lo que se permite y lo que se leyó, y a armar y entender las órdenes. Solo la ventana se conecta: lo hace `terminal/`, con el SSH de la computadora. La pantalla suma una vista propia para los proyectos de red, con Plano y Carriles sobre los mismos datos.

## Technical Context

**Language/Version**: Rust, edición 2024. TypeScript con React 19 en `ui/`

**Primary Dependencies**: las de hoy. Ninguna nueva

**Storage**: lo anotado, en `.ai-orchestra/red.toml`; permisos, lecturas y lo último que corrió, en la carpeta personal

**Testing**: `cargo test`, `npm test` y uso real. Para conectarse, un servidor SSH de prueba en esta misma computadora y redes inventadas; nunca los equipos de la persona

**Target Platform**: Linux. Mac con el mismo código, sin probar. En Windows, en el navegador y en el teléfono solo se ve

**Constraints**: sin permiso no hay ninguna conexión; nada pide ni guarda contraseñas; la pantalla nunca manda una orden escrita por ella, salvo la que la persona escribe

## Constitution Check

| Principio | Cómo se cumple |
|---|---|
| I. La persona decide | Permiso por equipo y por acción; cada orden se ve antes de mandarla |
| II. Sin adivinar | Lo anotado y lo leído van aparte, y lo que falta dice «No se sabe» |
| III. Los secretos no salen | `BatchMode`: SSH se detiene en lugar de pedir una contraseña. Lo que se copia pasa por `secrets.rs` |
| IV. Lo del proyecto vive en el proyecto | Lo anotado viaja; permisos y lecturas, no |
| V. Por partes | Un commit por parte, con pruebas en verde |

**Cambian tres reglas de hoy**, las que dice la spec. La persona aprobó la spec y el mockup.

## El archivo

```toml
formato = 1

[red]
rango = "192.168.40.0/24"
salida = "192.168.40.1"
dns = "192.168.40.1"
presta = [100, 199]

[[equipo]]
nombre = "frambuesa"
tipo = "raspberry"
modelo = "Raspberry Pi 4"
direccion = "192.168.40.10"
asignada = "fija"
usuario = "casa"
conexion = "cable"
desde = "2023-06"

[[cambio]]
fecha = "2026-11-14"
equipo = "frambuesa"
deja = ["dns"]
empieza = ["git"]
usan_git = ["colibri"]
dns_queda_en = "router"
por_que = "Los repositorios estaban solo en colibri."
```

Todo lo que hace un equipo sale de los `[[cambio]]`, en orden. Un cambio nuevo se agrega al final; corregir una dirección toca solo ese renglón y respeta los comentarios. Los tipos de equipo y los servicios están en `config/red.toml`, no en el código.

## Decisiones

- **Un proyecto es una red si tiene `.ai-orchestra/red.toml`.** No hay otra marca.
- **Cuál equipo es esta computadora** no va en el archivo, que viaja: se sabe porque su nombre es el del sistema, o porque se creó aquí. Si no se sabe, ninguno lo es.
- **Conectarse no pasa por `requests/`,** como correr un script. Son comandos de la ventana; la pantalla manda el nombre del equipo y la huella de lo que se vio.
- **Un solo `ssh` por comprobación,** con todas las lecturas adentro. Las órdenes están en `config/red.toml` y son las que se enseñan.
- **Las opciones de SSH se ven en la orden.** `BatchMode=yes` evita que pida una contraseña y `ConnectTimeout=10`, que espere sin fin. Una huella distinta no conecta: es lo que SSH ya hace.
- **La dirección se valida** al leer y antes de usarla: solo letras, números, puntos, guiones y dos puntos, y no empieza con guion. Lo mismo el usuario y el servicio.
- **Buscar en la red** no entra a nadie: toca cada dirección y lee la tabla de vecinos del sistema. Solo si esta computadora está en ese rango.
- **Quién alcanza un puerto** sale de en qué dirección escucha. «Internet» se dice solo si desde aquí se pudo llegar por una dirección pública, o si está anotado que el router lo abre.
- **Un script en varios equipos** son varias terminales de `terminal/`, una por equipo, juntas en una pestaña.
- **Las terminales** son las de Scripts: la misma barra y las mismas pestañas en las dos vistas y en la sección Scripts.
- **La pantalla de una red es otra** (`ui/src/network/`), no la de los archivos. Comparte barra de arriba, Cuaderno, Propuestas, Ajustes, el renglón de Git y la terminal.
- **Las dos vistas usan los mismos bloques.** `ui/src/network/facts.ts` tiene los datos; la prueba dibuja las dos y busca cada dato en ambas.

## Cómo queda por dentro

| Parte | Nuevo |
|---|---|
| `config/red.toml` | Tipos de equipo, servicios con su unidad y su puerto, y con qué se lee |
| `core/src/network.rs` y `core/src/network/` | Leer y escribir, permisos, lecturas, órdenes, proyectos que dependen y avisos |
| `terminal/src/remote.rs` | Preguntar por SSH, tocar un puerto y buscar en la red |
| `requests/src/network.rs` | Ver, crear y anotar. **No se conecta** |
| `desktop/src/network.rs` | Permitir, comprobar, buscar, correr, abrir una terminal y reiniciar |
| `cli/src/network.rs` | `ai-orchestra network`: lo mismo en texto y con `--json` |
| `ui/src/network/` | Las dos vistas y lo que comparten |

## Distinto del mockup

- **Sin la tarjeta «Software» al empezar:** crear proyectos de software todavía no existe.
- **Las órdenes llevan las opciones de SSH,** y reiniciar usa `sudo -n`.
- **Señal, temperatura, certificado y fabricante** salen solo si el equipo o la computadora los sabe.

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| Cada sistema contesta distinto | Cada lectura es aparte: si una no se entiende, solo esa dice «No se sabe» |
| Un agente cambia la dirección anotada | La huella de lo que se vio incluye la orden completa; si cambia, no corre. El permiso vale para esa dirección y ese usuario |
| Detener no llega hasta allá | Lo dice: «No se sabe hasta dónde llegó» |

## Versión

Función nueva y compatible: segundo número, `0.13.0`. Lo decide la persona.
