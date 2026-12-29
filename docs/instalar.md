# Instalar AI Orchestra

**Probado solo en Linux (Fedora, x86_64). En Windows y Mac está preparado, pero nadie lo ha compilado ni abierto ahí.**

El instalador para Linux se descarga de [Releases](https://github.com/PedroxionX/ai-orchestra/releases). Para Windows y Mac todavía no hay: se compila desde este repositorio.

## Linux

Con el archivo `ai-orchestra-<versión>-linux-<procesador>.tar.gz` descargado. No pide Node, Rust ni contraseña:

```sh
tar -xzf ai-orchestra-*.tar.gz
cd ai-orchestra-*/
./install.sh
```

| Qué | Dónde |
|---|---|
| Comando `ai-orchestra` | `~/.local/bin/` |
| Ventana, `ai-orchestra-window` | `~/.local/bin/` y el menú de aplicaciones |
| Tus prompts, piezas y preferencias | `~/.local/share/ai-orchestra/`, cuando guardas algo |

- **Actualizar:** en la ventana, **Actualizar AI Orchestra**, en la pantalla de inicio, en el menú del proyecto o en Ajustes; en la terminal, `ai-orchestra update`. Dice qué cambia, pregunta, comprueba que la descarga llegó completa e instala. Usa `curl`. Con una versión que todavía no tiene esa orden, se ejecuta el instalador de la nueva.
- **Desde el repositorio:** el `install.sh` de la raíz descarga la última versión publicada, comprueba la descarga y ejecuta el instalador que trae dentro. No compila nada.
- **Quitar:** `./install.sh --uninstall`. Tus prompts y piezas se quedan.
- **Requisitos:** glibc 2.34 o más nueva (Ubuntu 22.04, Debian 12, Fedora 35 en adelante). La ventana usa además WebKitGTK 4.1; si falta, el instalador dice cómo agregarlo. El comando funciona sin él.
- El instalador sirve para el mismo tipo de procesador en el que se armó. El publicado es para x86_64.

### Armar el instalador

En una computadora con Rust, Node y las bibliotecas de desarrollo de WebKitGTK 4.1:

```sh
installer/linux/pack.sh
```

Queda en `target/instalador/`.

### Subir y publicar

```sh
./push-release.sh
```

Hace falta `gh`, con tu cuenta. Si `Cargo.toml` tiene una versión que no está en GitHub, la publica con su instalador; si no, pregunta si subes solo los commits. Pregunta antes de subir, corre todas las pruebas y se puede repetir si algo se corta.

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
- Los scripts y la terminal: en Mac es el mismo código que en Linux, sin probar; en Windows solo se ven.
- Guardar corridas de pruebas en Windows: `ai-orchestra tests` da órdenes para Linux y Mac. Ahí sirve `ai-orchestra tests --save reporte.xml`.
- La firma. Sin ella, Windows y Mac avisan que el programa es de un autor desconocido.
