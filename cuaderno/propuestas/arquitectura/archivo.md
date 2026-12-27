formato = 1

[[capas]]
nombre = "Quién lo usa"
descripcion = "La aplicación nunca ejecuta agentes: se comunican por archivos y por el comando."

[[capas]]
nombre = "Entradas"
descripcion = "Sin reglas propias: todas piden lo mismo al núcleo."

[[capas]]
nombre = "Reglas"
descripcion = "Todo lo que decide la aplicación está aquí."

[[capas]]
nombre = "Datos"
descripcion = "Archivos de texto. No hay base de datos."

[[capas]]
nombre = "Fuera"
descripcion = "Solo se conecta a internet para actualizarse y para mantener al día .ai-orchestra/."

[[partes]]
id = "persona"
nombre = "Persona"
capa = "Quién lo usa"
tipo = "usuario"

[[partes]]
id = "agente"
nombre = "Agente"
capa = "Quién lo usa"
tecnologia = "Cualquiera que use la terminal"
tipo = "usuario"
icono = "bot"

[[partes]]
id = "pantalla"
nombre = "Pantalla"
capa = "Entradas"
tecnologia = "React, TypeScript"
fuente = "ui/package.json"

[[partes]]
id = "ventana"
nombre = "Ventana"
capa = "Entradas"
tecnologia = "Tauri, Rust"
fuente = "desktop/Cargo.toml"

[[partes]]
id = "servidor"
nombre = "Servidor del navegador"
capa = "Entradas"
tecnologia = "Axum, Rust"
fuente = "server/Cargo.toml"

[[partes]]
id = "comando"
nombre = "Comando ai-orchestra"
capa = "Entradas"
tecnologia = "Rust"
fuente = "cli/Cargo.toml"

[[partes]]
id = "peticiones"
nombre = "Peticiones"
capa = "Reglas"
tecnologia = "Rust"
fuente = "requests/Cargo.toml"

[[partes]]
id = "nucleo"
nombre = "Núcleo"
capa = "Reglas"
tecnologia = "Rust, tree-sitter"
fuente = "core/Cargo.toml"

[[partes]]
id = "proyecto"
nombre = "Proyecto y .ai-orchestra/"
capa = "Datos"
tecnologia = "Markdown, TOML"
tipo = "datos"

[[partes]]
id = "personal"
nombre = "Carpeta personal"
capa = "Datos"
tecnologia = "Markdown, TOML"
tipo = "datos"

[[partes]]
id = "github"
nombre = "GitHub"
capa = "Fuera"
tipo = "externo"

[[partes]]
id = "tailscale"
nombre = "Tailscale"
capa = "Fuera"
tipo = "externo"

[[conexiones]]
de = "persona"
a = "pantalla"
texto = "lee, escribe y decide"

[[conexiones]]
de = "agente"
a = "comando"
texto = "propone y entrega mockups"

[[conexiones]]
de = "pantalla"
a = "ventana"
texto = "en la computadora"

[[conexiones]]
de = "pantalla"
a = "servidor"
texto = "en el navegador"

[[conexiones]]
de = "tailscale"
a = "servidor"
texto = "pasa lo que piden otros dispositivos"

[[conexiones]]
de = "comando"
a = "servidor"
texto = "lo inicia con web"

[[conexiones]]
de = "ventana"
a = "peticiones"

[[conexiones]]
de = "servidor"
a = "peticiones"

[[conexiones]]
de = "comando"
a = "nucleo"

[[conexiones]]
de = "peticiones"
a = "nucleo"

[[conexiones]]
de = "nucleo"
a = "proyecto"
texto = "lee, y escribe con permiso"

[[conexiones]]
de = "nucleo"
a = "personal"
texto = "guarda lo de la persona"

[[conexiones]]
de = "nucleo"
a = "github"
texto = "se actualiza y sube .ai-orchestra/"

[[tecnologias]]
nombre = "Tauri"
version = "2"
fuente = "desktop/Cargo.toml"

[[tecnologias]]
nombre = "React"
version = "19.3.1"
fuente = "ui/package.json"

[[tecnologias]]
nombre = "TypeScript"
version = "7.1.2"
fuente = "ui/package.json"

[[tecnologias]]
nombre = "Axum"
version = "0.8.9"
fuente = "server/Cargo.toml"

[[tecnologias]]
nombre = "tree-sitter"
version = "0.27.3"
fuente = "core/Cargo.toml"

# Lo anota la aplicación al proponerlo, para avisar si una fuente cambia después.
[hecho]
autor = "Claude Code"
fecha = 2026-12-26T10:37:46Z

[hecho.huellas]
"cli/Cargo.toml" = "80c65841b328"
"core/Cargo.toml" = "30e02355be5b"
"desktop/Cargo.toml" = "49e6d0d14187"
"requests/Cargo.toml" = "68f6b497bffc"
"server/Cargo.toml" = "ab0fce395765"
"ui/package.json" = "28027381768f"
