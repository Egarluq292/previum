/* Prévium · intermediario para Enable Banking (Cloudflare Worker) · versión 2.
   Solo hace falta si la app avisa de que el banco no admite la llamada directa.
   No guarda nada y no tiene ninguna clave: reenvía cada petición, con su firma, a api.enablebanking.com
   y deja pasar la respuesta solo hacia la dirección de Prévium.
   Instalación: Cloudflare › Workers y Pages › Crear › Worker › «Hola mundo» › Editar código › pegar esto › Desplegar.
   La dirección que te da (https://….workers.dev) se pone en Prévium › Ajustes › Conexión con el banco › Intermediario. */
const ORIGEN = 'https://egarluq292.github.io';
const API = 'https://api.enablebanking.com';

export default {
  async fetch(peticion) {
    const cors = {
      'Access-Control-Allow-Origin': ORIGEN,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };
    if (peticion.headers.get('Origin') !== ORIGEN) return new Response('No permitido', { status: 403 });
    if (peticion.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(peticion.url);
    // Solo las rutas que usa Prévium.
    if (!/^\/(aspsps|auth|sessions|accounts)(\/|$|\?)/.test(url.pathname + (url.search ? '?' : ''))) return new Response('Ruta no permitida', { status: 404, headers: cors });
    const r = await fetch(API + url.pathname + url.search, {
      method: peticion.method,
      // Datos de quien consulta (su IP y su navegador): así el banco sabe que estás delante y no aplica el límite de 4 consultas al día.
      headers: Object.assign({ Authorization: peticion.headers.get('Authorization') || '', 'Content-Type': 'application/json' },
        url.pathname.startsWith('/accounts') ? { 'Psu-Ip-Address': peticion.headers.get('CF-Connecting-IP') || '', 'Psu-User-Agent': peticion.headers.get('User-Agent') || '' } : {}),
      body: ['GET', 'HEAD'].includes(peticion.method) ? undefined : await peticion.text()
    });
    const h = new Headers(cors);
    h.set('Content-Type', r.headers.get('Content-Type') || 'application/json');
    return new Response(r.body, { status: r.status, headers: h });
  }
};
