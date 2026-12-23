# Instalar AI Orchestra

**Probado solo en Linux (Fedora, x86_64). En Windows y Mac está preparado, pero nadie lo ha compilado ni abierto ahí.**

Todavía no hay una versión publicada para descargar: el instalador se arma desde este repositorio.

## Linux

Armar el instalador, en una computadora con Rust, Node y las bibliotecas de desarrollo de WebKitGTK 4.1:

```sh
installer/linux/pack.sh
```

Queda en `target/instalador/ai-orchestra-<versión>-linux-<procesador>.tar.gz`. Instalarlo no pide Node, Rust ni contraseña:

```sh
tar -xzf ai-orchestra-*.tar.gz
cd ai-orchestra-*/
./instalar.sh
```

| Qué | Dónde |
|---|---|
| Comando `ai-orchestra` | `~/.local/bin/` |
| Ventana, `ai-orchestra-ventana` | `~/.local/bin/` y el menú de aplicaciones |
| Tus prompts, piezas y preferencias | `~/.local/share/ai-orchestra/`, cuando guardas algo |

- **Actualizar:** se ejecuta `./instalar.sh` de la versión nueva.
- **Quitar:** `./instalar.sh --quitar`. Tus prompts y piezas se quedan.
- **Requisitos:** glibc 2.34 o más nueva (Ubuntu 22.04, Debian 12, Fedora 35 en adelante). La ventana usa además WebKitGTK 4.1; si falta, el instalador dice cómo agregarlo. El comando funciona sin él.
- El instalador sirve para el mismo tipo de procesador en el que se armó.

## Windows y Mac, sin probar

Cada uno se compila en su propio sistema, con Rust y Node instalados. Windows pide además las «Build Tools» de Visual Studio con C++; Mac, las herramientas de línea de comandos de Xcode.

```sh
cd ui
npm ci
cd ..
npx --prefix ui tauri build
cargo build --release -p cli
```

| Sistema | Instalador de la ventana | Comando |
|---|---|---|
| Windows | `target/release/bundle/nsis/*.exe` | `target/release/ai-orchestra.exe` |
| Mac | `target/release/bundle/dmg/*.dmg` | `target/release/ai-orchestra` |

El comando no va dentro de esos instaladores: se copia a una carpeta del `PATH`. La configuración está en `desktop/tauri.windows.conf.json` y `desktop/tauri.macos.conf.json`.

Lo que falta revisar ahí:

- Que compile, abra y guarde. La carpeta personal sería `.local/share/ai-orchestra` dentro de la del usuario, que no es la costumbre de esos sistemas.
- La firma. Sin ella, Windows y Mac avisan que el programa es de un autor desconocido.
