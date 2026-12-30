// Lo de afuera: cambiar de propuesta, de tema y buscar cada función
const PROPS = { A: ['Mesa', PROP_A], B: ['Recorrido', PROP_B], C: ['Plano vivo', PROP_C] };
const limpia = () => { S.run = null; clearInterval(reloj); S.c.hora = 0; S.c.sec = false; S.c.cambios = {}; S.b.revisa = false; };
const A = (sel, paso, lado, x = {}) => Object.assign(S.a, { sel, paso, corrida: 0, copia: 0, ...(lado ? { lado } : {}), ...x });
// Dónde queda cada función en cada propuesta
const DONDE = {
  A: [
    ['A la derecha. Cada corrida guarda su salida, cómo terminó y con qué versión del script.', () => A('dns', 1, 'historial', { corrida: 10, todos: true })],
    ['Segundo paso de la hoja. No deja correr si falta algo.', () => A('equipos', 2)],
    ['En Opciones, cuando el script pide una llave.', () => A('vpn', 1)],
    ['Primer paso de la hoja: ya no hay que editar el script.', () => A('equipos', 1)],
    ['Tercer paso: lo que cambia y el archivo exacto.', () => A('equipos', 3)],
    ['Cada script dice con cuál se deshace, y el botón sale al final.', () => A('teledns', 4)],
    ['Arriba a la izquierda, con su avance.', () => A('sec', 1)],
    ['A la derecha, en Vigilancia.', () => A('equipos', 1, 'vigila')],
    ['A la derecha, en Anotado.', () => A('equipos', 1, 'anotado')],
    ['A la derecha, en Copias. Se comparan y se vuelve a una.', () => A('dns', 1, 'copias', { copia: 3 })],
  ],
  B: [
    ['Dentro de cada paso, con todas sus corridas.', () => Object.assign(S.b, { abre: 'dns', corrida: 10 })],
    ['Junto a las opciones del paso, y arriba para todo el recorrido.', () => Object.assign(S.b, { abre: 'equipos', revisa: true })],
    ['En el paso que la pide.', () => { S.on.wifi = 0; Object.assign(S.b, { abre: 'wifi' }); }],
    ['En el paso que sigue, abierto en la línea.', () => S.b.abre = 'equipos'],
    ['Debajo de las opciones. Se actualiza al escoger.', () => S.b.abre = 'equipos'],
    ['En cada paso. Sabe qué hay que quitar antes.', () => S.b.abre = 'vpn'],
    ['Es la pantalla completa: la línea es la secuencia.', () => S.b.abre = ''],
    ['A la derecha de cada paso, y al final lo que vence.', () => S.b.abre = 'anuncios'],
    ['En la línea, en el momento en que dejó de coincidir.', () => S.b.abre = ''],
    ['En la línea, entre un paso y otro.', () => Object.assign(S.b, { abre: '', copia: 1 })],
  ],
  C: [
    ['Abajo. Cada marca es una corrida; al tocarla se ve la red de esa hora.', () => S.c.hora = 13],
    ['Junto a lo que está por aplicar.', () => S.c.eq = 'tele-2'],
    ['Al aplicar algo que la necesita, como el wifi.', () => { S.c.eq = 'pi'; S.on.wifi = 0; S.c.cambios = { wifi: 1 }; }],
    ['Al tocar un equipo: se escoge, no se escribe.', () => S.c.eq = 'tele-2'],
    ['En el plano, con línea punteada, antes de aplicar.', () => S.c.eq = 'tele-2'],
    ['Cada palanca apaga lo que encendió.', () => S.c.eq = 'pi'],
    ['Lo que está por aplicar se ordena solo. Las guardadas, en Secuencias.', () => { S.c.eq = 'pi'; S.c.cambios = { vpn: 0, teledns: 0 }; }],
    ['En la Raspberry, y a la derecha de la línea lo que vence.', () => S.c.eq = 'pi'],
    ['En el plano: el equipo sin anotar sale con línea punteada.', () => S.c.eq = 'nuevo'],
    ['Se vuelve a una hora completa, no a un archivo.', () => S.c.hora = 11],
  ],
};
let arriba = false;
function ir(n) { limpia(); arriba = true; S.fn = n; if (n) DONDE[S.prop][n - 1][1](); }

function marco() {
  const red = S.prop === 'C', n = DIFERENCIAS.filter(d => S.visto[d.id] && d.id !== 'tele').length;
  return `<div class="topbar"><div class="glass bar"><span class="nav proy">${ico('network')}<b>casa-jacaranda</b>${ico('chevron-down')}</span></div>
  <nav class="glass bar" aria-label="Secciones"><span class="nav" ${red ? 'aria-current="page"' : ''}>${ico('network')}Red</span><span class="nav" ${red ? '' : 'aria-current="page"'}>${ico('file-terminal')}Scripts</span><span class="nav">${ico('book-open')}Cuaderno</span></nav>
  <div class="glass bar"><span class="nav">${ico('search')}<kbd>Ctrl K</kbd></span><span class="nav">${ico('inbox')}Propuestas<span class="count propu">${1 + n}</span></span></div></div>
  ${PROPS[S.prop][1]()}<footer class="base"><span>${ico('hand')}Correr scripts: permitido en frambuesa</span><span class="soft">${ico('power')}Git apagado</span></footer>${S.toast ? `<div class="toast" role="status">${S.toast}</div>` : ''}`;
}
function pinta() {
  document.documentElement.className = S.tema + ' cobalt';
  const app = document.getElementById('app'), pos = {}, f = document.activeElement, fd = f?.dataset?.do, fi = f?.id;
  app.querySelectorAll('[data-scroll]').forEach(e => pos[e.dataset.scroll] = e.scrollTop);
  document.getElementById('meta').innerHTML = `<div class="set" role="group" aria-label="Propuesta">${Object.entries(PROPS).map(([k, [t]]) => `<button data-do="prop|${k}" aria-pressed="${S.prop === k}">${k} · ${t}</button>`).join('')}</div>
    <label class="busca"><span>¿Dónde está?</span><select data-fn aria-label="Buscar una función"><option value="0">Escoge una función</option>${FUNCIONES.map(([t], i) => `<option value="${i + 1}" ${S.fn === i + 1 ? 'selected' : ''}>${i + 1}. ${t}</option>`).join('')}</select></label>
    <p>${S.fn ? DONDE[S.prop][S.fn - 1][0] : 'La red y todos sus datos son de ejemplo.'}</p>
    <div class="set" role="group" aria-label="Tema"><button data-do="tema|light" aria-pressed="${S.tema === 'light'}">${ico('sun')}Claro</button><button data-do="tema|dark" aria-pressed="${S.tema === 'dark'}">${ico('moon')}Oscuro</button></div>`;
  app.innerHTML = marco();
  if (!arriba) app.querySelectorAll('[data-scroll]').forEach(e => { if (pos[e.dataset.scroll]) e.scrollTop = pos[e.dataset.scroll]; });
  arriba = false;
  if (S.fn) app.querySelectorAll('[data-f]').forEach(e => { if (e.dataset.f.split(' ').includes(String(S.fn)) && !e.parentElement.closest('.foco')) e.classList.add('foco'); });
  app.querySelectorAll('.salida').forEach(e => e.scrollTop = e.scrollHeight);
  const v = fi ? document.getElementById(fi) : fd ? [...document.querySelectorAll('[data-do]')].find(e => e.dataset.do === fd) : null; v?.focus({ preventScroll: true });
}
const HAZ = {
  prop: k => { S.prop = k; const n = S.fn; ir(n); return 'arriba'; }, tema: t => { S.tema = t; return 'queda'; },
  sale: (e, v) => { S.sale[e] = v; if (S.run?.estado === 'bien') S.run = null; }, banda: v => { S.banda = v; S.canal = v === '5 GHz' ? '36' : '6'; }, canal: v => { S.canal = v; },
  avisa: id => { S.avisa[id] = !S.avisa[id]; }, anotar: id => { S.visto[id] = 1; if (S.c.eq === 'nuevo' && id === 'nuevo') S.c.eq = 'tele-2'; avisar(id === 'tele' ? 'Ya espera en Propuestas. Tú decides ahí.' : 'Quedó en Propuestas. Tú decides ahí.'); },
  volver: () => avisar('Volver a una copia pasa por la misma revisión que un script.'), deshacer, correr: id => correr(id),
  'a.sel': id => A(id, 1), 'a.paso': n => { S.a.paso = +n; if (S.run?.estado === 'bien') S.run = null; }, 'a.lado': l => { S.a.lado = l; }, 'a.todos': v => { S.a.todos = !!v; },
  'a.corrida': n => { S.a.corrida = S.a.corrida === +n ? 0 : +n; }, 'a.copia': n => { S.a.copia = S.a.copia === +n ? 0 : +n; }, 'a.correr': id => correr(id), 'a.otra': () => { S.run = null; S.a.paso = 1; },
  'b.abre': id => { S.b.abre = S.b.abre === id ? '' : id; S.b.corrida = 0; if (S.run?.estado === 'bien') S.run = null; }, 'b.corrida': n => { S.b.corrida = S.b.corrida === +n ? 0 : +n; }, 'b.revisa': () => { S.b.revisa = !S.b.revisa; }, 'b.copia': n => { S.b.copia = S.b.copia === +n ? 0 : +n; },
  'c.eq': k => { S.c.eq = k; }, 'c.hora': n => { S.c.hora = +n; S.c.sec = false; }, 'c.sec': () => { S.c.sec = !S.c.sec; }, 'c.cerrar': () => { S.run = null; },
  'c.serv': id => {
    if (S.run?.estado === 'bien') S.run = null;
    const v = !enC(id, S.on[id]), pon = (x, y) => { S.c.cambios[x] = y ? 1 : 0; };
    pon(id, v);
    if (!v) for (const [x] of SERV) if (dependen(id).includes(x) && enC(x, S.on[x])) pon(x, 0);
    if (v) for (const x of SCRIPTS[id].pide || []) if (!enC(x, S.on[x])) pon(x, 1);
  },
  'c.nada': () => { S.c.cambios = {}; S.sale = { tele: S.puesto.tele, 'tele-2': S.puesto['tele-2'] }; },
  'c.volver': l => { S.c.cambios = {}; for (const x of l.split(',')) if (SERV.some(s => s[0] === x)) S.c.cambios[x] = 0; S.c.hora = 0; S.c.eq = 'pi'; },
  'c.aplicar': () => {
    const sigue = () => { const x = cola()[0]; if (!x) return; if (x.poner) correr(x.id, () => { delete S.c.cambios[x.id]; setTimeout(sigue, 500); });
      else { const r = S.run = { id: x.id, quito: 1, estado: 'corre', l: ['$ ' + x.con] }; pinta(); setTimeout(() => { r.l.push('Copia guardada: 3 archivos', 'LISTO.'); S.on[x.id] = 0; if (x.id === 'equipos') S.puesto = { tele: 'vpn', 'tele-2': '' }; delete S.c.cambios[x.id]; r.estado = 'bien'; pinta(); setTimeout(sigue, 500); }, 900); } };
    sigue();
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
  const [q, ...x] = b.dataset.do.split('|'), r = HAZ[q]?.(...x); if (!r && !['prop', 'tema'].includes(q)) S.fn = 0;
  pinta(); if (r === 'arriba') enfoca();
});
document.addEventListener('change', e => { if (e.target.matches('[data-fn]')) { ir(+e.target.value); pinta(); enfoca(); } });
document.addEventListener('input', e => { const id = e.target.dataset?.secreto; if (!id) return; const antes = !!S.secreto[id]; S.secreto[id] = !!e.target.value; if (antes !== S.secreto[id]) { const v = e.target.value; pinta(); const n = document.getElementById('sec-' + id); n.value = v; n.focus(); n.setSelectionRange?.(v.length, v.length); } });
const enfoca = () => { if (S.prop === 'B' && !S.fn) { const c = document.querySelector('.recorrido'), n = [...c.querySelectorAll('.tramo')].at(-2); c.scrollTop = n.offsetTop - 70; return; } document.querySelector('#app .foco')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
pinta();
