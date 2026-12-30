// Lo que comparten las tres propuestas
const ico = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const S = {
  prop: 'A', tema: 'light', fn: 0, run: null, toast: '',
  puesto: { tele: 'vpn', 'tele-2': '' }, sale: { tele: 'vpn', 'tele-2': 'vpn' },
  on: { revisar: 1, tailscale: 1, dns: 1, probar: 1, anuncios: 1, vpn: 1, wifi: 0, teledns: 1, equipos: 0 },
  banda: '5 GHz', canal: '36', secreto: {}, avisa: { pago: 1, llave: 1 }, visto: {},
  a: { sel: 'equipos', paso: 1, lado: 'historial', todos: true, corrida: 0, copia: 0 },
  b: { abre: 'equipos', corrida: 0, revisa: false, copia: 0 },
  c: { eq: 'tele-2', hora: 0, sec: false, cambios: {} },
};
const guion = id => SCRIPTS[id] || VIEJO;
const lugar = v => ({ vpn: 'por la VPN', directo: 'sin VPN' })[v];
const LUGAR = { vpn: 'Por la VPN', directo: 'Sin VPN', '': 'Sin escoger' };
const minus = t => t[0].toLowerCase() + t.slice(1);
const corridasDe = id => CORRIDAS.filter(c => c.s === id);
const ultima = id => corridasDe(id).at(-1);
const cambiosEquipos = () => Object.keys(EQUIPOS).filter(e => S.sale[e] !== S.puesto[e]);
const dependen = id => EN_ORDEN.filter(o => S.on[o] && SCRIPTS[o].deshace && (SCRIPTS[o].pide || []).includes(id)).flatMap(o => [...dependen(o), o]).filter((x, i, l) => l.indexOf(x) === i);
const seg = (haz, lista, val, et) => `<span class="seg" role="group" aria-label="${et}">${lista.map(([v, t, i]) => `<button data-do="${haz}|${v}" aria-pressed="${v === val}">${i ? ico(i) : ''}${t}</button>`).join('')}</span>`;
const signo = ok => ok === true ? ico('circle-check', 'ok') : ok === false ? ico('circle-x', 'mal') : ico('circle-dashed', 'nada');
const palanca = (haz, si, et) => `<button class="palanca" role="switch" aria-checked="${!!si}" aria-label="${et}" data-do="${haz}"><i></i></button>`;
const dif = l => `<pre class="dif">${l.map(x => `<span class="${x[0] === '+' ? 'mas' : x[0] === '-' ? 'menos' : ''}">${x}</span>`).join('')}</pre>`;

function opciones(id) {
  if (id === 'equipos') return `<div class="opc" data-f="4">${Object.entries(EQUIPOS).map(([e, d]) => `<div class="opc-fila">${ico('tv')}<span class="grow"><b>${e}</b><small>${d.que}, <code>${d.ip}</code></small></span>${seg('sale|' + e, [['vpn', 'VPN', 'shield-check'], ['directo', 'Sin VPN', 'globe']], S.sale[e], 'Por dónde sale ' + e)}</div>`).join('')}</div>`;
  if (id === 'wifi') return `<div class="opc" data-f="4"><div class="opc-fila">${ico('wifi')}<span class="grow"><b>Banda</b><small>La de 2.4 llega más lejos; la de 5 es más rápida</small></span>${seg('banda', [['5 GHz', '5 GHz'], ['2.4 GHz', '2.4 GHz']], S.banda, 'Banda')}</div>
    <div class="opc-fila">${ico('activity')}<span class="grow"><b>Canal</b></span>${seg('canal', (S.banda === '5 GHz' ? ['36', '40', '44'] : ['1', '6', '11']).map(x => [x, x]), S.canal, 'Canal')}</div></div>`;
  return '';
}
function secreto(id) {
  const s = SCRIPTS[id]?.secreto; if (!s) return '';
  return `<div class="secreto" data-f="3"><label for="sec-${id}"><b>${ico('key-round')}${s}</b></label><input class="field" id="sec-${id}" type="password" autocomplete="off" data-secreto="${id}" value="${S.secreto[id] ? 'xxxxxxxx' : ''}" placeholder="Aquí no escribas la de verdad"><small>Se pide cada vez. Llega cifrada a la Raspberry y no queda en el script, en el historial ni en la copia.</small></div>`;
}
function cambios(id) {
  if (id === 'equipos') {
    const c = cambiosEquipos();
    return `<div data-f="5">${c.length ? `<ul class="camb">${c.map(e => `<li>${ico('tv')}<b>${e}</b><span class="de">${S.puesto[e] ? LUGAR[S.puesto[e]] : 'Nueva'}</span>${ico('arrow-right')}<span class="a ${S.sale[e]}">${LUGAR[S.sale[e]]}</span></li>`).join('')}</ul>` : `<p class="igual">${ico('check')}Ya está así. Correrlo no cambiaría nada.</p>`}</div>`;
  }
  if (id === 'wifi') return `<div data-f="5"><ul class="camb"><li>${ico('wifi')}<b>casa-vpn</b><span class="de">Apagada</span>${ico('arrow-right')}<span class="a vpn">Encendida, ${S.banda}, canal ${S.canal}</span></li></ul></div>`;
  if (!SCRIPTS[id].deshace) return `<div data-f="5"><p class="igual">${ico('eye')}Solo mira. No cambia nada.</p></div>`;
  return `<div data-f="5"><p class="igual">${ico('check')}${S.on[id] ? 'Ya está así. Correrlo no cambiaría nada.' : 'Se vuelve a poner como estaba.'}</p></div>`;
}
const archivos = id => id === 'equipos' ? ['/etc/vpn-equipos.lista', Object.keys(EQUIPOS).filter(e => S.sale[e] !== S.puesto[e]).flatMap(e => [...(S.puesto[e] ? [`- ${EQUIPOS[e].ip}  ${S.puesto[e] === 'vpn' ? 'si' : 'no'}  ${e}`] : []), `+ ${EQUIPOS[e].ip}  ${S.sale[e] === 'vpn' ? 'si' : 'no'}  ${e}`])] : null;
function chequeos(id) {
  const p = (SCRIPTS[id].pide || []).filter(x => !S.on[x]), l = [
    [true, 'Conexión', 'El usuario casa entra a frambuesa por SSH'], [true, 'Es la misma Raspberry', 'Su huella no cambió desde la primera vez'], [true, 'Permisos', 'sudo contesta sin contraseña'],
  ];
  if (SCRIPTS[id].pide) l.push(p.length ? [false, 'Le falta un paso', 'Antes va ' + p.map(x => SCRIPTS[x].archivo).join(' y ')] : [true, 'Pasos anteriores', SCRIPTS[id].pide.map(x => SCRIPTS[x].archivo).join(' y ') + ' ya están']);
  if (SCRIPTS[id].secreto && !S.secreto[id]) l.push([null, SCRIPTS[id].secreto, 'Falta escribirla']);
  if (id === 'equipos' && S.puesto['tele-2'] === '') l.push([null, 'tele-2 no contesta todavía', 'Puedes correrlo ya y repetirlo cuando esté encendida']);
  return l;
}
const puede = id => !chequeos(id).some(c => c[0] === false) && (!SCRIPTS[id].secreto || S.secreto[id]);
const revision = id => `<ul class="cheq" data-f="2">${chequeos(id).map(([ok, t, d]) => `<li>${ok === null ? ico('triangle-alert', 'ojo') : signo(ok)}<span><b>${t}</b><small>${d}</small></span></li>`).join('')}</ul>`;
function salidaDe(id) {
  const s = SCRIPTS[id], l = ['$ ' + s.archivo];
  if (s.secreto) l.push(s.secreto + ': ••••••');
  if (s.deshace) l.push('Copia guardada: 3 archivos');
  if (id === 'equipos') { for (const e in EQUIPOS) l.push(`${e.padEnd(8)} ${EQUIPOS[e].ip}  ${S.sale[e] === 'vpn' ? 'sale por la VPN' : 'sale sin VPN'}`); l.push('bien   la VPN está conectada'); } else l.push('bien   comprobado');
  return [...l, 'LISTO.'];
}
let reloj;
function correr(id, luego) {
  const L = salidaDe(id), r = S.run = { id, estado: 'corre', l: [] }; let i = 0; clearInterval(reloj);
  reloj = setInterval(() => {
    if (i < L.length) r.l.push(L[i++]);
    else {
      clearInterval(reloj); r.estado = 'bien'; S.on[id] = 1; if (id === 'equipos') S.puesto = { ...S.sale };
      const v = ultima(id)?.v || 1; CORRIDAS.push({ id: CORRIDAS.length + 1, h: 'Ahora', s: id, ok: true, seg: 6, v, copia: SCRIPTS[id].deshace ? 3 : 0, out: r.l.slice(1).join('\n') }); delete S.secreto[id]; luego?.();
    }
    pinta();
  }, 380);
  pinta();
}
function deshacer(id) {
  for (const x of [...dependen(id), id]) { S.on[x] = 0; if (x === 'equipos') S.puesto = { tele: 'vpn', 'tele-2': '' }; }
  if (S.run?.id === id) S.run = null; avisar(`Deshecho con ${SCRIPTS[id].deshace}`);
}
const consola = () => S.run ? `<pre class="salida" aria-live="polite">${S.run.l.join('\n')}${S.run.estado === 'corre' ? '\n<span class="cursor"></span>' : ''}</pre>` : '';
function detalle(c) {
  const antes = corridasDe(c.s).filter(x => x.v < c.v).at(-1);
  return `<div class="deta" data-f="1"><dl><dt>Terminó con</dt><dd>${c.ok ? 'código 0' : 'código 1'}</dd><dt>Tardó</dt><dd>${c.seg ? c.seg + ' s' : 'menos de 1 s'}</dd><dt>Script</dt><dd>versión ${c.v}</dd><dt>La pidió</dt><dd>Tú</dd></dl><pre class="salida">${c.out}</pre>${antes && c.cambio ? `<small>Qué cambió del script desde la versión ${antes.v}</small>${dif(c.cambio)}` : ''}</div>`;
}
let tt; const avisar = t => { S.toast = t; clearTimeout(tt); tt = setTimeout(() => { S.toast = ''; pinta(); }, 3200); pinta(); };
