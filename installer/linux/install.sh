#!/bin/sh
# Installs AI Orchestra in your user folder. It asks for no password and touches nothing else.
#   ./install.sh               installs or updates
#   ./install.sh --uninstall   removes the program; your prompts and pieces stay
set -eu

here=$(cd "$(dirname "$0")" && pwd)
data=${XDG_DATA_HOME:-$HOME/.local/share}
bin=$HOME/.local/bin
command=$bin/ai-orchestra
window=$bin/ai-orchestra-window
# What it was called in 0.1.
old_window=$bin/ai-orchestra-ventana
launcher=$data/applications/local.ai-orchestra.desktop
icon=$data/icons/hicolor/256x256/apps/local.ai-orchestra.png
# Where it was until 0.10.
old_icon=$data/icons/hicolor/64x64/apps/local.ai-orchestra.png

case ${1:-} in
  "") ;;
  --uninstall)
    rm -f "$command" "$window" "$old_window" "$launcher" "$icon" "$old_icon"
    echo "Done: the program was removed."
    [ ! -d "$data/ai-orchestra" ] || echo "Your prompts and pieces are still in $data/ai-orchestra"
    exit 0 ;;
  *)
    echo "Unknown option: $1. Use ./install.sh or ./install.sh --uninstall" >&2
    exit 2 ;;
esac

if ! "$here/ai-orchestra" help >/dev/null 2>&1; then
  echo "This program doesn't work on your computer ($(uname -s) $(uname -m)). Nothing was installed." >&2
  "$here/ai-orchestra" help 2>&1 >/dev/null | head -3 >&2
  exit 1
fi

mkdir -p "$bin" "$(dirname "$launcher")" "$(dirname "$icon")"
install -m 755 "$here/ai-orchestra" "$command"
install -m 755 "$here/ai-orchestra-window" "$window"
rm -f "$old_window" "$old_icon"
install -m 644 "$here/icono.png" "$icon"
# In a launcher, spaces and other signs of the path go in quotes.
cat >"$launcher" <<END
[Desktop Entry]
Type=Application
Name=AI Orchestra
Comment=Qué contexto recibe un agente, y prompts con piezas
Exec="$window"
Icon=$icon
Terminal=false
Categories=Development;
StartupWMClass=ai-orchestra-window
END

echo "Done. Open it from the applications menu, or with: ai-orchestra-window"
echo "In the terminal: ai-orchestra help"

missing=$(ldd "$window" 2>/dev/null | sed -n 's/^[[:space:]]*\(.*\) => not found$/\1/p')
if [ -n "$missing" ]; then
  echo
  echo "The window needs something else: $(echo "$missing" | tr '\n' ' ')"
  echo "Add it like this, depending on your system:"
  echo "  Fedora:          sudo dnf install webkit2gtk4.1"
  echo "  Debian, Ubuntu:  sudo apt install libwebkit2gtk-4.1-0"
  echo "  Arch:            sudo pacman -S webkit2gtk-4.1"
  echo "The ai-orchestra command already works."
fi
case ":$PATH:" in
  *":$bin:"*) ;;
  *)
    echo
    echo "Your terminal doesn't look for programs in $bin yet."
    echo "Add this line at the end of ~/.profile and log in again:"
    echo "  export PATH=\"\$HOME/.local/bin:\$PATH\"" ;;
esac
