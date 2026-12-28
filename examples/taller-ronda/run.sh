#!/usr/bin/env bash
# Abre el taller en http://localhost:8080.
# Se queda abierto hasta que lo detengas con Ctrl C.
set -euo pipefail
cd "$(dirname "$0")"

exec python3 -m http.server 8080 --bind 127.0.0.1 --directory sitio
