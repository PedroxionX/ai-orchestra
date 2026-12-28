#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

read -rp "¿Borrar todos los respaldos? (s/n) " respuesta
[ "$respuesta" = s ] && rm -rf respaldos
