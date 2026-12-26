"use strict";
/* El proyecto por crear: partes y lugares libres, unidos con cables. De aquí salen lo que choca y los archivos. Lo comparten Resumen y Mesa. */
const lista = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${/^h?i(?!e)/i.test(a.at(-1)) ? "e" : "y"} ${a.at(-1)}`);
const llano = (s) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const slug = (s) => llano(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const numero = (v) => (String(v).match(/\d+(\.\d+)*/)?.[0] ?? "").split(".").map(Number);
const menor = (a, b) => { const x = numero(a), y = numero(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false; };

/* ===== Partes, lugares y cables =====
   Una parte: { id, rol, alias, v, de, porque, x, y }. `rol` puede ir vacío: es una parte propia. Si tiene rol y `v` está vacío, la propone el agente.
   Un lugar es igual, con `desde` como versión mínima. Un cable: { id, a, b, t }. */
const nuevo = () => ({ nombre: "", trata: "", carpeta: null, tipo: "", combo: null, vacio: false, n: 0, nodos: [], cables: [], sin: [], trabajo: structuredClone(DE_INICIO), dejar: [] });
const rolDe = (n) => ROLES[n.rol] ?? PROPIA;
const esLugar = (n) => !!ROLES[n.rol]?.lugar;
const nodo = (d, id) => d.nodos.find((n) => n.id === id);
const partes = (d) => d.nodos.filter((n) => !esLugar(n)), lugares = (d) => d.nodos.filter(esLugar);
const con = (d, rol) => d.nodos.filter((n) => n.rol === rol), uno = (d, rol) => (con(d, rol).length === 1 ? con(d, rol)[0] : null);
const propia = (n) => !ROLES[n.rol], deAgente = (n) => !propia(n) && !n.v.length;
const nombreDe = (d, n) => n.alias?.trim() || (n.rol === "pantalla" && d.tipo === "juego" ? "Motor" : rolDe(n).nombre);
const valor = (n) => (deAgente(n) ? "Lo propone el agente" : lista(n.v) || n.alias.trim() || "Sin nombre");
const enFrase = (d, n) => (deAgente(n) ? `${nombreDe(d, n)}, por proponer,` : n.alias?.trim() || lista(n.v) || "una parte sin nombre");
const tipoDice = (d) => TIPOS[d.tipo]?.[1] ?? d.tipo.trim(), tipoNombre = (d) => TIPOS[d.tipo]?.[0] ?? d.tipo.trim();
const opcionesDe = (d, n) => { const base = SUGIERE[d.tipo]?.[n.rol] ?? CATALOGO[n.rol]?.slice(0, 5) ?? []; return [...base, ...n.v.filter((x) => !base.includes(x))]; };

const vecinos = (d, n) => d.cables.filter((c) => c.a === n.id || c.b === n.id).map((c) => nodo(d, c.a === n.id ? c.b : c.a));
const lugaresDe = (d, n) => vecinos(d, n).filter(esLugar);
/** Lo que corre en algún lado: las pantallas y servidores; si no hay, el lenguaje; si tampoco, las partes propias. */
const principales = (d) => { const p = [...con(d, "pantalla"), ...con(d, "servidor")]; return p.length ? p : con(d, "lenguaje").length ? con(d, "lenguaje") : partes(d).filter((n) => !ROLES[n.rol]); };
const hayReparto = (d) => principales(d).some((p) => lugaresDe(d, p).length);
/** Dónde corre una parte. Sin cables a ningún lugar, el proyecto entero corre en todos. */
const enDe = (d, n) => (hayReparto(d) ? lugaresDe(d, n) : principales(d).includes(n) ? lugares(d) : []);
const enParte = (d, n) => { const e = lugaresDe(d, n); return e.length && e.length < lugares(d).length ? e : []; };
const unidos = (d, a, b) => d.cables.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
function conectar(d, a, b, t) {
  if (a === b || unidos(d, a, b)) return null;
  if (esLugar(nodo(d, a))) [a, b] = [b, a]; const B = nodo(d, b);
  const c = { id: `c${++d.n}`, a, b, t: t ?? (esLugar(B) ? "corre en" : ENLACES[B.rol] ?? "") }; d.cables.push(c); return c;
}
/** Une lo nuevo con lo evidente, y solo si no hay duda. Lo demás lo une la persona. */
function conectarSolo(d, n) {
  const pant = con(d, "pantalla"), une = (a, b) => a && b && conectar(d, a.id, b.id);
  if (esLugar(n)) { const otros = lugares(d).filter((x) => x !== n), cand = pant.length ? pant : principales(d); for (const p of cand) { const l = lugaresDe(d, p).length; if (otros.length ? l === otros.length : cand.length === 1) une(p, n); } return; }
  if (n.rol === "lenguaje") une(uno(d, "pantalla") ?? (pant.length ? null : uno(d, "servidor")), n);
  if (n.rol === "datos") une(uno(d, "servidor") ?? uno(d, "pantalla") ?? uno(d, "lenguaje"), n);
  if (n.rol === "servidor") une(uno(d, "pantalla"), n);
  if (n.rol === "pantalla") { for (const l of lugares(d)) if (!vecinos(d, l).length) une(n, l); for (const r of ["servidor", "lenguaje", "datos"]) { const x = uno(d, r); if (x && !vecinos(d, x).length) une(n, x); } }
}
function agregar(d, { rol = "", v = [], de = "yo", x, y, alias = "", solo = true, ...mas }) {
  const n = { id: `n${++d.n}`, rol, alias, v: [v].flat(), de, porque: "", desde: "", ...(x === undefined ? sitio(d) : { x, y }), ...mas };
  d.nodos.push(n); d.sin = d.sin.filter((r) => r !== rol); if (solo) conectarSolo(d, n); return n;
}
/** Agrega algo por su nombre. En Resumen, lo que cabe en una parte que ya existe se queda ahí. */
function agregarNombre(d, texto, rol, { junto = true, ...donde } = {}) {
  const hueco = rol && !ROLES[rol]?.lugar && con(d, rol).find(deAgente), igual = junto && ROLES[rol]?.varias && uno(d, rol);
  const n = hueco || (igual && !(rol === "lenguaje" && principales(d).length > 1) ? igual : null);
  if (n && junto) { if (!n.v.includes(texto)) n.v.push(texto); n.de = "yo"; return n; }
  return agregar(d, rol || !texto ? { rol, v: texto ? [texto] : [], ...donde } : { alias: texto, ...donde });
}
function quitar(d, id) {
  const n = nodo(d, id); d.nodos = d.nodos.filter((x) => x !== n); d.cables = d.cables.filter((c) => c.a !== id && c.b !== id);
  if (ROLES[n.rol] && !esLugar(n) && !con(d, n.rol).length && !["procesadores", "herramientas"].includes(n.rol)) d.sin.push(n.rol);
}
function ponerCombo(d, id) {
  const c = COMBINACIONES[id]; Object.assign(d, { combo: id, tipo: c.tipo, nodos: [], cables: [], sin: [], dejar: [], vacio: false });
  for (const [rol, v] of Object.entries(c.pone)) agregar(d, { rol, v, de: "combo", x: 0, y: 0 });
  for (const v of c.en) agregar(d, { rol: claseDe(v), v, de: "combo", x: 0, y: 0, desde: c.desde?.[v] ?? "" });
  d.sin = [...c.sin]; acomodar(d);
}
const claseDe = (v) => Object.keys(CATALOGO).find((r) => CATALOGO[r].some((x) => llano(x) === llano(v))) ?? "";
/** Devuelve lo que cambió de paso, para decirlo. */
function poner(d, id, v) {
  const n = nodo(d, id);
  if (rolDe(n).varias) { n.v = n.v.includes(v) ? n.v.filter((x) => x !== v) : [...n.v, v]; n.de = "yo"; return ""; }
  n.v = [v]; n.de = "yo"; n.porque = "";
  const va = n.rol === "pantalla" && TECNOLOGIAS[v]?.va_con, l = va && (vecinos(d, n).find((x) => x.rol === "lenguaje") ?? uno(d, "lenguaje"));
  if (l && l.de !== "yo" && l.v.join() !== va.join()) { l.v = [...va]; l.de = "combo"; return `También cambié el lenguaje a ${lista(va)}, que no habías escogido tú.`; }
  return "";
}
/** Un nombre propio, o una clase conocida si coincide. */
function llamar(d, n, texto) { const r = Object.keys(ROLES).find((k) => llano(ROLES[k].nombre) === llano(texto) && !!ROLES[k].lugar === esLugar(n)); if (r) { n.rol = r; n.alias = ""; } else n.alias = texto; }

/* ===== Acomodar en la Mesa: lugares arriba, lo que corre en medio, lo demás a los lados ===== */
const W = 190, H = 56, PX = W + 60, PY = H + 54;
function acomodar(d) {
  const pone = (n, c, f) => { n.x = Math.round(c * PX); n.y = Math.round(f * PY); }, L = lugares(d), P = con(d, "pantalla"), aux = [...con(d, "pruebas"), ...con(d, "herramientas"), ...con(d, "procesadores")];
  let f = 0; for (let i = 0; i < L.length; i += 4) { const g = L.slice(i, i + 4), c = g.length === 4 ? 0 : (3 - g.length) / 2; g.forEach((n, j) => pone(n, c + j, f)); f++; }
  con(d, "lenguaje").forEach((n, i) => pone(n, 0, f + i)); aux.forEach((n, i) => pone(n, 3, f + i));
  if (!P.length && !con(d, "servidor").length) con(d, "lenguaje").forEach((n, i) => pone(n, 1, f + i));
  let g = f + (!P.length && !con(d, "servidor").length ? con(d, "lenguaje").length : 0); P.forEach((n, i) => pone(n, 1 + (i % 2), g + Math.floor(i / 2))); g += Math.ceil(P.length / 2);
  for (const n of [...con(d, "servidor"), ...con(d, "datos")]) pone(n, 1, g++);
  partes(d).filter((n) => !ROLES[n.rol]).forEach((n, i) => pone(n, 2, f + Math.ceil(P.length / 2) + i));
}
/** El primer hueco libre, para lo que se agrega sin decir dónde. */
function sitio(d) { for (let f = 0; f < 40; f++) for (const c of [1, 2, 0, 3]) { const x = c * PX, y = f * PY; if (!d.nodos.some((n) => Math.abs(n.x - x) < W + 14 && Math.abs(n.y - y) < H + 14)) return { x, y }; } return { x: 0, y: 0 }; }

/* ===== La carpeta ===== */
const carpeta = (d) => d.carpeta ?? (slug(d.nombre) ? `~/proyectos/${slug(d.nombre)}` : "");
const ocupada = (d) => EXISTEN[carpeta(d).replace(/\/+$/, "")] ?? null;
function libre(d) { const base = carpeta(d).replace(/\/+$/, ""); let n = 2; while (`${base}-${n}` in EXISTEN) n++; return `${base}-${n}`; }

/* ===== Lo que choca, lo que se sabe y lo que hay que comprobar ===== */
const fuente = (t) => `${TECNOLOGIAS[t].dato[1]}, revisado el ${REVISADO}`;
function choques(d) {
  const out = [];
  for (const n of con(d, "pantalla")) for (const v of n.v) {
    const t = TECNOLOGIAS[v]; if (!t) continue;
    const add = (id, toca, titulo, porque, arreglos) => out.push({ id: `${n.id}/${id}`, partes: [n.id, ...toca.map((x) => x.id)], titulo, porque, fuente: fuente(v), aceptado: d.dejar.includes(`${n.id}/${id}`), arreglos });
    const L = vecinos(d, n).filter((x) => x.rol === "lenguaje"), leng = L.length ? L : con(d, "lenguaje"), en = enDe(d, n);
    const cambiar = (a) => ({ texto: `Cambiar ${v} por ${a}`, detalle: `También cambia el lenguaje a ${lista(TECNOLOGIAS[a].va_con)}.`, hacer: () => { Object.assign(n, { v: [a], de: "yo", porque: "" }); if (leng[0]) Object.assign(leng[0], { v: [...TECNOLOGIAS[a].va_con], de: "yo", porque: "" }); } });
    for (const [clase, si] of Object.entries(t.solo ?? {})) {
      const fuera = en.filter((x) => x.rol === clase && !si.includes(x.v[0])), dentro = en.filter((x) => x.rol === clase && si.includes(x.v[0])), nf = lista(fuera.map((x) => x.v[0]));
      if (fuera.length) add(`solo ${nf}`, fuera, `${v} no va con ${nf}`, `${t.dato[0]} Tú pediste que también funcione en ${nf}.`, [
        { texto: `Usar ${v} solo en ${lista(si)}, y otra pantalla en ${nf}`, detalle: "La otra la propone el agente, o la escoges tú.", hacer: () => { if (!hayReparto(d)) for (const x of dentro) conectar(d, n.id, x.id); d.cables = d.cables.filter((c) => !(c.a === n.id && fuera.some((x) => x.id === c.b))); const o = agregar(d, { rol: "pantalla", solo: false, ...junto(d, n) }); for (const x of fuera) conectar(d, o.id, x.id); } },
        cambiar("Tauri 2"),
        { texto: `Dejar solo ${lista(si)}`, detalle: `El proyecto ya no será para ${nf}.`, hacer: () => { for (const x of fuera) quitar(d, x.id); } }]);
    }
    if (t.pide && leng.some((l) => l.v.length) && !leng.some((l) => l.v.includes(t.pide))) add(`pide ${t.pide}`, leng, `${v} no va solo con ${lista(leng.flatMap((l) => l.v))}`, `${t.dato[0]} Tú escogiste ${lista(leng.flatMap((l) => l.v))}.`, [
      { texto: `Agregar ${t.pide}`, detalle: "Lo que ya escogiste se queda.", hacer: () => { leng[0].v.push(t.pide); leng[0].de = "yo"; } },
      { texto: "Que el agente proponga la pantalla", detalle: `El lenguaje se queda en ${lista(leng.flatMap((l) => l.v))}.`, hacer: () => { n.v = []; } }]);
    for (const [meta, min] of Object.entries(t.minimos ?? {})) { const l = en.find((x) => x.v[0] === meta); if (l?.desde && menor(l.desde, min)) add(`${meta} ${l.desde}`, [l], `${v} no va con ${meta} ${l.desde}`, `${t.dato[0]} Tú pediste desde ${meta} ${l.desde}.`, [
      { texto: `Pedir ${meta} ${min} o más`, detalle: "Quien tenga una versión anterior no podrá usarlo.", hacer: () => { l.desde = min; } },
      ...(v === "Electron" && meta === "Mac" && !menor(l.desde, TECNOLOGIAS["Tauri 2"].minimos.Mac) ? [cambiar("Tauri 2")] : [])]); }
  }
  return out;
}
const junto = (d, n) => { for (const [dx, dy] of [[1, 0], [-1, 0], [1, 1], [-1, 1], [2, 0]]) { const x = n.x + dx * PX, y = n.y + dy * PY; if (!d.nodos.some((o) => Math.abs(o.x - x) < W + 14 && Math.abs(o.y - y) < H + 14)) return { x, y }; } return sitio(d); };
const pendientes = (d) => choques(d).filter((c) => !c.aceptado);
const chocan = (d, id) => pendientes(d).find((c) => c.partes.includes(id));
const usadas = (d) => [...new Set(partes(d).filter((n) => n.rol && n.rol !== "procesadores").flatMap((n) => n.v))];
const sabido = (d) => usadas(d).filter((t) => TECNOLOGIAS[t]?.dato).map((t) => [t, TECNOLOGIAS[t].dato[0], fuente(t)]);
const sinDato = (d) => usadas(d).filter((t) => !TECNOLOGIAS[t]?.dato);
const dudas = (d) => usadas(d).flatMap((t) => (TECNOLOGIAS[t]?.duda && lugares(d).some((l) => l.v[0] === TECNOLOGIAS[t].duda[0]) ? [TECNOLOGIAS[t].duda[1]] : []));
const pideDe = (d, l) => { const n = con(d, "pantalla").find((p) => enDe(d, p).includes(l) && p.v.some((t) => TECNOLOGIAS[t]?.minimos?.[l.v[0]])), t = n?.v.find((x) => TECNOLOGIAS[x]?.minimos?.[l.v[0]]); return t ? [t, TECNOLOGIAS[t].minimos[l.v[0]]] : null; };
const avisoDe = (v) => { const solo = Object.values(TECNOLOGIAS[v]?.solo ?? {})[0]; return solo ? `Solo ${lista(solo)}` : ""; };
/** Todo lo que se deja al agente. */
function porProponer(d) {
  const sueltos = hayReparto(d) ? lugares(d).filter((l) => !vecinos(d, l).length) : [], nadie = hayReparto(d) ? con(d, "pantalla").filter((p) => !lugaresDe(d, p).length) : [];
  return [!partes(d).length && "Con qué se hace", ...partes(d).filter(deAgente).map((n) => nombreDe(d, n) + (enParte(d, n).length ? ` para ${lista(enParte(d, n).map((l) => l.v[0]))}` : "")), !lugares(d).length && "Dónde debe funcionar", ...sueltos.map((l) => `Qué corre en ${l.v[0]}`), ...nadie.map((p) => `Dónde corre ${enFrase(d, p).replace(/,$/, "")}`), ...lugares(d).filter((l) => ["sistema", "telefono"].includes(l.rol) && !l.desde).map((l) => `Versión mínima de ${l.v[0]}`)].filter(Boolean);
}

/* ===== Decirlo con palabras ===== */
const buena = (n) => n.porque?.trim() || n.v.filter((v) => TECNOLOGIAS[v]?.razon).slice(0, 1).map((v) => (n.v.length > 1 ? `${v}: ${TECNOLOGIAS[v].razon[0].toLowerCase()}${TECNOLOGIAS[v].razon.slice(1)}` : TECNOLOGIAS[v].razon))[0] || "";
const razon = (d, n) => buena(n) || (n.de === "combo" ? `De la combinación «${COMBINACIONES[d.combo]?.nombre}».` : "Lo pidió la persona, sin anotar por qué.");
const lugarDice = (l) => `${l.v[0]}${l.desde ? ` desde ${l.desde}` : ""}`;
const dicho = (d, n) => (lista(n.v) || "Sí lleva") + (enParte(d, n).length ? `, en ${lista(enParte(d, n).map((l) => l.v[0]))}` : "");
const clases = (d) => ["sistema", "telefono", "navegador", "lugar"].map((r) => [r, con(d, r)]).filter(([, l]) => l.length);
const noLleva = (d) => d.sin.map((r) => ROLES[r].nombre.toLowerCase());
const ORDEN = ["pantalla", "servidor", "lenguaje", "datos", "", "pruebas", "herramientas", "procesadores"];
const enOrden = (d) => partes(d).sort((a, b) => ORDEN.indexOf(a.rol) - ORDEN.indexOf(b.rol));
const relaciones = (d) => d.cables.filter((c) => !esLugar(nodo(d, c.b))).map((c) => `${enFrase(d, nodo(d, c.a))} ${c.t.trim() || "se conecta con"} ${enFrase(d, nodo(d, c.b)).replace(/,$/, "")}.`);

/* ===== El prompt ===== */
function partesDelPrompt(d) {
  const out = [], t = d.trabajo, hechas = enOrden(d).filter((n) => !deAgente(n));
  out.push({ tag: "tarea", texto: `Construye la primera versión de «${d.nombre}»${tipoDice(d) ? `, ${tipoDice(d)}` : ""}.${d.trata.trim() ? ` ${d.trata.trim()}` : ""}\n\nLa carpeta solo tiene documentos: el código empieza contigo. Lee \`AGENTS.md\` y \`DECISIONES.md\`. Haz primero lo mínimo que abra y funcione.` });
  out.push({ tag: "contexto", titulo: "Lo que ya se decidió", texto: [...hechas.map((n) => `- ${nombreDe(d, n)}: ${dicho(d, n)}.`), ...clases(d).map(([r, l]) => `- ${ROLES[r].plural}: ${lista(l.map(lugarDice))}.`), ...(d.sin.length ? [`- No lleva: ${lista(noLleva(d))}.`] : [])].join("\n") || "- Nada todavía: propónlo todo." });
  const falta = porProponer(d);
  if (falta.length) out.push({ tag: "instrucciones", titulo: "Lo que debes proponer", texto: `${falta.map((f) => `- ${f}.`).join("\n")}\n\nPara cada una dime qué recomiendas y por qué. Espera mi respuesta antes de escribir código, y anótala en \`DECISIONES.md\`.` });
  const comprobar = [...dudas(d).map((x) => `- ${x}`), ...(sinDato(d).length ? [`- ${lista(sinDato(d))}: no hay datos anotados. Confirma que funcionen juntos y en lo que se pide.`] : []), ...choques(d).filter((c) => c.aceptado).map((c) => `- ${c.titulo}. Lo sé y quiero seguir así: dime si hay una forma.`), ...sabido(d).map(([x, txt, f]) => `- ${x}: ${txt} Dato de ${f}: confirma que siga igual.`)];
  if (comprobar.length) out.push({ tag: "instrucciones", titulo: "Comprueba antes de construir", texto: `Hazlo en la documentación oficial, no de memoria:\n${comprobar.join("\n")}\n\nSi algo no se puede, dímelo antes de cambiarlo.` });
  const trabajo = [t.git ? "Inicia Git en esta carpeta y haz un commit local por parte." : "No uses Git.", t.licencia !== "Ninguna por ahora" && `Agrega la licencia ${t.licencia}. Pregúntame a nombre de quién va.`, t.versiones !== "Sin versiones" && `Versiones: ${t.versiones.toLowerCase()}.`, `Los documentos van en ${t.idioma.toLowerCase()}.`, t.specs && "Prepara Spec Kit antes de escribir código.", t.bitacora && "Al terminar, agrega una fila a `BITACORA.md`."].filter(Boolean);
  out.push({ tag: "instrucciones", titulo: "Cómo se trabaja", texto: trabajo.map((x) => `- ${x}`).join("\n") });
  out.push({ tag: "restricciones", titulo: "Contraseñas y llaves", texto: "Nunca las escribas en el proyecto ni me las pidas. Si hace falta una, dime dónde la pongo yo." });
  for (const p of piezasDe(d)) out.push({ pieza: p, ...PIEZA_LISTA[p] });
  return out;
}
const piezasDe = (d) => [...d.trabajo.piezas, ...(d.trabajo.tdd ? ["tdd"] : [])];
/** Cómo queda cada pieza ya armada, igual que en `ai-orchestra build`. */
const PIEZA_LISTA = {
  limites: { tag: "restricciones", texto: "Haz lo que pido y nada más. Si se te ocurre algo extra, proponlo aparte.\n\nSi dudas entre dos caminos, muéstrame ambos con su costo y tu recomendación. No uses subagentes sin preguntarme. No publiques ni subas nada sin preguntarme." },
  "entrega-por-partes": { tag: "instrucciones", texto: "Trabaja por partes. Cada una queda funcionando y me la enseñas antes de seguir.\n\nCorre solo las pruebas de lo que cambiaste, y la suite completa una vez al final de cada parte." },
  "revision-visual": { tag: "terminado-cuando", texto: "Antes de enseñármelo, revísalo tú.\n\nContesta esto:\n\n- [ ] ¿Todo se lee bien, sin nada cortado ni encimado?\n- [ ] ¿Se siente limpio, con lo importante primero?\n- [ ] ¿Se entiende cómo usarlo sin explicación?\n- [ ] ¿Los textos están correctos y abre sin errores?" },
  tdd: { tag: "instrucciones", texto: PIEZAS.tdd.split("+++\n").at(-1).trim() },
};
const prompt = (d) => partesDelPrompt(d).map((p) => `<${p.tag}${p.titulo ? ` titulo="${p.titulo}"` : p.pieza ? ` pieza="${p.pieza}"` : ""}>\n${p.texto}\n</${p.tag}>`).join("\n\n");
const promptGuardado = (d) => `+++\nformato = 1\ntitulo = "Empezar ${d.nombre.replace(/["\\]/g, "")}"\n+++\n\n${partesDelPrompt(d).map((p) => (p.pieza ? `\`\`\`pieza ${p.pieza}\n\`\`\`` : p.tag === "tarea" ? p.texto : `\`\`\`pieza-propia ${p.tag} ${p.titulo}\n${p.texto}\n\`\`\``)).join("\n\n")}\n`;

/* ===== Los archivos ===== */
/** `enlaza` guarda de qué parte habla cada renglón, para ir de una cosa a la otra. */
function decisiones(d, enlaza = {}) {
  const celda = (s) => String(s).replace(/\|/g, "\\|"), fila = (a, b, c, id) => { const l = `| ${celda(a)} | ${celda(b)} | ${celda(c)} |`; if (id) for (const x of [id].flat()) enlaza[x] = l; return l; };
  const tabla = (f) => `| Qué | Decisión | Por qué |\n|---|---|---|\n${f.join("\n")}`, t = d.trabajo, si = (v) => (v ? "Sí" : "No");
  const s = [`# Decisiones de ${d.nombre || "tu proyecto"}`, "Qué se decidió antes de empezar y por qué. Si algo cambia, se edita aquí."], hechas = enOrden(d).filter((n) => !deAgente(n));
  if (hechas.length || d.sin.length) s.push(`## Con qué se hace${hechas.length ? `\n\n${tabla(hechas.map((n) => fila(nombreDe(d, n), dicho(d, n), razon(d, n), n.id)))}` : ""}${d.sin.length ? `\n\nNo lleva: ${lista(noLleva(d))}.` : ""}`);
  if (relaciones(d).length) s.push(`## Cómo se conecta\n\n${relaciones(d).map((r) => `- ${r}`).join("\n")}`);
  if (lugares(d).length) s.push(`## Dónde debe funcionar\n\n${tabla(clases(d).map(([r, l]) => fila(l.length > 1 ? ROLES[r].plural : ROLES[r].nombre, lista(l.map(lugarDice)), razon(d, l.find((x) => x.porque) ?? l.find((x) => x.de === "yo") ?? l[0]), l.map((x) => x.id))))}`);
  const de = (k) => (JSON.stringify(t[k]) === JSON.stringify(DE_INICIO[k]) ? "De inicio." : "Lo pidió la persona.");
  s.push(`## Cómo se trabaja\n\n${tabla(Object.entries(TRABAJO).map(([k, [n]]) => fila(n, Array.isArray(t[k]) ? lista(t[k]) || "Ninguna" : typeof t[k] === "string" ? t[k] : si(t[k]), de(k))))}`);
  const falta = porProponer(d); if (falta.length) s.push(`## Por decidir\n\nLo propone el agente y lo acepta una persona.\n\n${falta.map((f) => { const l = `- ${f}`, n = partes(d).find((x) => deAgente(x) && f.startsWith(nombreDe(d, x)) && !enlaza[x.id]); if (n) enlaza[n.id] = l; return l; }).join("\n")}`);
  const ac = choques(d).filter((c) => c.aceptado); if (ac.length) s.push(`## Choques que se aceptaron\n\n${ac.map((c) => `- ${c.titulo}. ${c.porque} Fuente: ${c.fuente}.`).join("\n")}`);
  if (sabido(d).length) s.push(`## Lo que se sabe\n\n${sabido(d).map(([x, txt, f]) => `- **${x}:** ${txt} Fuente: ${f}.`).join("\n")}`);
  const com = [...dudas(d), ...(sinDato(d).length ? [`${lista(sinDato(d))}: no hay datos anotados.`] : [])]; if (com.length) s.push(`## Por comprobar en la documentación oficial\n\n${com.map((c) => `- ${c}`).join("\n")}`);
  return `${s.join("\n\n")}\n`;
}
function archivos(d) {
  const enlaza = {}, t = d.trabajo, guia = [`# ${d.nombre || "Tu proyecto"}`, d.trata.trim(), "Antes de cambiar algo, busca tu tarea en [.ai-orchestra/INDICE.md](.ai-orchestra/INDICE.md).", "Lo que ya se decidió, y por qué, está en [DECISIONES.md](DECISIONES.md). Si algo no funciona, propón el cambio: una persona decide.", t.bitacora && "Al terminar un encargo, agrega una fila a [BITACORA.md](BITACORA.md).", "Para usar piezas, o proponer cambios a ellas y al índice: [.ai-orchestra/cuaderno/CUADERNO.md](.ai-orchestra/cuaderno/CUADERNO.md)."].filter(Boolean).join("\n\n");
  return [
    ["AGENTS.md", "Lo primero que lee un agente", `${guia}\n`],
    ["DECISIONES.md", "Qué se decidió y por qué", decisiones(d, enlaza)],
    t.bitacora && ["BITACORA.md", "Qué se pidió y qué se hizo", "# Bitácora\n\nQué se pidió y qué se hizo. Lo más nuevo va al final.\n\n| N.º | Fecha | Qué pidió | Qué se hizo | Commit | Notas |\n|---|---|---|---|---|---|\n"],
    [".ai-orchestra/INDICE.md", "Dónde trabajar, por tarea", "# Dónde trabajar\n\nBusca tu tarea y empieza por ahí. Para ver una carpeta por dentro: `ai-orchestra map carpeta`\n\nTodavía no hay tareas anotadas.\n"],
    t.idioma === "Inglés" && [".ai-orchestra/ajustes.toml", "El idioma de los documentos", 'idioma = "en"\n'],
    [".ai-orchestra/cuaderno/prompts/empezar.md", "El prompt para tu agente", promptGuardado(d)],
    [".ai-orchestra/cuaderno/CUADERNO.md", "Cómo usar y proponer piezas", CUADERNO],
    ...piezasDe(d).map((p) => [`.ai-orchestra/cuaderno/piezas/${p}.md`, "Una pieza que trae la aplicación", PIEZAS[p]]),
  ].filter(Boolean).map(([ruta, trata, texto]) => ({ ruta, trata, texto, enlaza: ruta === "DECISIONES.md" ? enlaza : {} }));
}
/** Qué falta para poder crear, o nada. Solo hacen falta el nombre y una carpeta libre: lo demás puede quedar al agente. */
function traba(d) {
  if (!d.nombre.trim()) return { texto: "Falta el nombre", boton: "Poner nombre", ir: "nombre" };
  if (ocupada(d)) return { texto: "La carpeta tiene archivos", boton: "Ver la carpeta", ir: "carpeta", mal: true };
  const c = pendientes(d); return c.length ? { texto: c.length === 1 ? "Dos decisiones chocan" : `${c.length} choques`, boton: "Ver qué choca", ir: c[0].partes[0], mal: true } : null;
}
