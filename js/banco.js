/* Prévium · conexión directa con el banco a través de Enable Banking (PSD2).
   Cada persona usa SU registro en Enable Banking (modo restringido, sus propias cuentas).
   La clave privada se guarda solo en este dispositivo, como clave no exportable: ni la app ni nadie puede leerla después.
   Si el servidor de Enable Banking no admite llamadas desde el navegador, se usa un intermediario propio (Cloudflare Worker)
   que solo reenvía las peticiones: no guarda nada ni tiene ninguna clave. */
(function (root) {
  'use strict';
  const API = 'https://api.enablebanking.com';
  let BD = null;
  const enc = new TextEncoder();

  function b64url(buf) {
    const b = typeof buf === 'string' ? enc.encode(buf) : new Uint8Array(buf);
    let s = ''; b.forEach(x => { s += String.fromCharCode(x); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function config() { return (await BD.get('banco')) || { appId: '', proxy: '', sesiones: [] }; }
  async function guardaConfig(c) { await BD.set('banco', c); }

  // .pem (PKCS#8, «BEGIN PRIVATE KEY») → clave de firma no exportable.
  async function guardaClave(pem) {
    const limpio = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    if (/BEGIN RSA PRIVATE KEY/.test(pem)) throw new Error('Esta clave está en formato antiguo (RSA). Usa el archivo .pem que descargó Enable Banking al crear la aplicación.');
    let der;
    try { der = Uint8Array.from(atob(limpio), c => c.charCodeAt(0)); } catch (e) { throw new Error('El archivo no parece una clave .pem'); }
    const k = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    await BD.set('bancoClave', k);
  }
  async function hayClave() { return !!(await BD.get('bancoClave')); }

  async function jwt(appId) {
    const k = await BD.get('bancoClave');
    if (!k || !appId) throw new Error('Falta configurar la conexión con el banco');
    const ahora = Math.floor(Date.now() / 1000);
    const cab = b64url(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: appId }));
    const cuerpo = b64url(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: ahora, exp: ahora + 3600 }));
    const firma = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, enc.encode(cab + '.' + cuerpo));
    return cab + '.' + cuerpo + '.' + b64url(firma);
  }

  class ErrorBanco extends Error { constructor(m, codigo, estado) { super(m); this.codigo = codigo; this.estado = estado; } }
  async function pide(ruta, opc) {
    opc = opc || {};
    const c = await config();
    let base = API;
    if (c.proxy) { base = c.proxy.trim(); if (!/^https?:\/\//i.test(base)) base = 'https://' + base; base = base.replace(/^(https:\/\/[^\/]+).*$/i, '$1'); }
    let r;
    try {
      r = await fetch(base + ruta, { method: opc.method || 'GET', body: opc.body ? JSON.stringify(opc.body) : undefined,
        headers: Object.assign({ Authorization: 'Bearer ' + await jwt(c.appId) }, opc.body ? { 'Content-Type': 'application/json' } : {}) });
    } catch (e) {
      if (e instanceof ErrorBanco) throw e;
      throw new ErrorBanco(c.proxy ? 'No responde el intermediario. Revisa su dirección.' : 'El banco no admite la llamada directa desde la app: hace falta el intermediario.', c.proxy ? 'RED' : 'CORS');
    }
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = j.message || j.detail || j.error || ('Error ' + r.status);
      // Límite PSD2: sin que estés tú delante, el banco solo deja consultar unas 4 veces al día.
      if (/HUB046|number of accesses|access.*exceeded|ACCESS_EXCEEDED|rate limit/i.test(JSON.stringify(j)) || r.status === 429)
        throw new ErrorBanco('El banco solo deja consultar unas pocas veces al día y hoy ya se ha llegado al límite. Mañana vuelve a funcionar solo.', 'LIMITE', r.status);
      const caducada = r.status === 401 || /expired|revoked|invalid session|EXPIRED/i.test(JSON.stringify(j));
      throw new ErrorBanco(String(m), caducada && ruta.startsWith('/accounts') ? 'CADUCADA' : 'API', r.status);
    }
    return j;
  }

  async function bancos() {
    const j = await pide('/aspsps?country=ES&psu_type=personal');
    return (j.aspsps || []).map(a => ({ nombre: a.name, pais: a.country, logo: a.logo, maxDias: a.maximum_consent_validity ? Math.floor(a.maximum_consent_validity / 86400) : 180 }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  // Abre el permiso en la web del banco. Devuelve la dirección a la que hay que ir.
  async function iniciaPermiso(banco, volverA) {
    const dias = Math.max(1, Math.min(banco.maxDias || 180, 180));
    const hasta = new Date(Date.now() + dias * 86400000 - 3600000).toISOString();
    const estado = crypto.getRandomValues(new Uint32Array(4)).join('-');
    const j = await pide('/auth', { method: 'POST', body: { access: { valid_until: hasta }, aspsp: { name: banco.nombre, country: banco.pais || 'ES' }, state: estado, redirect_url: volverA, psu_type: 'personal' } });
    const c = await config(); c.pendiente = { estado, banco: banco.nombre, pais: banco.pais || 'ES', t: Date.now() }; await guardaConfig(c);
    return j.url;
  }
  // Vuelta desde el banco con ?code=…&state=…
  async function completaPermiso(code, estado) {
    const c = await config();
    if (!c.pendiente || c.pendiente.estado !== estado) throw new Error('La respuesta del banco no corresponde a esta solicitud. Vuelve a intentarlo.');
    const s = await pide('/sessions', { method: 'POST', body: { code } });
    const banco = c.pendiente.banco;
    delete c.pendiente;
    const cuentas = (s.accounts || []).map(a => ({ uid: a.uid, iban4: String((a.account_id && (a.account_id.iban || (a.account_id.other && a.account_id.other.identification))) || '').replace(/\s/g, '').slice(-4), nombre: a.name || a.product || '', moneda: a.currency || 'EUR', cuenta: '' }));
    // Si ya había un permiso de este banco, se sustituye conservando a qué cuenta de Prévium va cada una.
    const vieja = c.sesiones.find(x => x.banco === banco);
    if (vieja) cuentas.forEach(cu => { const v = vieja.cuentas.find(x => x.iban4 && x.iban4 === cu.iban4); if (v) { cu.cuenta = v.cuenta; cu.ultima = v.ultima; } });
    c.sesiones = c.sesiones.filter(x => x.banco !== banco).concat([{ id: s.session_id, banco, hasta: (s.access && s.access.valid_until) || '', cuentas }]);
    await guardaConfig(c);
    if (vieja && vieja.id !== s.session_id) pide('/sessions/' + vieja.id, { method: 'DELETE' }).catch(() => {});
    return c.sesiones.find(x => x.id === s.session_id);
  }
  async function quitaSesion(id) {
    const c = await config();
    c.sesiones = c.sesiones.filter(x => x.id !== id); await guardaConfig(c);
    pide('/sessions/' + id, { method: 'DELETE' }).catch(() => {});
  }

  async function movimientos(uid, desde) {
    const lista = []; let ck = '', vueltas = 0;
    do {
      const j = await pide('/accounts/' + uid + '/transactions?date_from=' + desde + (ck ? '&continuation_key=' + encodeURIComponent(ck) : ''));
      lista.push(...(j.transactions || [])); ck = j.continuation_key || '';
    } while (ck && ++vueltas < 60);
    return lista;
  }
  // Saldo contable (lo ya apuntado), que es lo que cuadra con los movimientos que se traen.
  async function saldo(uid) {
    const j = await pide('/accounts/' + uid + '/balances');
    const bs = j.balances || [];
    for (const t of ['ITBD', 'CLBD', 'XPCD', 'ITAV', 'CLAV', 'OPBD']) {
      const b = bs.find(x => x.balance_type === t);
      if (b) return parseFloat(b.balance_amount.amount);
    }
    return bs.length ? parseFloat(bs[0].balance_amount.amount) : null;
  }

  // Movimiento del banco → formato de Prévium.
  function aMovimiento(t, cuentaPrevium, hash) {
    if (t.status && t.status !== 'BOOK') return null;
    const a = Math.abs(parseFloat((t.transaction_amount || {}).amount));
    if (!a) return null;
    const imp = Math.round(a * 100) / 100 * (t.credit_debit_indicator === 'DBIT' ? -1 : 1);
    const fecha = t.booking_date || t.value_date || t.transaction_date;
    if (!fecha) return null;
    const rem = (t.remittance_information || []).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const contra = ((imp < 0 ? t.creditor : t.debtor) || {}).name || '';
    const codigo = (t.bank_transaction_code && t.bank_transaction_code.description) || '';
    const concepto = rem || contra || codigo || 'Movimiento';
    const ref = t.entry_reference || t.transaction_id || [fecha, imp.toFixed(2), concepto].join('|');
    return { id: 'eb-' + hash(cuentaPrevium + '|' + ref), cuenta: cuentaPrevium, fecha: fecha.slice(0, 10), concepto, detalle: contra && contra !== concepto ? contra : (codigo !== concepto ? codigo : ''), importe: imp };
  }

  root.PreviumBanco = { init: bd => { BD = bd; }, config, guardaConfig, guardaClave, hayClave, bancos, iniciaPermiso, completaPermiso, quitaSesion, movimientos, saldo, aMovimiento };
})(self);
