# Instalar AI Orchestra

| Sistema | Probado en | Instalador |
|---|---|---|
| Linux | Fedora, x86_64 | En [Releases](https://github.com/PedroxionX/ai-orchestra/releases) |
| Mac | macOS 26.4.1, Apple M1 | En [Releases](https://github.com/PedroxionX/ai-orchestra/releases), desde la `0.13.1` |
| Windows | Nadie lo ha compilado ni abierto ahí | Se compila desde este repositorio |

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

Se publica con el instalador del sistema donde la corres. Después, en el otro, la misma orden agrega el que falta sin tocar el primero; se niega si el programa cambió después de la etiqueta de esa versión.

Si se publica primero desde una Mac, no queda marcada como la última: `install.sh` y `ai-orchestra update` siguen dando la anterior en Linux hasta que se agregue su archivo.

## Mac

Pide macOS 14 o más nuevo. El `.dmg` sirve para el tipo de procesador en el que se armó; el probado es para los de Apple, `arm64`.

1. Abre `ai-orchestra-<versión>-macos-arm64.dmg` y arrastra **AI Orchestra** a **Applications**.
2. Si lo descargaste de internet, macOS no lo abre la primera vez, porque Apple no ha comprobado de quién es. En la terminal, y solo si confías en de dónde lo bajaste:

   ```sh
   xattr -dr com.apple.quarantine "/Applications/AI Orchestra.app"
   ```

   Sin terminal: ábrelo, cierra el aviso y ve a Configuración del Sistema, Privacidad y seguridad, «Abrir de todos modos». Es el camino que describe Apple; aquí no se ha probado.
3. El comando viene dentro de la aplicación. Para usarlo como `ai-orchestra`:

   ```sh
   mkdir -p ~/.local/bin
   ln -sf "/Applications/AI Orchestra.app/Contents/MacOS/ai-orchestra" ~/.local/bin/ai-orchestra
   ```

   Si la terminal no lo encuentra, agrega `export PATH="$HOME/.local/bin:$PATH"` al final de `~/.zprofile` y abre otra. Si se cierra solo y dice `killed`, falta el paso 2.

- **Actualizar:** se repite el paso 1 con la versión nueva; el comando se actualiza con ella. `ai-orchestra update` y el botón de la ventana todavía no instalan en Mac: dicen dónde está la nueva.
- **Quitar:** mueve AI Orchestra de Applications a la papelera y borra `~/.local/bin/ai-orchestra`. Tus prompts y piezas se quedan en `~/.local/share/ai-orchestra/`, la misma carpeta que en Linux.

### Armar el instalador

Con Rust, Node y las herramientas de línea de comandos de Xcode:

```sh
installer/mac/pack.sh
```

Queda en `target/instalador/`.

### Qué se probó y qué falta

Se probó en la ventana de verdad: abrir un proyecto, aceptar una propuesta del comando, armar y copiar un prompt, corregir un `.md`, claro y oscuro, correr un script, la terminal, y salir con algo sin guardar o corriendo, cerrando la ventana y con ⌘Q. También que un mockup no puede salir a internet.

Falta:

- Autorizarla desde Configuración del Sistema, y una Mac con procesador Intel.
- Conectarse por SSH a equipos de verdad. Al crear una red, en Mac no se detectan el nombre del equipo, el rango ni el router: se escriben a mano.
- Soltar archivos sobre la ventana, y usarla varios días.
- La pantalla dice «Ctrl K»; en Mac también sirve ⌘K.

## Windows, sin probar

Se compila en Windows, con Rust, Node y las «Build Tools» de Visual Studio con C++.

```sh
cd ui
npm ci
cd ..
npx --prefix ui tauri build
cargo build --release -p cli
```

El instalador de la ventana queda en `target/release/bundle/nsis/*.exe` y el comando en `target/release/ai-orchestra.exe`. El comando no va dentro del instalador: se copia a una carpeta del `PATH`. La configuración está en `desktop/tauri.windows.conf.json`.

Lo que falta revisar ahí:

- Que compile, abra y guarde. La carpeta personal sería `.local/share/ai-orchestra` dentro de la del usuario, que no es la costumbre de ese sistema.
- Los scripts y la terminal: solo se ven.
- Guardar corridas de pruebas: `ai-orchestra tests` da órdenes para Linux y Mac. Ahí sirve `ai-orchestra tests --save reporte.xml`.
- La firma. Sin ella, Windows avisa que el programa es de un autor desconocido.
