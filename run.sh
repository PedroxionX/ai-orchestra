#!/usr/bin/env bash
# Compila la pantalla y abre la aplicación. Hacen falta Rust, Node y las bibliotecas de WebKitGTK.
set -euo pipefail
cd "$(dirname "$0")"

# Las dependencias se instalan solo si faltan o si cambió package-lock.json.
(cd ui && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci; } && npm run build)
exec cargo run --release -p desktop --features custom-protocol
