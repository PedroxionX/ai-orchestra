#!/usr/bin/env bash
# Compila la aplicación y el comando, y los junta en un .dmg que se instala sin Node ni Rust.
# Queda en target/instalador/. Para compilar hacen falta Rust, Node y las herramientas de línea de comandos de Xcode.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ "$(uname -s)" = Darwin ] || { echo "Esto se arma en una Mac." >&2; exit 1; }

version=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
name="ai-orchestra-$version-macos-$(uname -m)"
out=$PWD/target/instalador
# Lo compilado se comparte: no debe llevar dentro las carpetas de esta computadora.
cargo_home=${CARGO_HOME:-$HOME/.cargo}
export RUSTFLAGS="--remap-path-prefix=$HOME=home --remap-path-prefix=$cargo_home=cargo --remap-path-prefix=$PWD=."
export CFLAGS="${CFLAGS:-} -ffile-prefix-map=$HOME=home -ffile-prefix-map=$cargo_home=cargo"
export CARGO_TARGET_DIR="$out/compilado"
# La misma que pide desktop/tauri.macos.conf.json.
export MACOSX_DEPLOYMENT_TARGET=14.0

(cd ui && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci; })
cargo build --release -p cli
ui/node_modules/.bin/tauri build --bundles app
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
app="$work/$name/AI Orchestra.app"
mkdir "$work/$name"
cp -R "$CARGO_TARGET_DIR/release/bundle/macos/AI Orchestra.app" "$app"
cp "$CARGO_TARGET_DIR/release/ai-orchestra" "$app/Contents/MacOS/ai-orchestra"
cp LICENSE "$app/Contents/Resources/"
node installer/notices.mjs > "$app/Contents/Resources/THIRD-PARTY-LICENSES.txt"
for program in ai-orchestra desktop; do
  if grep -aq "$HOME/" "$app/Contents/MacOS/$program"; then
    echo "$program lleva dentro la ruta de tu carpeta personal. No lo empaqueté." >&2
    exit 1
  fi
done

# Sin certificado de Apple: esta firma no dice de quién es, pero sin ella un procesador de Apple no abre el programa.
codesign --force --sign - "$app/Contents/MacOS/ai-orchestra"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
cp installer/mac/README.txt "$work/$name/"
ln -s /Applications "$work/$name/Applications"
hdiutil create -quiet -ov -volname "AI Orchestra" -fs HFS+ -format UDZO -srcfolder "$work/$name" "$out/$name.dmg"
echo "Listo: target/instalador/$name.dmg"
