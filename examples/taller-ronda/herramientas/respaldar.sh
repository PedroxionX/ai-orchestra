#!/usr/bin/env bash
#
# Copia las órdenes a respaldos/, con la fecha de hoy.
#
# Uso: bash herramientas/respaldar.sh
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p respaldos
cp servicio/ordenes/orden.py "respaldos/orden-$(date +%F).py"
echo "Listo: respaldos/orden-$(date +%F).py"
