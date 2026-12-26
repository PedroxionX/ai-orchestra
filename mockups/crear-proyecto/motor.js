"use strict";
/* Las decisiones, lo que choca y los archivos que salen de ellas. Lo comparten las tres propuestas. */
const lista = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${/^h?i(?!e)/i.test(a.at(-1)) ? "e" : "y"} ${a.at(-1)}`);
const slug = (s) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const numero = (v) => (String(v).match(/\d+(\.\d+)*/)?.[0] ?? "").split(".").map(Number);
const menor = (a, b) => { const x = numero(a), y = numero(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false; };

/* ===== Un proyecto por crear =====
   Cada decisión dice su valor y de quién es: «yo», «combo» (la combinación), «inicio» (lo de siempre) o «agente».
   Un valor vacío es «no lleva». */
const nuevo = () => ({ nombre: "", trata: "", carpeta: null, tipo: null, combo: null, dec: Object.fromEntries(TRABAJO.map((k) => [k, { v: DE_INICIO[k], de: "inicio" }])), razon: {}, dejar: [] });
const llaves = (d) => (d.tipo ? LLEVA[d.tipo].split(" ").map((k) => k.replace("?", "")) : []);
const opcional = (d, k) => (k === "piezas" ? true : !!d.tipo && LLEVA[d.tipo].includes(`${k}?`));
const TECNICAS = ["pantalla", "lenguaje", "servidor", "datos", "pruebas", "herramientas"];
const DONDE = ["sistemas", "procesadores", "navegadores", "telefonos", "minimos"];
const nombreDe = (d, k) => (k === "pantalla" && d.tipo === "juego" ? "Motor" : PARTES[k].nombre);
const opcionesDe = (d, k) => { const o = OPCIONES[k] ?? {}, base = o[d.tipo] ?? o["*"] ?? [], v = d.dec[k]?.v; return [...base, ...[v].flat().filter((x) => typeof x === "string" && x && !base.includes(x))]; };
const deAgente = (d, k) => d.dec[k]?.de === "agente";
const noLleva = (d, k) => !deAgente(d, k) && (d.dec[k]?.v === "" || d.dec[k]?.v?.length === 0);
const metas = (d) => ["sistemas", "telefonos"].flatMap((k) => (llaves(d).includes(k) && Array.isArray(d.dec[k]?.v) && !deAgente(d, k) ? d.dec[k].v : []));

function ponerTipo(d, tipo) {
  d.tipo = tipo; d.combo = null;
  for (const k of [...TECNICAS, ...DONDE]) delete d.dec[k];
  for (const k of llaves(d)) d.dec[k] = opcional(d, k) ? { v: "", de: "inicio" } : { v: null, de: "agente" };
}
function ponerCombo(d, id) {
  const c = COMBINACIONES[id]; ponerTipo(d, c.tipo); d.combo = id; d.dejar = [];
  for (const [k, v] of Object.entries(c.pone)) d.dec[k] = { v: structuredClone(v), de: "combo" };
}
/** Devuelve lo que cambió de paso, para decirlo. */
function poner(d, k, v) {
  if (PARTES[k].varias) {
    const hoy = Array.isArray(d.dec[k].v) && !deAgente(d, k) ? d.dec[k].v : [], sig = hoy.includes(v) ? hoy.filter((x) => x !== v) : [...hoy, v], orden = opcionesDe(d, k);
    d.dec[k] = sig.length ? { v: sig.sort((a, b) => (orden.indexOf(a) + 99 * !orden.includes(a)) - (orden.indexOf(b) + 99 * !orden.includes(b))), de: "yo" } : opcional(d, k) ? { v: "", de: "yo" } : { v: null, de: "agente" };
    return "";
  }
  d.dec[k] = { v, de: "yo" };
  const va = k === "pantalla" && TECNOLOGIAS[v]?.va_con, l = d.dec.lenguaje;
  if (va && l && l.de !== "yo" && l.v !== va) { d.dec.lenguaje = { v: va, de: "combo" }; return `También cambié el lenguaje a ${va}, que no habías escogido tú.`; }
  return "";
}
const ponerMinimo = (d, meta, v) => { const m = { ...(d.dec.minimos?.v ?? {}) }; if (v.trim()) m[meta] = v.trim(); else delete m[meta]; d.dec.minimos = Object.keys(m).length ? { v: m, de: "yo" } : { v: null, de: "agente" }; };
const minimo = (d, meta) => d.dec.minimos?.v?.[meta] ?? "";
const sinMinimo = (d) => metas(d).filter((m) => !minimo(d, m));

/** Una decisión, en palabras. */
function dice(d, k) {
  const { v } = d.dec[k] ?? {};
  if (k === "minimos") { const con = metas(d).filter((m) => minimo(d, m)).map((m) => `${m} ${minimo(d, m)}`); return con.length ? lista(con) : "Que las proponga el agente"; }
  if (deAgente(d, k)) return "Que lo proponga el agente";
  if (noLleva(d, k)) return PARTES[k].sin;
  return Array.isArray(v) ? lista(v) : v;
}
const origen = (d, k) => ({ yo: "Tuyo", combo: "De la combinación", inicio: "De inicio", agente: "Lo propone el agente" })[k === "minimos" && !metas(d).some((m) => minimo(d, m)) ? "agente" : d.dec[k].de];
function razon(d, k) {
  if (d.razon[k]?.trim()) return d.razon[k].trim();
  const t = TECNOLOGIAS[d.dec[k].v]?.razon;
  if (t) return t;
  return { yo: "La escogió la persona, sin anotar por qué.", combo: `Viene de la combinación «${COMBINACIONES[d.combo]?.nombre ?? "de inicio"}».`, inicio: "Es lo que AI Orchestra pone de inicio." }[d.dec[k].de] ?? "";
}

/* ===== La carpeta ===== */
const carpeta = (d) => d.carpeta ?? (slug(d.nombre) ? `~/proyectos/${slug(d.nombre)}` : "");
const ocupada = (d) => EXISTEN[carpeta(d).replace(/\/+$/, "")] ?? null;
function libre(d) { const base = carpeta(d).replace(/\/+$/, ""); let n = 2; while (`${base}-${n}` in EXISTEN) n++; return `${base}-${n}`; }

/* ===== Lo que choca, lo que se sabe y lo que hay que comprobar ===== */
const fuente = (t) => `${TECNOLOGIAS[t].dato[1]}, revisado el ${REVISADO}`;
function choques(d) {
  const out = [], add = (id, partes, titulo, porque, tec, arreglos) => out.push({ id, partes, titulo, porque, fuente: fuente(tec), aceptado: d.dejar.includes(id), arreglos });
  const k = "pantalla", v = llaves(d).includes(k) && !deAgente(d, k) ? d.dec[k].v : "", t = TECNOLOGIAS[v];
  if (!t) return out;
  const cambiar = (a) => ({ texto: `Cambiar la pantalla a ${a}`, detalle: `También cambia el lenguaje a ${TECNOLOGIAS[a].va_con}.`, hacer: () => { d.dec.pantalla = { v: a, de: "yo" }; d.dec.lenguaje = { v: TECNOLOGIAS[a].va_con, de: "yo" }; delete d.razon.pantalla; delete d.razon.lenguaje; } });
  for (const [meta, si] of Object.entries(t.solo ?? {})) {
    const fuera = !deAgente(d, meta) && Array.isArray(d.dec[meta]?.v) ? d.dec[meta].v.filter((x) => !si.includes(x)) : [];
    if (fuera.length) add(`${v}/${fuera}`, [k, meta], `${v} no va con ${lista(fuera)}`, `${t.dato[0]} Tú pediste que también funcione en ${lista(fuera)}.`, v, [cambiar("Tauri 2"), { texto: `Dejar solo ${lista(si)}`, detalle: `El proyecto ya no será para ${lista(fuera)}.`, hacer: () => { d.dec[meta] = { v: [...si], de: "yo" }; } }]);
  }
  const l = d.dec.lenguaje;
  if (t.pide && l?.v && !deAgente(d, "lenguaje") && !l.v.includes(t.pide)) add(`${v}/${l.v}`, [k, "lenguaje"], `${v} no va solo con ${l.v}`, `${t.dato[0]} Tú escogiste ${l.v}.`, v, [
    { texto: `Cambiar el lenguaje a ${t.va_con}`, detalle: "La pantalla se queda igual.", hacer: () => { d.dec.lenguaje = { v: t.va_con, de: "yo" }; delete d.razon.lenguaje; } },
    { texto: "Que el agente proponga la pantalla", detalle: `El lenguaje se queda en ${l.v}.`, hacer: () => { d.dec.pantalla = { v: null, de: "agente" }; } }]);
  for (const [meta, min] of Object.entries(t.minimos ?? {})) if (metas(d).includes(meta) && minimo(d, meta) && menor(minimo(d, meta), min)) add(`${v}/${meta} ${minimo(d, meta)}`, [k, "minimos"], `${v} no va con ${meta} ${minimo(d, meta)}`, `${t.dato[0]} Tú pediste desde ${meta} ${minimo(d, meta)}.`, v, [
    { texto: `Pedir ${meta} ${min} o más`, detalle: "Quien tenga una versión anterior no podrá usarlo.", hacer: () => ponerMinimo(d, meta, min) },
    ...(v === "Electron" && meta === "Mac" && !menor(minimo(d, meta), TECNOLOGIAS["Tauri 2"].minimos.Mac) ? [cambiar("Tauri 2")] : [])]);
  return out;
}
const pendientes = (d) => choques(d).filter((c) => !c.aceptado);
const chocan = (d, k) => pendientes(d).find((c) => c.partes.includes(k));
const usadas = (d) => TECNICAS.filter((k) => llaves(d).includes(k) && !deAgente(d, k) && !noLleva(d, k)).flatMap((k) => d.dec[k].v);
const sabido = (d) => usadas(d).filter((t) => TECNOLOGIAS[t]?.dato).map((t) => [t, TECNOLOGIAS[t].dato[0], fuente(t)]);
const sinDato = (d) => usadas(d).filter((t) => !TECNOLOGIAS[t]?.dato);
const dudas = (d) => usadas(d).flatMap((t) => (TECNOLOGIAS[t]?.duda && metas(d).includes(TECNOLOGIAS[t].duda[0]) ? [TECNOLOGIAS[t].duda[1]] : []));
const porProponer = (d) => llaves(d).filter((k) => k !== "minimos" && deAgente(d, k));
/** Cómo cae una opción con lo demás que ya se escogió. */
function avisoDe(d, k, v) { if (k !== "pantalla") return ""; const solo = Object.values(TECNOLOGIAS[v]?.solo ?? {})[0]; return solo ? `Solo ${lista(solo)}` : ""; }

/* ===== El prompt ===== */
function partesDelPrompt(d) {
  const de = (ks) => ks.filter((k) => llaves(d).includes(k) && !deAgente(d, k) && k !== "minimos").map((k) => `- ${nombreDe(d, k)}: ${dice(d, k)}.`);
  const min = metas(d).filter((m) => minimo(d, m)).map((m) => `${m} ${minimo(d, m)}`), out = [];
  const trabajo = [d.dec.git.v === "Sí" ? "Inicia Git en esta carpeta y haz un commit local por parte." : "No uses Git.", d.dec.licencia.v !== "Ninguna por ahora" && `Agrega la licencia ${d.dec.licencia.v}. Pregúntame a nombre de quién va.`, d.dec.versiones.v !== "Sin versiones" && `Versiones: ${d.dec.versiones.v.toLowerCase()}.`, `Los documentos van en ${d.dec.idioma.v.toLowerCase()}.`, d.dec.specs.v === "Sí" && "Prepara Spec Kit antes de escribir código.", d.dec.bitacora.v === "Sí" && "Al terminar, agrega una fila a `BITACORA.md`."].filter(Boolean);
  out.push({ tag: "tarea", texto: `Construye la primera versión de «${d.nombre}», ${TIPOS[d.tipo][1]}.${d.trata.trim() ? ` ${d.trata.trim()}` : ""}\n\nLa carpeta solo tiene documentos: el código empieza contigo. Lee \`AGENTS.md\` y \`DECISIONES.md\`. Haz primero lo mínimo que abra y funcione.` });
  out.push({ tag: "contexto", titulo: "Lo que ya se decidió", texto: [...de(TECNICAS), ...de(DONDE), ...(min.length ? [`- Desde: ${lista(min)}.`] : [])].join("\n") || "- Nada todavía: propónlo todo." });
  const falta = [...porProponer(d).map((k) => nombreDe(d, k)), ...(llaves(d).includes("minimos") ? (metas(d).length ? sinMinimo(d).map((m) => `Versión mínima de ${m}`) : ["Versiones mínimas"]) : [])];
  if (falta.length) out.push({ tag: "instrucciones", titulo: "Lo que debes proponer", texto: `${falta.map((f) => `- ${f}.`).join("\n")}\n\nPara cada una dime qué recomiendas y por qué. Espera mi respuesta antes de escribir código, y anótala en \`DECISIONES.md\`.` });
  const comprobar = [...dudas(d).map((t) => `- ${t}`), ...(sinDato(d).length ? [`- ${lista(sinDato(d))}: no hay datos anotados. Confirma que funcionen juntos y en lo que se pide.`] : []), ...choques(d).filter((c) => c.aceptado).map((c) => `- ${c.titulo}. Lo sé y quiero seguir así: dime si hay una forma.`), ...sabido(d).map(([t, txt, f]) => `- ${t}: ${txt} Dato de ${f}: confirma que siga igual.`)];
  if (comprobar.length) out.push({ tag: "instrucciones", titulo: "Comprueba antes de construir", texto: `Hazlo en la documentación oficial, no de memoria:\n${comprobar.join("\n")}\n\nSi algo no se puede, dímelo antes de cambiarlo.` });
  out.push({ tag: "instrucciones", titulo: "Cómo se trabaja", texto: trabajo.map((t) => `- ${t}`).join("\n") });
  out.push({ tag: "restricciones", titulo: "Contraseñas y llaves", texto: "Nunca las escribas en el proyecto ni me las pidas. Si hace falta una, dime dónde la pongo yo." });
  for (const p of piezasDe(d)) out.push({ pieza: p, ...PIEZA_LISTA[p] });
  return out;
}
const piezasDe = (d) => [...(noLleva(d, "piezas") || deAgente(d, "piezas") ? [] : d.dec.piezas.v.filter((p) => p in PIEZAS)), ...(d.dec.tdd.v === "Sí" ? ["tdd"] : [])];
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
function decisiones(d) {
  const fila = (k) => `| ${nombreDe(d, k)} | ${dice(d, k)} | ${razon(d, k)} |`, tabla = (ks) => `| Qué | Decisión | Por qué |\n|---|---|---|\n${ks.map(fila).join("\n")}`;
  const mias = (ks) => ks.filter((k) => llaves(d).includes(k) && !deAgente(d, k) && !(k === "minimos" && !metas(d).some((m) => minimo(d, m))));
  const s = [`# Decisiones de ${d.nombre}`, "Qué se decidió antes de empezar y por qué. Si algo cambia, se edita aquí."];
  if (mias(TECNICAS).length) s.push(`## Con qué se hace\n\n${tabla(mias(TECNICAS))}`);
  if (mias(DONDE).length) s.push(`## Dónde debe funcionar\n\n${tabla(mias(DONDE))}`);
  s.push(`## Cómo se trabaja\n\n${tabla(TRABAJO)}`);
  const falta = [...porProponer(d).map((k) => nombreDe(d, k)), ...(llaves(d).includes("minimos") ? (metas(d).length ? sinMinimo(d).map((m) => `Versión mínima de ${m}`) : ["Versiones mínimas"]) : [])];
  if (falta.length) s.push(`## Por decidir\n\nLo propone el agente y lo acepta una persona.\n\n${falta.map((f) => `- ${f}`).join("\n")}`);
  const ac = choques(d).filter((c) => c.aceptado);
  if (ac.length) s.push(`## Choques que se aceptaron\n\n${ac.map((c) => `- ${c.titulo}. ${c.porque} Fuente: ${c.fuente}.`).join("\n")}`);
  if (sabido(d).length) s.push(`## Lo que se sabe\n\n${sabido(d).map(([t, txt, f]) => `- **${t}:** ${txt} Fuente: ${f}.`).join("\n")}`);
  const com = [...dudas(d), ...(sinDato(d).length ? [`${lista(sinDato(d))}: no hay datos anotados.`] : [])];
  if (com.length) s.push(`## Por comprobar en la documentación oficial\n\n${com.map((c) => `- ${c}`).join("\n")}`);
  return `${s.join("\n\n")}\n`;
}
function archivos(d) {
  const guia = [`# ${d.nombre}`, d.trata.trim(), "Antes de cambiar algo, busca tu tarea en [.ai-orchestra/INDICE.md](.ai-orchestra/INDICE.md).", "Lo que ya se decidió, y por qué, está en [DECISIONES.md](DECISIONES.md). Si algo no funciona, propón el cambio: una persona decide.", d.dec.bitacora.v === "Sí" && "Al terminar un encargo, agrega una fila a [BITACORA.md](BITACORA.md).", "Para usar piezas, o proponer cambios a ellas y al índice: [.ai-orchestra/cuaderno/CUADERNO.md](.ai-orchestra/cuaderno/CUADERNO.md)."].filter(Boolean).join("\n\n");
  return [
    ["AGENTS.md", "Lo primero que lee un agente", `${guia}\n`],
    ["DECISIONES.md", "Qué se decidió y por qué", decisiones(d)],
    d.dec.bitacora.v === "Sí" && ["BITACORA.md", "Qué se pidió y qué se hizo", "# Bitácora\n\nQué se pidió y qué se hizo. Lo más nuevo va al final.\n\n| N.º | Fecha | Qué pidió | Qué se hizo | Commit | Notas |\n|---|---|---|---|---|---|\n"],
    [".ai-orchestra/INDICE.md", "Dónde trabajar, por tarea", "# Dónde trabajar\n\nBusca tu tarea y empieza por ahí. Para ver una carpeta por dentro: `ai-orchestra map carpeta`\n\nTodavía no hay tareas anotadas.\n"],
    d.dec.idioma.v === "Inglés" && [".ai-orchestra/ajustes.toml", "El idioma de los documentos", 'idioma = "en"\n'],
    [".ai-orchestra/cuaderno/prompts/empezar.md", "El prompt para tu agente", promptGuardado(d)],
    [".ai-orchestra/cuaderno/CUADERNO.md", "Cómo usar y proponer piezas", CUADERNO],
    ...piezasDe(d).map((p) => [`.ai-orchestra/cuaderno/piezas/${p}.md`, "Una pieza que trae la aplicación", PIEZAS[p]]),
  ].filter(Boolean).map(([ruta, trata, texto]) => ({ ruta, trata, texto }));
}
/** Qué falta para poder crear, o nada. */
function traba(d) {
  if (!d.tipo) return { texto: "Falta decir qué es", boton: "Escoger qué es", ir: "tipo" };
  if (!d.nombre.trim()) return { texto: "Falta el nombre", boton: "Poner nombre", ir: "nombre" };
  if (ocupada(d)) return { texto: "La carpeta tiene archivos", boton: "Ver la carpeta", ir: "carpeta", mal: true };
  const c = pendientes(d);
  return c.length ? { texto: c.length === 1 ? "Dos decisiones chocan" : `${c.length} choques`, boton: "Ver qué choca", ir: c[0].partes[0], mal: true } : null;
}
