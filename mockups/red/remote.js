"use strict";
/* What is known of a machine and what runs inside of it: addresses, ports, system, scripts and terminals. Both proposals share it.
   Nothing here is real: no command leaves this page. */

/* ===== What is known: written down, or read when it was checked ===== */
const HERE_AT = "ahora";
/** What it answered the last time, with its date. Null if it was never checked: then only what was written down is shown. */
const known = (id) => { const at = id === HERE ? HERE_AT : S.checks[id]?.last; if (!at) return null; const r = REAL[id]; return r ? { ...r, disk: S.freed && id === "frambuesa" ? [20.6, 29] : r.disk, at } : { bare: true, at }; };
const share = ([a, b]) => Math.round((a / b) * 100);
const isFull = (id) => { const r = known(id); return !!r?.disk && share(r.disk) >= 90; };
const size = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)} TB` : `${n} GB`);
const cp = (v, cls = "") => `<button class="cp ${cls}" data-do="copyText" data-a="${esc(v)}" title="Copiar" aria-label="Copiar ${esc(v)}"><code>${esc(v)}</code>${I("copy")}</button>`;
const sshTo = (x) => `${x.ssh ? `${x.ssh}@` : ""}${x.addr}`;
const canSsh = (x) => !["cloud", "router", "other"].includes(x.kind);
const meter = (icon, name, use) => { const p = share(use); return `<div class="meter ${p >= 90 ? "full" : ""}"><span>${I(icon)}${name}</span><span class="track"><i style="width:${p}%"></i></span><span>${p} %</span><small>${use[0] >= 1000 ? (use[0] / 1000).toFixed(1) : use[0]} de ${size(use[1])}</small></div>`; };
const REACH = { home: ["house", "La casa"], vpn: ["lock", "Solo la VPN"], world: ["globe", "Internet"] };
const portRows = (r) => (r.ports.length ? `<ul class="ports">${r.ports.map(([n, what, prog, who]) => `<li><code>${n}</code><span class="grow"><b>${what}</b>${prog ? `<small>${prog}</small>` : ""}</span><span class="tag ${who === "world" ? "warning" : ""}">${I(REACH[who][0])}${REACH[who][1]}</span></li>`).join("")}</ul>` : `<p class="quiet">Ninguno abierto.</p>`);
const readAt = (r, id) => `<h3>${id === HERE ? "Leído de esta computadora, ahora" : `Leído de ${esc(id)}, ${r.at}`}</h3>`;
/** Nobody has looked yet: it is said, and it offers to look. */
function notRead(id) {
  const x = machine(id);
  return `<div class="note">${I("circle-dashed")}<span><b>Lo demás no se sabe todavía</b><br>${x.kind === "cloud" ? "No es un equipo: no tiene MAC, disco ni sistema que leer." : canSsh(x) ? "MAC, puertos, sistema, disco y memoria se leen al comprobarlo." : "Su MAC y sus puertos se leen al comprobarlo."}${x.kind === "cloud" ? "" : levelOf(id) ? `<button class="link" data-do="check" data-a="${id}">Comprobar ahora</button>` : `<button class="link" data-do="raise" data-a="${id}">Permitir comprobarlo</button>`}</span></div>`;
}
function netFacts(id) {
  const x = machine(id), r = known(id), lan = net().lan, moved = S.moved[id], home = x.place === "home";
  const said = `<section><h3>Anotado</h3>${facts([["map-pin", "Dirección", x.addr ? cp(x.addr) : x.kind === "cloud" ? "No tiene una fija" : "No se sabe"], x.addr && home && ["network", "Red", `<code>${lan.cidr}</code>`], x.addr && ["pencil-line", "Asignada", x.how ? HOW[x.how] : "No se sabe cómo"], home && ["cable", "Conexión", x.kind === "router" ? "Une a los demás" : x.link ? LINKS[x.link][1] : "No se sabe"], x.addr && canSsh(x) && id !== HERE && ["terminal", "Entrar", cp(`ssh ${sshTo(x)}`)]])}${moved ? movedNote(id) : ""}</section>`;
  if (!r || r.bare) return said + (r?.bare ? `<p class="quiet">Respondió ${r.at}, pero no dejó leer nada más.</p>` : notRead(id));
  return `${said}<section>${readAt(r, id)}${facts([["cpu", "MAC", cp(r.mac)], ["plug", "Interfaz", `<code>${r.iface}</code>, ${r.speed}`], r.radio && ["wifi", "Señal", r.radio], ["signpost", "Nombre", `<code>${r.host}${home ? `.${lan.domain}` : ""}</code>`], home && x.kind !== "router" && ["router", "Salida", `<code>${lan.gateway}</code>`], home && ["signpost", "DNS", `<code>${lan.dns}</code>`], ["lock", "VPN", r.vpn ? cp(r.vpn) : "No está"], id !== HERE && ["radar", "Tarda", `${r.ms} ms`], r.key && ["key-round", "Huella SSH", `<code>${r.key}</code>, la de siempre`]])}</section>`;
}
const portFacts = (id) => { const r = known(id); return !r || r.bare ? "" : `<section><h3>Puertos abiertos</h3>${portRows(r)}${id === "frambuesa" && S.now === "casa" ? `<small>El 22 se alcanza desde internet por el <code>2222</code> del router.</small>` : ""}</section>`; };
const READ_WITH = ["uname -srm", "uptime", "df -h /", "free -h", "ss -tln", "ip -br address"];
function sysFacts(id) {
  const x = machine(id), r = known(id); if (!r) return notRead(id); if (r.bare) return `<p class="quiet">Respondió ${r.at}, pero no dejó leer nada más.</p>`;
  if (!r.os) return `<section>${readAt(r, id)}<p class="quiet">Este equipo no deja entrar por SSH, así que no se sabe su sistema. Sí se sabe que responde y qué puertos tiene abiertos.</p></section>`;
  return `<section>${readAt(r, id)}<div class="meters">${meter("hard-drive", "Disco", r.disk)}${meter("memory-stick", "Memoria", r.ram)}</div>${facts([["server", "Sistema", r.os], ["cpu", "Procesador", `${r.cpu}, ${r.arch}`], ["radar", "Uso", `${r.load} %`], ["file-text", "Kernel", `<code>${r.kernel}</code>`], ["clock", "Encendido", r.up], ["thermometer", "Temperatura", r.temp ? `${r.temp} °C` : "No la dice"], ["refresh-cw", "Pendientes", r.updates ? plural(r.updates, "actualización", "actualizaciones") : "Al día"], r.cert && ["shield-check", "Certificado", `<code>${r.cert[0]}</code>, vence el ${r.cert[1]}`]])}${isFull(id) ? `<div class="note warning">${I("hard-drive")}<span><b>Casi no le queda disco.</b> ${id === "frambuesa" && S.now === "casa" ? `<button class="link" data-do="ask" data-a="registros" data-b="${id}">Liberar espacio de registros</button>` : ""}</span></div>` : ""}${id === HERE || x.kind === "mac" ? "" : `<details><summary>Con qué se leyó</summary><pre class="exact">${READ_WITH.join("\n")}</pre></details>`}</section>`;
}
/** The first thing to be seen of a machine, above everything else. */
function address(id) {
  const x = machine(id), r = known(id);
  return `<div class="address">${x.addr ? cp(x.addr, "main") : `<b>${x.kind === "cloud" ? "Sin dirección fija" : "No se sabe su dirección"}</b>`}<small>${[x.addr && x.how && HOW_SHORT[x.how], r?.iface && `<code>${r.iface}</code>`, r?.speed, r && id !== HERE && !r.bare && `${r.ms} ms`].filter(Boolean).join(", ")}</small></div>`;
}

/* ===== The addresses of the network ===== */
const octet = (ip) => (ip?.startsWith(net().lan.base) ? +ip.split(".")[3] : null);
const strangers = () => (S.scan === "done" && S.at === null ? STRANGERS.filter((x) => !net().machines.some((y) => octet(y.addr) === x.ip)) : []);
const movedNote = (id) => `<div class="note warning">${I("map-pin")}<span><b>Contestó en <code>${S.moved[id]}</code></b>, no en la que anotaste. Es el mismo equipo: su MAC no cambió.<button class="link" data-do="readdress" data-a="${id}">Anotar la nueva</button></span></div>`;
function freeAddress() { const { lends, base } = net().lan, [a, b] = lends ?? [999, 999], used = new Set([1, ...net().machines.map((x) => octet(x.addr)), ...strangers().map((x) => x.ip)]); for (let i = 10; i < 255; i++) if (!used.has(i) && (i < a || i > b)) return base + i; return null; }
function addressMap() {
  const { lends, base, cidr } = net().lan, [a, b] = lends ?? [999, 999], at = new Map(net().machines.filter((x) => octet(x.addr) !== null).map((x) => [octet(x.addr), x])), odd = new Map(strangers().map((x) => [x.ip, x])), now = new Map(Object.entries(S.moved).map(([id, ip]) => [octet(ip), id]));
  const cells = Array.from({ length: 256 }, (_, i) => { const x = at.get(i), y = odd.get(i), z = now.get(i), cls = i === 0 || i === 255 ? "edge" : x ? "used" : y || z ? "odd" : i >= a && i <= b ? "lent" : ""; return `<i class="${cls}" title="${base}${i}${x ? `, ${esc(x.id)}` : y ? `, ${esc(y.host ?? "sin nombre")}` : z ? `, ${esc(z)}` : cls === "edge" ? ", no se usa" : cls === "lent" ? ", la presta el router" : ", libre"}"></i>`; }).join("");
  return `<div class="ipmap" role="img" aria-label="Las 256 direcciones de ${cidr}: ${at.size} anotadas${odd.size ? ` y ${odd.size} sin anotar` : ""}">${cells}</div><p class="ipkey"><span><i class="used"></i>${plural(at.size, "anotada", "anotadas")}</span>${odd.size + now.size ? `<span><i class="odd"></i>${plural(odd.size + now.size, "por revisar", "por revisar")}</span>` : ""}${lends ? `<span><i class="lent"></i>El router presta de <code>.${a}</code> a <code>.${b}</code></span>` : ""}<span>Libre para una fija: ${cp(freeAddress())}</span></p>`;
}
const scanButton = () => `<button class="btn small" data-do="scan" ${S.scan === "busy" ? "disabled" : ""}>${I("scan-search", S.scan === "busy" ? "beat" : "")}${S.scan === "busy" ? "Buscando" : S.scan === "done" ? "Buscar otra vez" : "Buscar en la red"}</button>`;
const scanAsk = () => (S.scan !== "ask" ? "" : `<div class="note scan">${I("scan-search")}<span class="grow"><b>¿Buscar en ${net().lan.cidr}?</b> ${HERE} le pregunta a cada una de las 254 direcciones si hay alguien. No entra a ningún equipo ni cambia nada.</span><button class="btn small plain" data-do="noScan">Cancelar</button><button class="btn small primary" data-do="scanNow">Buscar</button></div>`);
const strangerWho = (x) => `<b>${esc(x.host ?? "Sin nombre")}</b><small>${x.maker ? `${x.maker}. ` : ""}${x.guess}</small>`;
const adoptButton = (x) => `<button class="btn small" data-do="adopt" data-a="${x.ip}">${I("plus")}Anotarlo</button>`;
/** Every cell of a machine, written once: the table of Carriles and «Datos» in the Plano are made of these. In another date, only what was written down. */
function cellsOf(x, n = net(), d = TODAY) {
  const past = S.at !== null, r = past ? null : known(x.id), full = r && !r.bare, cloud = x.kind === "cloud", none = past || cloud ? "" : `<small class="unknown">No se sabe</small>`, D = S.draft, gone = D?.m === x.id ? D.stops : [];
  const fresh = (y) => D && (!doing(x.id).some((z) => z.s === y.s) || D.stops.some((s) => s === y.s && D.heirs[s] === x.id)), wire = x.kind === "router" ? ["network", "Une a todos"] : x.place === "out" ? ["globe", "Por internet"] : x.link ? LINKS[x.link] : ["circle-help", "No se sabe cómo"];
  return {
    does: [...gone.map((s) => `<s>${SERVICES[s].short}</s>`), ...doing(x.id, d, n).map((y) => `<span class="does ${fresh(y) ? "new" : ""}" style="--tone:var(--${SERVICES[y.s].tone})"><b>${I(SERVICES[y.s].icon)}${SERVICES[y.s].name}</b><small>${y.users === "home" || y.users?.length ? "Lo usa " : ""}${usersText(y).replace(/^Toda/, "toda")}</small></span>`)].join("") || `<small>${x.id === HERE ? "Aquí trabajas" : "Sin servicio anotado"}</small>`,
    type: x.addr ? `<b>${x.how ? HOW_SHORT[x.how] : "No se sabe"}</b>${full ? (r.vpn ? cp(r.vpn) : "<small>Sin VPN</small>") : ""}` : cloud ? "<small>No aplica</small>" : none,
    wire: `<b>${I(wire[0])}${wire[1]}</b>${full ? `<small><code>${r.iface}</code>, ${r.speed}</small>${cp(r.mac)}` : x.mac ? cp(x.mac) : ""}`,
    ports: full ? r.ports.map(([p, what, , who]) => `<code class="port ${who === "world" ? "world" : ""}" title="${what}. ${who === "world" ? "Se alcanza desde internet" : who === "vpn" ? "Solo por la VPN" : "Solo desde la casa"}">${who === "world" ? I("globe") : ""}${p}</code>`).join("") || "<small>Ninguno</small>" : none,
    system: full && r.os ? `<b>${r.os}</b><small>${r.up} encendido</small>${r.at.startsWith("ayer") ? `<small>Leído ${r.at}</small>` : ""}` : full ? "<small>No lo dice</small>" : none,
    use: full && r.disk ? bar2("Disco", r.disk) + bar2("Mem.", r.ram) : full ? "<small>No lo dice</small>" : none,
  };
}
const bar2 = (name, use) => `<span class="mini ${share(use) >= 90 ? "full" : ""}"><small>${name}</small><span class="track"><i style="width:${share(use)}%"></i></span><small>${share(use)} %</small></span>`;
/** The columns that fit. What doesn't is inside of the machine. */
const COLUMNS = [["does", "network", "Qué hace"], ["type", "map-pin", "Tipo y VPN"], ["wire", "plug", "Conexión y MAC"], ["ports", "globe", "Puertos"], ["system", "server", "Sistema"], ["use", "hard-drive", "Disco y memoria"]];
const columns = () => COLUMNS.filter(([k]) => k !== "system" || !isNarrow());
function addressTable() {
  const d = atDate(), n = net(), cols = columns(), all = [...n.machines].sort((a, b) => (octet(a.addr) ?? (a.addr ? 900 : 999)) - (octet(b.addr) ?? (b.addr ? 900 : 999)));
  const row = (x) => { const c = cellsOf(x, n, d), here = existsAt(x, d); return `<tr class="${S.moved[x.id] ? "odd" : ""}"><td>${x.addr ? cp(x.addr) : `<small>${x.kind === "cloud" ? "Sin IP fija" : "IP: no se sabe"}</small>`}${S.moved[x.id] ? `<small class="now">Contestó en <code>${S.moved[x.id]}</code></small><button class="btn small" data-do="readdress" data-a="${x.id}">Anotar la nueva</button>` : ""}</td><td><button class="who" data-do="sel" data-a="${esc(x.id)}" data-b="stay">${I(KINDS[x.kind].icon)}<span><b>${esc(x.id)}</b><small>${esc(x.model)}</small></span></button></td>${here ? cols.map(([k]) => `<td><div class="cell-in ${k}">${c[k]}</div></td>`).join("") : `<td colspan="${cols.length}"><small>Todavía no estaba</small></td>`}</tr>`; };
  const odd = (x) => `<tr class="odd"><td>${cp(n.lan.base + x.ip)}</td><td>${strangerWho(x)}</td><td><small>Sin anotar</small></td><td><b>Prestada</b></td><td>${cp(x.mac)}</td><td colspan="${cols.length - 3}">${adoptButton(x)}</td></tr>`;
  return `<table class="ips"><thead><tr>${["Dirección", "Equipo", ...cols.map((c) => c[2])].map((t) => `<th scope="col">${t}</th>`).join("")}</tr></thead><tbody>${strangers().map(odd).join("")}${all.map(row).join("")}</tbody></table>`;
}
/** Everything that somebody from outside can reach. */
function openToWorld() {
  const { wan, forwards = [] } = net().lan; if (!wan || S.at !== null) return "";
  const rows = [...forwards.map((f) => [`${wan.ip}:${f.from}`, `${f.m}:${f.to}`, f.why, "pencil-line", "Anotado"]), ...net().machines.filter((x) => x.place === "out").flatMap((x) => (known(x.id)?.ports ?? []).filter((p) => p[3] === "world").map((p) => [`${x.addr}:${p[0]}`, `${x.id}, ${p[2]}`, p[1], "circle-check", `Leído ${known(x.id).at}`]))];
  return `<section class="world"><h3>Lo que se alcanza desde internet</h3><ul class="ports">${rows.map(([from, to, why, icon, how]) => `<li>${I("globe")}<code>${from}</code>${I("arrow-right")}<span class="grow"><b>${to}</b><small>${why}</small></span><small class="how">${I(icon)}${how}</small></li>`).join("")}</ul></section>`;
}
function lanFacts() {
  const { cidr, gateway, dns, lends, wan, vpn } = net().lan, inVpn = net().machines.filter((x) => known(x.id)?.vpn).length;
  return facts([["network", "Red", cp(cidr)], ["router", "Salida", cp(gateway)], ["signpost", "DNS", cp(dns)], lends && ["radar", "Presta", `de <code>.${lends[0]}</code> a <code>.${lends[1]}</code>`], wan && ["globe", "Internet", `${cp(wan.ip)}<small>${wan.down} Mb/s de bajada, ${wan.up} de subida</small>`], vpn && ["lock", "VPN", `${vpn.name}, ${plural(inVpn, "equipo visto", "equipos vistos")}`]]);
}
Object.assign(DO, {
  copyText(v) { say(`Copiado: ${v}. (En el mockup no copia.)`); },
  raise(id) { S.permOpen = false; DO.level(id, 1); },
  scan() { S.scan = "ask"; }, noScan() { S.scan = null; },
  scanNow() { const turn = S.turn; S.scan = "busy"; setTimeout(() => { if (turn !== S.turn) return; S.scan = "done"; const k = strangers().length; if (!S.building && !S.writing) say(k ? `Contestaron ${k} que no están anotados.` : "Todos los que contestaron están anotados."); if (S.writing) DO.foundLines(); draw(); }, 1500); },
  adopt(ip) { const x = STRANGERS.find((y) => y.ip === +ip), id = addMachine(net(), { id: slug(x.host ?? `aparato-${ip}`).replace(/_/g, "-"), kind: "other", addr: net().lan.base + ip, how: "lent", mac: x.mac }); say(`${id} quedó anotado con su dirección y su MAC. Falta decir qué hace.`); },
  readdress(id) { machine(id).addr = S.moved[id]; delete S.moved[id]; say(`Anotada la dirección nueva de ${id}.`); },
});

/* ===== May something run there? ===== */
const mayRun = (id, what) => id === HERE || (levelOf(id) === 2 && (S.allowed[id] ?? []).includes(what));
/** Why it can't, or "ask" if it is only a matter of allowing it. */
function blocked(id, what = "scripts") {
  const x = machine(id); if (id === HERE) return "";
  if (!canSsh(x)) return "Ahí no se entra por SSH"; if (!x.addr) return "No se sabe su dirección"; if (S.moved[id]) return "Cambió de dirección";
  if (S.checks[id] && !S.checks[id].ok) return "No responde"; return mayRun(id, what) ? "" : "ask";
}
const WHAT = { scripts: ["file-terminal", "Correr scripts y órdenes", "Cada vez ves cuál y dónde, y lo aceptas."], term: ["terminal", "Abrir una terminal", "Ahí escribes tú, y corre sin preguntar."] };
const allowedWords = (id) => list((S.allowed[id] ?? []).map((s) => (s === "scripts" ? "correr scripts" : s === "term" ? "abrir terminal" : `reiniciar ${SERVICES[s].short}`)));

/* ===== The scripts of the project, sent to a machine ===== */
const scriptsHere = () => Object.keys(SCRIPTS).filter((s) => SCRIPTS[s].p === S.now);
/** A software project runs its scripts here, with its own order. Only a network asks where. */
const isSoft = (s) => s !== "orden" && !isNet(SCRIPTS[s].p) && SCRIPTS[s].p !== "casa";
const folderOf = (s) => `${nameOf(SCRIPTS[s].p)}/${SCRIPTS[s].folder ? `${SCRIPTS[s].folder}/` : ""}`;
const scriptOf = (s) => (s === "orden" ? { name: "Una orden, sin script", about: "La escribes y la mandas a los equipos que quieras.", file: null, on: ["frambuesa"], lines: [S.order] } : SCRIPTS[s]);
const fileName = (s) => (s === "orden" ? "la orden" : (SCRIPTS[s].order ?? SCRIPTS[s].file.split("/").pop()));
const careful = (s) => !!scriptOf(s).marks?.includes("careful");
const where = (s) => (S.where[s] ??= scriptOf(s).on.filter((id) => machine(id)));
const ready = (s) => where(s).filter((id) => !blocked(id));
const orderOf = (s, id) => { const x = machine(id); return s !== "orden" && isSoft(s) ? SCRIPTS[s].order : s === "orden" ? (id === HERE ? S.order : `ssh ${sshTo(x)} '${S.order.replace(/'/g, "'\\''")}'`) : id === HERE ? `bash ${SCRIPTS[s].file}` : `ssh ${sshTo(x)} 'bash -s' < ${SCRIPTS[s].file}`; };
const inPlaces = (ids) => (ids.length > 3 ? `en ${ids.length} equipos` : `en ${list(ids)}`);
const sourceOf = (s) => `<div class="source"><header><code>${esc(scriptOf(s).file)}</code><small>${scriptOf(s).lines.length} renglones</small></header><ol>${scriptOf(s).lines.map((l, i) => `<li><i>${i + 1}</i><span class="${/^#/.test(l) ? "note-line" : ""}">${esc(l) || " "}</span></li>`).join("")}</ol></div>`;

/* What each machine would answer. */
const days = (t) => t.replace("días", "days").replace(" h ", " hours, ").replace("min", "minutes");
const dfLine = (r) => `/dev/root  ${size(r.disk[1]).replace(" ", "").replace("B", "")}  ${size(r.disk[0]).replace(" ", "").replace("B", "")}  ${size(+(r.disk[1] - r.disk[0]).toFixed(1)).replace(" ", "").replace("B", "")}  ${share(r.disk)}% /`;
const memLine = (r) => `Mem:  ${r.ram[1]}Gi  ${r.ram[0]}Gi  ${(r.ram[1] - r.ram[0]).toFixed(1)}Gi`;
const NEEDS_PASSWORD = new Set(["tecolote", "gorrion", "cenzontle"]);
/** A made-up shell. It knows a few commands, enough to try it. */
function answer(id, line, trusted = false) {
  const x = machine(id), r = { ...REAL[id], ...known(id) }, mac = r.os?.startsWith("macOS"), ok = (...l) => ({ lines: l, code: 0 }), no = (t, code = 127) => ({ lines: [t], code });
  let words = line.trim().split(/\s+/); if (!r.os) return no("Este mockup no sabe qué contestaría este equipo.", 1);
  if (words[0] === "sudo") { words = words.slice(words[1] === "-n" ? 2 : 1); if (NEEDS_PASSWORD.has(id) && !trusted) return no("sudo: se requiere una contraseña", 1); }
  const [c, ...a] = words, all = words.join(" "), base = net().lan;
  if (mac && ["ip", "ss", "free", "systemctl", "journalctl"].includes(c)) return no(`zsh: command not found: ${c}`);
  if (c === "hostname") return ok(a[0] === "-I" ? [x.addr, r.vpn].filter(Boolean).join(" ") : r.host);
  if (c === "whoami") return ok(id === HERE ? "ana" : (x.ssh ?? "ana")); if (c === "pwd") return ok(id === HERE ? "/home/ana/redes/casa-jacaranda" : `/home/${x.ssh ?? "ana"}`);
  if (c === "uptime") return ok(`up ${days(r.up)}, load average: 0.${String(r.load).padStart(2, "0")}`); if (c === "uname") return ok(`${mac ? "" : "Linux "}${r.kernel} ${r.arch}`);
  if (c === "df") return ok("Filesystem  Size  Used  Avail  Use% Mounted on", dfLine(r)); if (c === "free") return ok("      total  used  free", memLine(r));
  if (c === "ip" || c === "ifconfig") return ok(`lo      UNKNOWN  127.0.0.1/8`, `${r.iface.padEnd(8)}UP       ${x.addr}/24  ${r.mac}`, ...(r.vpn ? [`tailscale0  UNKNOWN  ${r.vpn}/32`] : []));
  if (c === "ss") return ok("State   Local Address:Port", ...r.ports.map(([p, , prog]) => `LISTEN  ${prog === "gitea" ? "*" : "0.0.0.0"}:${p}   ${prog}`));
  if (c === "ping") { const to = a.find((w) => !w.startsWith("-") && !/^\d$/.test(w)) ?? base.gateway, y = net().machines.find((m) => m.id === to || m.addr === to); return y && S.down.has(y.id) ? no(`From ${x.addr} icmp_seq=1 Destination Host Unreachable`, 1) : ok(`64 bytes from ${y?.addr ?? to}: icmp_seq=1 time=${y ? (REAL[y.id]?.ms ?? 1) : 12.4} ms`); }
  if (c === "systemctl") { const unit = a[1] ?? "", sv = doing(id).find((y) => SERVICES[y.s].unit === unit.replace(".service", "")); if (a[0] === "--failed") return ok("0 loaded units listed."); if (!sv) return no(`Unit ${unit || "?"}.service could not be found.`, 4); if (a[0] === "restart") return ok(); return ok(`● ${unit}.service - ${SERVICES[sv.s].name}`, `     Active: active (running) since ${r.up}`); }
  if (c === "ls") return ok(id === HERE ? "AGENTS.md  scripts/" : id === "frambuesa" ? "repos  notas.txt" : "respaldos"); if (c === "cat" && /os-release/.test(all)) return ok(`PRETTY_NAME="${r.os}"`); if (c === "echo") return ok(a.join(" ").replace(/^["']|["']$/g, ""));
  return no("Este mockup entiende: hostname -I, uptime, uname, df, free, ip a, ss, ping, systemctl status, ls, whoami, clear y exit.");
}
/** What it writes and when, and how it ends. */
function planOf(s, id) {
  if (s !== "orden" && isSoft(s)) return { steps: SCRIPTS[s].plan.map((l) => [...l]), code: 0, stays: SCRIPTS[s].stays };
  const r = { ...REAL[id], ...known(id) }, x = machine(id), out = (lines, code = 0) => ({ steps: lines.map((l) => (Array.isArray(l) ? l : [1, l])), code });
  if (S.down.has(id)) return out([[4, `ssh: connect to host ${x.addr} port 22: No route to host`]], 255);
  if (s === "orden") { const a = answer(id, S.order); return out(a.lines.map((l, i) => [i ? 0 : 2, l]), a.code); }
  if (!r.os) return out([[2, "El equipo no contestó nada."]], 1);
  if (s === "estado") return out([[3 + (r.ms > 20 ? 3 : 0), `up ${days(r.up)}`], [3, dfLine(r)], [2, memLine(r)], [id === "tecolote" ? 6 : 4, "0 loaded units listed."]]);
  if (s === "respaldar") return out([[3, "Number of files: 4,118 (reg: 3,206, dir: 912)"], [4, "Number of regular files transferred: 37"], [2, "Total transferred file size: 18.42M bytes"]]);
  if (NEEDS_PASSWORD.has(id)) return out([[3, "sudo: se requiere una contraseña"]], 1);
  if (s === "registros") return out([[2, "Vacuuming done, freed 5.1G of archived journals"], [3, id === "frambuesa" ? dfLine({ disk: [20.6, 29] }) : dfLine(r)]]);
  return out([[2, "Hit:1 stable InRelease"], [2, "Reading package lists..."], [2, `${r.updates} upgraded, 0 newly installed, 0 to remove`], [4, "Setting up openssh-server ..."], [4, "Setting up linux-image ..."], [2, id === "albatros" ? "Falta reiniciar el equipo" : "Processing triggers for man-db ..."]]);
}
const RUN = { live: ["brand", "circle-dashed", "Corriendo"], ok: ["ok", "circle-check", "Listo"], bad: ["error", "circle-x", "Falló"], gone: ["error", "unplug", "No respondió"], stop: ["", "square", "Detenido"] };
const clock = (t) => { const s = Math.round(t * 0.45); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const liveOn = (r) => Object.values(r.on).some((o) => o.state === "live");
const runName = (r) => (r.s === "orden" ? r.order : fileName(r.s));
function runWords(r) { const all = Object.values(r.on), n = (k) => all.filter((o) => o.state === k).length; if (all.length === 1) return RUN[all[0].state][2]; return [n("live") && `${n("live")} corriendo`, n("ok") && plural(n("ok"), "listo", "listos"), n("bad") + n("gone") && plural(n("bad") + n("gone"), "falló", "fallaron"), n("stop") && plural(n("stop"), "detenido", "detenidos")].filter(Boolean).join(", "); }
const runTone = (r) => (liveOn(r) ? "live" : Object.values(r.on).some((o) => ["bad", "gone"].includes(o.state)) ? "bad" : Object.values(r.on).some((o) => o.state === "stop") ? "stop" : "ok");
/** On the drawing and in the table: what is running there now, or how it ended while its tab is open. */
function runSign(id) { const r = S.runs.find((y) => y.on[id] && S.term.tabs.some((t) => t.id === y.id)); if (!r) return null; const [tone, icon, w] = RUN[r.on[id].state], word = w === "Corriendo" ? "Corre" : w; return [tone, icon, r.s === "orden" ? `${word}: una orden` : `${word}: ${fileName(r.s)}`]; }
const signOf = (id) => runSign(id) ?? evidence(id);

function start(s, ids) {
  S.count = (S.count ?? 0) + 1; const r = { id: `run-${S.count}`, p: S.now, s, order: s === "orden" ? S.order : null, at: stamp(), seen: ids[0], on: Object.fromEntries(ids.map((id) => [id, { state: "live", t: 0, wait: 0, lines: [], plan: planOf(s, id) }])) };
  S.runs.unshift(r); S.term.tabs = [...S.term.tabs.filter((t) => t.kind !== "run" || liveOn(S.runs.find((y) => y.id === t.id))), { id: r.id, kind: "run" }]; S.term.tab = r.id; S.term.open = true; return r;
}
function end(r, id, state) {
  const o = r.on[id]; o.state = state; S.log.unshift({ p: r.p, m: id, at: stamp(), end: state === "ok" ? "ok" : "fail", text: `${{ ok: "Corrió bien", bad: "Falló", gone: "No respondió a", stop: "Se detuvo" }[state]} ${r.s === "orden" ? `«${r.order}»` : fileName(r.s)}`, by: null });
  if (state === "ok" && r.s === "registros" && id === "frambuesa") S.freed = true;
  if (state === "gone") S.checks[id] = { ok: false, at: stamp(), last: S.checks[id]?.last ?? null, tries: 1 };
}
/** One step of everything that is running. True if something ended. */
function step() {
  let ended = false;
  for (const r of S.runs) for (const [id, o] of Object.entries(r.on)) {
    if (o.state !== "live") continue; o.t++; o.wait++;
    while (o.plan.steps.length && o.wait >= o.plan.steps[0][0]) { o.wait = 0; o.lines.push(o.plan.steps.shift()[1]); if (o.plan.steps[0]?.[0] > 0) break; }
    if (!o.plan.steps.length && !o.plan.stays) { end(r, id, o.plan.code === 0 ? "ok" : o.plan.code === 255 ? "gone" : "bad"); ended = true; if (!liveOn(r)) { const bad = Object.keys(r.on).find((k) => ["bad", "gone"].includes(r.on[k].state)); if (bad) r.seen = bad; if (!termSeen(r)) say(`${runName(r)}: ${runWords(r).toLowerCase()}`); } }
  }
  return ended;
}
const termSeen = (r) => r.p === S.now && S.term.open && S.term.tab === r.id;
setInterval(() => {
  if (!S.runs?.some(liveOn)) return; if (step()) return draw();
  for (const el of $$("[data-log]")) { const [rid, id] = el.dataset.log.split(" "), o = S.runs.find((r) => r.id === rid)?.on[id]; if (o) { el.innerHTML = logLines(o.lines); el.parentElement.scrollTop = 1e6; } }
  for (const el of $$("[data-clock]")) { const [rid, id] = el.dataset.clock.split(" "), o = S.runs.find((r) => r.id === rid)?.on[id]; if (o) el.textContent = clock(o.t); }
}, 450);

/* ===== Before it runs: where, what and its whole content if nobody has read it ===== */
function askBox() {
  const { s, on } = S.ask, x = scriptOf(s), first = s !== "orden" && !S.read.has(s), care = careful(s), soft = s !== "orden" && isSoft(s), hit = care && !soft ? on.flatMap((id) => doing(id).filter((y) => SERVICES[y.s].unit).map((y) => `<li><b>${esc(id)}</b>: ${SERVICES[y.s].short}. Lo usa: ${usersText(y).toLowerCase()}${dependents(id).length ? `, y ${plural(dependents(id).length, "proyecto depende", "proyectos dependen")} de él` : ""}.</li>`)) : [], many = soft ? "" : on.length > 1 ? ` en ${on.length} equipos` : ` en ${on[0]}`;
  return {
    title: `¿Correr ${esc(s === "orden" ? "esta orden" : soft ? scriptOf(s).name : fileName(s))}${many}?`, about: "Todavía no ha corrido nada",
    body: `${care ? `<div class="note warning">${I("triangle-alert")}<span><b>Es delicado.</b> ${esc(x.about)}</span></div>` : ""}${first ? `<p>Es la primera vez desde ${HERE}. Léelo antes: AI Orchestra no sabe qué hace.</p>${sourceOf(s)}` : ""}
<section><h3>Qué va a correr</h3><pre class="exact orders">${on.map((id) => esc(orderOf(s, id))).join("\n")}</pre><small>${on.some((id) => id !== HERE) ? `Con la sesión SSH que ${HERE} ya tiene. ${s === "orden" ? "" : "El script no se queda copiado allá. "}Si pide una contraseña, se detiene.` : `En esta computadora, en <code>${esc(soft ? folderOf(s) : `${net().name}/`)}</code>.`}</small></section>
${hit.length ? `<section><h3>Lo que se puede cortar mientras</h3><ul class="said">${hit.join("")}</ul></section>` : ""}${!first && s !== "orden" ? `<details><summary>Ver el script completo</summary>${sourceOf(s)}</details>` : ""}`,
    foot: care ? `<button class="btn danger" data-do="accept">${first ? "Ya lo leí, correrlo" : "Sí, correrlo"}${many}</button><button class="btn primary" data-do="noAsk">No correr</button>` : `<button class="btn plain" data-do="noAsk">Cancelar</button><button class="btn primary" data-do="accept">${I("play")}${first ? "Ya lo leí, correr" : "Correr"}${many}</button>`,
  };
}
function historyOf(id) { const all = S.log.filter((l) => l.m === id && l.p === S.now); return `<section><h3>Lo último que corrió aquí</h3>${all.length ? `<ul class="logs">${all.slice(0, 5).map((l) => `<li>${I({ ok: "circle-check", fail: "circle-x", cut: "circle-help" }[l.end], l.end === "ok" ? "good" : l.end === "fail" ? "bad" : "")}<span>${esc(l.text)}<small>${l.at}</small></span></li>`).join("")}</ul>` : `<p class="quiet">Nada desde ${HERE} todavía.</p>`}</section>`; }
/** What can run in one machine: a terminal and the scripts of the project. */
function runHere(id) {
  const no = blocked(id, "term"), x = machine(id), hard = no && no !== "ask", mine = scriptsHere().sort((a, b) => SCRIPTS[b].on.includes(id) - SCRIPTS[a].on.includes(id));
  if (!canSsh(x)) return `<p class="quiet">${x.kind === "cloud" ? "No es un equipo tuyo" : "Este equipo no deja entrar por SSH"}: aquí no se puede correr nada.</p>`;
  return `<section>${hard ? `<div class="note">${I("unplug")}<span>${no}: por ahora no se puede correr nada aquí.</span></div>` : ""}<button class="btn wide" data-do="shell" data-a="${id}" ${hard ? "disabled" : ""}>${I("terminal")}Abrir terminal${id === HERE ? "" : ` en ${esc(id)}`}${no === "ask" ? I("lock") : ""}</button>${id === HERE || !x.addr ? "" : `<small><code>ssh ${esc(sshTo(x))}</code></small>`}</section>
<section><h3>Scripts de esta red</h3>${mine.length ? `<ul class="run-list">${mine.map((s) => { const b = blocked(id); return `<li><span class="grow"><b>${SCRIPTS[s].name}</b>${careful(s) ? ` <span class="tag warning">${I("triangle-alert")}Delicado</span>` : ""}<small><code>${fileName(s)}</code></small></span><button class="btn small" data-do="ask" data-a="${s}" data-b="${id}" ${b && b !== "ask" ? "disabled" : ""} aria-label="Correr ${SCRIPTS[s].name} en ${esc(id)}">${I(b === "ask" ? "lock" : "play")}Correr</button></li>`; }).join("")}</ul>` : `<p class="quiet">Todavía no hay. Los que pongas en <code>scripts/</code> salen aquí.</p>`}</section>${historyOf(id)}`;
}
/** Something was asked that isn't allowed yet: the question opens with only that marked. */
DO.want = (id, what) => { const now = S.allowed[id] ?? []; S.perm = { m: id, to: 2, allow: new Set([...now, what]), then: what }; S.ask = null; S.permOpen = false; if (S.section === "net") { S.sel = id; S.tab = "correr"; S.addrOpen = false; } };
Object.assign(DO, {
  ask(s, id) { const on = id ? [id] : ready(s); if (id && blocked(id) === "ask") { DO.want(id, "scripts"); S.after = s; return; } if (!on.length || (id && blocked(id)) || (s === "orden" && !S.order.trim())) return; S.act = S.perm = null; S.ask = { s, on }; if (S.section === "net") { S.sel = on[0]; S.addrOpen = false; S.tab = "correr"; } },
  noAsk() { S.ask = null; },
  accept() { const { s, on } = S.ask; S.read.add(s); S.ask = null; start(s, on); if (S.section === "net") S.tab = "correr"; },
  stopRun(rid) { const r = S.runs.find((y) => y.id === rid); for (const [id, o] of Object.entries(r.on)) if (o.state === "live") { o.lines.push("^C"); end(r, id, "stop"); } },
  seeOn(rid, id) { S.runs.find((y) => y.id === rid).seen = id; },
  /** Goes to the terminal that is already open there, or opens another one. */
  shell(id, how) {
    const no = blocked(id, "term"); if (no === "ask") return DO.want(id, "term"); if (no) return say(`${id}: ${no.toLowerCase()}.`);
    const x = machine(id), r = REAL[id] ?? {}, old = how !== "new" && S.term.tabs.findLast((t) => t.kind === "ssh" && t.m === id && !t.busy); S.menu = S.closing = null; let tid = old?.id;
    if (!old) { S.count++; tid = `ssh-${S.count}`; S.term.tabs.push({ id: tid, kind: "ssh", p: S.now, m: id, cwd: "", busy: null, value: "", hist: [], pos: 0, lines: id === HERE ? [] : [`ssh ${sshTo(x)}`, r.os?.startsWith("macOS") ? "Last login: Fri Dec 25 21:40 on ttys001" : `Linux ${r.host ?? id} ${r.kernel ?? ""} ${r.arch ?? ""}`, ...(r.os?.startsWith("macOS") ? [] : [`Last login: Fri Dec 25 21:40 from ${machine(HERE)?.addr}`])] }); }
    S.term.tab = tid; S.term.open = true; S.focus = "#term-in"; if (S.section === "net") { S.sel = id; S.tab = "correr"; S.addrOpen = false; }
  },
  term() { S.term.open = !S.term.open; if (S.term.open && !S.term.tabs.length) { const at = [S.sel, S.tab]; DO.shell(HERE); [S.sel, S.tab] = at; } },
  tabTo(id) { S.closing = null; S.term.tab = id; const t = S.term.tabs.find((y) => y.id === id); if (t.kind === "ssh") S.focus = "#term-in"; },
  /** With something running it asks once. The one beside it comes to the front. */
  tabEnd(id, sure) {
    const T = S.term, i = T.tabs.findIndex((t) => t.id === id), t = T.tabs[i], r = S.runs.find((y) => y.id === id); if (!t) return;
    if (!sure && (t.busy || (r && liveOn(r)))) { T.tab = id; S.closing = id; S.focus = "[data-stay]"; return; }
    if (r && liveOn(r)) DO.stopRun(id); S.closing = null; T.tabs.splice(i, 1);
    if (T.tab === id) T.tab = (T.tabs[i] ?? T.tabs[i - 1])?.id ?? null; if (!T.tabs.length) T.open = false;
  },
  keepTab() { S.closing = null; S.focus = "#term-in"; },
  cut(id) { const t = S.term.tabs.find((y) => y.id === id); t.lines.push("^C"); t.busy = null; S.closing = null; S.focus = "#term-in"; },
  script(s) { S.script = s; S.ask = S.perm = null; }, place(id) { const w = where(S.script); S.where[S.script] = w.includes(id) ? w.filter((y) => y !== id) : [...w, id]; },
});
SET.order = (v) => { S.order = v; const b = $("[data-orders]"); if (b) b.textContent = ready("orden").map((id) => orderOf("orden", id)).join("\n"); const go = $("[data-go]"); if (go) go.disabled = !v.trim() || !ready("orden").length; };
/** When a permission goes away, so does what was using it. */
function cutOff(id) { for (const t of [...S.term.tabs]) if (t.kind === "ssh" && t.m === id) DO.tabEnd(t.id, true); for (const r of S.runs) if (r.on[id]?.state === "live") { r.on[id].lines.push("Se quitó el permiso."); end(r, id, "stop"); } }

/* ===== The terminal ===== */
const promptOf = (id) => (id === HERE ? `ana@${HERE}:~/redes/${net().name}$ ` : `${machine(id).ssh ?? "ana"}@${id}:~$ `);
const promptAt = (t) => (isNet(t.p) ? promptOf(t.m) : `ana@${HERE}:${softRoot(t.p)}${t.cwd ? `/${t.cwd}` : ""}$ `);
const logLines = (all) => all.map((l) => { const m = typeof l === "string" ? l.match(/^(\S+@\S+[$] )(.*)$/) : null; return `<div class="${/sudo: se requiere|No route to host|Destination Host/.test(l) ? "bad" : ""}">${m ? `<span class="prompt">${esc(m[1])}</span>${esc(m[2])}` : esc(l) || " "}</div>`; }).join("");
const sshPane = (t) => `<div class="screen scroll" data-keep="t-${t.id}" data-end><div role="log" aria-label="Lo que dice la terminal">${logLines(t.lines)}</div><div class="typing"><span class="prompt">${t.busy ? "" : t.secret ? `[sudo] contraseña para ${esc(machine(t.m).ssh ?? "ana")}: ` : esc(promptAt(t))}</span><input id="term-in" ${t.secret ? 'type="password"' : ""} data-term="${t.id}" value="${esc(t.value)}" aria-label="Escribe una orden${isNet(t.p) ? ` para ${esc(t.m)}` : ""}" autocomplete="off" autocapitalize="off" spellcheck="false"></div></div>`;
function runPane(r, only) {
  const id = only ?? r.seen, o = r.on[id], bad = ["bad", "gone"].includes(o.state), pass = o.lines.some((l) => /contraseña/.test(l)), ids = Object.keys(r.on);
  const after = o.state === "live" ? "" : `<div class="after ${bad ? "bad" : ""}"><span class="grow">${sign(RUN[o.state])}<small>${bad ? `Terminó con el código ${o.plan.code}. ${pass ? "Pidió una contraseña, y aquí no se escribe ninguna: hazlo en una terminal." : o.state === "gone" ? "No llegó a correr." : ""}` : o.state === "ok" ? `Tardó ${clock(o.t)}.` : "No se sabe hasta dónde llegó."} Lo que escribió se olvida al cerrar la pestaña.</small></span>${bad ? `${o.state === "bad" ? `<button class="btn small" data-do="shell" data-a="${id}">${I("terminal")}Terminal en ${esc(id)}</button>` : ""}<button class="btn small" data-do="copy">${I("copy")}Copiar para mi agente</button>` : ""}<button class="btn small" data-do="ask" data-a="${r.s}" data-b="${id}">${I("rotate-ccw")}Otra vez${isNet(r.p) ? " aquí" : ""}</button></div>`;
  return `<div class="run-pane">${!only && ids.length > 1 ? `<ul class="run-on scroll" aria-label="En qué equipos">${ids.map((k) => { const y = r.on[k]; return `<li><button data-do="seeOn" data-a="${r.id}" data-b="${k}" aria-pressed="${k === id}"><span class="grow"><b class="cut">${esc(k)}</b>${sign(RUN[y.state])}</span><small data-clock="${r.id} ${k}">${clock(y.t)}</small></button></li>`; }).join("")}</ul>` : ""}<div class="col grow"><div class="screen scroll" data-keep="t-${r.id}-${id}" data-end><div class="prompt">${esc(r.s === "orden" ? `$ ${r.order}` : `$ ${orderOf(r.s, id)}`)}</div><div data-log="${r.id} ${id}" role="log" aria-label="Lo que escribió en ${esc(id)}">${logLines(o.lines)}</div></div>${after}</div></div>`;
}
/** Where it is: the machine, or the folder in a software project. */
const placeOf = (t) => (isNet(t.p) ? t.m : t.cwd.split("/").pop() || nameOf(t.p));
/** The place or what is running there. Those that repeat carry a number. */
function shellName(t) { const name = (y) => y.busy ?? placeOf(y), all = S.term.tabs.filter((y) => y.kind === "ssh" && name(y) === name(t)); return `${name(t)}${all.length > 1 ? ` ${all.indexOf(t) + 1}` : ""}`; }
function tabName(t) {
  if (t.kind === "ssh") return `${t.busy || isNet(t.p) ? '<i class="live"></i>' : I("terminal")}<span class="cut">${esc(shellName(t))}</span>${t.busy ? `<small>${esc(placeOf(t))}</small>` : ""}`;
  const r = S.runs.find((y) => y.id === t.id), ids = Object.keys(r.on), [, icon] = RUN[runTone(r)]; return `<span class="t-${runTone(r)}">${I(icon, runTone(r) === "live" ? "spin" : "")}</span><span class="cut">${esc(runName(r))}</span>${isNet(r.p) ? `<small>${ids.length > 1 ? plural(ids.length, "equipo", "equipos") : esc(ids[0])}</small>` : ""}`;
}
const termFull = () => S.stageHeight < 700;
const termHeight = () => (S.term.open ? Math.min(S.termH, S.stageHeight - 420) : 0);
/** Closing one with something running: once, and it says what stops. */
function closing(t, r) { if (S.closing !== t?.id) return ""; const on = r ? Object.keys(r.on).filter((k) => r.on[k].state === "live") : []; return `<div class="after ask" role="alertdialog" aria-label="Cerrar la pestaña">${I("triangle-alert")}<span class="grow"><b>¿Cerrar esta pestaña?</b> Se detiene <code>${esc(r ? runName(r) : t.busy)}</code>${r && isNet(r.p) ? ` ${inPlaces(on)}` : ""}.</span><button class="btn small" data-stay data-do="keepTab">Dejarla abierta</button><button class="btn small danger" data-do="tabEnd" data-a="${t.id}" data-b="yes">Cerrar y detener</button></div>`; }
/** As many terminals as wanted. A script has its own tab; one that runs in several machines is one tab with all of them. */
function termDock(style = "", bar = true) {
  const T = S.term, t = T.tabs.find((y) => y.id === T.tab), r = t?.kind === "run" ? S.runs.find((y) => y.id === t.id) : null; if (!T.open && !bar) return "";
  const more = !isNet(S.now) ? `<button class="icon-btn" data-do="shell" data-a="${HERE}" data-b="new" aria-label="Abrir otra terminal" title="Abrir otra terminal">${I("plus")}</button>` : `<div class="more-t"><button class="icon-btn" data-do="menu" data-a="terms" aria-expanded="${S.menu === "terms"}" aria-label="Abrir otra terminal" title="Abrir otra terminal">${I("plus")}</button>${S.menu === "terms" ? `<div class="menu terms"><p>Abrir una terminal en</p>${net().machines.filter(canSsh).map((x) => { const no = blocked(x.id, "term"), k = T.tabs.filter((y) => y.kind === "ssh" && y.m === x.id).length; return `<button data-do="shell" data-a="${esc(x.id)}" data-b="new" ${no && no !== "ask" ? "disabled" : ""}>${I(KINDS[x.kind].icon)}<span class="grow"><b>${esc(x.id)}</b><small>${no === "ask" ? "Hay que permitirlo" : no || (k ? `${plural(k, "abierta", "abiertas")}. Se suma otra` : x.id === HERE ? "Esta computadora" : esc(sshTo(x)))}</small></span>${no === "ask" ? I("lock") : ""}</button>`; }).join("")}</div>` : ""}</div>`;
  return `<section class="term panel col ${T.open ? "up" : ""} ${termFull() && T.open ? "whole" : ""}" style="${T.open && !termFull() ? `height:${termHeight()}px;` : ""}${style}" aria-label="Terminal">${T.open && !termFull() ? `<div class="pull" data-pull title="Arrastra para cambiar el alto"></div>` : ""}<header>${T.open && T.tabs.length ? `<div class="t-tabs" role="tablist">${T.tabs.map((y) => `<span class="t-tab ${y.id === T.tab ? "on" : ""}"><button role="tab" aria-selected="${y.id === T.tab}" data-do="tabTo" data-a="${y.id}">${tabName(y)}</button><button class="x" data-do="tabEnd" data-a="${y.id}" aria-label="Cerrar ${esc(y.kind === "ssh" ? shellName(y) : runName(S.runs.find((z) => z.id === y.id)))}">${I("x")}</button></span>`).join("")}</div>${more}` : `<button class="nav" data-do="term">${I("terminal")}Terminal${T.tabs.length ? `<small>${plural(T.tabs.length, "pestaña", "pestañas")}</small>` : ""}</button>`}<span class="grow"></span>${r && liveOn(r) && T.open ? `<button class="btn small" data-do="stopRun" data-a="${r.id}">${I("square")}Detener</button>` : T.open && t?.busy ? `<button class="btn small" data-do="cut" data-a="${t.id}" title="Lo mismo que Ctrl C">${I("square")}Detener</button>` : ""}<button class="icon-btn" data-do="term" aria-label="${T.open ? "Guardar" : "Abrir"} la terminal">${I(T.open ? "chevron-down" : "chevron-up")}</button></header>${T.open && t ? closing(t, r) + (r ? runPane(r) : sshPane(t)) : ""}</section>`;
}
document.addEventListener("input", (e) => { const id = e.target.dataset?.term; if (id) S.term.tabs.find((t) => t.id === id).value = e.target.value; });
document.addEventListener("click", (e) => { if (e.target.closest(".screen") && !String(getSelection())) $("#term-in")?.focus({ preventScroll: true }); });
document.addEventListener("keydown", (e) => {
  const id = e.target.dataset?.term; if (!id) return; const t = S.term.tabs.find((y) => y.id === id), line = t.value, soft = !isNet(t.p);
  if (e.key === "Enter" && t.busy) { e.preventDefault(); t.lines.push(line); t.value = ""; S.focus = "#term-in"; return draw(); }
  if (e.key === "Enter" && t.secret) { e.preventDefault(); t.lines.push(`[sudo] contraseña para ${machine(t.m).ssh ?? "ana"}: `, ...answer(t.m, t.secret, true).lines); t.secret = null; t.value = ""; S.focus = "#term-in"; draw(); }
  else if (e.key === "Enter") { e.preventDefault(); t.lines.push(promptAt(t) + line); t.value = ""; if (line.trim()) { t.hist.push(line); t.pos = t.hist.length; if (/^(exit|logout)$/.test(line.trim())) { DO.tabEnd(id); if (!soft) say(`Cerraste la sesión en ${t.m}.`); } else if (line.trim() === "clear") t.lines = []; else if (soft) t.lines.push(...softAnswer(t, line)); else if (/^sudo (?!-n)/.test(line.trim()) && NEEDS_PASSWORD.has(t.m)) t.secret = line.trim(); else t.lines.push(...answer(t.m, line).lines); } S.focus = "#term-in"; draw(); }
  else if (["ArrowUp", "ArrowDown"].includes(e.key) && t.hist.length) { e.preventDefault(); t.pos = Math.max(0, Math.min(t.hist.length, t.pos + (e.key === "ArrowUp" ? -1 : 1))); t.value = e.target.value = t.hist[t.pos] ?? ""; }
  else if (e.ctrlKey && e.key.toLowerCase() === "c" && !String(getSelection())) { e.preventDefault(); t.lines.push(t.secret || t.busy ? "^C" : `${promptAt(t)}${line}^C`); t.secret = t.busy = S.closing = null; t.value = ""; draw(); }
});
document.addEventListener("pointerdown", (e) => {
  if (!e.target.matches?.("[data-pull]")) return; e.preventDefault(); const y = e.clientY, h = termHeight();
  const move = (m) => { S.termH = Math.max(150, h + y - m.clientY); draw(); }, up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); }; addEventListener("pointermove", move); addEventListener("pointerup", up);
});

/* ===== The section Scripts: the one the application already has, plus where each one runs ===== */
function whereList(s) {
  const all = net().machines.filter(canSsh), out = net().machines.filter((x) => !canSsh(x)).map((x) => x.id), w = where(s);
  return `<section><h3>¿Dónde?</h3><ul class="places">${all.map((x) => { const no = blocked(x.id), ask = no === "ask"; return `<li class="${no ? "off" : ""}"><label><input type="checkbox" data-do="place" data-a="${esc(x.id)}" ${w.includes(x.id) && !no ? "checked" : ""} ${no ? "disabled" : ""}><span class="grow"><b>${esc(x.id)}</b><small><code>${esc(x.addr ?? "")}</code></small></span></label>${ask ? `<button class="btn small" data-do="want" data-a="${esc(x.id)}" data-b="scripts">${I("lock")}Permitir</button>` : no ? `<small>${no}</small>` : sign(x.id === HERE ? evidence(HERE) : signOf(x.id))}</li>`; }).join("")}</ul>${out.length ? `<small>En ${list(out)} no: ahí no se entra por SSH.</small>` : ""}</section>`;
}
/** In a software project it is the same as today: what it does, its order, its folder and what the file says. */
function softAside() {
  const s = S.script, x = scriptOf(s), r = S.runs.find((y) => y.s === s && liveOn(y));
  if (S.ask) { const a = askBox(); return `<header><div class="panel-head"><span class="grow"><h2 class="title">${esc(a.title)}</h2><small>${a.about}</small></span></div></header><div class="scroll body" data-keep="ask">${a.body}</div><div class="foot-acts">${a.foot}</div>`; }
  return `<header><div class="panel-head"><span class="grow"><h2 class="title">${esc(x.name)}</h2><small><code>${esc(x.file)}</code></small></span></div></header><div class="scroll body" data-keep="s-${s}">${x.about ? `<section><h3>Qué hace</h3><p>${esc(x.about)}</p></section>` : ""}${x.says ? `<section><h3>Lo que dice el archivo</h3><p>${esc(x.says)}</p></section>` : ""}${facts([["file-terminal", "Orden", `<code>${esc(x.order)}</code>`], ["folder", "Carpeta", `<code>${esc(folderOf(s))}</code>`], ["history", "Última vez", x.last], x.stays && ["clock", "Se queda abierto", "Sí, hasta que lo detengas"]])}<details open><summary>El script completo</summary>${sourceOf(s)}</details></div>
<div class="foot-acts">${r ? `<button class="btn" data-do="stopRun" data-a="${r.id}">${I("square")}Detener</button>` : `<button class="btn primary" data-go data-do="ask" data-a="${s}">${I("play")}Correr</button>`}</div>`;
}
function scriptAside() {
  if (!isNet(S.now)) return softAside();
  if (S.perm) return `<header><div class="panel-head"><span class="grow"><h2 class="title">Falta tu permiso</h2><small>Se guarda en ${HERE}, no en el proyecto</small></span></div></header><div class="scroll body">${permitForm()}</div>`;
  const s = S.script, x = scriptOf(s), n = ready(s).length;
  if (S.ask) { const a = askBox(); return `<header><div class="panel-head"><span class="grow"><h2 class="title">${a.title}</h2><small>${a.about}</small></span></div></header><div class="scroll body" data-keep="ask">${a.body}</div><div class="foot-acts">${a.foot}</div>`; }
  return `<header><div class="panel-head"><span class="grow"><h2 class="title">${x.name}</h2><small>${x.file ? `<code>${x.file}</code>` : "No se guarda en el proyecto"}</small></span></div></header><div class="scroll body" data-keep="s-${s}">${s === "orden" ? `<section><label for="order"><b>La orden</b></label><input class="field mono" id="order" data-set="order" value="${esc(S.order)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="df -h /"></section>` : `<p>${x.about}</p>`}${whereList(s)}${s === "orden" ? `<section><h3>Lo que se manda</h3><pre class="exact orders" data-orders>${esc(ready(s).map((id) => orderOf(s, id)).join("\n"))}</pre></section>` : `<details><summary>Ver el script completo</summary>${sourceOf(s)}</details>`}</div>
<div class="foot-acts"><button class="btn primary" data-go data-do="ask" data-a="${s}" ${n && (s !== "orden" || S.order.trim()) ? "" : "disabled"}>${I("play")}${n ? `Correr en ${n === 1 ? ready(s)[0] : `${n} equipos`}` : "Escoge un equipo"}</button></div>`;
}
function scriptRow(s) {
  const x = scriptOf(s), r = S.runs.find((y) => y.s === s), on = where(s), soft = s !== "orden" && isSoft(s);
  return `<div class="script ${S.script === s ? "on" : ""}"><button class="quien" data-do="script" data-a="${s}" aria-pressed="${S.script === s}"><span class="grow"><b>${x.name}</b>${careful(s) ? ` <span class="tag warning">${I("triangle-alert")}Delicado</span>` : ""}<small>${s === "orden" ? x.about : soft ? esc(x.about || x.says || x.file) : on.length ? `${on.length > 3 ? "En" : ""} ${inPlaces(on)}`.trim().replace(/^En en/, "En").replace(/^en/, "En") : "Sin escoger dónde"}</small></span><span class="how-ended">${r ? sign([RUN[runTone(r)][0], RUN[runTone(r)][1], runWords(r)]) : `<small>${s === "orden" ? "" : soft ? x.last : S.read.has(s) ? "Hoy no ha corrido" : "Sin leer"}</small>`}</span></button></div>`;
}
function scriptsPage() {
  const soft = !isNet(S.now); if (soft && !scriptsHere().length) return `<div class="board lone ${S.term.open ? "with-term" : ""}"><div class="sheet col"><div class="head"><h1 class="title">Scripts</h1></div><p class="none-yet">No se encontró ningún script en este proyecto. La terminal sí se puede usar.</p></div>${termDock()}</div>`;
  const all = scriptsHere(), groups = [...new Set(all.map((s) => SCRIPTS[s].group))];
  return `<div class="board ${soft ? "lone" : ""} ${S.term.open ? "with-term" : ""}"><div class="sheet col"><div class="head"><h1 class="title">Scripts</h1><small>${I("bot")}${soft ? "Los agentes no pueden correr" : "Un agente puede proponer correr uno. Tú lo aceptas cada vez."}</small></div><div class="scroll grow" data-keep="board">${soft ? "" : `<h2 class="shelf">Al momento</h2>${scriptRow("orden")}`}${groups.map((g) => `<h2 class="shelf">${g}</h2>${all.filter((s) => SCRIPTS[s].group === g).map(scriptRow).join("")}`).join("")}${all.length ? "" : `<p class="none-yet">Esta red no tiene scripts. Los que pongas en <code>scripts/</code> salen aquí.</p>`}</div></div><aside class="panel col side" aria-label="El script elegido">${scriptAside()}</aside>${termDock()}</div>${soft ? "" : footer(permCell())}`;
}
const permCell = () => `<span class="cell strong">${I(LEVELS[Math.max(0, ...reachable().map((x) => levelOf(x.id)))][0])}${allowedText()}</span>`;
