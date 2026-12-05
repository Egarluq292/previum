/* Prévium · app (sin dependencias; el lector de Excel se carga solo al importar). */
(function () {
  'use strict';
  const APP_VERSION = '1.8.0';
  const P = window.PreviumImport;
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  // Lista guardada en la hoja como JSON (o, por si acaso, separada por «|»).
  const leeLista = v => { if (Array.isArray(v)) return v; if (!v) return []; try { const j = JSON.parse(v); return Array.isArray(j) ? j : []; } catch (e) { return String(v).split('|').filter(Boolean); } };
  const TIPOS_MANT = ['ITV', 'Revisión', 'Ruedas', 'Aceite y filtros', 'Frenos', 'Batería', 'Reparación', 'Otro'];
  const TRABAJOS = ['Aceite', 'Filtro de aceite', 'Filtro de aire', 'Filtro de habitáculo', 'Filtro de combustible', 'Pastillas de freno', 'Discos de freno', 'Líquido de frenos', 'Correa de distribución', 'Bujías', 'Anticongelante', 'Neumáticos', 'Alineación', 'Batería', 'Escobillas', 'Aire acondicionado'];
  const fmtKm = k => Math.round(k).toLocaleString('es-ES') + ' km';
  // Kilómetros de un coche: los que anotas a mano y los de cada anotación del historial. Con ellos se calcula cuántos hace al año.
  function kmCoche(v) {
    const pts = D.mant.filter(m => m.vehiculo === v && m.km).map(m => ({ f: m.fecha, km: +m.km }));
    const man = (D.config.kmCoches || {})[v]; if (man && man.km) pts.push({ f: man.fecha, km: +man.km });
    pts.sort((a, b) => a.f < b.f ? -1 : a.f > b.f ? 1 : a.km - b.km);
    if (!pts.length) return null;
    const ult = pts.reduce((u, p) => p.km >= u.km ? p : u, pts[0]);
    const prim = pts.find(p => difDias(p.f, ult.f) >= 60 && p.km < ult.km);
    const anual = prim ? (ult.km - prim.km) / difDias(prim.f, ult.f) * 365 : null;
    const dias = Math.max(0, difDias(ult.f, hoy()));
    return { km: ult.km, fecha: ult.f, anual, estimado: anual ? ult.km + anual * dias / 365 : ult.km };
  }
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Formatos ----------
  function euros(n, signo) {
    n = Number(n) || 0;
    const a = Math.abs(n).toFixed(2).split('.');
    const ent = a[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const s = signo ? (n < -0.004 ? '−' : n > 0.004 ? '+' : '') : (n < -0.004 ? '−' : '');
    return s + ent + ',' + a[1] + ' €';
  }
  function eurosCorto(n) { const v = Math.round(Math.abs(n)); return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €'; }
  const pad = n => String(n).padStart(2, '0');
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hoy() { return iso(new Date()); }
  function fechaD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function sumaDias(s, n) { const d = fechaD(s); d.setDate(d.getDate() + n); return iso(d); }
  function difDias(a, b) { return Math.round((fechaD(b) - fechaD(a)) / 86400000); }
  function ultimoDia(y, m) { return new Date(y, m, 0).getDate(); }
  function ymDe(s) { return s.slice(0, 7); }
  function ymSuma(ym, n) { let [y, m] = ym.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + pad(m); }
  function nombreMes(ym, corto) { const m = parseInt(ym.slice(5, 7)) - 1; return corto ? MES3[m] : MESES[m]; }
  function fechaLarga(s) { const d = fechaD(s); return d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear(); }
  function fechaCorta(s) { const d = fechaD(s); return d.getDate() + ' ' + MES3[d.getMonth()]; }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 0 : n; };
  const json = (v, def) => { if (v == null || v === '') return def; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (e) { return def; } };
  const iniciales = s => (String(s).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '·').toUpperCase();

  // ---------- Almacén local (IndexedDB) ----------
  const BD = (() => {
    let p;
    const abre = () => p || (p = new Promise((ok, mal) => {
      const r = indexedDB.open('previum', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
    }));
    const tx = (modo, fn) => abre().then(db => new Promise((ok, mal) => {
      const t = db.transaction('kv', modo); const s = t.objectStore('kv'); const r = fn(s);
      t.oncomplete = () => ok(r && r.result); t.onerror = () => mal(t.error);
    }));
    return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
  })();
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

  // ---------- Seguridad: PIN, huella y clave cifrada ----------
  const enc = new TextEncoder();
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const deb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function hashPin(pin, salt) {
    const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, k, 256);
    return b64(bits);
  }
  const huellaDisponible = async () => !!(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  async function registraHuella() {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Prévium' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'previum', displayName: 'Prévium' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
    return b64(cred.rawId);
  }
  async function compruebaHuella(id) {
    await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: deb64(id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    return true;
  }

  // ---------- Estado ----------
  const S = { vista: 'inicio', cfg: null, clave: null, bloqueado: true, coche: null, mesEst: null, rango: 30, busca: { q: '', tipo: '', cat: '', periodo: 'todo' }, pin: '', intentos: 0 };
  let D = { movs: [], recs: [], mant: [], reglas: [], cuentas: [], config: {} };
  let cola = [];

  // ---------- Servidor ----------
  const PG = window.PreviumGoogle;
  const PB = window.PreviumBanco;
  PB.init(BD);
  const vehiculos = () => (D.config.vehiculos || []).filter(Boolean);
  // Abre sesión con Google (solo tras un toque) y prepara la hoja de esta persona.
  async function conecta(opc) {
    await PG.entra(Object.assign({ email: S.cfg && S.cfg.email }, opc || {}));
    if (!PG.G.email) await PG.quienSoy();
    await PG.preparaHoja(S.cfg && S.cfg.hoja);
    S.sinSesion = false;
  }

  // Datos de la hoja (todo texto) a objetos de la app.
  function desdeHoja(t) {
    const cfg = {};
    (t.Config || []).forEach(f => { cfg[f.clave] = json(f.valor, f.valor); });
    return {
      movs: (t.Movimientos || []).map(m => Object.assign({}, m, { importe: num(m.importe) })),
      recs: (t.Recurrentes || []).map(r => Object.assign({}, r, { meses: json(r.meses, []), dia: parseInt(r.dia) || 1, importe: num(r.importe), importesMes: json(r.importesMes, {}),
        estimado: r.estimado === 'true', avisoDias: parseInt(r.avisoDias) || 0, activo: r.activo !== 'false', ajustes: json(r.ajustes, {}) })),
      mant: (t.Mantenimiento || []).map(m => Object.assign({}, m, { km: m.km ? parseInt(m.km) : '', importe: m.importe === '' ? '' : num(m.importe), proximaKm: m.proximaKm ? parseInt(m.proximaKm) : '', hecho: leeLista(m.hecho), pagoOtro: m.pagoOtro === true || m.pagoOtro === 'true' })),
      reglas: t.Reglas || [],
      cuentas: (t.Cuentas || []).map(c => Object.assign({}, c, { saldoBase: c.saldoBase === '' ? null : num(c.saldoBase), orden: parseInt(c.orden) || 0 })),
      config: cfg
    };
  }
  const HOJA_DE = { movs: 'Movimientos', recs: 'Recurrentes', mant: 'Mantenimiento', reglas: 'Reglas', cuentas: 'Cuentas' };
  function encola(hoja, filas) { if (filas.length) { cola.push({ accion: 'guardar', hoja, filas }); S.cambios = (S.cambios || 0) + 1; } }
  function encolaBorrar(hoja, ids) { if (ids.length) { cola.push({ accion: 'borrar', hoja, ids }); S.cambios = (S.cambios || 0) + 1; } }
  function guardaConfig(clave, valor) { D.config[clave] = valor; encola('Config', [{ clave, valor: JSON.stringify(valor) }]); }
  async function persiste() { await BD.set('datos', D); await BD.set('cola', cola); }

  const CLAVE_HOJA = { Movimientos: 'id', Recurrentes: 'id', Mantenimiento: 'id', Reglas: 'patron', Cuentas: 'id', Config: 'clave' };
  // Junta los cambios de una misma hoja para enviarlos en una sola llamada (sin alterar el orden respecto a los borrados).
  function compacta() {
    const res = [];
    cola.forEach(op => {
      if (op.accion === 'guardar') {
        let j = res.length - 1;
        while (j >= 0 && !(res[j].hoja === op.hoja)) j--;
        if (j >= 0 && res[j].accion === 'guardar') {
          const k = CLAVE_HOJA[op.hoja], mapa = new Map(res[j].filas.map(f => [String(f[k]), f]));
          op.filas.forEach(f => mapa.set(String(f[k]), f));
          res[j] = { accion: 'guardar', hoja: op.hoja, filas: [...mapa.values()] };
          return;
        }
      }
      res.push(op);
    });
    cola = res;
  }
  let vaciando = null;
  async function vaciaCola() {
    if (vaciando) return vaciando;
    vaciando = (async () => {
      if (!PG.G.hoja) await PG.preparaHoja(S.cfg.hoja);
      compacta();
      await persiste();
      while (cola.length) {
        const op = cola[0];
        if (op.accion === 'guardar') {
          await PG.guardar(op.hoja, op.filas);
        } else await PG.borrar(op.hoja, op.ids);
        cola.shift(); await BD.set('cola', cola);
      }
    })();
    try { await vaciando; S.sinConexion = false; } catch (e) { if (e.sinSesion) S.sinSesion = true; else S.sinConexion = true; throw e; } finally { vaciando = null; pinta(); }
  }
  async function guarda() {
    if (S.demo) return;
    if (!PG.tieneToken()) { S.sinSesion = true; await persiste(); pinta(); return; }
    try { await vaciaCola(); } catch (e) { console.warn('Prévium: envío pendiente', e); aviso(e.sinSesion ? 'Guardado en el móvil: conecta con Google para subirlo' : 'Sin conexión: los cambios se enviarán más tarde'); }
    programaCalendario();
  }
  async function descarga() {
    if (S.demo) return pinta();
    try {
      if (!PG.tieneToken()) { S.sinSesion = true; return pinta(); }
      if (!PG.G.hoja) await PG.preparaHoja(S.cfg.hoja);
      if (cola.length) await vaciaCola();
      const nuevo = desdeHoja(await PG.todo());
      // Lo que hayas cambiado mientras se descargaba (y aún no ha subido) se aplica encima: no se pierde.
      aplicaCola(nuevo);
      D = nuevo; await persiste(); S.sinConexion = false; S.sinSesion = false;
      if (cola.length) guarda();
      reparaEnlaces();
      aplicaReglas();
    } catch (e) { if (e.sinSesion) S.sinSesion = true; else S.sinConexion = true; }
    pinta();
  }

  // Aplica a unos datos recién descargados los cambios que siguen en la cola.
  function aplicaCola(d) {
    const CLAVE = { Movimientos: 'movs', Recurrentes: 'recs', Mantenimiento: 'mant', Reglas: 'reglas', Cuentas: 'cuentas' };
    cola.forEach(op => {
      if (op.hoja === 'Config') {
        if (op.accion === 'guardar') Object.assign(d.config, desdeHoja({ Config: op.filas }).config);
        else op.ids.forEach(k => delete d.config[k]);
        return;
      }
      const k = CLAVE[op.hoja], id = CLAVE_HOJA[op.hoja]; if (!k) return;
      if (op.accion === 'borrar') { const q = new Set(op.ids.map(String)); d[k] = d[k].filter(x => !q.has(String(x[id]))); return; }
      const filas = op.hoja === 'Reglas' ? op.filas : desdeHoja({ [op.hoja]: op.filas })[k];
      const pos = new Map(d[k].map((x, i) => [String(x[id]), i]));
      filas.forEach(f => { const c = String(f[id]); if (pos.has(c)) d[k][pos.get(c)] = f; else { pos.set(c, d[k].length); d[k].push(f); } });
    });
  }

  // ---------- Modelo ----------
  const cuenta = id => D.cuentas.find(c => c.id === id);
  const corrientes = () => D.cuentas.filter(c => c.clase !== 'ahorro');
  function saldoCuenta(c) {
    if (c.saldoBase == null) return null;
    return D.movs.reduce((s, m) => (m.cuenta === c.id && (m.estado === 'provisional' || m.fecha > c.fechaBase)) ? s + m.importe : s, c.saldoBase);
  }
  function saldoHoy() {
    let total = 0, falta = [];
    corrientes().forEach(c => { const s = saldoCuenta(c); if (s == null) falta.push(c); else total += s; });
    return { total, falta };
  }
  const ultimaImportada = () => D.movs.reduce((u, m) => m.estado !== 'provisional' && m.fecha > u ? m.fecha : u, '');

  function ocurrencias(desde, hasta) {
    const res = [];
    const pagos = {};
    D.movs.forEach(m => { if (m.recurrente) (pagos[m.recurrente] = pagos[m.recurrente] || []).push(m); });
    D.recs.filter(r => r.activo).forEach(r => {
      for (let ym = ymDe(desde); ym <= ymDe(hasta); ym = ymSuma(ym, 1)) {
        const y = +ym.slice(0, 4), m = +ym.slice(5, 7);
        if (r.frecuencia !== 'mensual' && !(r.meses || []).includes(m)) continue;
        const fecha = ym + '-' + pad(Math.min(r.dia || 1, ultimoDia(y, m)));
        if (fecha > hasta) continue;
        const confirmado = r.ajustes && r.ajustes[ym] != null;
        const importe = confirmado ? num(r.ajustes[ym]) : (r.importesMes && r.importesMes[m] != null ? num(r.importesMes[m]) : r.importe);
        const pago = (pagos[r.id] || []).find(x => ymDe(x.fecha) === ym || Math.abs(difDias(x.fecha, fecha)) <= 7);
        const estado = pago ? 'pagado' : (fecha < hoy() ? 'retrasado' : 'pendiente');
        res.push({ r, fecha, ym, importe, estimado: r.estimado && !confirmado && !pago, pago, estado, clave: r.id + '-' + ym });
      }
    });
    return res.sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0);
  }
  function pendientesDesde(desde, hasta) { return ocurrencias(ymDe(desde) + '-01', hasta).filter(o => !o.pago && (o.fecha >= desde || o.estado === 'retrasado')); }

  function previstoFinMes() {
    const h = hoy(), y = +h.slice(0, 4), mm = +h.slice(5, 7);
    const fin = h.slice(0, 8) + pad(ultimoDia(y, mm));
    const sal = saldoHoy();
    const pend = ocurrencias(h.slice(0, 8) + '01', fin).filter(o => !o.pago);
    const ingresos = pend.filter(o => o.r.tipo === 'ingreso').reduce((s, o) => s + o.importe, 0);
    const recibos = pend.filter(o => o.r.tipo === 'gasto').reduce((s, o) => s + o.importe, 0);
    const desde = ultimaImportada() || h;
    const hace90 = sumaDias(desde, -90);
    const variable = -D.movs.filter(m => m.tipo === 'gasto' && !m.recurrente && m.fecha > hace90 && m.fecha <= desde).reduce((s, m) => s + m.importe, 0);
    const diario = Math.max(0, variable / 90);
    const dias = Math.max(0, difDias(desde > h ? h : desde, fin));
    const estimadoVar = diario * dias;
    return { saldo: sal.total, falta: sal.falta, ingresos, recibos, diario, dias, estimadoVar, desde, total: sal.total + ingresos - recibos - estimadoVar, pend };
  }

  function hucha() {
    const irr = D.recs.filter(r => r.activo && r.tipo === 'gasto' && r.frecuencia !== 'mensual' && (r.meses || []).length && r.meses.length < 12);
    const anual = irr.reduce((s, r) => s + r.meses.reduce((t, m) => t + (r.importesMes && r.importesMes[m] != null ? num(r.importesMes[m]) : r.importe), 0), 0);
    const ym = ymDe(hoy());
    const ids = new Set(corrientes().map(c => c.id));
    const neto = D.movs.filter(m => m.tipo === 'traspaso' && ids.has(m.cuenta) && ymDe(m.fecha) === ym).reduce((s, m) => s + m.importe, 0);
    const ahorro = D.cuentas.filter(c => c.clase === 'ahorro').map(saldoCuenta).filter(v => v != null);
    return { irr, anual, mensual: anual / 12, neto, ahorro: ahorro.length ? ahorro.reduce((a, b) => a + b, 0) : null };
  }

  const gastoDe = movs => -movs.filter(m => m.tipo === 'gasto').reduce((s, m) => s + m.importe, 0);
  function porMes() {
    const r = {};
    D.movs.forEach(m => { const k = ymDe(m.fecha); (r[k] = r[k] || []).push(m); });
    return r;
  }

  function categoriza(m, titularExtra) {
    const tit = (D.config.titulares || []).concat(titularExtra ? [titularExtra] : []);
    return P.categoriza(m, D.reglas, tit);
  }
  // Un recibo con cuenta asignada solo se une a movimientos de esa cuenta (evita mezclar la nómina de un banco con la de otro).
  // Si hay varios que encajan, gana el de la misma cuenta; si ninguno es de esa cuenta, vale cualquiera (cuentas aún sin unir, etc.).
  const encaja = (m, r) => r.activo && P.coincideRecurrente(m, r);
  const fijoDe = m => { const c = D.recs.filter(r => encaja(m, r)); return c.find(r => r.cuenta && r.cuenta === m.cuenta) || c[0]; };
  function enlazaRecurrentes(movs) {
    const cambiados = [];
    movs.slice().sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0).forEach(m => {
      if (m.recurrente || m.tipo === 'traspaso') return;
      const r = fijoDe(m);
      if (r) { m.recurrente = r.id; cambiados.push(m); aprende(m, r); }
    });
    return cambiados;
  }
  // Lo que siga sin categoría y encaje con una regla tuya («Aplicar a todos los parecidos») se categoriza solo.
  function aplicaReglas() {
    if (!D.reglas.length) return;
    const c = [];
    D.movs.forEach(m => {
      if (m.subcategoria !== 'Varios' || m.tipo === 'traspaso') return;
      const clave = P.claveConcepto(m.nombre || m.concepto), texto = P.normaliza([m.nombre, m.concepto, m.detalle].join(' '));
      const r = D.reglas.find(r => r.patron && (r.patron === clave || texto.includes(P.normaliza(r.patron))));
      if (r && r.subcategoria !== 'Varios' && (r.tipo === m.tipo || r.tipo === 'traspaso')) { Object.assign(m, { tipo: r.tipo, categoria: r.categoria, subcategoria: r.subcategoria }); c.push(m); }
    });
    if (c.length) { encola('Movimientos', c); persiste(); guarda(); }
  }
  // Movimientos unidos a un fijo de otra cuenta (p. ej., la nómina de ING unida a la de BBVA): se vuelven a unir bien.
  function reparaEnlaces() {
    const c = [];
    D.movs.forEach(m => {
      const r = m.recurrente && D.recs.find(x => x.id === m.recurrente);
      if (r && r.cuenta && m.cuenta && r.cuenta !== m.cuenta) { const otro = fijoDe(m); if (otro && otro.cuenta === m.cuenta) { m.recurrente = otro.id; c.push(m); } }
    });
    // Los que la versión 1.5.0 dejó sueltos se vuelven a unir.
    c.push(...enlazaRecurrentes(D.movs.filter(m => !m.recurrente && m.tipo !== 'traspaso')));
    if (c.length) { encola('Movimientos', c); persiste(); guarda(); }
  }
  // Cuando llega un recibo de verdad, la previsión se queda con su importe real (solo con movimientos recientes).
  function aprende(m, r) {
    if (difDias(m.fecha, hoy()) > 45) return;
    const real = Math.round(Math.abs(m.importe) * 100) / 100, mes = +m.fecha.slice(5, 7), ym = ymDe(m.fecha);
    if (r.ajustes && r.ajustes[ym] != null) return; // ese mes ya lo confirmaste tú
    if (r.frecuencia !== 'mensual' && !(r.meses || []).includes(mes)) return;
    r.importesMes = r.importesMes || {};
    const propio = r.importesMes[mes] != null && r.importesMes[mes] !== '';
    const antes = propio ? num(r.importesMes[mes]) : r.importe;
    if (Math.abs(antes - real) < 0.01) { if (r.estimado && r.frecuencia !== 'mensual') { r.estimado = false; encola('Recurrentes', [filaRec(r)]); } return; }
    const salto = antes ? Math.abs(real - antes) / antes : 1;
    // Un mes que se sale mucho (paga extra, recibo de invierno) se guarda para ese mes; si no, cambia el importe habitual.
    if (propio || (r.frecuencia === 'mensual' && salto > 0.4) || (r.frecuencia !== 'mensual' && (r.meses || []).length > 1 && salto > 0.4)) r.importesMes[mes] = real;
    else r.importe = real;
    encola('Recurrentes', [filaRec(r)]);
    if (!r.estimado && salto > 0.05 && Math.abs(real - antes) >= 2 && D.movs.some(x => x !== m && x.recurrente === r.id)) {
      const avs = (D.config.avisosRec || []).filter(a => a.id !== r.id);
      avs.push({ id: r.id, nombre: r.nombre, tipo: r.tipo, antes, ahora: real, fecha: m.fecha });
      guardaConfig('avisosRec', avs.slice(-6));
    }
  }
  // Recibos que ya deberían haber llegado y no han llegado (solo si ya hay movimientos posteriores en esa cuenta).
  function retrasados() {
    const h = hoy();
    return ocurrencias(ymSuma(ymDe(h), -1) + '-01', h).filter(o => {
      if (o.pago || o.estado !== 'retrasado' || o.r.estimado && o.r.tipo === 'gasto' && o.importe < 1) return false;
      const ult = D.movs.reduce((u, m) => m.estado !== 'provisional' && (!o.r.cuenta || m.cuenta === o.r.cuenta) && m.fecha > u ? m.fecha : u, '');
      return ult && difDias(o.fecha, ult) >= 3 && !(D.config.retrasoVisto || []).includes(o.clave);
    });
  }
  // Dos fijos que parecen el mismo (mismo tipo, cuenta, día e importe parecidos).
  function duplicados() {
    const vistos = D.config.noDuplicados || [], res = [];
    const act = D.recs.filter(r => r.activo);
    act.forEach((a, i) => act.slice(i + 1).forEach(b => {
      if (a.tipo !== b.tipo || a.frecuencia !== b.frecuencia || (a.cuenta && b.cuenta && a.cuenta !== b.cuenta)) return;
      if (a.frecuencia !== 'mensual' && JSON.stringify((a.meses || []).slice().sort()) !== JSON.stringify((b.meses || []).slice().sort())) return;
      if (Math.abs((a.dia || 1) - (b.dia || 1)) > 3) return;
      const ia = Math.abs(a.importe), ib = Math.abs(b.importe);
      if (!ia || !ib || Math.abs(ia - ib) / Math.max(ia, ib) > 0.1) return;
      const k = [a.id, b.id].sort().join('|');
      if (!vistos.includes(k)) res.push({ a, b, k });
    }));
    return res;
  }
  function htmlAvisosRecibos() {
    const dup = duplicados().slice(0, 1).map(d => `<div class="banda" style="flex-wrap:wrap"><span>«${esc(d.a.nombre)}» y «${esc(d.b.nombre)}» parecen el mismo y saldrían dos veces en la previsión.</span><span class="fila-btns"><button class="mini on" data-acc="uneRecs" data-a="${esc(d.a.id)}" data-b="${esc(d.b.id)}">Dejar uno</button><button class="mini" data-acc="noDuplicado" data-k="${esc(d.k)}">Son distintos</button></span></div>`);
    const sub = (D.config.avisosRec || []).map(a => `<div class="banda"><span>${esc(a.nombre)}: ${a.ahora > a.antes ? (a.tipo === 'ingreso' ? 'has cobrado' : 'ha subido a') : (a.tipo === 'ingreso' ? 'has cobrado' : 'ha bajado a')} ${euros(a.ahora)} (antes ${euros(a.antes)}). He actualizado la previsión.</span><button class="mini" data-acc="vistoAvisoRec" data-id="${esc(a.id)}">Vale</button></div>`);
    const ret = retrasados().slice(0, 2).map(o => `<div class="banda"><span>${o.r.tipo === 'ingreso' ? 'No encuentro el cobro de ' : 'No encuentro el cargo de '}«${esc(o.r.nombre)}» de ${esc(nombreMes(o.ym))} (lo esperaba hacia el ${fechaCorta(o.fecha)}). Si ya ha llegado, toca Ver.</span><span class="fila-btns"><button class="mini" data-acc="verRec" data-id="${esc(o.r.id)}" data-ym="${o.ym}">Ver</button><button class="mini" data-acc="vistoRetraso" data-k="${esc(o.clave)}">Vale</button></span></div>`);
    return dup.concat(sub, ret).join('');
  }
  function sugerencias() {
    const descartados = new Set(D.config.descartados || []);
    return P.detectaRecurrentes(D.movs.filter(m => m.estado !== 'provisional'))
      .map(p => { if (p.nombre === 'Nómina') { const c = cuenta(p.cuenta); p.nombre = 'Nómina' + (c ? ' (' + c.nombre + ')' : ''); } return p; })
      .filter(p => !descartados.has(p.patron) && !D.recs.some(r => r.patron === p.patron || P.coincideRecurrente({ nombre: p.nombre, concepto: p.nombre, importe: p.tipo === 'ingreso' ? 1 : -1 }, r)));
  }

  // ---------- Calendario (con retardo para agrupar cambios) ----------
  let tCal = null;
  function programaCalendario() { if (S.demo) return; clearTimeout(tCal); tCal = setTimeout(sincronizaCalendario, 4000); }
  // Una sincronización cada vez: si llega otra mientras tanto, espera a que acabe la anterior (evita avisos duplicados).
  let calEnCurso = Promise.resolve();
  function sincronizaCalendario(forzar) { const p = calEnCurso.then(() => sincronizaCalendarioYa(forzar)); calEnCurso = p.catch(() => {}); return p; }
  async function sincronizaCalendarioYa(forzar) {
    const h = hoy();
    const eventos = ocurrencias(h, sumaDias(h, 120)).filter(o => o.r.tipo === 'gasto' && !o.pago).map(o => ({
      clave: o.clave, fecha: o.fecha,
      titulo: o.r.nombre + ' · ' + (o.estimado ? '≈ ' : '') + euros(o.importe),
      descripcion: o.r.categoria + ' › ' + o.r.subcategoria + (o.estimado ? '\nImporte aproximado.' : ''),
      avisoDias: o.r.avisoDias || D.config.avisoDias || 3 }));
    const datos = { eventos, importar: D.config.avisoImportar === false ? null : { dia: 'MONDAY', hora: 18 } };
    const firma = JSON.stringify(datos);
    if (!forzar && firma === (await BD.get('firmaCal'))) return;
    if (!PG.tieneToken()) return;
    try {
      const id = await PG.calendario(D.config.calendarioId);
      if (id !== D.config.calendarioId) { guardaConfig('calendarioId', id); vaciaCola().catch(() => {}); }
      const r = await PG.sincronizaCalendario(id, datos.eventos, datos.importar);
      await BD.set('firmaCal', firma); if (forzar) aviso('Calendario al día: ' + r.creados + ' avisos nuevos');
    }
    catch (e) { if (forzar) aviso('No se pudo actualizar el calendario: ' + e.message); }
  }

  // ---------- Interfaz: utilidades ----------
  let tToast;
  function aviso(t) { const el = $('#toast'); S.deshacer = null; el.classList.remove('con-boton'); el.textContent = t; el.classList.remove('oculto'); clearTimeout(tToast); tToast = setTimeout(() => el.classList.add('oculto'), 3200); }
  // Aviso con «Deshacer» durante 8 segundos.
  function avisoDeshacer(t, fn) {
    const el = $('#toast');
    // Los nombres larguísimos del banco se acortan para que el aviso quepa en dos líneas.
    t = t.replace(/«([^»]{34,})»/g, (_, n) => '«' + n.slice(0, 30).trim() + '…»');
    el.innerHTML = `<span class="t-texto">${esc(t)}</span><button data-acc="deshacer">Deshacer</button>`;
    el.classList.add('con-boton');
    el.classList.remove('oculto'); S.deshacer = fn;
    clearTimeout(tToast); tToast = setTimeout(() => { el.classList.add('oculto'); S.deshacer = null; }, 8000);
  }
  // Primer toque: pide confirmación en el propio botón. Segundo toque (en 4 s): borra.
  function confirmado(el) {
    if (el.dataset.seguro) return true;
    el.dataset.seguro = '1';
    const antes = el.textContent;
    el.textContent = 'Pulsa otra vez para borrar';
    setTimeout(() => { if (el.isConnected) { delete el.dataset.seguro; el.textContent = antes; } }, 4000);
    return false;
  }
  const ICO = {
    buscar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>',
    ajustes: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
    menos: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    mas: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    actualizar: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg>',
    importar: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>',
    hucha: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11a7 6 0 0 1 13-2h2v4l-2 1v3h-3v-2H9v2H6v-3a6 6 0 0 1-2-3z"/><path d="M10 6h4"/></svg>',
    atras: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    izq: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    der: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    ojo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    ojoNo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.5-.6 4.9-1.4"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    huella: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M7 4.5A9 9 0 0 1 21 12M3 9a9 9 0 0 1 2-3M3 13v-1M12 12v3a6 6 0 0 1-1 3.5M8 21a10 10 0 0 0 1-6v-3a3 3 0 0 1 6 0v1M18 15a14 14 0 0 1-1 5M6 18a8 8 0 0 0 1-3v-3a5 5 0 0 1 10 0"/></svg>'
  };
  const filaMov = m => `<button class="fila" data-acc="verMov" data-id="${esc(m.id)}">
      <span class="ico" aria-hidden="true">${esc(iniciales(m.nombre))}</span>
      <span class="cuerpo"><span class="tit">${esc(m.nombre)}</span><span class="sub ${m.estado === 'provisional' ? 'aviso' : ''}" style="display:block">${m.estado === 'provisional' ? 'Provisional · ' : ''}${m.tipo === 'traspaso' ? 'Traspaso' : m.subcategoria === 'Varios' && m.tipo === 'gasto' && !m.nota ? '<span class="aviso">Sin categoría</span>' : esc(m.categoria + ' › ' + m.subcategoria)} · ${fechaCorta(m.fecha)}${m.nota ? ' · ' + esc(m.nota) : ''}</span></span>
      <span class="imp ${m.importe > 0 ? 'pos' : ''}">${euros(m.importe, m.importe > 0)}</span></button>`;
  const filaOcu = o => `<button class="fila" data-acc="verRec" data-id="${esc(o.r.id)}" data-ym="${o.ym}">
      <span class="fecha-b"><b>${+o.fecha.slice(8)}</b><small>${MES3[+o.fecha.slice(5, 7) - 1]}</small></span>
      <span class="cuerpo"><span class="tit">${esc(o.r.nombre)}</span><span class="sub ${o.estado === 'retrasado' || o.estimado ? 'aviso' : o.pago ? 'ok' : ''}" style="display:block">${o.pago ? 'Pagado · ' + fechaCorta(o.pago.fecha) : o.estado === 'retrasado' ? 'Aún no ha pasado por el banco' : o.estimado ? 'Importe aproximado' : esc(o.r.categoria + ' › ' + o.r.subcategoria)}</span></span>
      <span class="imp ${o.r.tipo === 'ingreso' ? 'pos' : ''}">${o.estimado ? '≈ ' : ''}${o.r.tipo === 'ingreso' ? '+' : ''}${euros(o.pago ? Math.abs(o.pago.importe) : o.importe)}</span></button>`;

  // Categorías: las de serie más las que crea cada usuario (se guardan en su hoja, en Config › categoriasExtra).
  function CATS(tipo) {
    const base = P.CATEGORIAS[tipo] || P.CATEGORIAS.gasto;
    const extra = ((D.config.categoriasExtra || {})[tipo]) || {};
    const r = {};
    Object.keys(base).forEach(c => { r[c] = base[c].slice(); });
    Object.keys(extra).forEach(c => { r[c] = (r[c] || []).concat((extra[c] || []).filter(x => !(r[c] || []).includes(x))); });
    return r;
  }
  const esPropia = (tipo, cat, sub) => { const e = ((D.config.categoriasExtra || {})[tipo] || {})[cat]; return !!e && (sub == null ? !(P.CATEGORIAS[tipo] || {})[cat] : e.includes(sub)); };
  function opcionesCat(tipo, actual) {
    const lista = Object.keys(CATS(tipo));
    if (actual && !lista.includes(actual)) lista.push(actual);
    return lista.map(c => `<option ${c === actual ? 'selected' : ''}>${esc(c)}</option>`).join('') + '<option value="__nueva">+ Nueva categoría…</option>';
  }
  function opcionesSub(tipo, cat, actual) {
    const subs = (CATS(tipo)[cat] || []).slice();
    if (actual && !subs.includes(actual)) subs.push(actual);
    return subs.map(s => `<option value="${esc(s)}" ${s === actual ? 'selected' : ''}>${esc(s === 'Varios' && tipo === 'gasto' ? 'Varios (= sin categoría)' : s)}</option>`).join('') + '<option value="__nueva">+ Nueva subcategoría…</option>';
  }
  function anadeCategoria(tipo, cat, sub) {
    const extra = JSON.parse(JSON.stringify(D.config.categoriasExtra || {}));
    extra[tipo] = extra[tipo] || {};
    extra[tipo][cat] = extra[tipo][cat] || [];
    if (sub && !(CATS(tipo)[cat] || []).includes(sub)) extra[tipo][cat].push(sub);
    guardaConfig('categoriasExtra', extra);
  }
  // Sustituye el desplegable por un campo para escribir el nombre nuevo.
  function pideNombre(select, que) {
    document.querySelectorAll('.nuevoNombre').forEach(x => x.remove());
    const caja = document.createElement('div');
    caja.className = 'nuevoNombre';
    caja.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:100%;background:#1A1E20;border-radius:16px;padding:12px';
    caja.innerHTML = `<label class="campo">${que === 'cat' ? 'Nueva categoría' : 'Nueva subcategoría'}<input autocomplete="off" autocapitalize="sentences" placeholder="${que === 'cat' ? 'Ej.: Estética' : 'Ej.: Peluquería'}"></label>
      <div class="fila-btns"><button type="button" class="mini on" data-acc="confirmaNombre" data-que="${que}" style="flex:1;height:40px">Añadir</button><button type="button" class="mini" data-acc="cancelaNombre" style="height:40px">Cancelar</button></div>`;
    // A lo ancho, debajo de las dos columnas: así el nombre se lee entero.
    const fila = select.closest('.dos') || select.parentNode;
    fila.insertAdjacentElement('afterend', caja);
    select.value = select.dataset.previo && [...select.options].some(o => o.value === select.dataset.previo) ? select.dataset.previo : select.options[0].value;
    caja.querySelector('input').focus();
  }

  // ---------- Pintado ----------
  function pinta() {
    const nav = $('#nav');
    if (S.bloqueado || !S.cfg) { nav.classList.add('oculto'); return; }
    nav.classList.remove('oculto');
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === S.vista));
    const v = { inicio: vInicio, prevision: vPrevision, estadisticas: vEstadisticas, coches: vCoches, buscar: vBuscar, ajustes: vAjustes, recibos: vRecibos }[S.vista] || vInicio;
    const y = S.vista === S.vistaPintada ? window.scrollY : 0;
    $('#raiz').innerHTML = (S.demo ? `<div class="demo-bar"><span>Modo de prueba · datos inventados</span><button class="mini" data-acc="guia">Guía</button><button class="mini on" data-acc="salirDemo">Salir</button></div>` : '') + v();
    S.vistaPintada = S.vista;
    window.scrollTo(0, y);
    if (S.vista === 'ajustes') pintaSeccionBanco();
    if (S.vista === 'buscar') { const i = $('#q'); if (i && S.enfocaBusca) { i.focus(); S.enfocaBusca = false; } }
  }
  async function pintaSeccionBanco() {
    const c = await PB.config(), hay = await PB.hayClave();
    const filas = c.sesiones.map(se => {
      const dias = se.hasta ? Math.floor((Date.parse(se.hasta) - Date.now()) / 86400000) : null;
      return `<div class="fila" style="flex-wrap:wrap"><span class="cuerpo"><span class="tit">${esc(se.banco)}</span><span class="sub ${se.caducada || (dias != null && dias <= 10) ? 'aviso' : ''}" style="display:block">${se.caducada ? 'Permiso caducado' : dias != null ? 'Permiso válido ' + dias + ' día(s) más' : ''} · ${se.cuentas.filter(x => x.cuenta && x.cuenta !== '__no').length} cuenta(s)</span></span>
        <div class="fila-btns" style="width:100%"><button class="mini" data-acc="cuentasBanco" data-id="${esc(se.id)}">Cuentas</button><button class="mini" data-acc="renuevaBanco" data-b="${esc(se.banco)}">Renovar permiso</button><button class="mini" data-acc="quitaBanco" data-id="${esc(se.id)}">Desconectar</button></div></div>`;
    }).join('');
    const html = (c.appId && hay ? `${filas}
        <div class="fila-btns" style="margin:10px 0 8px"><button class="mini on" data-acc="vinculaBanco">Conectar un banco</button>${c.sesiones.length ? '<button class="mini" data-acc="sincBanco">Actualizar ahora</button>' : ''}<button class="mini" data-acc="configBanco">Configuración</button></div>
        ${c.ultima ? `<div class="sub" style="padding-bottom:8px">Última actualización: ${new Date(c.ultima).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>` : ''}`
      : `<div class="fila-btns" style="margin:10px 0 8px"><button class="mini on" data-acc="configBanco">Configurar</button></div>`);
    S.bancoHtml = html;
    const sec = $('#secBanco');
    if (sec) { const cab = sec.querySelector('.t-cab').outerHTML + sec.querySelector('.sub').outerHTML; sec.innerHTML = cab + html; }
  }
  function bandaConexion() {
    if (S.sinSesion) return `<div class="banda"><span>Sin conectar con Google${cola.length ? ': ' + cola.length + ' cambio(s) guardados solo en el móvil' : ''}</span><button class="mini on" data-acc="conectar">Conectar</button></div>`;
    return S.sinConexion ? `<div class="banda"><span>${cola.length ? 'Sin conexión: ' + cola.length + ' cambio(s) por enviar' : 'Sin conexión con tu hoja de Google'}</span><button class="mini" data-acc="reintentar">Reintentar</button></div>` : '';
  }

  // Modo discreto (el ojo): oculta saldos y ahorro para enseñar la app sin que se vea tu dinero.
  const oculto = () => !!(S.cfg && S.cfg.oculto);
  const priv = (v, signo) => oculto() ? '•••• €' : euros(v, signo);
  function vInicio() {
    const p = previstoFinMes();
    const h = hoy();
    const prox = pendientesDesde(h, sumaDias(h, 30)).filter(o => o.r.tipo === 'gasto');
    const ult = D.movs.slice().sort((a, b) => a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0).slice(0, 5);
    const sinCat = D.movs.filter(m => m.subcategoria === 'Varios' && m.tipo === 'gasto' && !m.nota).length;
    const sug = !S.demo && D.recs.length < 60 ? sugerencias().length : 0;
    const instalar = !S.demo && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone && !D.config._sinInstalar;
    return `<div class="hero">
      <div class="hero-top">
        <button class="buscador" data-acc="ir" data-v="buscar" data-foco="1">${ICO.buscar}<span>Buscar: ruedas, ITV, seguro…</span></button>
        <button class="redondo" data-acc="ir" data-v="ajustes" aria-label="Ajustes">${ICO.ajustes}</button>
      </div>
      <div class="saldo">
        <div class="lbl">Saldo hoy · ${fechaD(h).getDate()} de ${MESES[fechaD(h).getMonth()]} <button class="ojo" data-acc="ojo" aria-label="${oculto() ? 'Mostrar cantidades' : 'Ocultar cantidades'}">${oculto() ? ICO.ojoNo : ICO.ojo}</button></div>
        <div class="cifra">${D.cuentas.length ? priv(p.saldo) : '—'}</div>
        <button class="chip-previsto" data-acc="desglose"><span>Te quedará a fin de mes</span><span>${D.cuentas.length ? priv(p.total) : '—'}</span></button>
        ${(() => { const ah = D.cuentas.filter(c => c.clase === 'ahorro'); if (!ah.length) return ''; const v = ah.map(saldoCuenta).filter(x => x != null); return `<button class="chip-previsto chip-ahorro" data-acc="verCuentas"><span>En ahorro</span><span>${v.length ? priv(v.reduce((a, b) => a + b, 0)) : '—'}</span></button>`; })()}
        <div class="nota">${p.recibos > 0 ? 'Aún faltan ' + priv(p.recibos) + ' en recibos este mes · Toca la cifra para ver el cálculo' : D.recs.length ? 'No quedan recibos este mes' : (S.hayBanco ? 'Toca Actualizar para traer tus movimientos' : 'Importa tus extractos para empezar')}</div>
      </div>
      <div class="acciones">
        <button class="accion" data-acc="nuevo" data-tipo="gasto"><i>${ICO.menos}</i>Gasto</button>
        <button class="accion" data-acc="nuevo" data-tipo="ingreso"><i>${ICO.mas}</i>Ingreso</button>
        ${S.hayBanco ? `<button class="accion" data-acc="sincBanco"><i>${ICO.actualizar}</i>Actualizar</button>` : `<button class="accion" data-acc="importar"><i>${ICO.importar}</i>Importar</button>`}
        <button class="accion" data-acc="apartar"><i>${ICO.hucha}</i>Apartar</button>
      </div>
    </div>
    <div class="pagina">
      ${bandaConexion()}
      ${htmlAvisosBanco()}
      ${p.falta.length ? `<div class="banda"><span>Falta el saldo de ${p.falta.map(c => esc(c.nombre)).join(' y ')}: sin él, el saldo no es completo.</span><button class="mini" data-acc="ir" data-v="ajustes">Poner</button></div>` : ''}
      ${instalar ? `<div class="banda"><span>${S.instalable ? 'Instala Prévium para abrirla como una app.' : 'Para instalarla: menú del navegador › «Añadir a pantalla de inicio».'}</span>${S.instalable ? '<button class="mini on" data-acc="instalar">Instalar</button>' : '<button class="mini" data-acc="noInstalar">Ocultar</button>'}</div>` : ''}
      ${htmlAvisosRecibos()}
      ${sug ? `<div class="banda"><span>${sug === 1 ? 'Hay 1 pago o cobro que se repite' : 'Hay ' + sug + ' pagos o cobros que se repiten'}. ¿Los añado a la previsión?</span><button class="mini on" data-acc="sugerencias">Ver</button></div>` : ''}
      <section class="tarjeta lista">
        <div class="t-cab"><h2>Próximos recibos</h2><a href="#" data-acc="ir" data-v="prevision">Ver previsión</a></div>
        <div class="sub">Próximos 30 días</div>
        ${prox.length ? prox.slice(0, 4).map(filaOcu).join('') : `<div class="vacio">${D.recs.length ? 'Nada en los próximos 30 días' : 'Aún no hay recibos. Importa tus extractos y revisa las sugerencias.'}</div>`}
      </section>
      <section class="tarjeta lista">
        <div class="t-cab"><h2>Últimos movimientos</h2><a href="#" data-acc="ir" data-v="buscar">Ver todos</a></div>
        ${sinCat ? `<button class="fila" data-acc="sinCategoria"><span class="cuerpo"><span class="tit aviso">${sinCat} movimiento(s) sin categoría</span><span class="sub" style="display:block">Toca uno, elige la categoría y los parecidos se ordenan solos</span></span>${ICO.der}</button>` : ''}
        ${ult.length ? ult.map(filaMov).join('') : '<div class="vacio">Sin movimientos todavía</div>'}
      </section>
    </div>`;
  }

  // Cuánto apartar cada mes para los recibos que no son mensuales.
  function htmlApartar(enHoja) {
    const hu = hucha(), ym0 = ymDe(hoy());
    const apartado = Math.max(0, -hu.neto), rescatado = Math.max(0, hu.neto);
    const pct = hu.mensual ? Math.min(100, Math.round(apartado / hu.mensual * 100)) : 0;
    const hayAhorro = D.cuentas.some(c => c.clase === 'ahorro');
    const imp = r => r.meses.reduce((t, m) => t + (r.importesMes && r.importesMes[m] != null ? num(r.importesMes[m]) : r.importe), 0);
    return `${enHoja ? '' : `<div class="t-cab"><h2>Apartar para recibos grandes</h2><span class="sub">${esc(nombreMes(ym0))}</span></div>`}
      ${hu.irr.length ? `<div style="display:flex;align-items:baseline;gap:8px;margin-top:8px"><span style="font-size:30px;font-weight:700">${eurosCorto(hu.mensual)}</span><span class="sub" style="font-size:13px;color:#C9D6C5">al mes</span></div>
      <div class="sub" style="margin-top:4px">Seguros, IBI, gasóleo… no llegan todos los meses. Si cada mes pasas esta cantidad a tu cuenta de ahorro, cuando lleguen ya tendrás el dinero y no te descuadrarán el mes.</div>
      <div class="sub" style="margin-top:6px">${hayAhorro ? 'Es un consejo: la transferencia la haces tú desde tu banco. Prévium la ve sola y la barra se llena.' : 'Es un consejo: la transferencia la haces tú desde tu banco. Añade tu cuenta de ahorro en Ajustes › Cuentas para que Prévium vea lo que apartas.'}</div>
      ${hayAhorro ? `<div class="progreso"><i style="width:${pct}%"></i></div>
      <div class="sub" style="display:flex;justify-content:space-between;margin-top:6px"><span>Pasado al ahorro este mes: ${euros(apartado)}</span><span>${rescatado ? '<span class="aviso">Sacado del ahorro: ' + euros(rescatado) + '</span>' : apartado >= hu.mensual ? '<span class="ok">Hecho</span>' : 'Faltan ' + euros(hu.mensual - apartado)}</span></div>` : ''}
      <div class="sub" style="margin-top:10px">Son ${hu.irr.length === 1 ? '1 recibo' : esc(hu.irr.length) + ' recibos'} que no llegan todos los meses: ${euros(hu.anual)} al año en total${hu.ahorro != null ? '. Tienes ' + euros(hu.ahorro) + ' en ahorro' : ''}.</div>
      <details class="cuales" ${enHoja ? 'open' : ''}><summary>Ver cuáles</summary>${hu.irr.slice().sort((a, b) => imp(b) - imp(a)).map(r => `<button class="fila" data-acc="verRec" data-id="${esc(r.id)}"><span class="cuerpo"><span class="tit">${esc(r.nombre)}</span><span class="sub" style="display:block">${r.meses.slice().sort((a, b) => a - b).map(m => MES3[m - 1]).join(', ')}</span></span><span class="imp">${euros(imp(r))}/año</span></button>`).join('')}</details>`
      : '<div class="vacio">Cuando aceptes recibos anuales o de algunos meses (seguros, IBI, gasóleo…), aquí verás cuánto apartar cada mes.</div>'}`;
  }
  // Todas tus cuentas de un vistazo (las de ahorro aparte).
  function hCuentasResumen() {
    if (oculto()) return aviso('Cantidades ocultas: toca el ojo para verlas');
    const fila = c => { const v = saldoCuenta(c); return `<button class="fila" data-acc="verCuenta" data-id="${esc(c.id)}"><span class="cuerpo"><span class="tit">${esc(c.nombre)}</span>${c.fechaBase ? `<span class="sub" style="display:block">Saldo del ${fechaCorta(c.fechaBase)}</span>` : ''}</span><span class="imp">${v != null ? euros(v) : '—'}</span></button>`; };
    const suma = cs => cs.map(saldoCuenta).filter(v => v != null).reduce((a, b) => a + b, 0);
    const co = corrientes().sort((a, b) => a.orden - b.orden), ah = D.cuentas.filter(c => c.clase === 'ahorro').sort((a, b) => a.orden - b.orden);
    abreHoja(`<h2>Tus cuentas</h2>
      <section class="tarjeta lista" style="background:#1A1E20"><div class="t-cab"><h2 style="font-size:15px">Del día a día</h2><span class="sub">${euros(suma(co))}</span></div>${co.map(fila).join('') || '<div class="vacio">Ninguna</div>'}</section>
      <section class="tarjeta lista" style="background:#1A1E20"><div class="t-cab"><h2 style="font-size:15px">Ahorro</h2><span class="sub">${euros(suma(ah))}</span></div>${ah.map(fila).join('') || '<div class="vacio">Ninguna</div>'}</section>
      <div class="fila" style="border:0"><span class="cuerpo"><span class="tit"><b>Todo junto</b></span></span><span class="imp"><b>${euros(suma(D.cuentas))}</b></span></div>
      <div class="sub">Las de ahorro no cuentan en el saldo de hoy. Si una no se conecta con el banco, toca en ella y pon el saldo cuando cambie.</div>
      <button class="btn sec" data-acc="cerrarHoja">Cerrar</button>`);
  }
  function hApartar() {
    abreHoja(`<h2>Apartar para recibos grandes</h2>${htmlApartar(true)}<button class="btn sec" data-acc="cerrarHoja">Cerrar</button>`);
  }
  // Qué llega un mes concreto (al tocar una barra).
  function hMesRecibos(ym) {
    const os = ocurrencias(ym + '-01', ym + '-31');
    const g = os.filter(o => o.r.tipo === 'gasto'), i = os.filter(o => o.r.tipo === 'ingreso');
    const tg = g.reduce((s, o) => s + o.importe, 0), ti = i.reduce((s, o) => s + o.importe, 0);
    const media = (() => { const ms = [...Array(12)].map((_, k) => ymSuma(ymDe(hoy()), k)); const t = ocurrencias(ms[0] + '-01', ms[11] + '-31').filter(o => o.r.tipo === 'gasto').reduce((s, o) => s + o.importe, 0); return t / 12; })();
    const extra = g.filter(o => o.r.frecuencia !== 'mensual');
    abreHoja(`<h2>${esc(nombreMes(ym))} ${ym.slice(0, 4)}</h2>
      <div style="display:flex;align-items:baseline;gap:8px"><span style="font-size:28px;font-weight:700">${euros(tg)}</span><span class="sub">en recibos</span></div>
      <div class="sub">${tg > media * 1.2 ? '<span class="aviso">Mes cargado:</span> ' + euros(tg - media) + ' más que un mes normal (' + euros(media) + ')' + (extra.length ? ', sobre todo por ' + extra.sort((a, b) => b.importe - a.importe).slice(0, 3).map(o => esc(o.r.nombre)).join(', ') : '') + '.' : 'Un mes normal ronda los ' + euros(media) + '.'}</div>
      <section class="tarjeta lista" style="background:#1A1E20"><div class="t-cab"><h2 style="font-size:15px">Recibos</h2><span class="sub">${g.length}</span></div>${g.sort((a, b) => b.importe - a.importe).map(filaOcu).join('') || '<div class="vacio">Ninguno</div>'}</section>
      ${i.length ? `<section class="tarjeta lista" style="background:#1A1E20"><div class="t-cab"><h2 style="font-size:15px">Ingresos fijos</h2><span class="sub">${euros(ti)}</span></div>${i.map(filaOcu).join('')}</section>` : ''}
      <button class="btn sec" data-acc="cerrarHoja">Cerrar</button>`);
  }

  function vPrevision() {
    const h = hoy();
    const hasta = S.rango === 30 ? sumaDias(h, 30) : S.rango === 90 ? sumaDias(h, 92) : sumaDias(h, 366);
    const lista = pendientesDesde(h, hasta);
    // Recibos por mes (6 meses)
    const ym0 = ymDe(h);
    const meses = [...Array(6)].map((_, i) => ymSuma(ym0, i));
    const todas = ocurrencias(ym0 + '-01', meses[5] + '-31').filter(o => o.r.tipo === 'gasto');
    const tot = meses.map(ym => todas.filter(o => o.ym === ym).reduce((s, o) => s + o.importe, 0));
    const max = Math.max(...tot, 1), media = tot.reduce((a, b) => a + b, 0) / tot.length;
    const cargados = meses.filter((ym, i) => tot[i] > media * 1.2).map(ym => nombreMes(ym));
    let grupos = '', mesAct = '';
    lista.forEach(o => {
      if (o.ym !== mesAct) {
        mesAct = o.ym;
        const t = lista.filter(x => x.ym === o.ym && x.r.tipo === 'gasto').reduce((s, x) => s + x.importe, 0);
        grupos += `<div class="mes-sep"><span>${nombreMes(o.ym)} ${o.ym.slice(0, 4)}</span><span>${euros(t)}</span></div>`;
      }
      grupos += filaOcu(o);
    });
    const totalPer = lista.filter(o => o.r.tipo === 'gasto').reduce((s, o) => s + o.importe, 0);
    return `<div class="cab"><h1>Previsión</h1><button class="mini" data-acc="ir" data-v="recibos">Todos los recibos</button></div>
    <div class="pagina">
      <section class="tarjeta">
        <div class="t-cab"><h2 style="font-size:17px">Recibos por mes</h2><span class="sub">Toca un mes</span></div>
        <div class="barras" style="height:110px;margin-top:10px">${meses.map((ym, i) => `<button type="button" class="barra ${tot[i] > media * 1.2 ? 'alto' : i === 0 ? 'on' : ''}" data-acc="verMesRec" data-ym="${ym}" aria-label="${nombreMes(ym)}: ${euros(tot[i])}"><span style="font-size:10px">${eurosCorto(tot[i])}</span><i style="height:${Math.max(3, Math.round(tot[i] / max * 64))}px"></i><span>${nombreMes(ym, true)}</span></button>`).join('')}</div>
        <div class="sub" style="margin-top:8px">${cargados.length ? '<span class="aviso">■</span> Meses cargados: ' + cargados.join(', ') + '. Tócalos para ver por qué.' : 'Sin meses especialmente cargados'}</div>
      </section>
      <section class="tarjeta lista alto" id="loQueViene">
        <div class="t-cab"><h2>Lo que viene</h2><span class="sub">${euros(totalPer)} en recibos</span></div>
        <div class="seg" role="group" aria-label="Periodo" style="margin:10px 0 4px">
          ${[[30, '30 días'], [90, '3 meses'], [365, '12 meses']].map(([v, t]) => `<button class="${S.rango === v ? 'on' : ''}" data-acc="rango" data-v="${v}">${t}</button>`).join('')}
        </div>
        ${grupos || '<div class="vacio">No hay recibos pendientes en este periodo</div>'}
      </section>
      <section class="tarjeta" id="apartar">${htmlApartar()}</section>
      <button class="btn sec" data-acc="nuevoRec">${ICO.mas} Añadir recibo o ingreso fijo</button>
    </div>`;
  }

  function vRecibos() {
    const g = D.recs.filter(r => r.tipo === 'gasto').sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const i = D.recs.filter(r => r.tipo === 'ingreso');
    const desc = r => r.frecuencia === 'mensual' ? 'Cada mes · día ' + r.dia : (r.meses || []).map(m => MES3[m - 1]).join(', ') + ' · día ' + r.dia;
    const fila = r => `<button class="fila" data-acc="verRec" data-id="${esc(r.id)}"><span class="cuerpo"><span class="tit" style="${r.activo ? '' : 'opacity:.5'}">${esc(r.nombre)}</span><span class="sub" style="display:block">${esc(desc(r))}${r.vehiculo ? ' · ' + esc(r.vehiculo) : ''}${r.activo ? '' : ' · desactivado'}</span></span><span class="imp ${r.tipo === 'ingreso' ? 'pos' : ''}">${r.estimado ? '≈ ' : ''}${euros(r.importe)}</span></button>`;
    return `<div class="cab"><button class="redondo" data-acc="atras" aria-label="Volver">${ICO.atras}</button><h1>Recibos</h1></div>
    <div class="pagina">
      <section class="tarjeta lista"><div class="t-cab"><h2>Gastos fijos</h2><span class="sub">${g.length}</span></div>${g.map(fila).join('') || '<div class="vacio">Ninguno</div>'}</section>
      <section class="tarjeta lista"><div class="t-cab"><h2>Ingresos fijos</h2><span class="sub">${i.length}</span></div>${i.map(fila).join('') || '<div class="vacio">Ninguno</div>'}</section>
      <button class="btn sec" data-acc="sugerencias">Revisar sugerencias</button>
      <button class="btn sec" data-acc="nuevoRec">${ICO.mas} Añadir</button>
    </div>`;
  }

  function sparkline(vals, color) {
    const max = Math.max(...vals, 1), n = vals.length;
    const pts = vals.map((v, i) => (i * 140 / (n - 1)).toFixed(1) + ' ' + (30 - v / max * 26).toFixed(1)).join(' L');
    return `<svg viewBox="0 0 140 34" preserveAspectRatio="none" aria-hidden="true"><path d="M${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/></svg>`;
  }
  function vEstadisticas() {
    const pm = porMes();
    const conDatos = Object.keys(pm).sort();
    if (!conDatos.length) return `<div class="cab"><h1>Estadísticas</h1></div><div class="pagina"><div class="tarjeta vacio">Importa tus extractos para ver estadísticas.</div></div>`;
    // Por defecto, el último mes completo: el mes en curso se ve con la flecha.
    const ultimo = conDatos[conDatos.length - 1];
    const ym = S.mesEst || (ultimo === ymDe(hoy()) && conDatos.length > 1 ? conDatos[conDatos.length - 2] : ultimo);
    S.mesVisto = ym;
    const ant = conDatos.filter(k => k < ym).slice(-12);
    const gasto = k => gastoDe(pm[k] || []);
    const total = gasto(ym);
    // Mes en curso: se compara con la parte proporcional de la media (hasta hoy).
    const h = hoy(), enCurso = ym === ymDe(h);
    // En el mes en curso no se compara: los recibos fijos llegan a principio de mes y falsearían el porcentaje.
    const mediaMes = ant.length ? ant.reduce((s, k) => s + gasto(k), 0) / ant.length : 0;
    const media = enCurso ? 0 : mediaMes;
    const dif = media ? Math.round((total - media) / media * 100) : 0;
    const ocho = [...Array(8)].map((_, i) => ymSuma(ym, i - 7));
    const vals = ocho.map(gasto), max = Math.max(...vals, mediaMes, 1);
    const ingresos = (pm[ym] || []).filter(m => m.tipo === 'ingreso').reduce((s, m) => s + m.importe, 0);
    const cats = Object.keys(CATS('gasto')).map(c => {
      const de = k => -(pm[k] || []).filter(m => m.tipo === 'gasto' && m.categoria === c).reduce((s, m) => s + m.importe, 0);
      const v = de(ym), med = ant.length ? ant.reduce((s, k) => s + de(k), 0) / ant.length : 0;
      return { c, v, med, d: med ? Math.round((v - med) / med * 100) : 0, serie: ocho.map(de) };
    }).filter(x => x.v > 0 || x.med > 0).sort((a, b) => b.v - a.v);
    const lineaMedia = Math.round(mediaMes / max * 90);
    return `<div class="cab"><h1>Estadísticas</h1>
      <button class="redondo" data-acc="mesEst" data-d="-1" aria-label="Mes anterior">${ICO.izq}</button>
      <span style="min-width:96px;text-align:center;font-size:14px">${esc(nombreMes(ym))} ${ym.slice(0, 4)}</span>
      <button class="redondo" data-acc="mesEst" data-d="1" aria-label="Mes siguiente" ${ym >= conDatos[conDatos.length - 1] ? 'disabled style="opacity:.3"' : ''}>${ICO.der}</button></div>
    <div class="pagina">
      <section class="tarjeta ancho">
        <div class="sub" style="font-size:13px">${enCurso ? 'Gasto del mes en curso (hasta el día ' + (+h.slice(8)) + ')' : 'Gasto del mes'}</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:2px;flex-wrap:wrap">
          <span style="font-size:30px;font-weight:700">${euros(total)}</span>
          ${media ? `<span style="font-size:13px;font-weight:600;padding:4px 10px;border-radius:12px;${dif > 0 ? 'color:#F2A65A;background:rgba(242,166,90,.14)' : 'color:#8BE07A;background:rgba(139,224,122,.12)'}">${dif > 0 ? '+' : ''}${dif} % sobre tu media</span>` : enCurso ? '<span class="sub">La comparación sale al cerrar el mes</span>' : ''}
        </div>
        <div style="position:relative;height:120px;margin-top:14px">
          ${media ? `<div style="position:absolute;left:0;right:0;bottom:${19 + lineaMedia}px;border-top:1px dashed #8A918A"></div><div style="position:absolute;left:0;bottom:${23 + lineaMedia}px;font-size:11px;color:#C9D6C5">Media ${eurosCorto(mediaMes)}</div>` : ''}
          <div class="barras" style="height:100%">${ocho.map((k, i) => `<button class="barra ${k === ym ? 'on' : ''}" data-acc="mesEst" data-ym="${k}" aria-label="${nombreMes(k)}"><i style="height:${Math.round(vals[i] / max * 90)}px"></i><span>${nombreMes(k, true)}</span></button>`).join('')}</div>
        </div>
        <div class="sub" style="display:flex;justify-content:space-between;margin-top:10px"><span>Ingresos: <span class="pos">${euros(ingresos)}</span></span><span>Diferencia: ${euros(ingresos - total, true)}</span></div>
      </section>
      <div class="rejilla">${cats.map(x => `<button class="cat" data-acc="verCat" data-c="${esc(x.c)}" data-ym="${ym}">
        <div class="n"><span>${esc(x.c)}</span>${x.med && !enCurso ? `<span class="${x.d > 5 ? 'aviso' : 'ok'}" style="font-size:12px">${x.d > 0 ? '+' : ''}${x.d} %</span>` : ''}</div>
        ${sparkline(x.serie, x.d > 5 && !enCurso ? '#F2A65A' : '#6FCB5C')}
        <div class="v">${euros(x.v)}</div></button>`).join('')}</div>
    </div>`;
  }

  function vCoches() {
    const veh = vehiculos();
    if (!veh.length) return `<div class="cab"><h1>Coches</h1></div><div class="pagina"><section class="tarjeta" style="display:flex;flex-direction:column;gap:12px">
      <h2 style="font-size:17px">Tus coches</h2><div class="sub">Escribe sus nombres para llevar su historial (ITV, revisiones, ruedas…) y ver lo próximo de cada uno.</div>
      <label class="campo">Nombres, separados por comas<input id="vehiculos" placeholder="Ej.: Golf, Clio"></label>
      <button class="btn" data-acc="guardaVehiculos">Guardar</button></section></div>`;
    const v = veh.includes(S.coche) ? S.coche : veh[0];
    const h = hoy();
    const hist = D.mant.filter(m => m.vehiculo === v).sort((a, b) => a.fecha < b.fecha ? 1 : -1);
    const prox = [];
    const kc = kmCoche(v);
    D.mant.filter(m => m.vehiculo === v && (m.proxima || m.proximaKm)).forEach(m => {
      if (D.mant.some(x => x.vehiculo === v && x.tipo === m.tipo && x.fecha > m.fecha)) return;
      let f = m.proxima || '', faltan = null;
      if (m.proximaKm && kc) {
        faltan = m.proximaKm - kc.estimado;
        // Fecha estimada por kilómetros; si también pusiste fecha, manda la que llegue antes.
        if (kc.anual > 0) { const fk = sumaDias(h, Math.round(Math.max(0, faltan) / kc.anual * 365)); if (!f || fk < f) f = fk; }
      }
      if (!f && faltan == null) return;
      if (f && f < sumaDias(h, -30) && (faltan == null || faltan > 0)) return;
      prox.push({ t: m.tipo + (m.hecho && m.hecho.length ? ' · ' + m.hecho.slice(0, 2).join(', ').toLowerCase() : ''), f: f || h, km: faltan, kmObj: m.proximaKm, sinFecha: !f });
    });
    ocurrencias(h, sumaDias(h, 366)).filter(o => o.r.vehiculo === v && !o.pago).forEach(o => { if (!prox.some(p => p.t === o.r.nombre)) prox.push({ t: o.r.nombre, f: o.fecha, imp: o.importe }); });
    prox.sort((a, b) => a.f < b.f ? -1 : 1);
    const asignados = new Set(D.mant.map(m => m.movimiento).filter(Boolean));
    const libres = D.movs.filter(m => m.categoria === 'Coche' && ['ITV', 'Taller y ruedas'].includes(m.subcategoria) && !asignados.has(m.id)).sort((a, b) => a.fecha < b.fecha ? 1 : -1);
    const anio = h.slice(0, 4);
    const gastado = hist.filter(m => m.fecha.startsWith(anio) && !m.pagoOtro).reduce((s, m) => s + num(m.importe), 0);
    return `<div class="cab"><h1>Coches</h1><button class="mini" data-acc="editaCoches">Añadir o quitar</button></div>
    <div class="pagina">
      <div class="seg" role="group" aria-label="Vehículo">${veh.map(x => `<button class="${x === v ? 'on' : ''}" data-acc="coche" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <section class="tarjeta lista alto">
        <div class="t-cab"><h2>Próximo</h2></div>
        ${prox.length ? prox.slice(0, 6).map(p => { const d = difDias(h, p.f);
          const der = p.km != null ? (p.km <= 0 ? '<span class="aviso" style="font-size:13px">toca ya</span>' : `<span class="${p.km < 2000 ? 'aviso' : 'sub'}" style="font-size:13px;text-align:right">faltan<br>${fmtKm(p.km)}</span>`)
            : `<span class="${d < 31 ? 'aviso' : 'sub'}" style="font-size:13px">${d < 0 ? 'vencido' : d === 0 ? 'hoy' : 'en ' + d + ' días'}</span>`;
          const sub = p.km != null ? `A los ${fmtKm(p.kmObj)}${p.sinFecha ? '' : ' · hacia ' + nombreMes(ymDe(p.f)) + ' de ' + p.f.slice(0, 4)}` : fechaLarga(p.f) + (p.imp ? ' · ' + euros(p.imp) : '');
          return `<div class="fila"><span class="fecha-b"><b>${p.sinFecha ? '—' : +p.f.slice(8)}</b><small>${p.sinFecha ? 'km' : MES3[+p.f.slice(5, 7) - 1]}</small></span><span class="cuerpo"><span class="tit">${esc(p.t)}</span><span class="sub" style="display:block">${sub}</span></span>${der}</div>`; }).join('')
        : '<div class="vacio">Al anotar una ITV o una revisión, pon la próxima fecha o los kilómetros de la próxima. Asigna a este coche su seguro y su sello en Recibos.</div>'}
      </section>
      <section class="tarjeta"><div class="t-cab"><h2 style="font-size:17px">Kilómetros</h2><button class="mini" data-acc="kmCoche" data-v="${esc(v)}">Actualizar</button></div>
        <div class="sub" style="margin-top:6px">${kc ? `${kc.anual ? 'Ahora, unos <b style="color:var(--texto,#F2F4F2)">' + fmtKm(kc.estimado) + '</b>' : '<b style="color:var(--texto,#F2F4F2)">' + fmtKm(kc.km) + '</b>'} (último dato: ${fmtKm(kc.km)} el ${fechaCorta(kc.fecha)})${kc.anual ? ' · Haces unos ' + fmtKm(Math.round(kc.anual / 100) * 100) + ' al año.' : '. Con otro dato dentro de unos meses, calcularé cuántos haces al año.'}` : 'Apunta los kilómetros de vez en cuando (o en cada anotación) y Prévium calculará cuándo te toca lo próximo.'}</div>
      </section>
      <section class="tarjeta lista">
        <div class="t-cab"><h2>Historial</h2><span class="sub">En ${anio}: ${euros(gastado)}</span></div>
        ${hist.length ? hist.map(m => `<button class="fila" data-acc="verMant" data-id="${esc(m.id)}"><span class="ico" aria-hidden="true">${esc(iniciales(m.tipo))}</span><span class="cuerpo"><span class="tit">${esc(m.tipo)}${m.nota ? ' · ' + esc(m.nota) : ''}</span><span class="sub" style="display:block">${fechaLarga(m.fecha)}${m.km ? ' · ' + Number(m.km).toLocaleString('es-ES') + ' km' : ''}${m.taller ? ' · ' + esc(m.taller) : ''}${m.hecho && m.hecho.length ? '<br>' + esc(m.hecho.join(', ')) : ''}${m.pagoOtro ? '<br>Lo pagó otra persona' : ''}</span></span><span class="imp" style="${m.pagoOtro ? 'opacity:.5;text-decoration:line-through' : ''}">${m.importe !== '' ? euros(m.importe) : ''}</span></button>`).join('')
        : '<div class="vacio">Sin anotaciones de este coche</div>'}
      </section>
      ${libres.length ? `<section class="tarjeta lista"><div class="t-cab"><h2>Del banco, sin asignar</h2><span class="sub">${libres.length}</span></div><div class="sub">Toca uno para pasarlo al historial de un coche</div>${libres.slice(0, 6).map(m => `<button class="fila" data-acc="nuevoMant" data-mov="${esc(m.id)}"><span class="cuerpo"><span class="tit">${esc(m.nombre)}</span><span class="sub" style="display:block">${esc(m.subcategoria)} · ${fechaLarga(m.fecha)}</span></span><span class="imp">${euros(m.importe)}</span></button>`).join('')}</section>` : ''}
      <button class="btn" data-acc="nuevoMant">${ICO.mas} Añadir mantenimiento</button>
    </div>`;
  }

  function buscaMovs() {
    const b = S.busca;
    const toks = P.normaliza(b.q).split(' ').filter(Boolean);
    const h = hoy();
    const desde = b.periodo === 'mes' ? h.slice(0, 8) + '01' : b.periodo === '3m' ? sumaDias(h, -92) : b.periodo === 'anio' ? sumaDias(h, -366) : '';
    return D.movs.filter(m => {
      if (desde && m.fecha < desde) return false;
      if (b.tipo && m.tipo !== b.tipo) return false;
      if (b.cat && m.categoria !== b.cat) return false;
      if (b.ym && ymDe(m.fecha) !== b.ym) return false;
      if (b.sinCat && !(m.subcategoria === 'Varios' && m.tipo === 'gasto' && !m.nota)) return false;
      if (!toks.length) return true;
      const t = P.normaliza([m.nombre, m.concepto, m.detalle, m.nota, m.categoria, m.subcategoria, (cuenta(m.cuenta) || {}).nombre].join(' ')) + ' ' + Math.abs(m.importe).toFixed(2) + ' ' + Math.abs(m.importe).toFixed(2).replace('.', ',');
      return toks.every(k => t.includes(k));
    }).sort((a, b) => a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0);
  }
  // Las anotaciones de los coches también se buscan (ruedas, ITV, aceite…), las pagaras tú o no.
  function buscaMant() {
    const b = S.busca, toks = P.normaliza(b.q).split(' ').filter(Boolean);
    if (!toks.length || b.ym || b.sinCat || (b.tipo && b.tipo !== 'gasto') || (b.cat && b.cat !== 'Coche')) return [];
    const h = hoy(), desde = b.periodo === 'mes' ? h.slice(0, 8) + '01' : b.periodo === '3m' ? sumaDias(h, -92) : b.periodo === 'anio' ? sumaDias(h, -366) : '';
    return D.mant.filter(m => {
      if (desde && m.fecha < desde) return false;
      const t = P.normaliza([m.tipo, m.vehiculo, m.taller, m.nota, (m.hecho || []).join(' '), 'coche mantenimiento'].join(' ')) + (m.importe !== '' ? ' ' + num(m.importe).toFixed(2) + ' ' + num(m.importe).toFixed(2).replace('.', ',') : '');
      return toks.every(k => t.includes(k));
    }).sort((a, b) => a.fecha < b.fecha ? 1 : -1);
  }
  function vBuscar() {
    const b = S.busca;
    const res = buscaMovs(), resMant = buscaMant();
    const total = res.reduce((s, m) => s + (m.tipo === 'traspaso' ? 0 : m.importe), 0);
    let html = '', mes = '';
    res.slice(0, 300).forEach(m => {
      const k = ymDe(m.fecha);
      if (k !== mes) { mes = k; html += `<div class="mes-sep"><span>${nombreMes(k)} ${k.slice(0, 4)}</span></div>`; }
      html += filaMov(m);
    });
    const chip = (campo, v, t) => `<button class="mini ${b[campo] === v ? 'on' : ''}" data-acc="filtro" data-campo="${campo}" data-v="${esc(v)}">${t}</button>`;
    return `<div class="cab"><button class="redondo" data-acc="atras" aria-label="Volver">${ICO.atras}</button>
      <label class="buscador" style="background:var(--tarjeta)">${ICO.buscar}<span class="sr">Buscar movimientos</span><input id="q" type="search" value="${esc(b.q)}" placeholder="Ruedas, ITV, seguro, 286…" autocomplete="off" style="flex:1;min-width:0;border:0;background:transparent;font-size:16px;outline:none"></label></div>
    <div class="pagina">
      <div class="chips">${chip('periodo', 'todo', 'Todo')}${chip('periodo', 'mes', 'Este mes')}${chip('periodo', '3m', '3 meses')}${chip('periodo', 'anio', '12 meses')}</div>
      <div class="chips">${chip('tipo', '', 'Todos')}${chip('tipo', 'gasto', 'Gastos')}${chip('tipo', 'ingreso', 'Ingresos')}${chip('tipo', 'traspaso', 'Traspasos')}</div>
      <div class="chips">${chip('cat', '', 'Todas')}${Object.keys(CATS('gasto')).map(c => chip('cat', c, esc(c))).join('')}</div>
      ${b.ym || b.sinCat ? `<div class="banda"><span>${b.sinCat ? 'Solo sin categoría' : 'Solo ' + nombreMes(b.ym) + ' ' + b.ym.slice(0, 4)}</span><button class="mini" data-acc="quitaFiltroExtra">Quitar</button></div>` : ''}
      ${resMant.length ? `<section class="tarjeta lista ancho"><div class="t-cab"><h2 style="font-size:15px">En el historial de los coches</h2><span class="sub">${resMant.length}</span></div>${resMant.slice(0, 20).map(m => `<button class="fila" data-acc="verMant" data-id="${esc(m.id)}"><span class="ico" aria-hidden="true">${esc(iniciales(m.vehiculo))}</span><span class="cuerpo"><span class="tit">${esc(m.tipo)} · ${esc(m.vehiculo)}</span><span class="sub" style="display:block">${fechaLarga(m.fecha)}${m.km ? ' · ' + fmtKm(m.km) : ''}${m.nota ? ' · ' + esc(m.nota) : ''}${m.hecho && m.hecho.length ? ' · ' + esc(m.hecho.join(', ')) : ''}${m.pagoOtro ? ' · pagó otra persona' : ''}</span></span><span class="imp">${m.importe !== '' ? euros(m.importe) : ''}</span></button>`).join('')}</section>` : ''}
      <div class="sub">${res.length} movimiento(s) del banco${res.length ? ' · ' + euros(total, true) : ''}${res.length > 300 ? ' · se muestran los 300 más recientes' : ''}</div>
      <section class="tarjeta lista ancho" style="padding-top:2px">${html || '<div class="vacio">' + (resMant.length ? 'Ninguno en tus cuentas' : 'Sin resultados') + '</div>'}</section>
    </div>`;
  }

  function vAjustes() {
    const veh = vehiculos().join(', ');
    const cuentas = D.cuentas.slice().sort((a, b) => a.orden - b.orden);
    return `<div class="cab"><button class="redondo" data-acc="atras" aria-label="Volver">${ICO.atras}</button><h1>Ajustes</h1></div>
    <div class="pagina">
      <section class="tarjeta lista"><div class="t-cab"><h2>Cuentas</h2><button class="mini" data-acc="nuevaCuenta">Añadir</button></div>
        ${cuentas.map(c => { const s = saldoCuenta(c); return `<button class="fila" data-acc="verCuenta" data-id="${esc(c.id)}"><span class="cuerpo"><span class="tit">${esc(c.nombre)}</span><span class="sub" style="display:block">${c.clase === 'ahorro' ? 'Ahorro' : 'Corriente'}${c.fechaBase ? ' · saldo base del ' + fechaCorta(c.fechaBase) : ''}</span></span><span class="imp ${s == null ? 'aviso' : ''}">${s == null ? 'Sin saldo' : euros(s)}</span></button>`; }).join('') || '<div class="vacio">Se crean solas al importar</div>'}
      </section>
      <section class="tarjeta" style="display:flex;flex-direction:column;gap:12px"><h2 style="font-size:17px">Avisos en Google Calendar</h2>
        <div class="sub">Los recibos de los próximos 4 meses se ponen en tu calendario «Prévium», con un aviso a las 9:00 los días que elijas antes.</div>
        <label class="campo">Días de antelación por defecto<input id="avisoDias" type="number" inputmode="numeric" min="1" max="28" value="${esc(D.config.avisoDias || 3)}"></label>
        <label class="check"><input type="checkbox" id="avisoImportar" ${D.config.avisoImportar === false ? '' : 'checked'}> Recordarme importar los extractos los lunes a las 18:00</label>
        <div class="fila-btns"><button class="mini on" data-acc="guardaAvisos">Guardar</button><button class="mini" data-acc="calendarioYa">Actualizar el calendario ahora</button></div>
      </section>
      <section class="tarjeta" style="display:flex;flex-direction:column;gap:12px"><h2 style="font-size:17px">Coches</h2>
        <label class="campo">Nombres, separados por comas<input id="vehiculos" value="${esc(veh)}"></label>
        <button class="mini on" data-acc="guardaVehiculos" style="align-self:flex-start">Guardar</button>
      </section>
      <section class="tarjeta lista" id="secBanco"><div class="t-cab"><h2>Conexión con el banco</h2></div>
        <div class="sub">Trae solos los movimientos y el saldo. Se configura en cada dispositivo; basta con uno.</div>
        ${S.bancoHtml || '<div class="vacio">Cargando…</div>'}
      </section>
      <section class="tarjeta lista"><div class="t-cab"><h2>Categorías</h2><button class="mini" data-acc="nuevaCatAjustes">Añadir</button></div>
        <div class="sub">También puedes crearlas desde cualquier desplegable de categoría, con «+ Nueva…». Las tuyas se pueden quitar.</div>
        ${['gasto', 'ingreso', 'traspaso'].map(t => Object.entries(CATS(t)).map(([c, subs]) => `<div class="fila" style="flex-wrap:wrap;align-items:flex-start"><span class="cuerpo"><span class="tit">${esc(c)}${t !== 'gasto' ? ' <span class="sub">(' + t + ')</span>' : ''}</span>
          <span class="sub" style="display:block;white-space:normal">${subs.map(sb => esPropia(t, c, sb) && !esPropia(t, c) ? `${esc(sb)} <button class="mini" style="height:24px;padding:0 8px" data-acc="quitaCategoria" data-tipo="${t}" data-cat="${esc(c)}" data-sub="${esc(sb)}" aria-label="Quitar ${esc(sb)}">✕</button>` : esc(sb)).join(' · ')}</span></span>
          ${esPropia(t, c) ? `<button class="mini" data-acc="quitaCategoria" data-tipo="${t}" data-cat="${esc(c)}">Quitar</button>` : ''}</div>`).join('')).join('')}
      </section>
      <section class="tarjeta lista"><div class="t-cab"><h2>Reglas aprendidas</h2><span class="sub">${D.reglas.length}</span></div>
        ${D.reglas.map(r => `<div class="fila"><span class="cuerpo"><span class="tit">«${esc(r.patron)}»</span><span class="sub" style="display:block">${esc(r.tipo === 'traspaso' ? 'Traspaso' : r.categoria + ' › ' + r.subcategoria)}</span></span><button class="mini" data-acc="borraRegla" data-p="${esc(r.patron)}">Quitar</button></div>`).join('') || '<div class="vacio">Se crean al marcar «Aplicar a todos los parecidos» en un movimiento</div>'}
      </section>
      <section class="tarjeta" style="display:flex;flex-direction:column;gap:10px"><h2 style="font-size:17px">Seguridad</h2>
        <button class="btn sec" data-acc="cambiaPin">Cambiar el PIN</button>
        ${S.cfg.huella ? '<button class="btn sec" data-acc="quitaHuella">Desactivar la huella</button>' : '<button class="btn sec" data-acc="ponHuella">Entrar con huella</button>'}
        <button class="btn sec" data-acc="bloquear">Bloquear ahora</button>
      </section>
      <section class="tarjeta" style="display:flex;flex-direction:column;gap:10px"><h2 style="font-size:17px">Conexión y datos</h2>
        <div class="sub">Cuenta: ${esc(S.cfg.email || '')}. Tus datos están en la hoja «Prévium datos» de tu Drive; el móvil guarda una copia para ir rápido y funcionar sin conexión.</div>
        ${S.cfg.hoja ? `<a class="btn sec" href="https://docs.google.com/spreadsheets/d/${esc(S.cfg.hoja)}" target="_blank" rel="noopener">Abrir mi hoja</a>` : ''}
        <button class="btn sec" data-acc="recargar">Recargar desde la hoja</button>
        <button class="btn sec" data-acc="copia">Descargar copia de seguridad</button>
        <button class="btn peligro" data-acc="salir">Cerrar sesión en este móvil</button>
      </section>
      <button class="btn sec" data-acc="guia">Ver la guía rápida</button>
      <div class="sub" style="text-align:center">Prévium ${APP_VERSION}</div>
    </div>`;
  }

  // ---------- Bloqueo y primera configuración ----------
  function vBienvenida() {
    const sinId = !PG.configurado();
    $('#raiz').innerHTML = `<div class="bloqueo"><img src="iconos/icono-192.png" alt=""><div class="tit-app">Prévium</div>
      <div class="inicio-cfg">
        <div class="sub" style="text-align:center">Previsión de recibos y economía familiar. Entra con tu cuenta de Google: Prévium crea en tu Drive una hoja para tus datos y en tu Google Calendar un calendario para los avisos. Solo tú los ves.</div>
        ${sinId ? '<div class="banda">Falta configurar el ID de cliente de Google (lo explica LEEME.md).</div>'
          : '<button class="btn" data-acc="entrarGoogle">Entrar con Google</button>'}
        <button class="btn sec" data-acc="demo">Probar con datos de ejemplo</button>
        <div class="sub" style="text-align:center;font-size:11px">La primera vez Google puede avisar de que la app no está verificada: pulsa «Configuración avanzada» y «Ir a Prévium».</div>
      </div></div>`;
  }
  function vCreaPin() {
    $('#raiz').innerHTML = `<div class="bloqueo"><img src="iconos/icono-192.png" alt=""><div class="tit-app">Prévium</div>
      <form class="inicio-cfg" id="fPin">
        <div class="sub" style="text-align:center">Conectado como ${esc(PG.G.email || '')}. Crea un PIN para abrir la app en este móvil.</div>
        <label class="campo">PIN (4 a 6 cifras)<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" required autofocus></label>
        <label class="campo">Repite el PIN<input name="pin2" type="password" inputmode="numeric" pattern="[0-9]{4,6}" required></label>
        <button class="btn" type="submit">Empezar</button>
      </form></div>`;
    $('#fPin').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target), pin = f.get('pin'), pin2 = f.get('pin2');
      if (pin !== pin2) return aviso('Los PIN no coinciden');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      S.cfg = { email: PG.G.email, hoja: PG.G.hoja, pinSalt: b64(salt), pinHash: await hashPin(pin, salt), pinLen: pin.length, huella: null };
      await BD.set('cfg', S.cfg);
      S.bloqueado = false; S.vista = 'inicio';
      $('#raiz').innerHTML = '';
      await descarga();
      if (await huellaDisponible()) setTimeout(() => abreHoja(`<h2>¿Entrar con huella?</h2><div class="sub">Así no tendrás que escribir el PIN cada vez. El PIN seguirá valiendo.</div><button class="btn" data-acc="ponHuella">Activar la huella</button><button class="btn sec" data-acc="cerrarHoja">Ahora no</button>`), 400);
    };
  }
  function vBloqueo() {
    const n = S.cfg.pinLen || 4;
    $('#raiz').innerHTML = `<div class="bloqueo"><img src="iconos/icono-192.png" alt=""><div class="tit-app">Prévium</div>
      <div class="sub">${S.espera ? 'Demasiados intentos. Espera unos segundos.' : 'Escribe tu PIN'}</div>
      <div class="puntos" aria-hidden="true">${[...Array(n)].map((_, i) => `<i class="${i < S.pin.length ? 'on' : ''}"></i>`).join('')}</div>
      <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-acc="tecla" data-d="${d}">${d}</button>`).join('')}
        ${S.cfg.huella ? `<button data-acc="usaHuella" aria-label="Entrar con huella">${ICO.huella}</button>` : '<button class="vacia" disabled aria-hidden="true"></button>'}
        <button data-acc="tecla" data-d="0">0</button><button data-acc="tecla" data-d="borra" aria-label="Borrar">⌫</button></div></div>`;
  }
  async function desbloquea() {
    S.bloqueado = false; S.pin = ''; S.intentos = 0;
    $('#raiz').innerHTML = '';
    pinta();
    // Aún dentro del toque: se reabre la sesión de Google (si el navegador lo bloquea, queda el botón «Conectar»).
    if (!PG.tieneToken()) { try { await conecta(); } catch (e) { S.sinSesion = true; } }
    await descarga();
    trasAbrir();
  }
  // Después de abrir: vuelta del banco (si venimos de dar permiso) o sincronización automática.
  async function trasAbrir() {
    let v = null;
    try { v = JSON.parse(sessionStorage.getItem('previum-banco-vuelta') || 'null'); sessionStorage.removeItem('previum-banco-vuelta'); } catch (e) {}
    if (v) return procesaVueltaBanco(v);
    aplicaReglas(); pinta();
    const c = await PB.config();
    if (c.sesiones.length && (!c.ultima || Date.now() - c.ultima > 8 * 3600000)) sincronizaBanco(false);
  }
  async function pulsaTecla(d) {
    if (S.espera) return;
    if (d === 'borra') S.pin = S.pin.slice(0, -1); else if (S.pin.length < (S.cfg.pinLen || 4)) S.pin += d;
    vBloqueo();
    if (S.pin.length === (S.cfg.pinLen || 4)) {
      const ok = (await hashPin(S.pin, deb64(S.cfg.pinSalt))) === S.cfg.pinHash;
      if (ok) return desbloquea();
      S.pin = ''; S.intentos++;
      if (navigator.vibrate) navigator.vibrate(120);
      if (S.intentos >= 5) { S.espera = true; setTimeout(() => { S.espera = false; S.intentos = 0; vBloqueo(); }, 30000); }
      vBloqueo(); aviso('PIN incorrecto');
    }
  }
  function bloquea() { S.bloqueado = true; S.pin = ''; cierraHoja(true); pinta(); vBloqueo(); if (S.cfg.huella) setTimeout(() => accion('usaHuella'), 300); }

  // ---------- Hoja inferior ----------
  function abreHoja(html) {
    const h = $('#hoja');
    const yaAbierta = !h.classList.contains('oculto');
    h.innerHTML = '<div class="asa" aria-hidden="true"></div>' + html;
    h.classList.remove('oculto'); $('#velo').classList.remove('oculto');
    h.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    if (!yaAbierta) history.pushState({ hoja: 1, v: S.vista, prof: ((history.state && history.state.prof) || 0) + 1 }, '');
  }
  function cierraHoja(sinHistoria) {
    const h = $('#hoja');
    if (h.classList.contains('oculto')) return;
    h.classList.add('oculto'); $('#velo').classList.add('oculto'); h.innerHTML = '';
    document.body.style.overflow = '';
    if (!sinHistoria && history.state && history.state.hoja) history.back();
  }

  function hMovimiento(m) {
    const tipo = m.tipo;
    const c = cuenta(m.cuenta);
    const clave = P.claveConcepto(m.nombre || m.concepto);
    const r = D.recs.find(x => x.id === m.recurrente);
    abreHoja(`<h2>${esc(m.nombre)}</h2>
      <div style="display:flex;justify-content:space-between;align-items:baseline"><span style="font-size:28px;font-weight:700" class="${m.importe > 0 ? 'pos' : ''}">${euros(m.importe, m.importe > 0)}</span><span class="sub">${fechaLarga(m.fecha)}</span></div>
      <div class="sub">${esc(c ? c.nombre : 'Sin cuenta')}${m.estado === 'provisional' ? ' · <span class="aviso">Provisional</span>' : ''}${r ? ' · Recibo: ' + esc(r.nombre) : ''}<br>${esc([m.concepto, m.detalle].filter(Boolean).join(' · '))}</div>
      <div class="seg" role="group" aria-label="Tipo">${['gasto', 'ingreso', 'traspaso'].map(t => `<button type="button" class="${tipo === t ? 'on' : ''}" data-acc="tipoMov" data-t="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      <input type="hidden" id="mTipo" value="${tipo}">
      ${tipo !== 'traspaso' ? `<div class="sub">${m.subcategoria === 'Varios' ? 'Elige la categoría con un toque (los parecidos se ordenan solos):' : 'Cambiar con un toque:'}</div>
      <div class="chips-cat">${habituales(tipo, m).map(([c, sc]) => `<button type="button" class="mini ${c === m.categoria && sc === m.subcategoria ? 'on' : ''}" data-acc="catRapida" data-id="${esc(m.id)}" data-c="${esc(c)}" data-s="${esc(sc)}">${esc(sc === c ? c : c + ' › ' + sc)}</button>`).join('')}</div>
      <div class="sub">¿No está? Elígela aquí abajo:</div>` : ''}
      <div class="dos"><label class="campo">Categoría<select id="mCat">${opcionesCat(tipo, m.categoria)}</select></label>
      <label class="campo">Subcategoría<select id="mSub">${opcionesSub(tipo, m.categoria, m.subcategoria)}</select></label></div>
      <label class="campo">Nota (para encontrarlo luego)<input id="mNota" value="${esc(m.nota)}" placeholder="Ej.: ruedas delanteras, revisión 60.000 km"></label>
      ${clave ? `<label class="check"><input type="checkbox" id="mRegla" ${m.subcategoria === 'Varios' ? 'checked' : ''}> Aplicar a todos los parecidos («${esc(clave)}»)</label>` : ''}
      <button class="btn" data-acc="guardaMov" data-id="${esc(m.id)}">Guardar</button>
      ${m.categoria === 'Coche' || /itv|taller|ruedas|revis/i.test(m.nota || '') ? `<button class="btn sec" data-acc="nuevoMant" data-mov="${esc(m.id)}">Añadir al historial de un coche</button>` : ''}
      ${m.estado === 'provisional' ? `<button class="btn peligro" data-acc="borraMov" data-id="${esc(m.id)}">Borrar</button>` : ''}`);
  }

  // Las categorías que más usas (y, primero, la que suele tener un concepto parecido).
  function habituales(tipo, m) {
    const cuenta = {};
    D.movs.forEach(x => { if (x.tipo === tipo && x.subcategoria && x.subcategoria !== 'Varios') { const k = x.categoria + '\u0000' + x.subcategoria; cuenta[k] = (cuenta[k] || 0) + 1; } });
    const top = Object.entries(cuenta).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k.split('\u0000'));
    return top;
  }
  function hNuevo(tipo) {
    const cs = D.cuentas.filter(c => c.clase !== 'ahorro');
    const cat = tipo === 'gasto' ? 'Alimentación' : 'Ingresos';
    abreHoja(`<h2>${tipo === 'gasto' ? 'Nuevo gasto' : 'Nuevo ingreso'}</h2>
      <div class="sub">Queda como provisional. Cuando importes el extracto, Prévium lo une con el movimiento del banco y conserva tu nota.</div>
      <label class="campo">Importe<input id="nImp" inputmode="decimal" placeholder="0,00" autofocus></label>
      <label class="campo">Concepto<input id="nNom" placeholder="${tipo === 'gasto' ? 'Ej.: Taller, cambio de ruedas' : 'Ej.: Bizum de la cena'}"></label>
      <div class="dos"><label class="campo">Fecha<input id="nFecha" type="date" value="${hoy()}"></label>
      <label class="campo">Cuenta<select id="nCta">${cs.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}<option value="">Sin cuenta</option></select></label></div>
      <div class="dos"><label class="campo">Categoría<select id="mCat">${opcionesCat(tipo, cat)}</select></label>
      <label class="campo">Subcategoría<select id="mSub">${opcionesSub(tipo, cat)}</select></label></div>
      <input type="hidden" id="mTipo" value="${tipo}">
      <label class="campo">Nota<input id="mNota"></label>
      <button class="btn" data-acc="guardaNuevo" data-tipo="${tipo}">Guardar</button>`);
  }

  function hRecurrente(r, ym) {
    const nuevo = !r;
    r = r || { id: '', nombre: '', tipo: 'gasto', categoria: 'Hogar', subcategoria: 'Otros', cuenta: '', frecuencia: 'mensual', meses: [], dia: 1, importe: 0, importesMes: {}, estimado: false, patron: '', avisoDias: 0, vehiculo: '', activo: true, ajustes: {} };
    const veh = vehiculos();
    const o = ym ? ocurrencias(ym + '-01', ym + '-31').find(x => x.r.id === r.id) : null;
    S.edRec = JSON.parse(JSON.stringify(r));
    abreHoja(`<h2>${nuevo ? 'Nuevo recibo o ingreso fijo' : esc(r.nombre)}</h2>
      ${o ? `<section class="tarjeta" style="background:#1A1E20;display:flex;flex-direction:column;gap:10px">
        <div class="t-cab"><h2 style="font-size:15px">${esc(nombreMes(ym))} ${ym.slice(0, 4)}</h2><span class="sub ${o.pago ? 'ok' : o.estimado ? 'aviso' : ''}">${o.pago ? 'Pagado el ' + fechaCorta(o.pago.fecha) : o.estimado ? 'Aproximado' : 'Previsto el ' + fechaCorta(o.fecha)}</span></div>
        ${o.pago ? `<div>${euros(o.pago.importe)}</div>` : `<div class="dos" style="align-items:end"><label class="campo">Importe de este mes<input id="rMesImp" inputmode="decimal" value="${String(o.importe.toFixed(2)).replace('.', ',')}"></label><button class="btn" data-acc="confirmaMes" data-id="${esc(r.id)}" data-ym="${ym}">Confirmar</button></div>`}
      </section>` : ''}
      <label class="campo">Nombre<input id="rNom" value="${esc(r.nombre)}" placeholder="Ej.: Seguro del coche"></label>
      <div class="seg" role="group" aria-label="Tipo">${['gasto', 'ingreso'].map(t => `<button type="button" class="${r.tipo === t ? 'on' : ''}" data-acc="recCampo" data-c="tipo" data-v="${t}">${t === 'gasto' ? 'Gasto' : 'Ingreso'}</button>`).join('')}</div>
      <div class="dos"><label class="campo">Categoría<select id="mCat">${opcionesCat(r.tipo, r.categoria)}</select></label>
      <label class="campo">Subcategoría<select id="mSub">${opcionesSub(r.tipo, r.categoria, r.subcategoria)}</select></label></div>
      <input type="hidden" id="mTipo" value="${r.tipo}">
      <div class="seg" role="group" aria-label="Frecuencia">${[['mensual', 'Cada mes'], ['meses', 'Meses concretos']].map(([v, t]) => `<button type="button" class="${r.frecuencia === v ? 'on' : ''}" data-acc="recCampo" data-c="frecuencia" data-v="${v}">${t}</button>`).join('')}</div>
      <div id="rMeses">${pintaMesesRec()}</div>
      <div class="dos"><label class="campo">Día del mes<input id="rDia" type="number" inputmode="numeric" min="1" max="31" value="${r.dia}"></label>
      <label class="campo">Importe habitual<input id="rImp" inputmode="decimal" value="${String((r.importe || 0).toFixed(2)).replace('.', ',')}"></label></div>
      <label class="check"><input type="checkbox" id="rEst" ${r.estimado ? 'checked' : ''}> El importe cambia de un mes a otro (se muestra como aproximado)</label>
      <div class="dos"><label class="campo">Avisar días antes<input id="rAviso" type="number" inputmode="numeric" min="1" max="28" placeholder="${esc(D.config.avisoDias || 3)}" value="${r.avisoDias || ''}"></label>
      <label class="campo">Coche<select id="rVeh"><option value="">Ninguno</option>${veh.map(v => `<option ${r.vehiculo === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
      <label class="campo">Texto para reconocerlo en el banco<input id="rPat" value="${esc(r.patron)}" placeholder="Ej.: helvetia"></label>
      <label class="check"><input type="checkbox" id="rAct" ${r.activo ? 'checked' : ''}> Activo</label>
      <button class="btn" data-acc="guardaRec">Guardar</button>
      ${nuevo ? '' : `<button class="btn peligro" data-acc="borraRec" data-id="${esc(r.id)}">Borrar</button>`}`);
  }
  function pintaMesesRec() {
    const r = S.edRec;
    if (r.frecuencia === 'mensual') {
      // Meses con otro importe: pagas extra, recibos de invierno…
      const ex = Object.keys(r.importesMes || {}).map(Number).sort((a, b) => a - b);
      return `<div class="sub" style="margin-bottom:8px">Meses con otro importe (por ejemplo, la paga extra de junio y diciembre). Toca el mes y escribe cuánto es en total ese mes.</div>
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${MES3.map((t, i) => `<button type="button" class="mini ${ex.includes(i + 1) ? 'on' : ''}" data-acc="recMesExtra" data-m="${i + 1}">${t}</button>`).join('')}</div>
        ${ex.length ? `<div class="dos" style="margin-top:10px">${ex.map(m => `<label class="campo">${MESES[m - 1]}<input class="rImpMes" data-m="${m}" inputmode="decimal" value="${r.importesMes[m] != null && r.importesMes[m] !== '' ? String(num(r.importesMes[m]).toFixed(2)).replace('.', ',') : ''}" placeholder="Importe de ese mes"></label>`).join('')}</div>` : ''}`;
    }
    return `<div class="sub" style="margin-bottom:8px">Toca los meses en que se paga y escribe su importe</div>
      <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${MES3.map((t, i) => `<button type="button" class="mini ${r.meses.includes(i + 1) ? 'on' : ''}" data-acc="recMes" data-m="${i + 1}">${t}</button>`).join('')}</div>
      ${r.meses.length ? `<div class="dos" style="margin-top:10px">${r.meses.slice().sort((a, b) => a - b).map(m => `<label class="campo">${MESES[m - 1]}<input class="rImpMes" data-m="${m}" inputmode="decimal" value="${r.importesMes[m] != null ? String(num(r.importesMes[m]).toFixed(2)).replace('.', ',') : ''}" placeholder="Importe habitual"></label>`).join('')}</div>` : ''}`;
  }

  function hSugerencias() {
    const lista = sugerencias();
    S.sugs = lista;
    if (!lista.length) return abreHoja('<h2>Sugerencias</h2><div class="vacio">No hay más recibos que sugerir. Puedes añadir otros a mano en Previsión.</div><button class="btn sec" data-acc="cerrarHoja">Cerrar</button>');
    const desc = p => p.frecuencia === 'mensual' ? 'Cada mes, hacia el día ' + p.dia : 'En ' + p.meses.map(m => MES3[m - 1]).join(', ') + ', hacia el día ' + p.dia;
    abreHoja(`<h2>Recibos detectados</h2>
      <div class="sub">Salen de tus movimientos. Acepta los que de verdad se repiten; cambia el nombre para reconocerlos mejor (por ejemplo, «Gasóleo calefacción»).</div>
      ${lista.map((p, i) => `<section class="tarjeta" style="background:#1A1E20;display:flex;flex-direction:column;gap:10px">
        <label class="campo">Nombre<input class="sNom" data-i="${i}" value="${esc(p.nombre)}"></label>
        <div class="sub">${esc(desc(p))} · ${p.veces} cargo(s) · ${p.tipo === 'ingreso' ? 'Ingreso' : esc(p.categoria + ' › ' + p.subcategoria)}<br>
        ${p.frecuencia === 'mensual' ? (p.estimado ? '≈ ' : '') + euros(p.importe) + ' al mes' + (Object.keys(p.importesMes).length ? ' · extras: ' + Object.keys(p.importesMes).map(m => MES3[m - 1] + ' ' + euros(p.importesMes[m])).join(', ') : '') : Object.keys(p.importesMes).map(m => MES3[m - 1] + ' ' + euros(p.importesMes[m])).join(' · ') + ' · ' + euros(p.anual) + ' al año'}</div>
        ${p.tipo === 'gasto' ? `<div class="dos"><select class="sCat campo" data-i="${i}" style="height:40px;border-radius:12px;border:1px solid var(--borde);background:var(--tarjeta2);padding:0 10px">${opcionesCat('gasto', p.categoria)}</select>
          <select class="sSub" data-i="${i}" style="height:40px;border-radius:12px;border:1px solid var(--borde);background:var(--tarjeta2);padding:0 10px">${opcionesSub('gasto', p.categoria, p.subcategoria)}</select></div>` : ''}
        <div class="fila-btns"><button class="mini on" data-acc="aceptaSug" data-i="${i}">Aceptar</button><button class="mini" data-acc="descartaSug" data-i="${i}">Descartar</button></div>
      </section>`).join('')}
      <button class="btn" data-acc="aceptaTodas">Aceptar todas</button>`);
  }

  function hMantenimiento(m, movId) {
    const veh = vehiculos();
    const mov = movId ? D.movs.find(x => x.id === movId) : null;
    if (!veh.length) { navega('coches'); return aviso('Primero escribe el nombre de tus coches'); }
    m = m || { id: '', vehiculo: S.coche || veh[0], fecha: mov ? mov.fecha : hoy(), tipo: mov && mov.subcategoria === 'ITV' ? 'ITV' : 'Revisión', km: '', taller: mov ? mov.nombre : '', importe: mov ? Math.abs(mov.importe) : '', nota: mov ? mov.nota : '', proxima: '', movimiento: movId || '', proximaKm: '', hecho: [], pagoOtro: false };
    S.mantHecho = (m.hecho || []).slice();
    abreHoja(`<h2>${m.id ? 'Mantenimiento' : 'Añadir mantenimiento'}</h2>
      <div class="seg" role="group" aria-label="Coche">${veh.map(v => `<button type="button" class="${m.vehiculo === v ? 'on' : ''}" data-acc="mantVeh" data-v="${esc(v)}">${esc(v)}</button>`).join('')}</div>
      <input type="hidden" id="tVeh" value="${esc(m.vehiculo)}">
      <div class="dos"><label class="campo">Tipo<select id="tTipo">${TIPOS_MANT.map(t => `<option ${t === m.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo">Fecha<input id="tFecha" type="date" value="${esc(m.fecha)}"></label></div>
      <div class="dos"><label class="campo">Kilómetros<input id="tKm" inputmode="numeric" value="${esc(m.km)}"></label>
      <label class="campo">Importe<input id="tImp" inputmode="decimal" value="${m.importe === '' ? '' : String(num(m.importe).toFixed(2)).replace('.', ',')}"></label></div>
      <label class="check"><input type="checkbox" id="tOtro" ${m.pagoOtro ? 'checked' : ''}> Lo pagó otra persona (se queda en el historial, pero no cuenta en tus gastos)</label>
      <label class="campo">Taller<input id="tTaller" value="${esc(m.taller)}"></label>
      <div class="sub">Qué se le hizo (toca los que sean):</div>
      <div class="chips-cat" id="tHecho">${pintaHecho()}</div>
      <label class="campo">Nota<input id="tNota" value="${esc(m.nota)}" placeholder="Ej.: 4 ruedas Michelin"></label>
      <div class="sub" style="margin-top:4px"><b>La próxima vez</b> (lo que llegue antes)</div>
      <div class="dos"><label class="campo">Fecha<input id="tProx" type="date" value="${esc(m.proxima)}"></label>
      <label class="campo">A los kilómetros<input id="tProxKm" inputmode="numeric" value="${esc(m.proximaKm || '')}" placeholder="Ej.: 120000"></label></div>
      <div class="fila-btns"><button type="button" class="mini" data-acc="proxima" data-a="1">+1 año</button><button type="button" class="mini" data-acc="proxima" data-a="2">+2 años</button><button type="button" class="mini" data-acc="proximaKm" data-k="15000">+15.000 km</button><button type="button" class="mini" data-acc="proximaKm" data-k="30000">+30.000 km</button></div>
      <input type="hidden" id="tMov" value="${esc(m.movimiento)}">
      <button class="btn" data-acc="guardaMant" data-id="${esc(m.id)}">Guardar</button>
      ${m.id ? `<button class="btn peligro" data-acc="borraMant" data-id="${esc(m.id)}">Borrar</button>` : ''}`);
  }

  function pintaHecho() {
    const extra = (S.mantHecho || []).filter(t => !TRABAJOS.includes(t));
    return TRABAJOS.concat(extra).map(t => `<button type="button" class="mini ${S.mantHecho.includes(t) ? 'on' : ''}" data-acc="mantHecho" data-t="${esc(t)}">${esc(t)}</button>`).join('');
  }
  function hKmCoche(v) {
    const kc = kmCoche(v);
    abreHoja(`<h2>Kilómetros del ${esc(v)}</h2>
      <div class="sub">Mira el cuentakilómetros y escribe lo que marca hoy. Con dos datos separados unos meses, Prévium calcula cuántos haces al año.</div>
      <label class="campo">Kilómetros hoy<input id="kmHoy" inputmode="numeric" value="${kc ? Math.round(kc.estimado) : ''}"></label>
      <button class="btn" data-acc="guardaKm" data-v="${esc(v)}">Guardar</button>`);
  }
  function hDesglose() {
    if (oculto()) return aviso('Cantidades ocultas: toca el ojo para verlas');
    const p = previstoFinMes();
    const linea = (t, v, cl) => `<div class="fila"><span class="cuerpo"><span class="tit envuelve">${t}</span></span><span class="imp ${cl || ''}">${v}</span></div>`;
    abreHoja(`<h2>Cuánto te quedará a fin de mes</h2>
      <div class="sub">Lo que tienes hoy, más lo que te falta por cobrar, menos los recibos que faltan y lo que sueles gastar en el día a día.</div>
      <section class="tarjeta lista" style="background:#1A1E20">
        ${linea('Saldo de tus cuentas' + (p.desde ? ' <span class="sub">(datos hasta el ' + fechaCorta(p.desde) + ')</span>' : ''), euros(p.saldo))}
        ${linea('Ingresos fijos que faltan', euros(p.ingresos, true), 'pos')}
        ${linea('Recibos que faltan', euros(-p.recibos, true))}
        ${linea('Gasto del día a día estimado <span class="sub">(' + euros(p.diario) + ' al día × ' + p.dias + ' días)</span>', euros(-p.estimadoVar, true))}
        ${linea('<b>Previsto</b>', '<b>' + euros(p.total) + '</b>')}
      </section>
      ${p.falta.length ? `<div class="banda">Sin el saldo de ${p.falta.map(c => esc(c.nombre)).join(' y ')}, la cifra no es completa.</div>` : ''}
      <div class="sub">El gasto del día a día es la media de los últimos 90 días sin contar recibos ni traspasos.</div>
      ${p.pend.length ? `<section class="tarjeta lista" style="background:#1A1E20"><div class="t-cab"><h2 style="font-size:15px">Lo que falta este mes</h2></div>${p.pend.map(filaOcu).join('')}</section>` : ''}
      <button class="btn sec" data-acc="cerrarHoja">Cerrar</button>`);
  }

  function hCuenta(c) {
    const nueva = !c;
    c = c || { id: '', nombre: '', clase: 'ahorro', saldoBase: null, fechaBase: '' };
    const s = c.id ? saldoCuenta(c) : null;
    abreHoja(`<h2>${nueva ? 'Nueva cuenta' : esc(c.nombre)}</h2>
      <label class="campo">Nombre<input id="cNom" value="${esc(c.nombre)}" placeholder="Ej.: Cuenta Naranja"></label>
      <label class="campo">Tipo<select id="cClase"><option value="corriente" ${c.clase !== 'ahorro' ? 'selected' : ''}>Corriente (cuenta en el saldo de hoy)</option><option value="ahorro" ${c.clase === 'ahorro' ? 'selected' : ''}>Ahorro (no cuenta en el saldo de hoy)</option></select></label>
      <label class="campo">Saldo actual, tal como lo ves hoy en el banco<input id="cSaldo" inputmode="decimal" value="${s != null ? String(s.toFixed(2)).replace('.', ',') : ''}" placeholder="0,00"></label>
      <div class="sub">Desde hoy, Prévium suma y resta lo que importes con fecha posterior.</div>
      <button class="btn" data-acc="guardaCuenta" data-id="${esc(c.id)}">Guardar</button>
      ${!nueva && D.cuentas.length > 1 ? `<section class="tarjeta" style="background:#1A1E20;display:flex;flex-direction:column;gap:10px">
        <h2 style="font-size:15px">¿Es la misma cuenta que otra?</h2>
        <div class="sub">Si esta cuenta y otra son en realidad la misma (por ejemplo, una que importabas por Excel y la que llega del banco), únelas: los movimientos repetidos se quitan y queda una sola.</div>
        <label class="campo">Unir «${esc(c.nombre)}» con<select id="cUnir"><option value="">— Elige la cuenta que se queda —</option>${D.cuentas.filter(x => x.id !== c.id).map(x => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('')}</select></label>
        <button class="btn sec" data-acc="unirCuentas" data-id="${esc(c.id)}">Unir</button>
      </section>` : ''}`);
  }

  // Une dos cuentas que son la misma: los movimientos de «origen» pasan a «destino», sin repetir los que ya estaban.
  async function uneCuentas(origenId, destinoId) {
    const origen = cuenta(origenId), destino = cuenta(destinoId);
    if (!origen || !destino) return { repetidos: 0, movidos: 0 };
    const usados = new Set(), borrar = [], mover = [];
    D.movs.filter(m => m.cuenta === origenId).sort((a, b) => a.fecha < b.fecha ? -1 : 1).forEach(m => {
      const igual = D.movs.find(x => x.cuenta === destinoId && !usados.has(x.id) && Math.abs(x.importe - m.importe) < 0.005 && Math.abs(difDias(x.fecha, m.fecha)) <= 2);
      if (igual) {
        usados.add(igual.id); borrar.push(m.id);
        if (m.nota && !igual.nota) { igual.nota = m.nota; mover.push(igual); }
      } else { m.cuenta = destinoId; mover.push(m); }
    });
    D.movs = D.movs.filter(m => !borrar.includes(m.id));
    // El saldo más reciente es el bueno (normalmente el que llega del banco).
    if (origen.saldoBase != null && (!destino.fechaBase || origen.fechaBase >= destino.fechaBase)) Object.assign(destino, { saldoBase: origen.saldoBase, fechaBase: origen.fechaBase });
    D.recs.forEach(r => { if (r.cuenta === origenId) { r.cuenta = destinoId; encola('Recurrentes', [filaRec(r)]); } });
    D.cuentas = D.cuentas.filter(c => c.id !== origenId);
    const bc = await PB.config();
    bc.sesiones.forEach(se => se.cuentas.forEach(cu => { if (cu.cuenta === origenId) cu.cuenta = destinoId; }));
    await PB.guardaConfig(bc);
    const fm = Object.assign({}, D.config.formatos || {}); let cambia = false;
    Object.keys(fm).forEach(k => { if (fm[k].cuenta === origenId) { fm[k].cuenta = destinoId; cambia = true; } });
    if (cambia) guardaConfig('formatos', fm);
    encolaBorrar('Movimientos', borrar);
    encola('Movimientos', mover);
    encolaBorrar('Cuentas', [origenId]);
    encola('Cuentas', [destino]);
    return { repetidos: borrar.length, movidos: mover.length };
  }

  // ---------- Importación ----------
  let cargaXLSX;
  function lectorExcel() {
    return cargaXLSX || (cargaXLSX = new Promise((ok, mal) => {
      if (window.XLSX) return ok(window.XLSX);
      const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js';
      s.onload = () => ok(window.XLSX); s.onerror = () => { cargaXLSX = null; mal(new Error('No se pudo cargar el lector de Excel')); };
      document.head.appendChild(s);
    }));
  }
  function hImportar() {
    abreHoja(`<h2>Importar extractos</h2>
      <div class="sub">Sube los archivos de movimientos tal como los descargas de tu banco, en Excel o CSV (puedes elegir varios a la vez). Lo que ya estaba no se duplica, y el número de tarjeta no se guarda nunca.</div>
      <label class="btn" style="cursor:pointer">${ICO.importar} Elegir archivos<input id="fArch" type="file" accept=".xls,.xlsx,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple class="sr"></label>
      <div id="impRes"></div>`);
    $('#fArch').onchange = async e => {
      const files = [...e.target.files];
      if (!files.length) return;
      $('#impRes').innerHTML = '<div class="vacio">Leyendo…</div>';
      try {
        const lecturas = [];
        for (const f of files) {
          let filas;
          try { filas = await leeArchivo(f); } catch (err) { lecturas.push({ archivo: f.name, error: 'No se puede leer este archivo: ' + err.message }); continue; }
          lecturas.push(leeConFormato(filas, f.name));
        }
        S.lecturas = lecturas;
        preparaImportacion(lecturas);
      } catch (err) { $('#impRes').innerHTML = `<div class="banda">${esc(err.message)}</div>`; }
    };
  }
  async function leeArchivo(f) {
    const buf = new Uint8Array(await f.arrayBuffer());
    const esTexto = /\.(csv|txt)$/i.test(f.name) || /^text\//.test(f.type);
    if (esTexto) {
      let t = new TextDecoder('utf-8').decode(buf);
      if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(buf);
      return P.leeCSV(t);
    }
    const X = await lectorExcel();
    const wb = X.read(buf, { type: 'array', cellDates: false, raw: true });
    return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
  }
  // Usa las columnas que el usuario eligió para este formato, si ya lo hizo antes.
  function leeConFormato(filas, archivo, mapaManual, cuentaManual) {
    let r;
    try {
      const det = P.columnas(filas);
      const firmaCab = P.hash(det.cabecera.map(c => P.normaliza(c)).join('|') + '|' + det.cabecera.length);
      const guardado = (D.config.formatos || {})[firmaCab];
      const mapa = mapaManual || (guardado && guardado.mapa) || undefined;
      const c = cuentaManual || (guardado && guardado.cuenta && mapa ? cuenta(guardado.cuenta) : null);
      r = P.leeExtracto(filas, mapa, c ? { id: c.id, nombre: c.nombre } : null);
    } catch (err) {
      const det = P.columnas(filas);
      r = { error: err.message, generico: true, mapa: det.mapa, cabecera: det.cabecera, movs: [] };
    }
    return Object.assign(r, { archivo, filas });
  }
  function pintaBancos(q) {
    const n = P.normaliza(q);
    const l = (S.bancos || []).filter(b => !n || P.normaliza(b.nombre).includes(n)).slice(0, 40);
    return l.map(b => `<button class="fila" data-acc="eligeBanco" data-b="${esc(b.nombre)}"><span class="cuerpo"><span class="tit">${esc(b.nombre)}</span></span>${ICO.der}</button>`).join('') || '<div class="vacio">Sin resultados</div>';
  }
  function opcionesCuenta(l) {
    const lista = D.cuentas.slice().sort((a, b) => a.orden - b.orden);
    const ops = lista.map(c => `<option value="${esc(c.id)}" ${c.id === l.cuentaId ? 'selected' : ''}>${esc(c.nombre)}${c.clase === 'ahorro' ? ' (ahorro)' : ''}</option>`);
    if (!cuenta(l.cuentaId)) ops.unshift(`<option value="${esc(l.cuentaId)}" selected>${esc(l.cuentaNombre)} (nueva)</option>`);
    ops.push('<option value="__otra">Otra cuenta nueva…</option>');
    return ops.join('');
  }
  function preparaImportacion(lecturas) {
    const ids = new Set(D.movs.map(m => m.id));
    const provisionales = D.movs.filter(m => m.estado === 'provisional');
    const usados = new Set();
    const plan = { nuevos: [], unidos: [], cuentasNuevas: [], saldos: {}, titulares: [] };
    lecturas.filter(l => !l.error && l.movs.length).forEach(l => {
      if (l.titular && !(D.config.titulares || []).includes(l.titular)) plan.titulares.push(l.titular);
      if (!cuenta(l.cuentaId) && !plan.cuentasNuevas.some(c => c.id === l.cuentaId)) plan.cuentasNuevas.push({ id: l.cuentaId, nombre: l.cuentaNombre, clase: 'corriente', saldoBase: null, fechaBase: '', orden: D.cuentas.length + plan.cuentasNuevas.length });
      // Saldo del extracto (BBVA lo trae): el del movimiento más reciente, primera fila de ese día.
      const conSaldo = l.movs.filter(m => m.saldo != null);
      if (conSaldo.length) {
        const max = conSaldo.reduce((u, m) => m.fecha > u ? m.fecha : u, '');
        const ref = conSaldo.find(m => m.fecha === max);
        const c = cuenta(l.cuentaId);
        if (!c || !c.fechaBase || max >= c.fechaBase) plan.saldos[l.cuentaId] = { saldoBase: ref.saldo, fechaBase: max };
      }
      l.nuevos = 0; l.repetidos = 0;
      l.movs.forEach(m => {
        if (ids.has(m.huella)) { l.repetidos++; return; }
        // Ya llegó por la conexión con el banco (mismo importe, ±2 días): no se duplica.
        const delBanco = D.movs.find(x => String(x.id).startsWith('eb-') && x.cuenta === l.cuentaId && !usados.has(x.id) && Math.abs(x.importe - m.importe) < 0.005 && Math.abs(difDias(x.fecha, m.fecha)) <= 2);
        if (delBanco) { usados.add(delBanco.id); l.repetidos++; return; }
        ids.add(m.huella); l.nuevos++;
        const nm = { id: m.huella, cuenta: m.cuenta, fecha: m.fecha, nombre: m.nombre, concepto: m.concepto, detalle: m.detalle, importe: m.importe, tipo: '', categoria: '', subcategoria: '', nota: '', estado: 'importado', recurrente: '', creado: hoy(), bancoCat: m.bancoCat, extra: m.extra };
        Object.assign(nm, categoriza(nm, l.titular));
        delete nm.regla;
        // ¿Lo habías apuntado a mano? Mismo importe y como mucho 4 días de diferencia.
        const p = provisionales.find(x => !usados.has(x.id) && Math.abs(x.importe - nm.importe) < 0.005 && Math.abs(difDias(x.fecha, nm.fecha)) <= 4 && (!x.cuenta || x.cuenta === nm.cuenta));
        if (p) { usados.add(p.id); plan.unidos.push(p.id); Object.assign(nm, { tipo: p.tipo, categoria: p.categoria, subcategoria: p.subcategoria, nota: p.nota }); }
        delete nm.bancoCat; delete nm.extra;
        plan.nuevos.push(nm);
      });
    });
    S.plan = plan;
    const falta = plan.cuentasNuevas.concat(D.cuentas).filter(c => c.saldoBase == null && !plan.saldos[c.id] && c.clase !== 'ahorro');
    const rango = l => { const f = l.movs.map(m => m.fecha).sort(); return fechaCorta(f[0]) + ' ' + f[0].slice(0, 4) + ' – ' + fechaCorta(f[f.length - 1]) + ' ' + f[f.length - 1].slice(0, 4); };
    const selCol = (i, campo, v, vacio) => `<label class="campo">${campo}<select class="mapCol" data-i="${i}" data-c="${campo}">${vacio ? '<option value="-1">—</option>' : ''}${lecturas[i].cabecera.map((c, k) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
    $('#impRes').innerHTML = `<section class="tarjeta lista" style="background:#1A1E20">
      ${lecturas.map(l => l.error && !l.cabecera ? `<div class="fila"><span class="cuerpo"><span class="tit">${esc(l.archivo)}</span><span class="sub aviso" style="display:block">${esc(l.error)}</span></span></div>`
        : (l.error || !l.movs.length) ? `<div class="fila"><span class="cuerpo"><span class="tit">${esc(l.archivo)}</span><span class="sub aviso" style="display:block">${esc(l.error || 'No salen movimientos con estas columnas')}: elige las columnas abajo.</span></span></div>`
        : `<div class="fila" style="flex-wrap:wrap"><span class="cuerpo"><span class="tit">${esc(l.archivo)}</span><span class="sub" style="display:block">${rango(l)} · ${l.repetidos} ya estaban</span></span><span class="imp pos">${l.nuevos} nuevos</span>
            <label class="campo" style="width:100%">Cuenta<select class="impCta" data-i="${lecturas.indexOf(l)}">${opcionesCuenta(l)}</select></label>
            ${!cuenta(l.cuentaId) ? `${!l.generico ? `<label class="campo" style="width:100%">Nombre de esta cuenta<input class="impNomCta" data-id="${esc(l.cuentaId)}" value="${esc(l.cuentaNombre)}"></label>` : ''}
              <label class="campo" style="width:100%">Tipo de cuenta<select class="impClase" data-id="${esc(l.cuentaId)}"><option value="corriente">Corriente (cuenta en el saldo de hoy)</option><option value="ahorro">Ahorro (no cuenta en el saldo de hoy)</option></select></label>` : ''}</div>`).join('')}
      </section>
      ${lecturas.map((l, i) => l.generico && l.cabecera ? `<section class="tarjeta" style="background:#1A1E20;display:flex;flex-direction:column;gap:10px">
        <div class="t-cab"><h2 style="font-size:15px">${esc(l.archivo)}</h2></div>
        <div class="sub">Banco sin formato conocido: comprueba qué columna es cada cosa. Prévium lo recordará para la próxima vez.</div>
        ${!cuenta(l.cuentaId) && l.movs.length ? `<label class="campo">Nombre de esta cuenta<input class="impNomCta" data-id="${esc(l.cuentaId)}" value="${esc(l.cuentaNombre === 'Cuenta' ? '' : l.cuentaNombre)}" placeholder="Ej.: Caja Rural"></label>` : ''}
        <div class="dos">${selCol(i, 'Fecha', l.mapa.fecha)}${selCol(i, 'Concepto', (l.mapa.conceptos || [])[0])}</div>
        <div class="dos">${l.mapa.importe >= 0 || (l.mapa.cargo < 0 && l.mapa.abono < 0) ? selCol(i, 'Importe', l.mapa.importe, true) + selCol(i, 'Saldo', l.mapa.saldo, true) : selCol(i, 'Cargo', l.mapa.cargo, true) + selCol(i, 'Abono', l.mapa.abono, true)}</div>
        <div class="fila-btns"><button class="mini" data-acc="cambiaModo" data-i="${i}">${l.mapa.importe >= 0 || (l.mapa.cargo < 0 && l.mapa.abono < 0) ? 'Mi banco separa cargos y abonos' : 'Mi banco usa una sola columna de importe'}</button></div>
        ${l.movs.length ? `<div class="sub">Ejemplo: ${esc(fechaCorta(l.movs[0].fecha))} · ${esc(l.movs[0].nombre)} · ${euros(l.movs[0].importe, true)}</div>` : ''}
      </section>` : '').join('')}
      ${plan.unidos.length ? `<div class="sub ok">${plan.unidos.length} apunte(s) tuyos se unen con su movimiento del banco.</div>` : ''}
      ${falta.map(c => `<label class="campo">Saldo actual de ${esc(c.nombre)} (este banco no lo trae en el archivo)<input class="impSaldo" data-id="${esc(c.id)}" inputmode="decimal" placeholder="Opcional: ponlo ahora o luego en Ajustes"></label>`).join('')}
      ${plan.nuevos.length ? `<button class="btn" data-acc="guardaImport">Guardar ${plan.nuevos.length} movimientos</button>` : '<div class="vacio">No hay nada nuevo que guardar.</div>'}`;
  }
  async function guardaImportacion() {
    const plan = S.plan; if (!plan) return;
    const btn = document.querySelector('[data-acc="guardaImport"]'); if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
    document.querySelectorAll('.impNomCta').forEach(i => { const c = plan.cuentasNuevas.find(x => x.id === i.dataset.id); if (c && i.value.trim()) c.nombre = i.value.trim(); });
    document.querySelectorAll('.impClase').forEach(i => { const c = plan.cuentasNuevas.find(x => x.id === i.dataset.id); if (c) c.clase = i.value; });
    plan.cuentasNuevas.forEach(c => D.cuentas.push(c));
    const formatos = Object.assign({}, D.config.formatos || {});
    let nuevosFormatos = false;
    (S.lecturas || []).filter(l => l.generico && l.movs.length).forEach(l => { formatos[l.firma] = { mapa: l.mapa, cuenta: l.cuentaId }; nuevosFormatos = true; });
    if (nuevosFormatos) guardaConfig('formatos', formatos);
    Object.keys(plan.saldos).forEach(id => Object.assign(cuenta(id), plan.saldos[id]));
    document.querySelectorAll('.impSaldo').forEach(i => { if (i.value.trim()) Object.assign(cuenta(i.dataset.id), { saldoBase: num(i.value), fechaBase: hoy() }); });
    if (plan.titulares.length) guardaConfig('titulares', (D.config.titulares || []).concat(plan.titulares));
    D.movs = D.movs.filter(m => !plan.unidos.includes(m.id)).concat(plan.nuevos);
    enlazaRecurrentes(plan.nuevos);
    encolaBorrar('Movimientos', plan.unidos);
    encola('Movimientos', plan.nuevos);
    encola('Cuentas', D.cuentas);
    S.plan = null;
    await persiste();
    cierraHoja();
    pinta();
    aviso(plan.nuevos.length + ' movimientos importados');
    await guarda();
    if (sugerencias().length) setTimeout(hSugerencias, 350);
  }

  // ---------- Conexión con el banco ----------
  const volverA = () => location.origin + location.pathname;
  async function bandaBanco() {
    const c = await PB.config();
    const hoyMs = Date.now();
    const avisos = c.sesiones.map(se => {
      const dias = se.hasta ? Math.floor((Date.parse(se.hasta) - hoyMs) / 86400000) : 999;
      if (se.caducada || dias < 0) return { se, txt: 'El permiso de ' + se.banco + ' ha caducado: los movimientos ya no llegan solos.' };
      if (dias <= 10) return { se, txt: 'El permiso de ' + se.banco + ' caduca en ' + dias + ' día(s).' };
      return null;
    }).filter(Boolean);
    S.avisosBanco = avisos;
    S.hayBanco = c.sesiones.some(se => !se.caducada && !(se.hasta && Date.parse(se.hasta) < hoyMs));
    if (c.errorCors && !c.proxy) S.avisosBanco.push({ cors: true, txt: 'Tu banco no deja conectar directamente: falta el intermediario (te lo explica Claude).' });
  }
  function htmlAvisosBanco() {
    return (S.avisosBanco || []).map(a => `<div class="banda"><span>${esc(a.txt)}</span>${a.se ? `<button class="mini on" data-acc="renuevaBanco" data-b="${esc(a.se.banco)}">Renovar</button>` : `<button class="mini" data-acc="ir" data-v="ajustes">Ver</button>`}</div>`).join('');
  }

  async function procesaVueltaBanco(v) {
    if (v.error) { aviso('El banco no dio el permiso: ' + v.error); return; }
    try {
      aviso('Conectando con tu banco…');
      const se = await PB.completaPermiso(v.code, v.state);
      hAsignaCuentas(se, true);
    } catch (e) { aviso(e.message); }
  }

  // A qué cuenta de Prévium va cada cuenta del banco.
  async function hAsignaCuentas(se, nuevo) {
    const lista = D.cuentas.slice().sort((a, b) => a.orden - b.orden);
    const sugerida = cu => {
      if (cu.cuenta) return cu.cuenta;
      const porNum = lista.find(c => cu.iban4 && c.id.endsWith(cu.iban4));
      if (porNum) return porNum.id;
      const mismoBanco = lista.filter(c => P.normaliza(c.nombre).includes(P.normaliza(se.banco).split(' ')[0]) || c.id.startsWith(P.normaliza(se.banco).split(' ')[0]));
      if (mismoBanco.length === 1 && se.cuentas.length === 1) return mismoBanco[0].id;
      return mismoBanco.length ? '' : '__ctaNueva'; // con dudas, que elija la persona
    };
    abreHoja(`<h2>${nuevo ? 'Conectado con ' + esc(se.banco) : 'Cuentas de ' + esc(se.banco)}</h2>
      <div class="sub">Elige a qué cuenta de Prévium va cada una. Si ya importabas su extracto, elige esa misma: Prévium seguirá desde el último movimiento sin duplicar.</div>
      ${se.cuentas.map((cu, i) => `<section class="tarjeta" style="background:#1A1E20;display:flex;flex-direction:column;gap:10px">
        <div class="tit" style="font-size:15px">${esc(cu.nombre || 'Cuenta')}${cu.iban4 ? ' ···' + esc(cu.iban4) : ''}</div>
        <label class="campo">En Prévium<select class="asCta" data-i="${i}">
          <option value="" ${sugerida(cu) === '' ? 'selected' : ''} disabled>— Elige —</option>
          ${lista.map(c => `<option value="${esc(c.id)}" ${sugerida(cu) === c.id ? 'selected' : ''}>${esc(c.nombre)}${c.clase === 'ahorro' ? ' (ahorro)' : ''}</option>`).join('')}
          <option value="__ctaNueva" ${sugerida(cu) === '__ctaNueva' ? 'selected' : ''}>Nueva cuenta corriente</option>
          <option value="__ctaAhorro">Nueva cuenta de ahorro</option>
          <option value="__no" ${cu.cuenta === '__no' ? 'selected' : ''}>No traer esta cuenta</option></select></label>
      </section>`).join('')}
      <button class="btn" data-acc="guardaAsignacion" data-id="${esc(se.id)}">Guardar y traer movimientos</button>`);
  }

  let sincronizando = null;
  async function sincronizaBanco(manual) {
    if (sincronizando) return sincronizando;
    sincronizando = (async () => {
      const c = await PB.config();
      if (!c.sesiones.length) { if (manual) aviso('No hay ningún banco conectado'); return; }
      // Tras llegar al límite diario del banco, no se insiste (cada intento cuenta).
      if (c.limiteHasta && Date.now() < c.limiteHasta && !manual) return;
      let total = 0, errores = [];
      for (const se of c.sesiones) {
        if (se.caducada) continue;
        for (const cu of se.cuentas) {
          if (!cu.cuenta || cu.cuenta === '__no' || !cuenta(cu.cuenta)) continue;
          try {
            // Desde la última sincronización (con 5 días de margen) o, la primera vez, desde el último movimiento importado de esa cuenta.
            const ultimoArchivo = D.movs.filter(m => m.cuenta === cu.cuenta && !String(m.id).startsWith('eb-') && m.estado !== 'provisional').reduce((u, m) => m.fecha > u ? m.fecha : u, '');
            const desde = cu.ultima ? sumaDias(cu.ultima, -5) : (ultimoArchivo ? sumaDias(ultimoArchivo, 1) : sumaDias(hoy(), -365));
            const txs = await PB.movimientos(cu.uid, cu.separarDe ? sumaDias(hoy(), -365) : desde);
            let movs = txs.map(t => PB.aMovimiento(t, cu.cuenta, P.hash)).filter(Boolean);
            if (cu.separarDe) { const r = separaMovimientos(movs, cu.separarDe, cu.cuenta); movs = r.resto; total += r.movidos; delete cu.separarDe; }
            total += integraMovimientos(movs, ultimoArchivo);
            const sal = await PB.saldo(cu.uid);
            if (sal != null) { Object.assign(cuenta(cu.cuenta), { saldoBase: sal, fechaBase: hoy() }); encola('Cuentas', [cuenta(cu.cuenta)]); }
            cu.ultima = hoy();
          } catch (e) {
            if (e.codigo === 'LIMITE') { c.limiteHasta = Date.now() + 12 * 3600000; errores.push(se.banco + ': ' + e.message); break; }
            if (e.codigo === 'CADUCADA') { se.caducada = true; errores.push('El permiso de ' + se.banco + ' ha caducado'); break; }
            if (e.codigo === 'CORS') c.errorCors = true;
            errores.push(se.banco + ': ' + e.message);
          }
        }
      }
      c.ultima = Date.now(); await PB.guardaConfig(c);
      await bandaBanco();
      await persiste(); pinta();
      if (errores.length) aviso(errores[0]);
      else if (manual || total) aviso(total ? total + ' movimiento(s) nuevos del banco' : 'Todo al día');
      if (total || cola.length) guarda();
    })();
    try { await sincronizando; } finally { sincronizando = null; }
  }

  // Pasa a «destino» los movimientos de «origen» que en realidad son de esta cuenta del banco (mismo importe, ±2 días).
  function separaMovimientos(movs, origen, destino) {
    const usados = new Set(), cambiados = [], resto = [];
    movs.forEach(m => {
      const x = D.movs.find(x => x.cuenta === origen && !usados.has(x.id) && Math.abs(x.importe - m.importe) < 0.005 && Math.abs(difDias(x.fecha, m.fecha)) <= 2);
      if (x) { usados.add(x.id); x.cuenta = destino; cambiados.push(x); } else resto.push(m);
    });
    encola('Movimientos', cambiados);
    return { movidos: cambiados.length, resto };
  }
  // Añade movimientos que llegan del banco: sin repetir lo que ya entró por archivo, uniendo lo apuntado a mano y categorizando.
  function integraMovimientos(movs, ultimoArchivo) {
    const ids = new Set(D.movs.map(m => m.id));
    const usados = new Set();
    const nuevos = [], unidos = [];
    movs.forEach(m => {
      if (ids.has(m.id)) return;
      // Coincide con uno que ya vino en un extracto (mismo importe, ±2 días): se salta.
      if (D.movs.some(x => x.cuenta === m.cuenta && !String(x.id).startsWith('eb-') && x.estado !== 'provisional' && !usados.has(x.id) && Math.abs(x.importe - m.importe) < 0.005 && Math.abs(difDias(x.fecha, m.fecha)) <= 2 && (usados.add(x.id) || true))) return;
      ids.add(m.id);
      const nm = Object.assign({ nombre: P.nombreVisible(m.concepto, m.detalle), nota: '', estado: 'importado', recurrente: '', creado: hoy() }, m);
      Object.assign(nm, categoriza(nm)); delete nm.regla;
      const p = D.movs.find(x => x.estado === 'provisional' && !usados.has(x.id) && Math.abs(x.importe - nm.importe) < 0.005 && Math.abs(difDias(x.fecha, nm.fecha)) <= 4 && (!x.cuenta || x.cuenta === nm.cuenta));
      if (p) { usados.add(p.id); unidos.push(p.id); Object.assign(nm, { tipo: p.tipo, categoria: p.categoria, subcategoria: p.subcategoria, nota: p.nota }); }
      nuevos.push(nm);
    });
    if (!nuevos.length) return 0;
    D.movs = D.movs.filter(m => !unidos.includes(m.id)).concat(nuevos);
    enlazaRecurrentes(nuevos);
    encolaBorrar('Movimientos', unidos);
    encola('Movimientos', nuevos);
    return nuevos.length;
  }

  async function hConfigBanco() {
    const c = await PB.config();
    const hay = await PB.hayClave();
    abreHoja(`<h2>Configurar la conexión</h2>
      <div class="sub">Datos de tu aplicación en Enable Banking. La clave se guarda solo en este móvil y no se puede volver a leer.</div>
      <label class="campo">ID de la aplicación<input id="ebApp" value="${esc(c.appId)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"></label>
      <label class="campo">Clave privada (archivo .pem)${hay ? ' · <span class="ok">ya guardada</span>' : ''}<input id="ebPem" type="file" accept=".pem,application/x-pem-file,text/plain" style="padding:10px 14px;height:auto"></label>
      <label class="campo">Intermediario (solo si la app te lo pide)<input id="ebProxy" type="url" value="${esc(c.proxy || '')}" placeholder="https://….workers.dev"></label>
      <button class="btn" data-acc="guardaConfigBanco">Guardar</button>`);
  }

  // ---------- Acciones ----------
  function leeCatSub() { return { tipo: $('#mTipo').value, categoria: $('#mCat').value, subcategoria: $('#mSub').value }; }
  function recogeRec() {
    const r = S.edRec;
    r.nombre = $('#rNom').value.trim(); Object.assign(r, leeCatSub());
    r.dia = Math.min(31, Math.max(1, parseInt($('#rDia').value) || 1));
    r.importe = num($('#rImp').value); r.estimado = $('#rEst').checked;
    r.avisoDias = parseInt($('#rAviso').value) || 0; r.vehiculo = $('#rVeh').value; r.patron = $('#rPat').value.trim(); r.activo = $('#rAct').checked;
    document.querySelectorAll('.rImpMes').forEach(i => { r.importesMes[i.dataset.m] = i.value.trim() ? num(i.value) : ''; });
    return r;
  }
  const filaRec = r => Object.assign({}, r, { meses: JSON.stringify(r.meses || []), importesMes: JSON.stringify(r.importesMes || {}), ajustes: JSON.stringify(r.ajustes || {}), estimado: String(!!r.estimado), activo: String(!!r.activo) });

  // Pestañas: se sustituyen entre sí; Buscar, Ajustes y Recibos se apilan. El botón «atrás» siempre deshace.
  const PESTANAS = ['inicio', 'prevision', 'estadisticas', 'coches'];
  function navega(v) {
    const st = history.state || { prof: 0 };
    const prof = st.prof || 0;
    if (v === 'inicio') { if (prof > 0) history.go(-prof); else { S.vista = 'inicio'; pinta(); } return; }
    if (PESTANAS.includes(v) && PESTANAS.includes(S.vista) && prof > 0) history.replaceState({ v, prof }, '');
    else history.pushState({ v, prof: prof + 1 }, '');
    S.vista = v; pinta();
  }
  const ACC = {
    ir(el) {
      const v = el.dataset.v;
      if (v === S.vista) { window.scrollTo(0, 0); return; }
      if (el.dataset.foco) S.enfocaBusca = true;
      navega(v);
    },
    atras() { history.back(); },
    cerrarHoja() { cierraHoja(); },
    reintentar() { descarga(); },
    desglose: hDesglose,
    nuevo(el) { hNuevo(el.dataset.tipo); },
    importar: hImportar,
    guardaImport: guardaImportacion,
    deshacer() {
      const fn = S.deshacer; if (!fn) return;
      S.deshacer = null; fn();
      $('#toast').classList.add('oculto');
      pinta(); aviso('Deshecho'); guarda();
    },
    configBanco: hConfigBanco,
    async guardaConfigBanco() {
      const c = await PB.config();
      c.appId = $('#ebApp').value.trim().replace(/\.pem$/i, '').trim(); c.proxy = $('#ebProxy').value.trim().replace(/\s+/g, ''); if (c.proxy && !/^https?:\/\//i.test(c.proxy)) c.proxy = 'https://' + c.proxy; c.proxy = c.proxy.replace(/^(https:\/\/[^\/]+).*$/i, '$1'); delete c.errorCors;
      const f = $('#ebPem').files[0];
      try {
        if (f) await PB.guardaClave(await f.text());
        if (!c.appId) return aviso('Falta el ID de la aplicación');
        if (!(await PB.hayClave())) return aviso('Falta el archivo .pem');
        await PB.guardaConfig(c);
        cierraHoja(); aviso('Configuración guardada'); await bandaBanco(); pinta();
      } catch (e) { aviso(e.message); }
    },
    async vinculaBanco() {
      abreHoja('<h2>Conectar un banco</h2><div class="vacio">Buscando bancos…</div>');
      try {
        S.bancos = await PB.bancos();
        abreHoja(`<h2>Conectar un banco</h2><div class="sub">Elige tu banco. Te llevará a su página para que des el permiso con tus claves; Prévium no las ve.</div>
          <label class="campo">Buscar<input id="qBanco" placeholder="BBVA, ING…" autocomplete="off"></label>
          <div id="lBancos" style="display:flex;flex-direction:column">${pintaBancos('')}</div>`);
        $('#qBanco').oninput = e => { $('#lBancos').innerHTML = pintaBancos(e.target.value); };
      } catch (e) {
        if (e.codigo === 'CORS') { const c = await PB.config(); c.errorCors = true; await PB.guardaConfig(c); }
        abreHoja(`<h2>Conectar un banco</h2><div class="banda">${esc(e.message)}</div><button class="btn sec" data-acc="cerrarHoja">Cerrar</button>`);
      }
    },
    async eligeBanco(el) {
      const b = (S.bancos || []).find(x => x.nombre === el.dataset.b);
      if (!b) return;
      el.disabled = true; el.textContent = 'Abriendo ' + b.nombre + '…';
      try { location.href = await PB.iniciaPermiso(b, volverA()); }
      catch (e) { el.disabled = false; aviso(e.message); }
    },
    async renuevaBanco(el) {
      try {
        if (!S.bancos) S.bancos = await PB.bancos();
        const b = S.bancos.find(x => x.nombre === el.dataset.b) || { nombre: el.dataset.b, pais: 'ES', maxDias: 180 };
        aviso('Abriendo ' + b.nombre + '…');
        location.href = await PB.iniciaPermiso(b, volverA());
      } catch (e) { aviso(e.message); }
    },
    async cuentasBanco(el) { const c = await PB.config(); const se = c.sesiones.find(x => x.id === el.dataset.id); if (se) hAsignaCuentas(se, false); },
    async guardaAsignacion(el) {
      const c = await PB.config(); const se = c.sesiones.find(x => x.id === el.dataset.id); if (!se) return;
      if ([...document.querySelectorAll('.asCta')].some(s => !s.value)) return aviso('Elige a qué cuenta va cada una');
      document.querySelectorAll('.asCta').forEach(s => {
        const cu = se.cuentas[+s.dataset.i];
        const antes = cu.cuenta;
        if (s.value === '__ctaNueva' || s.value === '__ctaAhorro') {
          let id = 'eb-' + P.normaliza(se.banco).split(' ')[0] + (cu.iban4 ? '-' + cu.iban4 : '-' + uid().slice(-4));
          // Si ya existe una cuenta con ese identificador (por ejemplo, la que se quedó al unir), la nueva lleva otro.
          if (cuenta(id)) id += '-' + uid().slice(-4);
          if (!cuenta(id)) D.cuentas.push({ id, nombre: se.banco + (cu.iban4 ? ' ···' + cu.iban4 : '') + (s.value === '__ctaAhorro' ? ' (ahorro)' : ''), clase: s.value === '__ctaAhorro' ? 'ahorro' : 'corriente', saldoBase: null, fechaBase: '', orden: D.cuentas.length });
          cu.cuenta = id;
        } else cu.cuenta = s.value;
        // Si esta cuenta del banco iba a otra cuenta de Prévium, sus movimientos se sacan de allí (separar cuentas unidas por error).
        if (antes && antes !== '__no' && antes !== cu.cuenta && cuenta(antes) && cu.cuenta !== '__no') { cu.separarDe = antes; cu.ultima = ''; }
      });
      encola('Cuentas', D.cuentas);
      await PB.guardaConfig(c);
      cierraHoja(); aviso('Trayendo movimientos…');
      await sincronizaBanco(true);
    },
    async quitaBanco(el) { if (!confirmado(el)) return; await PB.quitaSesion(el.dataset.id); aviso('Banco desconectado'); await bandaBanco(); pinta(); },
    async sincBanco() { aviso('Actualizando…'); await sincronizaBanco(true); pinta(); },
    confirmaNombre(el) {
      const n = S.nuevo; if (!n) return;
      const caja = el.closest('.nuevoNombre');
      const nombre = caja.querySelector('input').value.trim().replace(/\s+/g, ' ');
      if (!nombre) return aviso('Escribe un nombre');
      const nom = nombre[0].toUpperCase() + nombre.slice(1);
      const sel = n.sel;
      // Selects emparejados: en las hojas, #mCat/#mSub; en sugerencias, .sCat/.sSub con el mismo data-i.
      const parCat = sel.classList.contains('sSub') ? document.querySelector('.sCat[data-i="' + sel.dataset.i + '"]') : $('#mCat');
      const parSub = sel.classList.contains('sCat') ? document.querySelector('.sSub[data-i="' + sel.dataset.i + '"]') : $('#mSub');
      if (n.que === 'cat') {
        if (CATS(n.tipo)[nom]) aviso('Ya existía: queda elegida');
        else anadeCategoria(n.tipo, nom, 'General');
        parCat.innerHTML = opcionesCat(n.tipo, nom);
        if (parSub) parSub.innerHTML = opcionesSub(n.tipo, nom, (CATS(n.tipo)[nom] || [])[0]);
      } else {
        const cat = parCat.value;
        anadeCategoria(n.tipo, cat, nom);
        parSub.innerHTML = opcionesSub(n.tipo, cat, nom);
      }
      caja.remove(); S.nuevo = null;
      aviso('Añadida'); guarda();
    },
    cancelaNombre(el) {
      const n = S.nuevo; const caja = el.closest('.nuevoNombre');
      caja.remove(); S.nuevo = null;
    },
    quitaCategoria(el) {
      const tipo = el.dataset.tipo, cat = el.dataset.cat, sub = el.dataset.sub;
      const extra = JSON.parse(JSON.stringify(D.config.categoriasExtra || {}));
      if (!extra[tipo] || !extra[tipo][cat]) return;
      if (!confirmado(el)) return;
      const antes = JSON.parse(JSON.stringify(D.config.categoriasExtra || {}));
      const usados = D.movs.filter(m => m.categoria === cat && (sub ? m.subcategoria === sub : true)).length;
      if (sub) extra[tipo][cat] = extra[tipo][cat].filter(x => x !== sub); else delete extra[tipo][cat];
      guardaConfig('categoriasExtra', extra); guarda(); pinta();
      avisoDeshacer(usados ? 'Quitada; ' + usados + ' movimiento(s) la conservan' : 'Quitada', () => guardaConfig('categoriasExtra', antes));
    },
    nuevaCatAjustes() {
      abreHoja(`<h2>Nueva categoría o subcategoría</h2>
        <input type="hidden" id="mTipo" value="gasto">
        <label class="campo">Categoría<select id="mCat">${opcionesCat('gasto', 'Hogar')}</select></label>
        <label class="campo">Subcategoría<select id="mSub">${opcionesSub('gasto', 'Hogar')}</select></label>
        <div class="sub">Elige «+ Nueva categoría…» o «+ Nueva subcategoría…» en los desplegables.</div>
        <button class="btn sec" data-acc="cerrarHoja">Hecho</button>`);
    },
    cambiaModo(el) {
      const i = +el.dataset.i, l = S.lecturas[i];
      const m = JSON.parse(JSON.stringify(l.mapa));
      if (m.importe >= 0 || (m.cargo < 0 && m.abono < 0)) { m.cargo = m.importe; m.importe = -1; m.abono = -1; }
      else { m.importe = m.cargo >= 0 ? m.cargo : m.abono; m.cargo = -1; m.abono = -1; }
      S.lecturas[i] = leeConFormato(l.filas, l.archivo, m);
      if (!S.lecturas[i].mapa) S.lecturas[i].mapa = m;
      preparaImportacion(S.lecturas);
    },
    sugerencias: hSugerencias,
    instalar() { if (S.instalable) { S.instalable.prompt(); S.instalable = null; } },
    noInstalar() { D.config._sinInstalar = true; persiste(); pinta(); },
    vistoAvisoRec(el) { guardaConfig('avisosRec', (D.config.avisosRec || []).filter(a => a.id !== el.dataset.id)); pinta(); guarda(); },
    vistoRetraso(el) { guardaConfig('retrasoVisto', (D.config.retrasoVisto || []).concat([el.dataset.k]).slice(-40)); pinta(); guarda(); },
    noDuplicado(el) { guardaConfig('noDuplicados', (D.config.noDuplicados || []).concat([el.dataset.k])); pinta(); guarda(); },
    uneRecs(el) {
      let a = D.recs.find(r => r.id === el.dataset.a), b = D.recs.find(r => r.id === el.dataset.b);
      if (!a || !b) return;
      // Se queda el que más movimientos tiene unidos.
      const n = r => D.movs.filter(m => m.recurrente === r.id).length;
      if (n(b) > n(a)) [a, b] = [b, a];
      const copiaB = JSON.parse(JSON.stringify(b)), movidos = D.movs.filter(m => m.recurrente === b.id);
      movidos.forEach(m => { m.recurrente = a.id; });
      D.recs = D.recs.filter(r => r !== b);
      encolaBorrar('Recurrentes', [b.id]); encola('Movimientos', movidos);
      pinta(); guarda();
      avisoDeshacer('Dejado solo «' + a.nombre + '»', () => { D.recs.push(copiaB); movidos.forEach(m => { m.recurrente = copiaB.id; }); encola('Recurrentes', [filaRec(copiaB)]); encola('Movimientos', movidos); });
    },
    async catRapida(el) {
      const m = D.movs.find(x => x.id === el.dataset.id); if (!m) return;
      const [categoria, subcategoria] = [el.dataset.c, el.dataset.s];
      const patron = P.claveConcepto(m.nombre || m.concepto);
      const reglaAntes = D.reglas.find(r => r.patron === patron);
      const cambiados = D.movs.filter(x => x === m || (patron && x.tipo === m.tipo && P.claveConcepto(x.nombre || x.concepto) === patron && (x.categoria !== categoria || x.subcategoria !== subcategoria)));
      const antes = cambiados.map(x => ({ x, categoria: x.categoria, subcategoria: x.subcategoria }));
      cambiados.forEach(x => Object.assign(x, { categoria, subcategoria }));
      if (patron) {
        const regla = { patron, tipo: m.tipo, categoria, subcategoria };
        D.reglas = D.reglas.filter(r => r.patron !== patron).concat([regla]); encola('Reglas', [regla]);
      }
      encola('Movimientos', cambiados); cierraHoja(); pinta(); guarda();
      avisoDeshacer(cambiados.length > 1 ? subcategoria + ': ' + cambiados.length + ' movimientos' : 'Guardado en ' + subcategoria, () => {
        antes.forEach(a => Object.assign(a.x, { categoria: a.categoria, subcategoria: a.subcategoria }));
        encola('Movimientos', antes.map(a => a.x));
        if (patron) { D.reglas = D.reglas.filter(r => r.patron !== patron).concat(reglaAntes ? [reglaAntes] : []); if (reglaAntes) encola('Reglas', [reglaAntes]); else encolaBorrar('Reglas', [patron]); }
      });
    },
    sinCategoria() { S.busca = { q: '', tipo: '', cat: '', periodo: 'todo', sinCat: true }; navega('buscar'); },
    quitaFiltroExtra() { delete S.busca.ym; delete S.busca.sinCat; pinta(); },
    verMov(el) { const m = D.movs.find(x => x.id === el.dataset.id); if (m) hMovimiento(m); },
    tipoMov(el) {
      const t = el.dataset.t; $('#mTipo').value = t;
      el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el));
      $('#mCat').innerHTML = opcionesCat(t); $('#mSub').innerHTML = opcionesSub(t, $('#mCat').value);
    },
    async guardaMov(el) {
      const m = D.movs.find(x => x.id === el.dataset.id); if (!m) return;
      const cs = leeCatSub();
      if (cs.tipo === 'gasto' && cs.subcategoria === 'Varios' && !$('#mNota').value.trim()) return aviso('Elige una categoría: «Otros › Varios» es lo mismo que sin categoría');
      Object.assign(m, cs, { nota: $('#mNota').value.trim() });
      const cambiados = [m];
      const regla = $('#mRegla') && $('#mRegla').checked;
      if (regla) {
        const patron = P.claveConcepto(m.nombre || m.concepto);
        D.reglas = D.reglas.filter(r => r.patron !== patron).concat([{ patron, tipo: m.tipo, categoria: m.categoria, subcategoria: m.subcategoria }]);
        encola('Reglas', [{ patron, tipo: m.tipo, categoria: m.categoria, subcategoria: m.subcategoria }]);
        D.movs.forEach(x => { if (x !== m && P.claveConcepto(x.nombre || x.concepto) === patron && (x.categoria !== m.categoria || x.subcategoria !== m.subcategoria || x.tipo !== m.tipo)) { Object.assign(x, { tipo: m.tipo, categoria: m.categoria, subcategoria: m.subcategoria }); cambiados.push(x); } });
      }
      encola('Movimientos', cambiados);
      cierraHoja(); pinta(); aviso(cambiados.length > 1 ? 'Guardado en ' + cambiados.length + ' movimientos' : 'Guardado');
      guarda();
    },
    async borraMov(el) {
      if (!confirmado(el)) return;
      const m = D.movs.find(x => x.id === el.dataset.id); if (!m) return;
      D.movs = D.movs.filter(x => x !== m); encolaBorrar('Movimientos', [m.id]); cierraHoja(); pinta(); guarda();
      avisoDeshacer('Apunte borrado', () => { D.movs.push(m); encola('Movimientos', [m]); });
    },
    async guardaNuevo(el) {
      const imp = Math.abs(num($('#nImp').value));
      if (!imp) return aviso('Escribe el importe');
      const tipo = el.dataset.tipo, nom = $('#nNom').value.trim() || (tipo === 'gasto' ? 'Gasto' : 'Ingreso');
      const m = Object.assign({ id: 'p-' + uid(), cuenta: $('#nCta').value, fecha: $('#nFecha').value || hoy(), nombre: nom, concepto: nom, detalle: '', importe: tipo === 'gasto' ? -imp : imp, nota: $('#mNota').value.trim(), estado: 'provisional', recurrente: '', creado: hoy() }, leeCatSub());
      D.movs.push(m); encola('Movimientos', [m]); cierraHoja(); pinta(); aviso('Apuntado'); guarda();
    },
    rango(el) { S.rango = +el.dataset.v; pinta(); const l = $('#loQueViene'); if (l) l.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    apartar() { hApartar(); },
    verCuentas() { hCuentasResumen(); },
    demo() { entraDemo(); },
    salirDemo() { try { sessionStorage.removeItem('previum-recarga'); } catch (e) {} S.cfg = null; location.reload(); },
    guia() { cierraHoja(); guia(0); },
    guiaSig(el) { guia(+el.dataset.i); },
    guiaFin() { guia(null); },
    async ojo() { S.cfg.oculto = !S.cfg.oculto; await BD.set('cfg', S.cfg); pinta(); },
    verMesRec(el) { hMesRecibos(el.dataset.ym); },
    verRec(el) { const r = D.recs.find(x => x.id === el.dataset.id); if (r) hRecurrente(r, el.dataset.ym); },
    nuevoRec() { hRecurrente(null); },
    recCampo(el) {
      const c = el.dataset.c, v = el.dataset.v;
      el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el));
      if (c === 'tipo') { S.edRec.tipo = v; $('#mTipo').value = v; $('#mCat').innerHTML = opcionesCat(v); $('#mSub').innerHTML = opcionesSub(v, $('#mCat').value); }
      if (c === 'frecuencia') { recogeRec(); S.edRec.frecuencia = v; $('#rMeses').innerHTML = pintaMesesRec(); }
    },
    recMesExtra(el) {
      recogeRec(); const m = +el.dataset.m, r = S.edRec;
      if (r.importesMes[m] != null) delete r.importesMes[m]; else r.importesMes[m] = '';
      $('#rMeses').innerHTML = pintaMesesRec();
    },
    recMes(el) { recogeRec(); const m = +el.dataset.m, r = S.edRec; r.meses = r.meses.includes(m) ? r.meses.filter(x => x !== m) : r.meses.concat([m]); $('#rMeses').innerHTML = pintaMesesRec(); },
    async guardaRec() {
      const r = recogeRec();
      Object.keys(r.importesMes).forEach(k => { if (r.importesMes[k] === '' || r.importesMes[k] == null) delete r.importesMes[k]; });
      if (!r.nombre) return aviso('Ponle un nombre');
      if (r.frecuencia === 'meses' && !r.meses.length) return aviso('Elige al menos un mes');
      if (!r.id) { r.id = 'r-' + uid(); D.recs.push(r); } else D.recs[D.recs.findIndex(x => x.id === r.id)] = r;
      encola('Recurrentes', [filaRec(r)]);
      encola('Movimientos', enlazaRecurrentes(D.movs));
      cierraHoja(); pinta(); aviso('Guardado'); guarda();
    },
    async borraRec(el) {
      if (!confirmado(el)) return;
      const id = el.dataset.id;
      const r = D.recs.find(x => x.id === id); if (!r) return;
      D.recs = D.recs.filter(x => x.id !== id);
      const sueltos = D.movs.filter(m => m.recurrente === id); sueltos.forEach(m => { m.recurrente = ''; });
      encolaBorrar('Recurrentes', [id]); encola('Movimientos', sueltos);
      cierraHoja(); pinta(); guarda();
      avisoDeshacer('«' + r.nombre + '» borrado', () => {
        D.recs.push(r); sueltos.forEach(m => { m.recurrente = id; });
        encola('Recurrentes', [filaRec(r)]); encola('Movimientos', sueltos);
      });
    },
    async confirmaMes(el) {
      const r = D.recs.find(x => x.id === el.dataset.id); if (!r) return;
      r.ajustes = r.ajustes || {}; r.ajustes[el.dataset.ym] = num($('#rMesImp').value);
      encola('Recurrentes', [filaRec(r)]); cierraHoja(); pinta(); aviso('Importe confirmado'); guarda();
    },
    async aceptaSug(el, todas) {
      const i = +el.dataset.i, p = S.sugs[i]; if (!p || p._hecha) return;
      const nom = document.querySelector('.sNom[data-i="' + i + '"]'), cat = document.querySelector('.sCat[data-i="' + i + '"]'), sub = document.querySelector('.sSub[data-i="' + i + '"]');
      const r = { id: 'r-' + uid(), nombre: (nom && nom.value.trim()) || p.nombre, tipo: p.tipo, categoria: cat ? cat.value : p.categoria, subcategoria: sub ? sub.value : p.subcategoria, cuenta: p.cuenta,
        frecuencia: p.frecuencia, meses: p.meses, dia: p.dia, importe: p.importe, importesMes: p.importesMes, estimado: p.estimado, patron: p.patron, avisoDias: 0, vehiculo: '', activo: true, ajustes: {} };
      D.recs.push(r); p._hecha = true;
      encola('Recurrentes', [filaRec(r)]);
      // Lo que ya está en el banco queda unido al recibo, con la categoría elegida.
      const unidos = D.movs.filter(m => !m.recurrente && m.tipo !== 'traspaso' && P.coincideRecurrente(m, r));
      unidos.forEach(m => { m.recurrente = r.id; if (r.tipo === 'gasto') { m.categoria = r.categoria; m.subcategoria = r.subcategoria; } });
      encola('Movimientos', unidos);
      if (r.tipo === 'gasto' && (cat && cat.value !== p.categoria || sub && sub.value !== p.subcategoria)) {
        D.reglas = D.reglas.filter(x => x.patron !== r.patron).concat([{ patron: r.patron, tipo: 'gasto', categoria: r.categoria, subcategoria: r.subcategoria }]);
        encola('Reglas', [{ patron: r.patron, tipo: 'gasto', categoria: r.categoria, subcategoria: r.subcategoria }]);
      }
      if (!todas) { el.closest('section').remove(); aviso('Añadido a tus recibos'); guarda(); pinta(); if (!document.querySelector('[data-acc="aceptaSug"]')) cierraHoja(); }
    },
    async descartaSug(el) {
      const p = S.sugs[+el.dataset.i]; if (!p) return;
      const antes = (D.config.descartados || []).slice();
      guardaConfig('descartados', antes.concat([p.patron]));
      el.closest('section').remove(); guarda(); pinta();
      if (!document.querySelector('[data-acc="aceptaSug"]')) cierraHoja();
      avisoDeshacer('Sugerencia descartada', () => { guardaConfig('descartados', antes); });
    },
    async aceptaTodas() {
      document.querySelectorAll('[data-acc="aceptaSug"]').forEach(b => ACC.aceptaSug(b, true));
      cierraHoja(); pinta(); aviso('Recibos añadidos'); guarda();
    },
    mesEst(el) {
      if (el.dataset.ym) S.mesEst = el.dataset.ym;
      else S.mesEst = ymSuma(S.mesVisto, +el.dataset.d);
      pinta();
    },
    verCat(el) { S.busca = { q: '', tipo: 'gasto', cat: el.dataset.c, periodo: 'todo', ym: el.dataset.ym }; navega('buscar'); },
    filtro(el) { S.busca[el.dataset.campo] = el.dataset.v; pinta(); },
    coche(el) { S.coche = el.dataset.v; pinta(); },
    verMant(el) { const m = D.mant.find(x => x.id === el.dataset.id); if (m) hMantenimiento(m); },
    nuevoMant(el) { hMantenimiento(null, el.dataset.mov); },
    mantVeh(el) { $('#tVeh').value = el.dataset.v; el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); },
    proxima(el) { const f = $('#tFecha').value || hoy(); const d = fechaD(f); d.setFullYear(d.getFullYear() + +el.dataset.a); $('#tProx').value = iso(d); },
    proximaKm(el) { const k = +$('#tKm').value.replace(/\D/g, ''); if (!k) return aviso('Escribe antes los kilómetros de ahora'); $('#tProxKm').value = k + +el.dataset.k; },
    mantHecho(el) { const t = el.dataset.t, i = S.mantHecho.indexOf(t); if (i >= 0) S.mantHecho.splice(i, 1); else S.mantHecho.push(t); el.classList.toggle('on', i < 0); },
    kmCoche(el) { hKmCoche(el.dataset.v); },
    guardaKm(el) {
      const km = +$('#kmHoy').value.replace(/\D/g, ''); if (!km) return aviso('Escribe los kilómetros');
      const kc = Object.assign({}, D.config.kmCoches || {}); kc[el.dataset.v] = { km, fecha: hoy() };
      guardaConfig('kmCoches', kc); cierraHoja(); pinta(); aviso('Kilómetros guardados'); guarda();
    },
    async guardaMant(el) {
      const m = { id: el.dataset.id || 'c-' + uid(), vehiculo: $('#tVeh').value, fecha: $('#tFecha').value || hoy(), tipo: $('#tTipo').value, km: $('#tKm').value.replace(/\D/g, ''), taller: $('#tTaller').value.trim(),
        importe: $('#tImp').value.trim() ? num($('#tImp').value) : '', nota: $('#tNota').value.trim(), proxima: $('#tProx').value, movimiento: $('#tMov').value,
        proximaKm: $('#tProxKm').value.replace(/\D/g, ''), hecho: (S.mantHecho || []).slice(), pagoOtro: $('#tOtro').checked };
      if (m.proximaKm) m.proximaKm = +m.proximaKm;
      if (m.km && m.proximaKm && m.proximaKm <= +m.km) return aviso('La próxima debe ser a más kilómetros que los de ahora');
      const i = D.mant.findIndex(x => x.id === m.id); if (i >= 0) D.mant[i] = m; else D.mant.push(m);
      S.coche = m.vehiculo;
      encola('Mantenimiento', [m]);
      if (m.movimiento) { const mv = D.movs.find(x => x.id === m.movimiento); if (mv && !mv.nota) { mv.nota = m.tipo + (m.nota ? ': ' + m.nota : '') + ' · ' + m.vehiculo; encola('Movimientos', [mv]); } }
      cierraHoja(); pinta(); aviso('Guardado en el historial'); guarda();
    },
    async borraMant(el) {
      if (!confirmado(el)) return;
      const m = D.mant.find(x => x.id === el.dataset.id); if (!m) return;
      D.mant = D.mant.filter(x => x !== m); encolaBorrar('Mantenimiento', [m.id]); cierraHoja(); pinta(); guarda();
      avisoDeshacer('Anotación borrada', () => { D.mant.push(m); encola('Mantenimiento', [m]); });
    },
    verCuenta(el) { hCuenta(cuenta(el.dataset.id)); },
    async unirCuentas(el) {
      const destino = $('#cUnir').value;
      if (!destino) return aviso('Elige con qué cuenta se une');
      if (!el.dataset.seguro) { el.dataset.seguro = '1'; el.textContent = 'Pulsa otra vez para unir (no se puede deshacer)'; setTimeout(() => { if (el.isConnected) { delete el.dataset.seguro; el.textContent = 'Unir'; } }, 5000); return; }
      el.disabled = true; el.textContent = 'Uniendo…';
      const r = await uneCuentas(el.dataset.id, destino);
      cierraHoja(); pinta();
      aviso('Cuentas unidas: ' + r.repetidos + ' repetidos quitados');
      guarda();
    },
    nuevaCuenta() { hCuenta(null); },
    async guardaCuenta(el) {
      let c = cuenta(el.dataset.id);
      if (!c) { c = { id: 'cta-' + uid(), nombre: '', clase: 'ahorro', saldoBase: null, fechaBase: '', orden: D.cuentas.length }; D.cuentas.push(c); }
      c.nombre = $('#cNom').value.trim() || c.nombre || 'Cuenta'; c.clase = $('#cClase').value;
      if ($('#cSaldo').value.trim()) { c.saldoBase = num($('#cSaldo').value); c.fechaBase = hoy(); }
      encola('Cuentas', [c]); cierraHoja(); pinta(); aviso('Cuenta guardada'); guarda();
    },
    guardaAvisos() {
      guardaConfig('avisoDias', Math.min(28, Math.max(1, parseInt($('#avisoDias').value) || 3)));
      guardaConfig('avisoImportar', $('#avisoImportar').checked);
      aviso('Guardado'); guarda();
    },
    async calendarioYa() { aviso('Actualizando el calendario…'); try { await vaciaCola(); } catch (e) {} sincronizaCalendario(true); },
    editaCoches() {
      abreHoja(`<h2>Tus coches</h2><div class="sub">Escribe todos, separados por comas. Si quitas uno, su historial se conserva y vuelve a aparecer si lo añades con el mismo nombre.</div>
        <label class="campo">Coches<input id="vehiculos" value="${esc(vehiculos().join(', '))}" placeholder="Ej.: Golf, Clio"></label>
        <button class="btn" data-acc="guardaVehiculos">Guardar</button>`);
      setTimeout(() => { const i = $('#vehiculos'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 100);
    },
    guardaVehiculos() {
      const v = $('#vehiculos').value.split(',').map(s => s.trim()).filter(Boolean);
      if (!v.length) return aviso('Escribe al menos un coche');
      guardaConfig('vehiculos', v); cierraHoja(); aviso('Guardado'); guarda(); pinta();
    },
    borraRegla(el) {
      if (!confirmado(el)) return;
      const r = D.reglas.find(x => x.patron === el.dataset.p); if (!r) return;
      D.reglas = D.reglas.filter(x => x !== r); encolaBorrar('Reglas', [r.patron]); pinta(); guarda();
      avisoDeshacer('Regla quitada', () => { D.reglas.push(r); encola('Reglas', [r]); });
    },
    async recargar() { aviso('Recargando…'); await descarga(); aviso(S.sinConexion ? 'Sin conexión' : 'Datos al día'); },
    copia() {
      const blob = new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'previum-copia-' + hoy() + '.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    async conectar(el) {
      if (el && el.disabled) return;
      try { await conecta(); aviso('Conectado'); await descarga(); guarda(); }
      catch (e) { aviso(e.message); }
    },
    async entrarGoogle(el) {
      el.disabled = true; el.textContent = 'Conectando…';
      try {
        await PG.entra({ elegir: true });
        await PG.quienSoy();
        await PG.preparaHoja(null);
        vCreaPin();
      } catch (e) { el.disabled = false; el.textContent = 'Entrar con Google'; aviso(e.message); }
    },
    salir() {
      abreHoja(`<h2>¿Cerrar sesión?</h2><div class="sub">Se borra la copia de este móvil y el PIN. Tus datos siguen en tu hoja de Google: al volver a entrar con tu cuenta, aparecen otra vez.${cola.length ? '<br><span class="aviso">Hay ' + cola.length + ' cambio(s) sin subir que se perderán.</span>' : ''}</div><button class="btn peligro" data-acc="salirYa">Cerrar sesión</button><button class="btn sec" data-acc="cerrarHoja">Cancelar</button>`);
    },
    async salirYa() {
      PG.sal();
      await BD.del('cfg'); await BD.del('datos'); await BD.del('cola'); await BD.del('firmaCal');
      location.reload();
    },
    cambiaPin() { abreHoja(`<h2>Cambiar el PIN</h2><label class="campo">PIN nuevo (4 a 6 cifras)<input id="p1" type="password" inputmode="numeric"></label><label class="campo">Repítelo<input id="p2" type="password" inputmode="numeric"></label><button class="btn" data-acc="guardaPin">Guardar</button>`); },
    async guardaPin() {
      const a = $('#p1').value, b = $('#p2').value;
      if (!/^\d{4,6}$/.test(a)) return aviso('El PIN debe tener de 4 a 6 cifras');
      if (a !== b) return aviso('Los PIN no coinciden');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      Object.assign(S.cfg, { pinSalt: b64(salt), pinHash: await hashPin(a, salt), pinLen: a.length });
      await BD.set('cfg', S.cfg); cierraHoja(); aviso('PIN cambiado');
    },
    async ponHuella() {
      try { S.cfg.huella = await registraHuella(); await BD.set('cfg', S.cfg); cierraHoja(); pinta(); aviso('Huella activada'); }
      catch (e) { aviso('No se pudo activar la huella'); }
    },
    async quitaHuella() { S.cfg.huella = null; await BD.set('cfg', S.cfg); pinta(); aviso('Huella desactivada'); },
    async usaHuella() { try { await compruebaHuella(S.cfg.huella); await desbloquea(); } catch (e) { /* el PIN sigue disponible */ } },
    tecla(el) { pulsaTecla(el.dataset.d); },
    bloquear() { bloquea(); }
  };
  function accion(nombre, el, ev) { const f = ACC[nombre]; if (f) f(el || document.body, ev); }

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-acc]');
    if (!el) return;
    if (el.tagName === 'A') e.preventDefault();
    accion(el.dataset.acc, el, e);
  });
  document.addEventListener('focusin', e => { if (e.target.tagName === 'SELECT' && e.target.value !== '__nueva') e.target.dataset.previo = e.target.value; });
  document.addEventListener('change', e => {
    if (e.target.tagName === 'SELECT' && e.target.value === '__nueva' && (e.target.id === 'mCat' || e.target.id === 'mSub' || e.target.classList.contains('sCat') || e.target.classList.contains('sSub'))) {
      const t = e.target;
      const tipo = t.classList.contains('sCat') || t.classList.contains('sSub') ? 'gasto' : ($('#mTipo') ? $('#mTipo').value : 'gasto');
      if (t.id === 'mSub' || t.classList.contains('sSub')) { S.nuevo = { sel: t, que: 'sub', tipo }; pideNombre(t, 'sub'); }
      else { S.nuevo = { sel: t, que: 'cat', tipo }; pideNombre(t, 'cat'); }
      return;
    }
    if (e.target.id === 'mCat') $('#mSub').innerHTML = opcionesSub($('#mTipo').value, e.target.value);
    if (e.target.classList.contains('impCta')) {
      const i = +e.target.dataset.i, l = S.lecturas[i];
      let c = cuenta(e.target.value);
      if (e.target.value === '__otra') c = { id: (l.cuentaId.split('~')[0]) + '~' + uid().slice(-5), nombre: l.banco + ' (otra cuenta)' };
      else if (!c) c = { id: e.target.value, nombre: l.cuentaNombre };
      S.lecturas[i] = leeConFormato(l.filas, l.archivo, l.generico ? l.mapa : undefined, c);
      preparaImportacion(S.lecturas);
    }
    if (e.target.classList.contains('mapCol')) {
      const i = +e.target.dataset.i, l = S.lecturas[i], v = +e.target.value;
      const m = Object.assign({ fecha: -1, conceptos: [], importe: -1, cargo: -1, abono: -1, saldo: -1 }, JSON.parse(JSON.stringify(l.mapa)));
      const campo = { Fecha: 'fecha', Importe: 'importe', Saldo: 'saldo', Cargo: 'cargo', Abono: 'abono' }[e.target.dataset.c];
      if (campo) m[campo] = v; else m.conceptos = [v].concat((m.conceptos || []).filter(x => x !== v).slice(0, 1));
      S.lecturas[i] = leeConFormato(l.filas, l.archivo, m, cuenta(l.cuentaId));
      if (!S.lecturas[i].mapa) S.lecturas[i].mapa = m;
      preparaImportacion(S.lecturas);
    }
    if (e.target.classList.contains('sCat')) { const s = document.querySelector('.sSub[data-i="' + e.target.dataset.i + '"]'); s.innerHTML = opcionesSub('gasto', e.target.value); }
  });
  let tBusca;
  document.addEventListener('input', e => {
    if (e.target.id !== 'q') return;
    S.busca.q = e.target.value;
    clearTimeout(tBusca);
    tBusca = setTimeout(() => { const pos = e.target.selectionStart; pinta(); const i = $('#q'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} } }, 180);
  });

  // Botón «atrás» del móvil: primero cierra la hoja; después vuelve a Inicio.
  window.addEventListener('popstate', e => {
    const h = $('#hoja');
    if (!h.classList.contains('oculto')) { cierraHoja(true); return; }
    if (S.bloqueado) return;
    S.vista = (e.state && e.state.v) || 'inicio';
    pinta();
  });

  // Se bloquea si pasa más de 3 minutos en segundo plano.
  let oculta = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) oculta = Date.now();
    else if (S.cfg && !S.bloqueado && oculta && Date.now() - oculta > 180000) bloquea();
    else if (S.cfg && !S.bloqueado && oculta && Date.now() - oculta > 30000) descarga();
  });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.instalable = e; if (!S.bloqueado) pinta(); });
  window.addEventListener('online', () => { if (!S.bloqueado && cola.length) guarda(); });

  // ---------- Actualización automática, también con la app abierta ----------
  // Se busca versión nueva al volver a la app y cada 15 minutos. Al llegar, se recarga en cuanto no estés haciendo nada
  // (sin hojas abiertas, sin importar ni escribir), sin pedir el PIN otra vez y volviendo a la misma pantalla.
  let actualizacion = false;
  const ocupado = () => !!S.plan || !$('#hoja').classList.contains('oculto') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) || !!vaciando;
  function aplicaActualizacion() {
    if (!actualizacion) return;
    if (ocupado()) return setTimeout(aplicaActualizacion, 3000);
    actualizacion = false;
    try { if (!S.bloqueado) sessionStorage.setItem('previum-recarga', JSON.stringify({ t: Date.now(), vista: S.vista })); } catch (e) {}
    location.reload();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      const busca = () => reg.update().catch(() => {});
      setInterval(busca, 15 * 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) busca(); });
    }).catch(() => {});
    let primera = !navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (primera) { primera = false; return; } // primera instalación: no hace falta recargar
      actualizacion = true; aplicaActualizacion();
    });
  }

  // Si el navegador recarga la página (por ejemplo, al tirar hacia abajo), no se vuelve a pedir el PIN en esta pestaña.
  addEventListener('pagehide', () => { try { if (!S.demo && !S.bloqueado && S.cfg && S.cfg.pinHash && !sessionStorage.getItem('previum-recarga')) sessionStorage.setItem('previum-recarga', JSON.stringify({ t: Date.now(), vista: S.vista, simple: true })); } catch (e) {} });
  // Tirar hacia abajo desde arriba: actualiza los datos sin recargar la app.
  (() => {
    let y0 = null, tirado = 0;
    const ind = () => $('#tirar');
    addEventListener('touchstart', e => { y0 = (!S.bloqueado && window.scrollY <= 0 && $('#hoja').classList.contains('oculto') && e.touches.length === 1) ? e.touches[0].clientY : null; tirado = 0; }, { passive: true });
    addEventListener('touchmove', e => {
      if (y0 == null) return;
      tirado = e.touches[0].clientY - y0;
      if (tirado < 0 || window.scrollY > 0) { y0 = null; ind().style.transform = 'translate(-50%,-60px)'; return; }
      const d = Math.min(tirado, 110);
      ind().textContent = d >= 80 ? 'Suelta para actualizar' : 'Tira para actualizar';
      ind().style.transform = 'translate(-50%,' + (d / 1.4 - 40) + 'px)';
    }, { passive: true });
    addEventListener('touchend', async () => {
      if (y0 == null) return; y0 = null;
      if (tirado >= 80) {
        ind().textContent = 'Actualizando…'; ind().style.transform = 'translate(-50%,14px)';
        try { await descarga(); if (S.hayBanco) { const c = await PB.config(); if (!c.ultima || Date.now() - c.ultima > 3 * 3600000) await sincronizaBanco(false); } } finally { ind().style.transform = 'translate(-50%,-60px)'; }
        aviso('Actualizado');
      } else ind().style.transform = 'translate(-50%,-60px)';
    });
  })();

  // ---------- Modo de prueba (datos inventados, solo en memoria) ----------
  function datosDemo() {
    const h = hoy(), ym = ymDe(h), id = () => 'd-' + uid();
    const recs = [
      ['Hipoteca', 'gasto', 'Hogar', 'Hipoteca', 'mensual', [], 1, 640],
      ['Comunidad de vecinos', 'gasto', 'Hogar', 'Mantenimiento', 'mensual', [], 3, 45],
      ['Fibra y móviles', 'gasto', 'Hogar', 'Internet y móvil', 'mensual', [], 5, 52.9],
      ['Luz', 'gasto', 'Hogar', 'Luz', 'mensual', [], 12, 78, true],
      ['Agua y basura', 'gasto', 'Hogar', 'Agua y basura', 'meses', [2, 4, 6, 8, 10, 12], 20, 46.3],
      ['Academia de inglés', 'gasto', 'Hijos y educación', 'Academia', 'mensual', [], 5, 60],
      ['Plataforma de series', 'gasto', 'Ocio', 'Suscripciones', 'mensual', [], 18, 13.99],
      ['Seguro del coche', 'gasto', 'Coche', 'Seguro', 'meses', [3], 15, 412.5, false, 'Ibiza'],
      ['Impuesto de circulación', 'gasto', 'Coche', 'Sello e impuestos', 'meses', [4], 10, 98.6, false, 'Ibiza'],
      ['Seguro de hogar', 'gasto', 'Hogar', 'Seguro hogar', 'meses', [6], 8, 285],
      ['IBI', 'gasto', 'Hogar', 'IBI y tasas', 'meses', [7, 11], 5, 210],
      ['Gasóleo calefacción', 'gasto', 'Hogar', 'Calefacción', 'meses', [11, 2], 14, 540, true],
      ['Nómina', 'ingreso', 'Ingresos', 'Nómina', 'mensual', [], 27, 2150]
    ].map(([nombre, tipo, categoria, subcategoria, frecuencia, meses, dia, importe, estimado, vehiculo]) => ({
      id: id(), nombre, tipo, categoria, subcategoria, cuenta: 'demo-nomina', frecuencia, meses, dia, importe,
      importesMes: nombre === 'Nómina' ? { 6: 4050, 12: 4050 } : {}, estimado: !!estimado, patron: '', avisoDias: 0, vehiculo: vehiculo || '', activo: true, ajustes: {} }));
    const movs = [], mv = (fecha, nombre, importe, categoria, subcategoria, extra) => movs.push(Object.assign({ id: id(), cuenta: 'demo-nomina', fecha, nombre, concepto: nombre, detalle: '', importe, tipo: importe > 0 ? 'ingreso' : 'gasto', categoria, subcategoria, nota: '', estado: 'importado', recurrente: '', creado: h }, extra || {}));
    // Seis meses de historia: recibos pagados y gastos del día a día.
    for (let k = -5; k <= 0; k++) {
      const y = ymSuma(ym, k), mes = +y.slice(5, 7);
      recs.forEach(r => {
        if (r.frecuencia !== 'mensual' && !r.meses.includes(mes)) return;
        const f = y + '-' + pad(Math.min(r.dia, 28)); if (f > h) return;
        const imp = (r.importesMes[mes] || r.importe) * (r.estimado ? 0.9 + Math.random() * 0.2 : 1);
        mv(f, r.nombre, Math.round((r.tipo === 'gasto' ? -imp : imp) * 100) / 100, r.categoria, r.subcategoria, { recurrente: r.id });
      });
      [[2, 'Supermercado', -86.4, 'Alimentación', 'Supermercado'], [9, 'Supermercado', -112.15, 'Alimentación', 'Supermercado'], [16, 'Supermercado', -94.8, 'Alimentación', 'Supermercado'],
       [23, 'Supermercado', -77.3, 'Alimentación', 'Supermercado'], [7, 'Gasolinera', -60, 'Coche', 'Combustible'], [21, 'Gasolinera', -55, 'Coche', 'Combustible'],
       [13, 'Farmacia', -18.6, 'Salud', 'Farmacia'], [19, 'Restaurante', -48.5, 'Ocio', 'Restaurantes'], [25, 'Tienda online', -34.99, 'Compras', 'Online'], [11, 'Bazar', -9.5, 'Compras', 'Bazar']
      ].forEach(([d, n, i, c, sc]) => { const f = y + '-' + pad(d); if (f <= h) mv(f, n, i, c, sc); });
      const fa = y + '-28'; if (fa <= h) movs.push({ id: id(), cuenta: 'demo-nomina', fecha: fa, nombre: 'Traspaso a ahorro', concepto: 'Traspaso a ahorro', detalle: '', importe: -150, tipo: 'traspaso', categoria: 'Traspasos', subcategoria: 'Ahorro', nota: '', estado: 'importado', recurrente: '', creado: h });
    }
    const t1 = ymSuma(ym, -4) + '-17', t2 = ymSuma(ym, -2) + '-09';
    mv(t1, 'Taller Hermanos García', -318, 'Coche', 'Taller y ruedas', { nota: 'Cuatro ruedas nuevas' });
    mv(t2, 'Estación de ITV', -41.2, 'Coche', 'ITV', { nota: 'ITV pasada a la primera' });
    const m1 = movs[movs.length - 2], m2 = movs[movs.length - 1];
    return {
      movs, recs, reglas: [],
      mant: [
        { id: id(), vehiculo: 'Ibiza', fecha: t1, tipo: 'Ruedas', km: 86400, taller: 'Taller Hermanos García', importe: 318, nota: 'Cuatro ruedas nuevas', proxima: '', movimiento: m1.id },
        { id: id(), vehiculo: 'Ibiza', fecha: t2, tipo: 'ITV', km: 88900, taller: 'Estación de ITV', importe: 41.2, nota: 'Favorable', proxima: sumaDias(t2, 730), movimiento: m2.id, proximaKm: '', hecho: [], pagoOtro: false },
        { id: id(), vehiculo: 'Ibiza', fecha: ymSuma(ym, -10) + '-12', tipo: 'Revisión', km: 79600, taller: 'Taller Hermanos García', importe: 189, nota: '', proxima: '', movimiento: '', proximaKm: 94600, hecho: ['Aceite', 'Filtro de aceite', 'Filtro de aire'], pagoOtro: false }
      ],
      cuentas: [
        { id: 'demo-nomina', nombre: 'Cuenta nómina', clase: 'corriente', saldoBase: 2364.18, fechaBase: h, orden: 0 },
        { id: 'demo-ahorro', nombre: 'Cuenta de ahorro', clase: 'ahorro', saldoBase: 6150, fechaBase: h, orden: 1 }
      ],
      config: { vehiculos: ['Ibiza'], avisoImportar: false, kmCoches: { Ibiza: { km: 90200, fecha: ymSuma(ym, -1) + '-20' } } }
    };
  }
  async function entraDemo() {
    // Todo en memoria: ni el móvil ni Google guardan nada de esta prueba.
    const mem = new Map();
    BD.get = k => Promise.resolve(mem.get(k)); BD.set = (k, v) => Promise.resolve(mem.set(k, v)); BD.del = k => Promise.resolve(mem.delete(k));
    S.demo = true; S.cfg = { pinHash: 'demo', email: 'prueba' }; S.bloqueado = false; S.vista = 'inicio';
    D = datosDemo(); cola = [];
    await bandaBanco(); pinta(); guia(0);
  }
  // Guía rápida: unas pocas tarjetas que te llevan por cada pantalla.
  const PASOS = [
    ['inicio', 'Lo que tienes y lo que te quedará', 'Arriba, el saldo de hoy. Debajo, lo que te quedará a fin de mes cuando pasen los recibos que faltan y lo que sueles gastar en el día a día. Toca la cifra para ver el cálculo.'],
    ['inicio', 'Próximos recibos', 'Los cargos de los próximos 30 días. Prévium los descubre solo en tus movimientos y aprende su importe cada vez que llegan.'],
    ['prevision', 'Previsión', 'Los meses cargados salen en naranja. Toca una barra para ver qué llega ese mes y por qué pesa más.'],
    ['prevision', 'Apartar', 'Abajo, cuánto pasar cada mes a tu ahorro para que los recibos grandes (seguros, IBI, gasóleo…) no te descuadren.'],
    ['buscar', 'Buscar', 'Escribe «ruedas», «ITV» o «seguro» y verás cuándo y cuánto pagaste. Sirve también para poner notas.'],
    ['coches', 'Coches', 'El historial de cada coche (ITV, ruedas, revisiones…) y cuándo toca la próxima, por fecha o por kilómetros.'],
    ['inicio', 'Con tus datos de verdad', 'Entra con tu cuenta de Google: Prévium crea una hoja en tu Drive que solo ves tú. Después conecta tu banco o importa tus extractos, y lo demás va solo.']
  ];
  function guia(i) {
    let el = $('#guia');
    if (i == null || i >= PASOS.length) { if (el) el.remove(); return; }
    const [v, t, x] = PASOS[i];
    if (S.vista !== v) { S.vista = v; pinta(); }
    if (v === 'prevision' && i === 3) { const a = $('#apartar'); if (a) a.scrollIntoView({ block: 'center' }); } else window.scrollTo(0, 0);
    if (!el) { el = document.createElement('div'); el.id = 'guia'; document.body.appendChild(el); }
    const ultimo = i === PASOS.length - 1;
    el.innerHTML = `<div class="guia-paso">${i + 1} de ${PASOS.length}</div><h2>${esc(t)}</h2><div class="sub">${esc(x)}</div>
      <div class="fila-btns">${ultimo ? (S.demo ? '<button class="mini on" data-acc="salirDemo">Salir de la prueba</button><button class="mini" data-acc="guiaFin">Seguir mirando</button>' : '<button class="mini on" data-acc="guiaFin">Entendido</button>')
        : `<button class="mini on" data-acc="guiaSig" data-i="${i + 1}">Siguiente</button><button class="mini" data-acc="guiaFin">Cerrar</button>`}</div>`;
  }

  // ---------- Arranque ----------
  (async () => {
    S.cfg = await BD.get('cfg') || null;
    D = Object.assign(D, await BD.get('datos') || {});
    cola = await BD.get('cola') || [];
    await bandaBanco();
    // Vuelta desde la web del banco (?code=…&state=…): se guarda y se limpia la dirección.
    const u = new URL(location.href);
    if (u.searchParams.get('state') && (u.searchParams.get('code') || u.searchParams.get('error'))) {
      try { sessionStorage.setItem('previum-banco-vuelta', JSON.stringify({ code: u.searchParams.get('code'), state: u.searchParams.get('state'), error: u.searchParams.get('error_description') || u.searchParams.get('error') })); } catch (e) {}
    }
    history.replaceState({ v: 'inicio', prof: 0 }, '', u.pathname);
    if (!S.cfg || !S.cfg.pinHash) return vBienvenida();
    // Recarga (por actualización o del navegador): se vuelve a donde estabas, sin PIN (solo si fue hace menos de un minuto, en esta misma pestaña).
    let rec = null;
    try { rec = JSON.parse(sessionStorage.getItem('previum-recarga') || 'null'); sessionStorage.removeItem('previum-recarga'); } catch (e) {}
    if (rec && Date.now() - rec.t < 60000) {
      S.bloqueado = false; S.vista = rec.vista || 'inicio';
      if (S.vista !== 'inicio') history.pushState({ v: S.vista, prof: 1 }, '');
      pinta(); descarga().then(trasAbrir); if (!rec.simple) aviso('Prévium se ha actualizado a la versión ' + APP_VERSION);
      return;
    }
    vBloqueo();
    if (S.cfg.huella) accion('usaHuella');
  })();
})();
