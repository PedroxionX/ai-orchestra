"use strict";
/* The scripts of the software projects, the same ones as in the approved mockup of Scripts. They run in this computer, in the folder of the project.
   `says` is the comment of the file; the name, the group and what it does were written by the person. */
const SOFT = {
  taller: {
    abrir: { name: "Abrir el taller", group: "Abrir", file: "run.sh", order: "./run.sh", folder: "", stays: true, read: true, last: "Ayer, 2 h abierto", about: "Prende el servicio y la página del taller en esta computadora. Hay que dejarlo abierto mientras se usa.", says: "Abre el taller en http://localhost:8000. Ctrl+C lo cierra.", lines: ["#!/usr/bin/env bash", "# Abre el taller en http://localhost:8000. Ctrl+C lo cierra.", "set -euo pipefail", 'cd "$(dirname "$0")"', "source .venv/bin/activate", "exec python -m servicio --puerto 8000 --sitio sitio/"], plan: [[2, "Base de datos: ronda, en localhost:5432"], [2, "Página: sitio/"], [2, "Taller abierto en http://localhost:8000"], [9, "GET /  200"], [5, "GET /ordenes/118  200"]] },
    llenar: { name: "Llenar la base con ejemplos", group: "Datos", file: "servicio/datos/sembrar.sh", order: "./sembrar.sh", folder: "servicio/datos", marks: ["careful"], read: true, last: "El lunes, bien", about: "Vacía la base de esta computadora y mete 120 órdenes inventadas. Lo que hayas capturado a mano se pierde.", says: "Borra las órdenes y las vuelve a llenar con las de ejemplo.", lines: ["#!/usr/bin/env bash", "# Borra las órdenes y las vuelve a llenar con las de ejemplo.", "set -euo pipefail", "source ../../.env", "psql -c 'truncate clientes, bicicletas, ordenes'", "python3 llenar.py --ordenes 120"], plan: [[2, "TRUNCATE TABLE"], [3, "40 clientes"], [2, "65 bicicletas"], [3, "120 órdenes"]] },
    respaldar: { name: "respaldar.sh", group: "Datos", file: "servicio/datos/respaldar.sh", order: "./respaldar.sh", folder: "servicio/datos", last: "Antier, bien", lines: ["#!/usr/bin/env bash", "set -euo pipefail", "mkdir -p respaldos", 'pg_dump ronda > "respaldos/$(date +%F).sql"', 'du -h "respaldos/$(date +%F).sql"'], plan: [[5, "1.8M\trespaldos/2026-12-26.sql"]] },
    pruebas: { name: "Probar el servicio", group: "Pruebas", file: "servicio/pruebas.sh", order: "./pruebas.sh", folder: "servicio", read: true, last: "Hoy, bien", about: "Tarda unos segundos y no toca la base de verdad.", says: "Corre las pruebas de las órdenes y los avisos.", lines: ["#!/usr/bin/env bash", "# Corre las pruebas de las órdenes y los avisos.", "set -euo pipefail", '../.venv/bin/pytest "$@"'], plan: [[2, "collected 12 items"], [3, "ordenes/test_orden.py .......        [ 58%]"], [3, "avisos/test_enviar.py .....          [100%]"], [1, "12 passed in 4.02s"]] },
  },
  mirador: { web: { name: "Abrir la web", group: "Abrir", file: "web/package.json", order: "npm run dev", folder: "web", stays: true, read: true, last: "El viernes, 40 min abierto", about: "La pantalla de recepción, con datos inventados.", lines: ['"dev": "vite --port 5180"'], plan: [[2, "VITE ready in 412 ms"], [1, "Local: http://localhost:5180/"]] } },
  faro: {},
  espiga: { abrir: { name: "start", file: "package.json", order: "npm start", folder: "", stays: true, last: "Nunca", lines: ['"start": "node servidor.js"'], plan: [[2, "Escuchando en 3000"]] } },
};
for (const s of Object.keys(SCRIPTS)) SCRIPTS[s].p = "casa";
for (const [p, all] of Object.entries(SOFT)) for (const [id, x] of Object.entries(all)) SCRIPTS[`${p}/${id}`] = { group: "Sin grupo", about: "", ...x, p, on: ["colibri"] };

/* A made-up shell for this computer, in the folder of a software project. */
const softRoot = (p) => PROJECTS[p].path;
const softPaths = (p) => [...PROJECTS[p].map.flatMap(([f, l]) => l.map(([k, n]) => (f ? `${f}/` : "") + n + (k === "c" ? "/" : ""))), ...Object.values(SOFT[p]).map((x) => x.file)];
const inFolder = (p, cwd) => { const pre = cwd ? `${cwd}/` : ""; return [...new Set(softPaths(p).filter((r) => r.startsWith(pre)).map((r) => r.slice(pre.length)).filter(Boolean).map((r) => (r.includes("/") ? `${r.split("/")[0]}/` : r)))].sort(); };
/** What it writes. A script that stays open takes the terminal until it is stopped. */
function softAnswer(t, line) {
  const p = t.p, [c, ...a] = line.trim().split(/\s+/), to = (r) => { const out = r.startsWith("~") ? [] : t.cwd.split("/").filter(Boolean); for (const s of r.replace(/^~\/?/, "").split("/")) { if (s === "..") out.pop(); else if (s && s !== ".") out.push(s); } return out.join("/"); };
  if (c === "pwd") return [`${softRoot(p).replace("~", "/home/ana")}${t.cwd ? `/${t.cwd}` : ""}`]; if (c === "ls") return [inFolder(p, a[0] ? to(a[0]) : t.cwd).join("  ") || `ls: no se puede acceder a '${a[0]}'`];
  if (c === "cd") { const r = a[0] ? to(a[0]) : ""; if (!r || inFolder(p, r).length) { t.cwd = r; return []; } return [`cd: ${a[0]}: No existe el archivo o el directorio`]; }
  if (c === "echo") return [a.join(" ")]; if (c === "whoami") return ["ana"]; if (c === "git" && a[0] === "status") return ["En la rama main", "nada para hacer commit, el árbol de trabajo está limpio"];
  const x = Object.values(SOFT[p]).find((y) => y.order === line.trim() && y.folder === t.cwd); if (x) { if (x.stays) t.busy = x.order; return x.plan.map((y) => y[1]); }
  return [`Este mockup entiende ls, cd, pwd, echo, git status, clear, exit y los scripts, como ${Object.values(SOFT[p])[0]?.order ?? "./run.sh"}`];
}
