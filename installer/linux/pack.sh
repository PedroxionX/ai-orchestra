#!/usr/bin/env bash
# Compila la aplicación y el comando, y los junta en un solo archivo que se instala sin Node ni Rust.
# Queda en target/instalador/. Para compilar hacen falta Rust, Node y las bibliotecas de WebKitGTK.
set -euo pipefail
cd "$(dirname "$0")/../.."

version=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
name="ai-orchestra-$version-linux-$(uname -m)"
out=target/instalador
# Lo compilado se comparte: no debe llevar dentro las carpetas de esta computadora.
cargo_home=${CARGO_HOME:-$HOME/.cargo}
export RUSTFLAGS="--remap-path-prefix=$HOME=home --remap-path-prefix=$cargo_home=cargo --remap-path-prefix=$PWD=."
export CFLAGS="${CFLAGS:-} -ffile-prefix-map=$HOME=home -ffile-prefix-map=$cargo_home=cargo"
export CARGO_TARGET_DIR="$out/compilado"

(cd ui && { [ -d node_modules ] || npm ci; } && npm run build)
cargo build --release -p cli
cargo build --release -p desktop --features custom-protocol
for program in ai-orchestra desktop; do
  if grep -aq "$HOME/" "$CARGO_TARGET_DIR/release/$program"; then
    echo "$program lleva dentro la ruta de tu carpeta personal. No lo empaqueté." >&2
    exit 1
  fi
done

rm -rf "${out:?}/$name"
mkdir -p "$out/$name"
cp "$CARGO_TARGET_DIR/release/ai-orchestra" "$out/$name/ai-orchestra"
cp "$CARGO_TARGET_DIR/release/desktop" "$out/$name/ai-orchestra-window"
cp desktop/icons/icon.png "$out/$name/icono.png"
cp installer/linux/install.sh installer/linux/README.txt LICENSE "$out/$name/"
node installer/notices.mjs > "$out/$name/THIRD-PARTY-LICENSES.txt"
chmod 755 "$out/$name"/ai-orchestra* "$out/$name/install.sh"
tar -C "$out" --owner=0 --group=0 --numeric-owner -czf "$out/$name.tar.gz" "$name"
rm -rf "${out:?}/$name"
echo "Listo: $out/$name.tar.gz"
