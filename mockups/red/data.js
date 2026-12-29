"use strict";
/* Everything here is made up: names, addresses and projects. The public address belongs to a range reserved for examples. */
const TODAY = "2026-12-26", HERE = "colibri";
const KINDS = {
  router: { name: "Router", icon: "router", words: /router|m[oó]dem/ },
  laptop: { name: "Laptop", icon: "laptop", words: /laptop|port[aá]til/ },
  mac: { name: "Mac", icon: "monitor", words: /\bmac\b|imac|macbook/ },
  board: { name: "Raspberry", icon: "circuit-board", words: /raspberry|raspi/ },
  vps: { name: "VPS", icon: "server", words: /\bvps\b|servidor rentado|nube propia/ },
  cloud: { name: "Servicio de otros", icon: "cloud", words: /vercel|servicio|github|netlify/ },
  pc: { name: "PC", icon: "pc-case", words: /\bpc\b|computadora|escritorio|torre/ },
  other: { name: "Otro aparato", icon: "plug", words: /otro aparato|tele|foco|sensor|enchufe|c[aá]mara/ },
};
const SERVICES = {
  git: { name: "Servidor de Git", short: "Git", icon: "git-branch", tone: "plum", unit: "gitea", port: 3000, words: /\bgit\b|repositorio/ },
  files: { name: "Archivos y respaldos", short: "Archivos", icon: "hard-drive", tone: "blue", unit: "smbd", port: 445, words: /\bnas\b|archivo|respaldo/ },
  dns: { name: "DNS", short: "DNS", icon: "signpost", tone: "ochre", unit: "unbound", port: 53, words: /\bdns\b/ },
  build: { name: "Compilar para Mac", short: "Compilar", icon: "hammer", tone: "green", words: /compila/ },
  web: { name: "Sitio web", short: "Web", icon: "globe", tone: "orange", unit: "caddy", port: 443, words: /\bweb\b|sitio|p[aá]gina/ },
  deploy: { name: "Publicar sitios", short: "Publicar", icon: "cloud-upload", tone: "gray", words: /publica|despliega/ },
};
const LINKS = { cable: ["cable", "Cable"], wifi: ["wifi", "Wi-Fi"] };

/** The home network, as it was written down. The public address is from a range reserved for examples. */
const LAN = {
  cidr: "192.168.40.0/24", base: "192.168.40.", gateway: "192.168.40.1", dns: "192.168.40.1", lends: [100, 199], domain: "casa.lan",
  wan: { ip: "198.51.100.24", down: 300, up: 50 }, vpn: { name: "Tailscale", cidr: "100.64.0.0/10" },
  forwards: [{ from: "2222/tcp", m: "frambuesa", to: 22, why: "Git por SSH desde fuera de la casa" }],
};
const HOW = { fixed: "Fija, puesta en el equipo", kept: "Reservada en el router", lent: "La presta el router" }, HOW_SHORT = { fixed: "Fija", kept: "Reservada", lent: "Prestada" };

/** The network as it was written down. `null` means that nobody knows; it is never guessed. */
const HOME = () => ({
  name: "casa-jacaranda", path: "~/redes/casa-jacaranda", lan: LAN,
  machines: [
    { id: "colibri", kind: "laptop", model: "Laptop", addr: "192.168.40.21", how: "kept", place: "home", slot: 1, link: "wifi", since: "2023-06" },
    { id: "cenzontle", kind: "pc", model: "PC de escritorio", addr: "192.168.40.22", how: "kept", ssh: "ana", place: "home", slot: 0, link: null, since: "2023-06" },
    { id: "gorrion", kind: "mac", model: "Mac mini", addr: "192.168.40.24", how: "lent", ssh: "ana", place: "home", slot: 2, link: "wifi", since: null },
    { id: "tecolote", kind: "pc", model: "PC sin pantalla", addr: "192.168.40.23", how: "kept", ssh: "casa", place: "home", slot: 3, link: "cable", since: "2025-03-08" },
    { id: "frambuesa", kind: "board", model: "Raspberry Pi 4", addr: "192.168.40.10", how: "fixed", ssh: "casa", place: "home", slot: 4, link: "cable", since: "2023-06" },
    { id: "router", kind: "router", model: "Del proveedor", addr: "192.168.40.1", how: "fixed", place: "home", slot: 5, link: "cable", since: "2023-06" },
    { id: "albatros", kind: "vps", model: "VPS rentado", addr: "203.0.113.18", how: "fixed", ssh: "casa", place: "out", slot: 0, since: "2026-02-20" },
    { id: "vercel", kind: "cloud", model: "Servicio de otros", addr: null, place: "out", slot: 1, since: "2026-02-20" },
  ],
  spans: [
    { m: "frambuesa", s: "files", from: "2023-06", to: "2025-03-08", users: ["colibri", "cenzontle"] },
    { m: "router", s: "dns", from: "2023-06", to: "2025-03-08", users: "home" },
    { m: "tecolote", s: "files", from: "2025-03-08", to: null, users: ["colibri", "cenzontle"] },
    { m: "frambuesa", s: "dns", from: "2025-03-08", to: "2026-11-14", users: "home" },
    { m: "gorrion", s: "build", from: null, to: null, users: ["colibri"] },
    { m: "albatros", s: "web", from: "2026-02-20", to: null, users: ["colibri"] },
    { m: "vercel", s: "deploy", from: "2026-02-20", to: null, users: ["colibri"] },
    { m: "frambuesa", s: "git", from: "2026-11-14", to: null, users: ["colibri"] },
    { m: "router", s: "dns", from: "2026-11-14", to: null, users: "home" },
  ],
  why: {
    "2023-06": "Es lo más viejo que anotaste. El día no se sabe.",
    "2025-03-08": "El disco de frambuesa se llenó y tecolote tenía espacio.",
    "2026-02-20": "Para que los sitios no dependan de la luz de la casa.",
    "2026-11-14": "Los repositorios estaban solo en colibri, y el router ya resolvía los nombres.",
  },
});
/** The same network before the last change was written down. */
const HOME_BEFORE = () => { const n = HOME(); n.spans = n.spans.filter((x) => x.from !== "2026-11-14").map((x) => (x.to === "2026-11-14" ? { ...x, to: null } : x)); delete n.why["2026-11-14"]; return n; };

/** What depends on each machine, and where that was read. */
const DEPENDS = [
  { p: "taller", m: "frambuesa", s: "git", how: "Su repositorio remoto está ahí" },
  { p: "faro", m: "frambuesa", s: "git", how: "Su repositorio remoto está ahí" },
  { p: "espiga", m: "frambuesa", s: "git", how: "Su repositorio remoto está ahí" },
  { p: "espiga", m: "vercel", s: "deploy", how: "Tiene un vercel.json" },
  { p: "mirador", m: "albatros", s: "web", how: "Lo anotaste tú" },
];

/* Software projects, as they already are. Kinds: g guide, d document, t data, c folder; anything else is its language. */
const PROJECTS = {
  taller: { name: "taller-ronda", path: "~/ejemplos/taller-ronda", files: 32, issues: 1, proposals: 2, map: [["", [["g", "CLAUDE.md", "Raíz del proyecto"]]], ["servicio/avisos", [["g", "CLAUDE.md", "servicio/avisos"], ["Py", "enviar.py", "Python"]]], ["servicio/ordenes", [["g", "AGENTS.md", "servicio/ordenes"], ["Py", "orden.py", "Clase"]]], ["sitio", [["Ht", "index.html", "HTML"]]]] },
  mirador: { name: "central-reservas-mirador", path: "~/ejemplos/central-reservas-mirador", files: 53, issues: 2, error: true, proposals: 0, map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["docs", [["d", "arquitectura.md", "Documento"], ["c", "decisiones", "4 archivos"]]], ["servicios/reservas", [["g", "AGENTS.md", "servicios/reservas"], ["Ja", "Reserva.java", "Clase"]]], ["web", [["Ts", "Disponibilidad.tsx", "TypeScript"]]]] },
  faro: { name: "faro-de-niebla", path: "~/ejemplos/faro-de-niebla", files: 41, issues: 0, proposals: 0, map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["docs", [["d", "tono.md", "Documento"]]], ["scripts", [["Gd", "jugador.gd", "Clase"], ["c", "combate", "5 archivos"]]], ["dialogos/faro", [["d", "guardian.md", "Documento"]]]] },
  espiga: { name: "panaderia-la-espiga", path: "~/proyectos/panaderia-la-espiga", files: 28, issues: 0, proposals: 0, map: [["", [["g", "AGENTS.md", "Raíz del proyecto"]]], ["pedidos", [["Ts", "Pedido.ts", "Clase"], ["Ts", "horario.ts", "TypeScript"]]], ["recetas", [["d", "bolillo.md", "Documento"]]]] },
};

/** What the machine answered in each ending of the action. It is shown as it came. */
const OUTPUT = `● gitea.service - Gitea
     Active: failed (Result: exit-code)
gitea[2214]: write /var/lib/gitea/log/gitea.log:
gitea[2214]: no space left on device`;
const EXAMPLE_LINES = `router, router, DNS
frambuesa, Raspberry Pi 4, servidor de Git
tecolote, PC, archivos y respaldos
gorrion, Mac mini
albatros, VPS, sitio web
vercel, servicio de otros, publicar sitios`;
