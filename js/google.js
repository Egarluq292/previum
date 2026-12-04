/* Prévium · conexión con Google: cada persona entra con su cuenta.
   La app crea sola, en el Drive de esa persona, la hoja «Prévium datos», y en su Google Calendar, el calendario «Prévium».
   Permisos: solo los archivos que crea la propia app (drive.file) y solo los calendarios que crea la propia app (calendar.app.created). */
(function (root) {
  'use strict';
  const CFG = root.PREVIUM_CONFIG || {};
  const ZONA = 'Europe/Madrid';
  const ALCANCES = 'openid email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.app.created';
  const HOJAS = {
    Movimientos: ['id', 'cuenta', 'fecha', 'nombre', 'concepto', 'detalle', 'importe', 'tipo', 'categoria', 'subcategoria', 'nota', 'estado', 'recurrente', 'creado'],
    Recurrentes: ['id', 'nombre', 'tipo', 'categoria', 'subcategoria', 'cuenta', 'frecuencia', 'meses', 'dia', 'importe', 'importesMes', 'estimado', 'patron', 'avisoDias', 'vehiculo', 'activo', 'ajustes'],
    Mantenimiento: ['id', 'vehiculo', 'fecha', 'tipo', 'km', 'taller', 'importe', 'nota', 'proxima', 'movimiento', 'proximaKm', 'hecho', 'pagoOtro'],
    Reglas: ['patron', 'tipo', 'categoria', 'subcategoria'],
    Cuentas: ['id', 'nombre', 'clase', 'saldoBase', 'fechaBase', 'orden'],
    Config: ['clave', 'valor']
  };

  let token = null, caduca = 0, cliente = null, pendiente = null;
  const G = { email: null, hoja: null };

  function listo() { return !!(CFG.googleClientId && root.google && root.google.accounts && root.google.accounts.oauth2); }
  function esperaGIS() {
    return new Promise((ok, mal) => {
      let n = 0;
      (function mira() { if (listo()) return ok(); if (++n > 100) return mal(new Error('No carga el acceso de Google. Revisa la conexión.')); setTimeout(mira, 100); })();
    });
  }
  const tieneToken = () => !!token && Date.now() < caduca - 60000;
  // La sesión sobrevive a una recarga de la pestaña (p. ej., al actualizarse la app), pero no a cerrarla.
  try { const g = JSON.parse(sessionStorage.getItem('previum-sesion') || 'null'); if (g && g.caduca > Date.now() + 60000) { token = g.token; caduca = g.caduca; G.email = g.email; } } catch (e) {}
  function recuerdaSesion() { try { sessionStorage.setItem('previum-sesion', JSON.stringify({ token, caduca, email: G.email })); } catch (e) {} }

  // interactivo: true solo cuando la persona ha tocado un botón (si no, el navegador bloquea la ventana de Google).
  async function entra(opc) {
    opc = opc || {};
    if (tieneToken()) return token;
    if (!CFG.googleClientId) throw new Error('Falta el ID de cliente de Google en js/config.js');
    await esperaGIS();
    if (pendiente) return pendiente;
    pendiente = new Promise((ok, mal) => {
      cliente = root.google.accounts.oauth2.initTokenClient({
        client_id: CFG.googleClientId, scope: ALCANCES, include_granted_scopes: true,
        callback: r => {
          if (r.error) return mal(new Error(r.error_description || r.error));
          if (!root.google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/calendar.app.created'))
            return mal(new Error('Hace falta marcar todos los permisos (Drive y Calendar) para que Prévium funcione.'));
          token = r.access_token; caduca = Date.now() + (r.expires_in || 3600) * 1000; recuerdaSesion(); ok(token);
        },
        error_callback: e => mal(new Error(e && e.type === 'popup_closed' ? 'Se cerró la ventana de Google' : 'No se pudo abrir la ventana de Google'))
      });
      cliente.requestAccessToken({ prompt: opc.elegir ? 'select_account' : (opc.consentir ? 'consent' : ''), login_hint: opc.email || G.email || undefined });
    });
    try { return await pendiente; } finally { pendiente = null; }
  }
  function sal() {
    if (token && listo()) try { root.google.accounts.oauth2.revoke(token, () => {}); } catch (e) {}
    token = null; caduca = 0; G.email = null; G.hoja = null;
    try { sessionStorage.removeItem('previum-sesion'); } catch (e) {}
  }

  class SinSesion extends Error { constructor() { super('Toca «Conectar con Google» para seguir'); this.sinSesion = true; } }
  async function pide(url, opc) {
    if (!tieneToken()) throw new SinSesion();
    opc = opc || {};
    const r = await fetch(url, { method: opc.method || 'GET', headers: Object.assign({ Authorization: 'Bearer ' + token }, opc.body ? { 'Content-Type': 'application/json' } : {}),
      body: opc.body ? JSON.stringify(opc.body) : undefined });
    if (r.status === 401) { token = null; throw new SinSesion(); }
    if (opc.permite404 && r.status === 404) return null;
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || ('Error ' + r.status + ' de Google'));
    return j;
  }
  const SH = 'https://sheets.googleapis.com/v4/spreadsheets/';
  const enc = encodeURIComponent;

  async function quienSoy() {
    const j = await pide('https://openidconnect.googleapis.com/v1/userinfo');
    G.email = j.email || null;
    recuerdaSesion();
    return G.email;
  }

  // Busca la hoja de esta persona (creada por Prévium) o la crea con sus pestañas.
  async function preparaHoja(idGuardado) {
    if (idGuardado) {
      const ok = await pide(SH + idGuardado + '?fields=spreadsheetId,sheets.properties.title', { permite404: true }).catch(() => null);
      if (ok) { G.hoja = idGuardado; await completaPestanas(ok); return G.hoja; }
    }
    const q = "appProperties has { key='previum' and value='datos' } and trashed=false";
    const l = await pide('https://www.googleapis.com/drive/v3/files?spaces=drive&orderBy=createdTime&fields=files(id,name)&q=' + enc(q));
    if (l.files && l.files.length) {
      G.hoja = l.files[0].id;
      await completaPestanas(await pide(SH + G.hoja + '?fields=sheets.properties.title'));
      return G.hoja;
    }
    const nueva = await pide(SH, { method: 'POST', body: {
      properties: { title: 'Prévium datos', locale: 'es_ES', timeZone: ZONA },
      sheets: Object.keys(HOJAS).map(t => ({ properties: { title: t, gridProperties: { frozenRowCount: 1 } } })) } });
    G.hoja = nueva.spreadsheetId;
    await pide('https://www.googleapis.com/drive/v3/files/' + G.hoja, { method: 'PATCH', body: { appProperties: { previum: 'datos' }, description: 'Datos de Prévium. No cambies los nombres de las pestañas.' } });
    await pide(SH + G.hoja + '/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data: Object.keys(HOJAS).map(t => ({ range: t + '!A1', values: [HOJAS[t]] })) } });
    return G.hoja;
  }
  async function completaPestanas(info) {
    const hay = new Set((info.sheets || []).map(s => s.properties.title));
    const faltan = Object.keys(HOJAS).filter(t => !hay.has(t));
    if (!faltan.length) return;
    await pide(SH + G.hoja + ':batchUpdate', { method: 'POST', body: { requests: faltan.map(t => ({ addSheet: { properties: { title: t, gridProperties: { frozenRowCount: 1 } } } })) } });
    await pide(SH + G.hoja + '/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data: faltan.map(t => ({ range: t + '!A1', values: [HOJAS[t]] })) } });
  }

  function aObjetos(hoja, filas) {
    filas = filas || [];
    const cab = (filas[0] || HOJAS[hoja]).map(String);
    return filas.slice(1).filter(f => f && f[0] !== undefined && f[0] !== '').map(f => {
      const o = {}; HOJAS[hoja].forEach(c => { const i = cab.indexOf(c); o[c] = i >= 0 && f[i] != null ? String(f[i]) : ''; }); return o;
    });
  }
  const aCelda = v => v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));

  async function todo() {
    const nombres = Object.keys(HOJAS);
    const j = await pide(SH + G.hoja + '/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&' + nombres.map(n => 'ranges=' + enc(n)).join('&'));
    const r = {};
    nombres.forEach((n, i) => { r[n] = aObjetos(n, (j.valueRanges[i] || {}).values); });
    return r;
  }
  async function leePestana(hoja) {
    const j = await pide(SH + G.hoja + '/values/' + enc(hoja) + '?valueRenderOption=UNFORMATTED_VALUE');
    return j.values || [HOJAS[hoja]];
  }
  async function escribePestana(hoja, filas, antes) {
    await pide(SH + G.hoja + '/values/' + enc(hoja + '!A1') + '?valueInputOption=RAW', { method: 'PUT', body: { values: filas } });
    if (antes > filas.length) await pide(SH + G.hoja + '/values/' + enc(hoja + '!A' + (filas.length + 1) + ':Z' + (antes + 5)) + ':clear', { method: 'POST', body: {} });
  }
  // Alta o cambio por la primera columna. Se lee la pestaña antes de escribir para no pisar lo que haya guardado otro móvil.
  async function guardar(hoja, objs) {
    const cab = HOJAS[hoja];
    const filas = await leePestana(hoja);
    const cabHoja = (filas[0] || cab).map(String);
    const datos = filas.slice(1).map(f => cab.map(c => { const i = cabHoja.indexOf(c); return i >= 0 && f[i] != null ? String(f[i]) : ''; }));
    const pos = new Map(datos.map((f, i) => [f[0], i]));
    objs.forEach(o => {
      const fila = cab.map(c => aCelda(o[c]));
      if (!fila[0]) return;
      if (pos.has(fila[0])) datos[pos.get(fila[0])] = fila; else { pos.set(fila[0], datos.length); datos.push(fila); }
    });
    await escribePestana(hoja, [cab].concat(datos), filas.length);
  }
  async function borrar(hoja, ids) {
    const cab = HOJAS[hoja];
    const quitar = new Set(ids.map(String));
    const filas = await leePestana(hoja);
    const cabHoja = (filas[0] || cab).map(String);
    const datos = filas.slice(1).map(f => cab.map(c => { const i = cabHoja.indexOf(c); return i >= 0 && f[i] != null ? String(f[i]) : ''; })).filter(f => f[0] && !quitar.has(f[0]));
    await escribePestana(hoja, [cab].concat(datos), filas.length);
  }

  // ---------- Calendario «Prévium» ----------
  const CAL = 'https://www.googleapis.com/calendar/v3/calendars/';
  async function calendario(idGuardado) {
    if (idGuardado) { const c = await pide(CAL + enc(idGuardado), { permite404: true }).catch(() => null); if (c && c.id) return c.id; }
    const c = await pide(CAL, { method: 'POST', body: { summary: 'Prévium', description: 'Recibos previstos y avisos de Prévium', timeZone: ZONA } });
    return c.id;
  }
  function diaSiguiente(f) { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }
  function proximoLunes(hora) {
    const d = new Date(); const delta = (1 - d.getDay() + 7) % 7; d.setDate(d.getDate() + delta);
    if (delta === 0 && d.getHours() >= hora) d.setDate(d.getDate() + 7);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  // eventos: [{clave, titulo, fecha, descripcion, avisoDias}]; importar: {hora} o null. Solo se toca lo que creó Prévium.
  async function sincronizaCalendario(calId, eventos, importar) {
    const hoy = new Date(); hoy.setDate(hoy.getDate() - 1);
    const lista = [];
    let pt = '';
    do {
      const j = await pide(CAL + enc(calId) + '/events?maxResults=2500&privateExtendedProperty=' + enc('previum=1') + '&timeMin=' + enc(hoy.toISOString()) + (pt ? '&pageToken=' + pt : ''));
      lista.push(...(j.items || [])); pt = j.nextPageToken || '';
    } while (pt);
    const firmaDe = e => [e.titulo, e.fecha, e.descripcion, e.avisoDias].join('|');
    const quiero = new Map(eventos.map(e => [e.clave, e]));
    let creados = 0, borrados = 0;
    for (const ev of lista) {
      const p = (ev.extendedProperties && ev.extendedProperties.private) || {};
      const e = quiero.get(p.clave);
      if (e && p.firma === firmaDe(e)) { quiero.delete(p.clave); continue; }
      await pide(CAL + enc(calId) + '/events/' + ev.id, { method: 'DELETE', permite404: true }); borrados++;
    }
    for (const e of quiero.values()) {
      const dias = Math.max(1, Math.min(28, parseInt(e.avisoDias, 10) || 3));
      await pide(CAL + enc(calId) + '/events', { method: 'POST', body: {
        summary: e.titulo, description: e.descripcion, start: { date: e.fecha }, end: { date: diaSiguiente(e.fecha) }, transparency: 'transparent',
        reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: dias * 1440 - 9 * 60 }] },
        extendedProperties: { private: { previum: '1', clave: e.clave, firma: firmaDe(e) } } } });
      creados++;
    }
    const s = await pide(CAL + enc(calId) + '/events?maxResults=10&privateExtendedProperty=' + enc('previumSerie=1'));
    const serie = (s.items || [])[0];
    if (importar && !serie) {
      const f = proximoLunes(importar.hora || 18), hh = String(importar.hora || 18).padStart(2, '0');
      await pide(CAL + enc(calId) + '/events', { method: 'POST', body: {
        summary: 'Importar extractos en Prévium', description: 'Descarga los movimientos de tus bancos y súbelos a Prévium.',
        start: { dateTime: f + 'T' + hh + ':00:00', timeZone: ZONA }, end: { dateTime: f + 'T' + hh + ':10:00', timeZone: ZONA },
        recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO'], reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
        extendedProperties: { private: { previumSerie: '1' } } } });
    } else if (!importar && serie) await pide(CAL + enc(calId) + '/events/' + serie.id, { method: 'DELETE', permite404: true });
    return { creados, borrados };
  }

  root.PreviumGoogle = { G, HOJAS, configurado: () => !!CFG.googleClientId, tieneToken, entra, sal, quienSoy, preparaHoja, todo, guardar, borrar, calendario, sincronizaCalendario };
})(self);
