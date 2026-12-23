#!/bin/sh
# Instala AI Orchestra en tu carpeta de usuario. No pide contraseña ni toca el resto del sistema.
#   ./instalar.sh            instala o actualiza
#   ./instalar.sh --quitar   quita el programa; tus prompts y piezas se quedan
set -eu

here=$(cd "$(dirname "$0")" && pwd)
data=${XDG_DATA_HOME:-$HOME/.local/share}
bin=$HOME/.local/bin
command=$bin/ai-orchestra
window=$bin/ai-orchestra-ventana
launcher=$data/applications/local.ai-orchestra.desktop
icon=$data/icons/hicolor/64x64/apps/local.ai-orchestra.png

case ${1:-} in
  "") ;;
  --quitar)
    rm -f "$command" "$window" "$launcher" "$icon"
    echo "Listo: quité el programa."
    [ ! -d "$data/ai-orchestra" ] || echo "Tus prompts y piezas siguen en $data/ai-orchestra"
    exit 0 ;;
  *)
    echo "No conozco «$1». Usa ./instalar.sh o ./instalar.sh --quitar" >&2
    exit 2 ;;
esac

if ! "$here/ai-orchestra" ayuda >/dev/null 2>&1; then
  echo "Este programa no funciona en tu computadora ($(uname -s) $(uname -m)). No instalé nada." >&2
  "$here/ai-orchestra" ayuda 2>&1 >/dev/null | head -3 >&2
  exit 1
fi

mkdir -p "$bin" "$(dirname "$launcher")" "$(dirname "$icon")"
install -m 755 "$here/ai-orchestra" "$command"
install -m 755 "$here/ai-orchestra-ventana" "$window"
install -m 644 "$here/icono.png" "$icon"
# En un lanzador, los espacios y otros signos de la ruta van entre comillas.
cat >"$launcher" <<END
[Desktop Entry]
Type=Application
Name=AI Orchestra
Comment=Qué contexto recibe un agente, y prompts con piezas
Exec="$window"
Icon=$icon
Terminal=false
Categories=Development;
StartupWMClass=ai-orchestra-ventana
END

echo "Listo. Ábrela desde el menú de aplicaciones, o con: ai-orchestra-ventana"
echo "En la terminal: ai-orchestra ayuda"

missing=$(ldd "$window" 2>/dev/null | sed -n 's/^[[:space:]]*\(.*\) => not found$/\1/p')
if [ -n "$missing" ]; then
  echo
  echo "Falta algo para la ventana: $(echo "$missing" | tr '\n' ' ')"
  echo "Se agrega así, según tu sistema:"
  echo "  Fedora:          sudo dnf install webkit2gtk4.1"
  echo "  Debian, Ubuntu:  sudo apt install libwebkit2gtk-4.1-0"
  echo "  Arch:            sudo pacman -S webkit2gtk-4.1"
  echo "El comando ai-orchestra ya funciona."
fi
case ":$PATH:" in
  *":$bin:"*) ;;
  *)
    echo
    echo "Tu terminal todavía no busca programas en $bin."
    echo "Agrega esta línea al final de ~/.profile y vuelve a entrar a tu sesión:"
    echo "  export PATH=\"\$HOME/.local/bin:\$PATH\"" ;;
esac
