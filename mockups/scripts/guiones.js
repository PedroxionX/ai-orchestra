"use strict";
/* Los scripts, inventados: los proyectos de examples/ no traen ninguno.
   coment es lo que dice el archivo; nombre, grupo, que, delicado y abierto los puso la persona.
   plan: [segundos que tarda, lo que escribe]. {pide} se detiene a esperar y {fin} es el código con que termina. */
const sh = (t) => t.trim().split("\n");
const GUIONES = {
  taller: [
    { id: "abrir", nombre: "Abrir el taller", grupo: "Abrir", archivo: "run.sh", orden: "./run.sh", carpeta: "", abierto: true, visto: true, ultima: "Ayer, 2 h abierto",
      coment: "Abre el taller en http://localhost:8000. Ctrl+C lo cierra.", que: "Prende el servicio y la página del taller en esta computadora. Hay que dejarlo abierto mientras se usa.",
      lineas: sh(`#!/usr/bin/env bash
# Abre el taller en http://localhost:8000. Ctrl+C lo cierra.
set -euo pipefail
cd "$(dirname "$0")"

source .venv/bin/activate
exec python -m servicio --puerto 8000 --sitio sitio/`),
      plan: [[1, "Base de datos: ronda, en localhost:5432"], [1, "Página: sitio/"], [1, "Taller abierto en http://localhost:8000"], [5, "GET /  200"], [2, "GET /ordenes/118  200"]] },
    { id: "preparar", nombre: "Preparar la computadora", grupo: "Abrir", archivo: "install.sh", orden: "./install.sh", carpeta: "", visto: true, ultima: "Hace 3 semanas, bien",
      coment: "Instala lo que hace falta para abrir el taller. Pide tu contraseña.", que: "Solo la primera vez en cada computadora. Instala PostgreSQL y las bibliotecas de Python.",
      lineas: sh(`#!/usr/bin/env bash
# Instala lo que hace falta para abrir el taller. Pide tu contraseña.
set -euo pipefail
cd "$(dirname "$0")"

sudo dnf install -y postgresql-server
python3 -m venv .venv
.venv/bin/pip install --quiet -r requirements.txt

read -rp "¿Crear también la base de datos? [s/N] " crear
if [ "$crear" = "s" ]; then createdb ronda; fi
echo "Listo. Ahora corre ./run.sh"`),
      plan: [[1, { pide: "clave", texto: "[sudo] contraseña para ana: " }], [1, "Instalando: postgresql-server"], [3, "¡Listo!"], [4, { pide: "si", texto: "¿Crear también la base de datos? [s/N] " }], [1, "Listo. Ahora corre ./run.sh"], [1, { fin: 0 }]] },
    { id: "llenar", nombre: "Llenar la base con ejemplos", grupo: "Datos", archivo: "servicio/datos/sembrar.sh", orden: "./sembrar.sh", carpeta: "servicio/datos/", delicado: true, visto: true, ultima: "El lunes, bien",
      coment: "Borra las órdenes y las vuelve a llenar con las de ejemplo.", que: "Vacía la base de esta computadora y mete 120 órdenes inventadas. Lo que hayas capturado a mano se pierde.",
      lineas: sh(`#!/usr/bin/env bash
# Borra las órdenes y las vuelve a llenar con las de ejemplo.
set -euo pipefail
cd "$(dirname "$0")"

source ../../.env
echo "Base: $PGDATABASE, contraseña $PGPASSWORD"
psql -c 'truncate clientes, bicicletas, ordenes'
python3 llenar.py --ordenes 120`),
      plan: [[1, "Base: ronda, contraseña ••••••"], [1, "TRUNCATE TABLE"], [2, "40 clientes"], [1, "65 bicicletas"], [2, "120 órdenes"], [1, { fin: 0 }]],
      planMal: [[1, "Base: ronda, contraseña ••••••"], [1, 'psql: error: connection to server at "localhost" (127.0.0.1), port 5432 failed: Connection refused'], [0, "\tIs the server running on that host and accepting TCP/IP connections?"], [1, { fin: 2 }]] },
    { id: "respaldar", nombre: "", corto: "respaldar.sh", grupo: "Datos", archivo: "servicio/datos/respaldar.sh", orden: "./respaldar.sh", carpeta: "servicio/datos/", visto: true, ultima: "Antier, bien", coment: "", que: "",
      lineas: sh(`#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p respaldos
pg_dump ronda > "respaldos/$(date +%F).sql"
du -h "respaldos/$(date +%F).sql"
ls -t respaldos/*.sql | tail -n +8 | xargs -r rm`), nuevas: [8],
      plan: [[3, "1.8M\trespaldos/2026-12-27.sql"], [1, { fin: 0 }]] },
    { id: "pruebas", nombre: "Probar el servicio", grupo: "Pruebas", archivo: "servicio/pruebas.sh", orden: "./pruebas.sh", carpeta: "servicio/", reporte: true, visto: true, ultima: "Hoy, 1 de 12 falla",
      coment: "Corre las pruebas de las órdenes y los avisos.", que: "Tarda unos segundos y no toca la base de verdad.",
      lineas: sh(`#!/usr/bin/env bash
# Corre las pruebas de las órdenes y los avisos.
set -euo pipefail
cd "$(dirname "$0")"

../.venv/bin/pytest "$@"`),
      plan: [[1, "collected 12 items"], [1, "ordenes/test_orden.py .......        [ 58%]"], [2, "avisos/test_enviar.py .....          [100%]"], [1, "12 passed in 4.02s"], [0, { fin: 0 }]] },
    { id: "limpiar", nombre: "", corto: "limpiar", grupo: "", archivo: "Makefile", orden: "make limpiar", carpeta: "", coment: "Quita .venv y lo que dejan las pruebas.", que: "",
      lineas: sh(`# Quita .venv y lo que dejan las pruebas.
limpiar:
	rm -rf .venv .pytest_cache
	find servicio -name __pycache__ -exec rm -r {} +`), desde: 12, plan: [[1, "rm -rf .venv .pytest_cache"], [1, "find servicio -name __pycache__ -exec rm -r {} +"], [1, { fin: 0 }]] },
    { id: "publicar", nombre: "", corto: "publicar", grupo: "", archivo: "sitio/package.json", orden: "npm run publicar", carpeta: "sitio/", coment: "", que: "",
      lineas: ['"publicar": "rsync -av --delete ./ ronda@sitio.example:/var/www/taller"'], desde: 6, plan: [[2, "sending incremental file list"], [1, "index.html"], [1, { fin: 0 }]] },
  ],
  mirador: [
    { id: "web", nombre: "Abrir la web", grupo: "Abrir", archivo: "web/package.json", orden: "npm run dev", carpeta: "web/", abierto: true, visto: true, ultima: "El viernes, 40 min abierto", coment: "", que: "La pantalla de recepción, con datos inventados.", lineas: ['"dev": "vite --port 5180"'], desde: 5, plan: [[1, "VITE ready in 412 ms"], [1, "Local: http://localhost:5180/"]] },
    { id: "tarifas", nombre: "Probar las tarifas", grupo: "Pruebas", archivo: "servicios/tarifas/probar.sh", orden: "./probar.sh", carpeta: "servicios/tarifas/", visto: true, ultima: "El viernes, bien", coment: "Corre las pruebas de la calculadora.", que: "", lineas: sh(`#!/usr/bin/env bash
# Corre las pruebas de la calculadora.
cd "$(dirname "$0")" && pytest`), plan: [[2, "6 passed in 0.31s"], [0, { fin: 0 }]] },
  ],
  faro: [],
  espiga: [{ id: "abrir", nombre: "", corto: "start", grupo: "", archivo: "package.json", orden: "npm start", carpeta: "", coment: "", que: "", lineas: ['"start": "node servidor.js"'], desde: 7, plan: [[1, "Escuchando en 3000"]] }],
};
/** Lo que la sección Pruebas ya sabe leer. Cada marca es una corrida: p pasa, f falla. */
const REPORTES = {
  taller: { cuando: ["Mié", "Jue", "Vie", "Hoy"], filas: [["No avisa dos veces por la misma orden", "avisos/test_enviar.py", "ppff"], ["Avisa al pasar a entregable", "avisos/test_enviar.py", "pppp"], ["Usa el teléfono de la orden", "avisos/test_enviar.py", "pppp"], ["Una orden nueva queda recibida", "ordenes/test_orden.py", "pppp"], ["No se entrega sin repararse", "ordenes/test_orden.py", "fppp"]], mas: 7 },
};
