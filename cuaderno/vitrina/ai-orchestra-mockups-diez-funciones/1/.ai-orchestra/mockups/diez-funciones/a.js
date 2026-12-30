// A · Mesa: se empieza por el script. Lista, hoja con cuatro pasos y un lado con lo que ya pasó.
const A_PASOS = ['Opciones', 'Revisión', 'Cambios', 'Correr'];
const aFila = id => { const s = SCRIPTS[id], u = ultima(id), off = s.deshace && !S.on[id];
  return `<button class="fila" data-do="a.sel|${id}" aria-current="${S.a.sel === id}">${u && off && id === 'wifi' ? ico('power', 'nada') : signo(u?.ok)}<span class="grow"><b class="cut">${s.archivo}</b><small>${!u ? 'Nunca se ha corrido' : id === 'wifi' && off ? 'Apagada' : `${u.h === 'Ahora' ? 'Ahora' : 'Hoy, ' + u.h}, ${u.ok ? 'bien' : 'falló'}`}</small></span></button>`; };
function aLista() {
  const hechos = EN_ORDEN.filter(x => S.on[x]).length;
  return `<section class="panel col"><header class="cab"><h2 class="title">Scripts</h2></header><div class="scroll grow" data-scroll="a1">
    <h3 class="shelf">Secuencias</h3>
    <button class="fila" data-do="a.sel|sec" aria-current="${S.a.sel === 'sec'}" data-f="7">${ico('workflow')}<span class="grow"><b>Raspberry: DNS y VPN</b><small>${hechos} de ${EN_ORDEN.length} pasos puestos</small><span class="phases">${EN_ORDEN.map(x => `<span style="--n:1;--p:${S.on[x] ? 100 : 0}%"></span>`).join('')}</span></span></button>
    <h3 class="shelf">Pasos, en orden</h3>${EN_ORDEN.map(aFila).join('')}
    <h3 class="shelf">Sueltos</h3>${aFila('diagnostico')}
    <p class="nota">Los 6 scripts de quitar ya no salen aquí: están junto al paso que deshacen.</p></div></section>`;
}
function aSecuencia() {
  const sig = EN_ORDEN.filter(x => !S.on[x] && x !== 'wifi');
  return `<section class="panel col"><header class="cab"><div class="grow"><h2 class="title">Raspberry: DNS y VPN</h2><p class="soft">Cada paso espera a los que necesita. Si uno falla, se detiene ahí.</p></div></header>
  <div class="scroll grow" data-scroll="a2"><ol class="secu" data-f="7">${EN_ORDEN.map(id => { const s = SCRIPTS[id], f = (s.pide || []).filter(x => !S.on[x]);
    return `<li>${S.on[id] ? ico('circle-check', 'ok') : ico('circle-dashed', 'nada')}<button class="grow" data-do="a.sel|${id}"><b>${s.nombre}</b><small>${s.pide ? 'Necesita ' + s.pide.map(x => minus(SCRIPTS[x].nombre)).join(' y ') : 'No necesita nada antes'}</small></button><span class="tag ${S.on[id] ? 'ok' : f.length ? '' : 'brand'}">${S.on[id] ? 'Puesto' : f.length ? 'Espera' : id === 'wifi' ? 'Apagado' : 'Sigue'}</span></li>`; }).join('')}</ol></div>
  <footer class="pie"><span class="grow soft">${sig.length ? `Sigue: ${sig.map(x => minus(SCRIPTS[x].nombre)).join(', ')}` : 'No falta ninguno.'}</span>${S.on.equipos ? '' : `<button class="btn primary" data-do="a.sel|equipos">${ico('play')}Seguir donde me quedé</button>`}</footer></section>`;
}
function aHoja() {
  if (S.a.sel === 'sec') return aSecuencia();
  const id = S.a.sel, s = SCRIPTS[id], p = S.a.paso, r = S.run?.id === id ? S.run : null, ar = archivos(id);
  const cuerpo = [
    () => opciones(id) + secreto(id) || `<p class="igual">${ico('check')}Este script no pregunta nada.</p>`,
    () => revision(id),
    () => cambios(id) + (ar && ar[1].length ? `<div class="archivo"><code>${ar[0]}</code>${dif(ar[1])}</div>` : '') + (s.deshace ? `<p class="linea" data-f="10">${ico('archive')}Antes de correr se guarda una copia de los archivos que toca.</p>` : ''),
    () => !r ? `<p class="fuerte">Va a correr en <b>frambuesa</b> como <b>casa</b>.</p>${puede(id) ? '' : `<p class="linea ojo">${ico('triangle-alert')}Falta algo. Mira la revisión.</p>`}` : consola() + (r.estado === 'bien' ? `<div class="final">${ico('circle-check', 'ok')}<span class="grow"><b>Salió bien</b><small>6 s, código 0. Quedó en el historial.</small></span></div>` : ''),
  ][p - 1]();
  return `<section class="panel col"><header class="cab"><div class="grow"><h2 class="title">${s.nombre}</h2><p class="soft">${s.que}</p><p class="tags"><span class="tag">${ico('file-terminal')}${s.archivo}</span><span class="tag">${ico('circuit-board')}frambuesa</span>${s.deshace ? `<span class="tag" data-f="6">${ico('undo-2')}Se deshace con ${s.deshace}</span>` : `<span class="tag">${ico('eye')}Nada que deshacer</span>`}</p></div></header>
  <ol class="pasos">${A_PASOS.map((t, i) => `<li><button data-do="a.paso|${i + 1}" aria-current="${p === i + 1 ? 'step' : 'false'}" class="${i + 1 < p ? 'hecho' : ''}"><i>${i + 1 < p ? ico('check') : i + 1}</i>${t}</button></li>`).join('')}</ol>
  <div class="scroll grow cuerpo" data-scroll="a2">${cuerpo}</div>
  <footer class="pie">${p > 1 && !r ? `<button class="btn plain" data-do="a.paso|${p - 1}">Atrás</button>` : ''}<span class="grow"></span>
    ${s.deshace && S.on[id] && p === 4 && r?.estado !== 'corre' ? `<button class="btn" data-do="deshacer|${id}" data-f="6">${ico('undo-2')}Deshacer</button>` : ''}
    ${p < 4 ? `<button class="btn primary" data-do="a.paso|${p + 1}">${['Revisar', 'Ver cambios', 'Seguir'][p - 1]}${ico('arrow-right')}</button>` : r?.estado === 'bien' ? `<button class="btn" data-do="a.otra">Correr otra vez</button>` : `<button class="btn primary" data-do="a.correr|${id}" ${puede(id) && !r ? '' : 'disabled'}>${ico('play')}${r ? 'Corriendo' : 'Correr'}</button>`}</footer></section>`;
}
function aLado() {
  const l = S.a.lado, L = {
    historial: () => { const id = S.a.sel, c = CORRIDAS.filter(x => S.a.todos || id === 'sec' || x.s === id).slice().reverse();
      return `<div class="filtro">${seg('a.todos', [['1', 'Todos'], ['', 'De este script']], S.a.todos ? '1' : '', 'Qué corridas ver')}</div>${c.length ? `<ul class="hist" data-f="1">${c.map(x => `<li><button class="fila" data-do="a.corrida|${x.id}" aria-expanded="${S.a.corrida === x.id}">${signo(x.ok)}<span class="grow"><b class="cut">${guion(x.s).archivo}</b><small>${x.ok ? 'Bien' : 'Falló'}, versión ${x.v}</small></span><time>${x.h}</time></button>${S.a.corrida === x.id ? detalle(x) : ''}</li>`).join('')}</ul>` : `<p class="vacio">Este script todavía no se ha corrido.</p>`}`; },
    vigila: () => `<div data-f="8"><h3 class="shelf">Se prueba solo, cada 5 minutos</h3>${Object.entries(VIGILA).map(([k, v]) => `<div class="fila">${S.on[k] ? signo(true) : ico('circle-dashed', 'nada')}<span class="grow"><b>${v.t}</b><small>${S.on[k] ? v.d : 'No se vigila: está quitado'}</small></span></div>`).join('')}
      <h3 class="shelf">Vence</h3>${VENCE.map(v => `<div class="fila">${ico('calendar-clock', v.d < 60 ? 'ojo' : 'nada')}<span class="grow"><b>${v.t}</b><small>${v.f}, en ${v.d} días</small></span></div>`).join('')}<p class="nota">Avisa en esta computadora. Vigila mientras AI Orchestra esté abierta.</p></div>`,
    anotado: () => `<div data-f="9">${DIFERENCIAS.map(d => `<div class="fila alta">${ico(d.ico)}<span class="grow"><b>${d.t}</b><dl class="par"><dt>Anotado</dt><dd>${d.an}</dd><dt>Real</dt><dd>${d.re}</dd></dl>${S.visto[d.id] ? `<small class="hecho">Está en Propuestas</small>` : `<button class="btn small" data-do="anotar|${d.id}">${d.b}</button>`}</span></div>`).join('')}<div class="fila">${signo(true)}<span class="grow"><b>cenzontle</b><small>Igual que lo anotado</small></span></div></div>`,
    copias: () => `<div data-f="10">${COPIAS.map((c, i) => `<div class="fila alta">${ico('archive')}<span class="grow"><b>${c.t}</b><small><code>${c.r}</code></small>${c.sin ? `<small>${c.sin}</small>` : ''}<span class="horas">${c.h.map((h, j) => `<button class="hora" data-do="a.copia|${i * 10 + j + 1}" aria-pressed="${S.a.copia === i * 10 + j + 1}">${h}</button>`).join('')}</span>${Math.floor((S.a.copia - 1) / 10) === i && S.a.copia ? `${c.dif && S.a.copia % 10 < c.h.length + 1 && S.a.copia % 10 > 1 ? dif(S.a.copia % 10 === 2 ? ['- interface=wlan0', '+ interface=eth0', '+ interface=wlan0'] : c.dif) : '<small>Es la primera copia: no hay otra para comparar.</small>'}<button class="btn small" data-do="volver|${c.t}">${ico('undo-2')}Volver a esta copia</button>` : ''}</span></div>`).join('')}</div>`,
  };
  return `<section class="panel col lado"><div class="tabs" role="tablist">${[['historial', 'Historial'], ['vigila', 'Vigilancia'], ['anotado', 'Anotado', DIFERENCIAS.filter(d => !S.visto[d.id]).length], ['copias', 'Copias']].map(([k, t, n]) => `<button role="tab" aria-selected="${l === k}" data-do="a.lado|${k}">${t}${n ? `<span class="count warning">${n}</span>` : ''}</button>`).join('')}</div><div class="scroll grow" data-scroll="a3">${L[l]()}</div></section>`;
}
const PROP_A = () => `<div class="mesa">${aLista()}${aHoja()}${aLado()}</div>`;
