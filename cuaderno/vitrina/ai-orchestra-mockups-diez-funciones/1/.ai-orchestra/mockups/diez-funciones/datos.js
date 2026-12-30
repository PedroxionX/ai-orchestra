// Una red inventada, la misma del mockup «Una red como proyecto».
const SCRIPTS = {
  revisar:   { paso: 1, archivo: '1-revisar.sh', nombre: 'Mirar la Raspberry', que: 'Mira cómo está. No cambia nada.' },
  tailscale: { paso: 2, archivo: '2-tailscale.sh', nombre: 'Conectar Tailscale', que: 'Instala Tailscale y conecta la Raspberry.' },
  dns:       { paso: 3, archivo: '3-dns.sh', nombre: 'Poner el DNS', que: 'Contesta por cable y por Tailscale.', deshace: 'deshacer-dns.sh' },
  probar:    { paso: 4, archivo: '4-probar.sh', nombre: 'Probar el DNS', que: 'Comprueba que contesta. No cambia nada.', pide: ['dns'] },
  anuncios:  { paso: 5, archivo: '5-bloquear-anuncios.sh', nombre: 'Bloquear anuncios', que: 'Para toda la casa, desde el DNS.', deshace: 'quitar-bloqueo.sh', pide: ['dns'] },
  vpn:       { paso: 7, archivo: '7-vpn.sh', nombre: 'Encender la VPN', que: 'La deja encendida en la Raspberry, esperando.', deshace: 'quitar-vpn.sh', secreto: 'Llave de la VPN' },
  wifi:      { paso: 8, archivo: '8-wifi-vpn.sh', nombre: 'Crear el wifi casa-vpn', que: 'Todo lo que se conecta a esa red sale por la VPN.', deshace: 'quitar-wifi-vpn.sh', pide: ['vpn'], secreto: 'Contraseña del wifi' },
  teledns:   { paso: 9, archivo: '9-tele-dns.sh', nombre: 'Cuidar el DNS de la tele', que: 'Evita que la tele se salte la VPN por IPv6.', deshace: 'quitar-tele-dns.sh', pide: ['dns', 'vpn'] },
  equipos:   { paso: 10, archivo: '10-vpn-equipos.sh', nombre: 'Escoger qué sale por la VPN', que: 'Decide, equipo por equipo, si sale por la VPN o sin ella.', deshace: 'quitar-vpn-equipos.sh', pide: ['vpn', 'teledns'] },
  diagnostico: { archivo: '6-diagnostico.sh', nombre: 'Diagnóstico', que: 'Busca por qué el DNS no responde a otros equipos. No cambia nada.' },
};
const EN_ORDEN = ['revisar', 'tailscale', 'dns', 'probar', 'anuncios', 'vpn', 'wifi', 'teledns', 'equipos'];
const VIEJO = { archivo: 'raspberry-dns.sh', nombre: 'Primer intento, en un solo script' };

const CORRIDAS = [
  { id: 1, h: '09:25', s: 'viejo', ok: false, seg: 0, v: 1, out: 'ALTO: este script pregunta cosas y aquí no se puede contestar.' },
  { id: 2, h: '09:34', s: 'viejo', ok: false, seg: 0, v: 1, out: 'ALTO: este script pregunta cosas y aquí no se puede contestar.' },
  { id: 3, h: '09:39', s: 'viejo', ok: false, seg: 0, v: 1, out: 'ALTO: este script pregunta cosas y aquí no se puede contestar.' },
  { id: 4, h: '09:40', s: 'revisar', ok: true, seg: 0, v: 1, out: 'Raspberry Pi 4, Debian 13\nsudo sin contraseña: sí\nLISTO.' },
  { id: 5, h: '09:41', s: 'tailscale', ok: true, seg: 0, v: 1, out: 'Tailscale ya estaba conectado.\nLISTO.' },
  { id: 6, h: '09:41', s: 'dns', ok: true, seg: 29, v: 1, out: 'bien   contesta desde la Raspberry\nLISTO.' },
  { id: 7, h: '09:42', s: 'probar', ok: true, seg: 0, v: 1, out: 'bien   el DNS contesta\nLISTO.' },
  { id: 8, h: '09:46', s: 'anuncios', ok: true, seg: 11, v: 1, out: 'bien   un anuncio de prueba no abre\nLISTO.' },
  { id: 9, h: '10:17', s: 'dns', ok: true, seg: 13, v: 2, copia: 2, out: 'bien   contesta por cable\nbien   contesta por wifi\nLISTO.', cambio: ['- interface=wlan0', '+ interface=eth0', '+ interface=wlan0'] },
  { id: 10, h: '11:14', s: 'dns', ok: true, seg: 11, v: 3, copia: 2, out: 'bien   contesta por cable\nbien   contesta por wifi\nLISTO.', cambio: ['- bind-dynamic'] },
  { id: 11, h: '11:25', s: 'vpn', ok: true, seg: 17, v: 1, copia: 3, out: 'Llave de la VPN: ••••••\nbien   la VPN está conectada\nLISTO.' },
  { id: 12, h: '11:31', s: 'wifi', ok: false, seg: 0, v: 1, out: 'Contraseña del wifi: ••••••\nALTO: la Raspberry no estaba lista. No cambié nada.' },
  { id: 13, h: '11:43', s: 'wifi', ok: true, seg: 11, v: 1, copia: 4, out: 'Contraseña del wifi: ••••••\nbien   la red casa-vpn está encendida\nLISTO.' },
  { id: 14, h: '12:18', s: 'teledns', ok: true, seg: 5, v: 1, copia: 5, out: 'bien   la tele ya no recibe direcciones IPv6\nbien   la tele tampoco recibe anuncios\nLISTO.' },
];
const VIGILA = {
  dns: { t: 'El DNS contesta', d: 'Desde cenzontle, hace 2 min' },
  anuncios: { t: 'Los anuncios no abren', d: 'Desde cenzontle, hace 2 min' },
  vpn: { t: 'La VPN sale por donde debe', d: 'Desde frambuesa, hace 2 min' },
  teledns: { t: 'La tele no recibe IPv6', d: 'Desde frambuesa, hace 2 min' },
};
const VENCE = [
  { id: 'pago', f: '12 feb 2027', d: 45, t: 'Se acaba lo pagado de la VPN', c: 'VPN' },
  { id: 'llave', f: '8 jul 2027', d: 191, t: 'Vence la llave de Tailscale', c: 'Llave Tailscale' },
];
const DIFERENCIAS = [
  { id: 'nuevo', ico: 'circle-question-mark', t: '192.168.40.140', an: 'Nada', re: 'Conectado a la red', b: 'Anotarlo' },
  { id: 'tele', ico: 'tv', t: 'tele', an: 'Espera en Propuestas', re: 'Conectada en 192.168.40.31', b: 'Ver la propuesta' },
  { id: 'pi', ico: 'circuit-board', t: 'frambuesa', an: 'DNS', re: 'DNS y VPN', b: 'Proponer el cambio' },
];
const COPIAS = [
  { t: 'DNS de la casa', r: '/etc/dnsmasq.d/', h: ['09:41', '10:17', '11:14'], dif: ['- bind-dynamic', '  interface=eth0', '  interface=wlan0'] },
  { t: 'Reglas de la VPN', r: '/usr/local/sbin/vpn-reglas', h: ['11:25'], dif: null },
  { t: 'DNS de la tele', r: '/etc/tele-dns.conf', h: ['12:18'], dif: null },
  { t: 'Conexión de la VPN', r: '/etc/wireguard/vpn.conf', h: ['11:25'], dif: null, sin: 'La copia va sin la llave.' },
];
const EQUIPOS = { tele: { ip: '192.168.40.31', que: 'Televisión' }, 'tele-2': { ip: '192.168.40.32', que: 'Tele nueva' } };
const FUNCIONES = [
  ['Historial completo', 'history'], ['Revisión antes de correr', 'list-checks'], ['Contraseñas y llaves sin guardar', 'key-round'], ['Opciones en un formulario', 'sliders-horizontal'],
  ['Ver qué va a cambiar', 'file-diff'], ['Deshacer', 'undo-2'], ['Secuencias', 'workflow'], ['Vigilancia y vencimientos', 'bell'], ['Lo anotado contra lo real', 'git-compare'], ['Copias de la configuración', 'archive'],
];
