"use strict";
/* Git en la carpeta .ai-orchestra/: en qué va cada proyecto, cómo se dice y qué se puede hacer. Las dos propuestas usan lo mismo. */
const nuevo = (mas = {}) => ({ repo: "ok", on: true, estrenada: true, traer: "auto", subir: "boton", que: "carpeta", rama: "main", viejas: [], entran: [], llegaron: [], salen: [], choques: [], falla: null, insiste: false, ocupado: null, cuenta: null, hecho: "hace 2 min", ...mas });
const G = (id = S.now) => (S.git[id] ??= nuevo());
const cosa = (id) => ({ id, ...COSAS[id] });
const choque = (id) => ({ id, ...CHOQUES[id], elegido: {}, junta: null });
const conectado = (g) => g.on && g.repo === "ok";

/** Lo más importante, en una frase. Siempre ícono y palabras, nunca solo color. */
function estado(g) {
  if (g.repo === "no") return ["off", "git-branch", "Este proyecto no usa Git", "Sin Git"];
  if (g.repo === "remoto") return ["off", "git-branch", "Sin repositorio en línea", "Sin repositorio"];
  if (!g.on) return ["off", "power", "Git apagado", "Apagado"];
  if (g.ocupado) return ["brand", "circle-dashed", g.ocupado === "traer" ? "Trayendo" : g.ocupado === "revisar" ? "Revisando" : "Subiendo", ""];
  if (g.choques.length) return ["error", "git-merge", `${plural(g.choques.length, "choque", "choques")} por decidir`];
  if (g.falla === "internet") return ["warning", "wifi-off", "Sin internet"];
  if (g.falla === "permiso") return ["error", "key-round", "Sin permiso para subir"];
  if (g.viejas.includes(g.rama)) return ["warning", "git-branch", `${g.rama} tiene su propia copia`];
  if (g.entran.length) return ["brand", "arrow-down", `${g.entran.length} por traer`];
  if (g.salen.length) return ["brand", "arrow-up", `${g.salen.length} ${g.subir === "nunca" ? "solo aquí" : "sin subir"}`];
  if (g.llegaron.length) return ["brand", "arrow-down", g.llegaron.length === 1 ? "Llegó 1 cambio" : `Llegaron ${g.llegaron.length} cambios`];
  if (g.traer === "nunca" && g.subir === "nunca") return ["off", "git-branch", "No trae ni sube"];
  return ["ok", "check", "Al día"];
}
const icono = (g) => { const [, i] = estado(g); return I(i, i === "circle-dashed" ? "spin" : ""); };
const cuenta = (g) => (g.cuenta === null || !g.salen.length ? "" : `Se sube en <span data-cuenta>${g.cuenta}</span> s`);

/* ===== Lo que se puede hacer ===== */
let vuelta = 0;
/** Tarda un poco, como de verdad. Si se cambia de situación, ya no pasa nada. */
function luego(ms, id, fn) { const mia = vuelta; setTimeout(() => { if (mia !== vuelta) return; fn(G(id)); draw(); }, ms); }
/** Con subida automática, lo que falta se sube solo; con choques o fallas, espera. */
function programa(g) { g.cuenta = conectado(g) && g.subir === "auto" && g.salen.length && !g.choques.length && !g.falla ? g.cuenta ?? 40 : null; }
const HACER = {
  traer(id = S.now) {
    const g = G(id); if (g.ocupado) return; g.ocupado = "traer";
    luego(900, id, (g) => { g.ocupado = null; g.hecho = "ahora mismo"; g.llegaron = [...g.entran, ...g.llegaron]; g.entran = []; if (g.que === "todo") say(`También se adelantó ${g.rama}, 2 commits. Lo que tienes a medias sigue igual.`); programa(g); });
  },
  subir(id = S.now) {
    const g = G(id); if (g.ocupado || g.choques.length || !g.salen.length) return; g.ocupado = "subir"; g.cuenta = null;
    luego(1000, id, (g) => { g.ocupado = null; if (g.falla === "permiso") { g.insiste = true; return; } g.falla = null; g.hecho = "ahora mismo"; g.salen = []; });
  },
  revisar(id = S.now) { const g = G(id); if (g.ocupado) return; g.ocupado = "revisar"; luego(800, id, (g) => { g.ocupado = null; g.hecho = "ahora mismo"; if (g.traer === "auto" && g.entran.length) HACER.traer(id); }); },
  otravez(id = S.now) {
    const g = G(id), era = g.falla; g.ocupado = "revisar";
    luego(900, id, (g) => { g.ocupado = null; if (era === "permiso") { g.insiste = true; return; } g.falla = null; g.hecho = "ahora mismo"; programa(g); });
  },
};
Object.assign(DO, {
  gtraer: () => HACER.traer(), gsubir: () => HACER.subir(), grevisar: () => HACER.revisar(), gotravez: () => HACER.otravez(),
  gvisto() { G().llegaron = []; S.ver = null; },
  /** Un solo control. La primera vez enseña qué va a pasar; después, prende y apaga. */
  ginterruptor() {
    const g = G();
    if (g.repo !== "ok") { S.panel = "sinrepo"; return; }
    if (g.on) { Object.assign(g, { on: false, cuenta: null, ocupado: null }); S.panel = null; S.pagina = false; say("Git apagado. Tu carpeta se queda como está y nada se conecta."); return; }
    if (!g.estrenada) { S.panel = S.panel === "primera" ? null : "primera"; return; }
    g.on = true; programa(g); HACER.revisar();
  },
  gprender() {
    const id = S.now, g = G(); Object.assign(g, { on: true, estrenada: true, ocupado: g.subir === "nunca" ? "revisar" : "subir" }); S.panel = "cambios";
    luego(1300, id, (g) => { g.ocupado = null; g.hecho = "ahora mismo"; });
  },
  gajuste(a) {
    const g = G(), [k, v] = a.split(":"); g[k] = v; g.cuenta = null;
    if (!g.on) return;
    if (k === "subir" && v === "nunca" && g.falla === "permiso") g.falla = null;
    programa(g); if (k === "traer" && v === "auto" && g.entran.length) HACER.traer();
  },
  gpanel(cual) { S.panel = S.panel === cual ? null : cual; S.ver = null; S.menu = null; if (S.panel) S.focus = ".gpanel"; },
  gcerrar() { S.panel = null; S.ver = null; S.pagina = false; S.focus = "[data-estado]"; },
  gver(id) { S.ver = S.ver === id ? null : id; },
  gcopiar() { say("Copiadas. En este mockup no se copia nada de verdad."); },
  gsacadas() { G().viejas = []; say("Ninguna rama lleva ya la carpeta. Es la misma en todas."); },
  gbuscar() {
    const g = G(); g.repo = g.repo === "no" ? "remoto" : "ok";
    if (g.repo === "ok") { S.panel = "primera"; say("Se encontró el repositorio en línea."); } else say("Ya usa Git. Falta el repositorio en línea.");
  },
  /* Choques */
  gcual(i) { S.cual = +i; S.junta = false; },
  gelige(a) { const [i, v] = a.split(":"), c = G().choques[S.cual]; c.elegido[i] = v; },
  gjuntar() { const c = G().choques[S.cual]; S.junta = !S.junta; c.junta ??= c.trozos.map((t) => t.igual ?? `${t.mia}\n${t.suya}`).join("\n"); if (S.junta) S.focus = "[data-junta]"; },
  /** Ya decidido. Si queda igual que en GitHub no hay nada que subir. */
  gdecide(como) {
    const g = G(), c = g.choques[S.cual], final = como === "partes" ? texto(c) : como === "junta" ? c.junta : version(c, como);
    g.choques.splice(S.cual, 1); S.cual = 0; S.junta = false;
    if (final !== version(c, "suya")) g.salen.push({ ...c, quien: "Tú", cuando: "ahora mismo", que: "Decidido", lineas: final.split("\n").map((l) => [version(c, "suya").split("\n").includes(l) ? " " : "+", l]) });
    say(g.choques.length ? "Listo. Falta otro." : "Listo. La versión que no quedó sigue en el historial de Git.");
    if (!g.choques.length) { S.pagina = false; S.panel = "cambios"; programa(g); }
  },
});
const version = (c, cual) => c.trozos.map((t) => t.igual ?? t[cual]).join("\n");
const texto = (c) => c.trozos.map((t, i) => t.igual ?? (c.elegido[i] === "ambas" ? `${t.mia}\n${t.suya}` : c.elegido[i] ? t[c.elegido[i]] : null)).filter((x) => x !== null).join("\n");

/* ===== Piezas que comparten ===== */
const interruptor = (g) => `<button class="interruptor" role="switch" aria-checked="${g.on && g.repo === "ok"}" data-do="ginterruptor" aria-label="Mantener al día con Git" title="${g.on ? "Apagar Git" : "Prender Git"}"><i></i></button>`;
const diferencia = (x) => `<div class="dif exact">${x.lineas.map(([s, t]) => `<p class="${s === "+" ? "mas" : s === "-" ? "menos" : ""}"><span aria-label="${s === "+" ? "Se agrega" : s === "-" ? "Se quita" : ""}">${s}</span>${esc(t)}</p>`).join("")}</div>`;
const renglon = (x, dentro) => `<li><button class="cosa" data-do="gver" data-a="${x.id}" aria-expanded="${S.ver === x.id}">${I(CLASES[x.clase][0])}<span class="grow"><b>${esc(x.nombre)}</b><small>${x.clase === "indice" ? "" : `${CLASES[x.clase][1]}. `}${x.que}, ${x.quien === "Tú" ? "" : `de ${x.quien}, `}${x.cuando}</small></span>${I("chevron-right", "gira")}</button>${dentro && S.ver === x.id ? diferencia(x) : ""}</li>`;
const lista = (xs, dentro) => `<ul class="cosas">${xs.map((x) => renglon(x, dentro)).join("")}</ul>`;
const ajuste = (g, k) => { const [nombre, icon, ops] = AJUSTES[k]; return `<fieldset class="ajuste"><legend>${I(icon)}${nombre}</legend>${Object.entries(ops).map(([v, [n, d]]) => `<button role="radio" aria-checked="${g[k] === v}" data-do="gajuste" data-a="${k}:${v}"><i></i><span><b>${n}</b><small>${d}</small></span></button>`).join("")}</fieldset>`; };
/** Los tres ajustes en una frase, para no abrirlos. */
const resumen = (g) => `${{ auto: "Trae solo", boton: "Trae con un botón", nunca: "No trae" }[g.traer]}, ${{ auto: "sube solo", boton: "sube con un botón", nunca: "no sube" }[g.subir]}${g.traer === "nunca" ? "" : g.que === "carpeta" ? " y trae solo la carpeta" : " y trae todo el proyecto"}.`;
const sinTocar = (g) => (g.que === "carpeta" ? `Tu rama ${g.rama} y tus 4 archivos sin commit no se tocan.` : `Al traer se adelanta ${g.rama}, si no choca con tus 4 archivos sin commit.`);
const avisoFalla = (g) => g.falla === "internet" ? `<div class="aviso warning">${I("wifi-off")}<div><b>Sin internet</b><p>Puedes seguir trabajando: todo queda guardado aquí. ${g.traer === "nunca" ? "" : "Mientras, no se sabe si hay algo nuevo en GitHub. "}${g.salen.length && g.subir !== "nunca" ? (g.subir === "auto" ? "Cuando vuelva, lo tuyo se sube solo." : "Cuando vuelva, podrás subir lo tuyo.") : ""}</p><div class="acts"><button class="btn small" data-do="gotravez">${I("refresh-cw")}Probar otra vez</button></div></div></div>`
  : g.falla === "permiso" ? `<div class="aviso error">${I("key-round")}<div><b>GitHub no te deja subir aquí</b><p>${g.insiste ? "Sigue sin permiso. Se probó ahora mismo." : "Tu sesión de Git puede leer este repositorio, pero no subir."} Pídele permiso a quien lo administra. Lo tuyo sigue en esta computadora.</p><div class="acts"><button class="btn small" data-do="gotravez">${I("refresh-cw")}Probar otra vez</button><button class="btn small plain" data-do="gajuste" data-a="subir:nunca">Dejar de intentar subir</button></div></div></div>` : "";
const ORDENES = (g) => g.viejas.map((r) => `git switch ${r}\ngit rm -r --cached .ai-orchestra\ngit commit -m "La carpeta vive en su rama"`).join("\n");
const avisoViejas = (g) => (g.viejas.length ? `<div class="aviso warning">${I("git-branch")}<div><b>Falta un paso tuyo: ${plural(g.viejas.length, "rama lleva", "ramas llevan")} su propia copia</b><p>${g.viejas.map((v) => `<code>${v}</code>`).join(" y ")}. Al estar en una de ellas, Git puede poner su copia vieja sobre la carpeta. Lo que guardaste no se pierde: está en la rama aparte. Se arregla con un commit en cada una.</p><details><summary>Ver las órdenes</summary><pre class="exact">${esc(ORDENES(g))}</pre></details><div class="acts"><button class="btn small" data-do="gcopiar">${I("copy")}Copiar las órdenes</button><button class="btn small plain" data-do="gsacadas">Ya lo hice</button></div></div></div>` : "");
const queVaAPasar = (g) => `<ul class="pasara"><li>${I(g.subir === "nunca" ? "monitor" : "arrow-up")}<span>${g.subir === "nunca" ? "<b>No se sube nada.</b> La carpeta queda en una rama aparte, <code>ai-orchestra</code>, solo en esta computadora." : `<b>Se suben 14 archivos</b> a una rama aparte, <code>ai-orchestra</code>, en ${REPO}: 6 prompts, 4 piezas, el índice y 3 guías. Los verá quien pueda ver el repositorio.`}</span></li><li>${I("lock")}<span><b>No se suben</b> <code>propuestas/</code>, <code>usados/</code>, <code>vitrina/</code> ni <code>pruebas/</code>.</span></li><li>${I("folder")}<span><b>Una sola carpeta para todas las ramas.</b> Cambiar de rama ya no cambia tus prompts.</span></li><li>${I("git-branch")}<span><b>Te toca un paso:</b> <code>main</code> y <code>cobro-en-linea</code> todavía llevan la carpeta. Al prender te damos las órdenes para sacarla.</span></li></ul>`;
const sesion = `<small class="sesion">${I("key-round")}Usa la sesión de Git de esta computadora. No pide ni guarda contraseñas.</small>`;
const sinRepo = (g) => g.repo === "no" ? `<h2 class="title">Este proyecto no usa Git</h2><p>Para mantener la carpeta al día hace falta un repositorio. AI Orchestra no lo crea: hazlo tú o pídeselo a tu agente.</p><pre class="exact orden">git init</pre>`
  : `<h2 class="title">Falta un repositorio en línea</h2><p>El proyecto ya usa Git, pero solo en esta computadora. Crea uno vacío en GitHub y dile a Git cuál es.</p><pre class="exact orden">git remote add origin https://github.com/tu-cuenta/tu-proyecto.git</pre>`;
const accionesRepo = `<div class="acts"><button class="btn small" data-do="gcopiar">${I("copy")}Copiar la orden</button><button class="btn small primary" data-do="gbuscar">${I("refresh-cw")}Buscar otra vez</button></div>`;
