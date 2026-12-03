/* Prévium · importador de extractos (BBVA e ING), categorías, traspasos y recurrentes.
   Sin datos personales: todo lo propio del usuario (titular, reglas aprendidas) llega desde su hoja. */
(function (root) {
  'use strict';

  // ---------- Taxonomía ----------
  const CATEGORIAS = {
    gasto: {
      'Hogar': ['Hipoteca', 'Luz', 'Agua y basura', 'Internet y móvil', 'Calefacción', 'Seguro hogar', 'IBI y tasas', 'Mantenimiento', 'Otros'],
      'Coche': ['Combustible', 'Recarga', 'Seguro', 'Sello e impuestos', 'ITV', 'Taller y ruedas', 'Parking y peajes', 'Otros'],
      'Alimentación': ['Supermercado', 'Otros'],
      'Salud': ['Farmacia', 'Médicos', 'Óptica', 'Otros'],
      'Ropa': ['Ropa y calzado', 'Deporte'],
      'Ocio': ['Restaurantes', 'Viajes', 'Suscripciones', 'Juegos', 'Otros'],
      'Hijos y educación': ['Academia', 'Colegio', 'Actividades', 'Material', 'Otros'],
      'Compras': ['Online', 'Grandes almacenes', 'Tecnología', 'Bazar', 'Estanco', 'Cuidado personal', 'Otros'],
      'Otros': ['Efectivo', 'Bizum', 'Seguros', 'Cuotas', 'Impuestos', 'Comisiones', 'Varios']
    },
    ingreso: { 'Ingresos': ['Nómina', 'Bizum', 'Devoluciones', 'Otros'] },
    traspaso: { 'Traspasos': ['Ahorro', 'Entre cuentas', 'Inversión'] }
  };

  // ---------- Utilidades de texto ----------
  function sinTildes(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function limpiaTarjeta(s) {
    // Quita números de tarjeta o de cuenta (13 o más cifras, con o sin espacios).
    return String(s || '')
      .replace(/\d(?:[ -]?\d){12,23}/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  function normaliza(s) {
    return sinTildes(limpiaTarjeta(s)).toLowerCase().replace(/[^a-z0-9ñ&*.\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const GENERICOS = /^(pago con tarjeta|adeudo a su cargo|adeudo de recaudacion municipal|adeudo de agrupacion o asociacion|adeudo de|transferencia realizada|transferencia recibida|traspaso programa tu cuenta|ret\. efectivo.*|abono de nomina|recibo|cargo en cuenta)$/;
  function capitaliza(s) {
    return s.toLowerCase().replace(/(^|[\s(\/-])([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase());
  }
  function nombreVisible(concepto, detalle) {
    const c = limpiaTarjeta(concepto).replace(/\s+/g, ' ').trim();
    const d = limpiaTarjeta(detalle).replace(/^N\s+/, '').replace(/\s+/g, ' ').trim();
    const cn = normaliza(c);
    let base = c;
    if (GENERICOS.test(cn) && d) base = d;
    base = base.replace(/^(Pago en|Recibo|Compra|Pago Bizum en)\s+/i, '')
      .replace(/\s+(es|ES)$/, '')
      .replace(/\s+\d{3,}\b/g, '');
    // Fuera la coletilla societaria y las repeticiones («Amazon EU S.a.r.l., Madrid Branch Amazon EU…»).
    if (base.length > 28 && base.indexOf(',') > 8) base = base.slice(0, base.indexOf(','));
    base = base.replace(/[,\s]+(s\.?\s?a\.?\s?r\.?\s?l\.?|s\.?\s?l\.?\s?u\.?|s\.?\s?a\.?\s?u\.?|s\.?\s?c\.?\s?a\.?|s\.?\s?l\.?|s\.?\s?a\.?|e\.?f\.?c\.?)(\s+.*)?$/i, '').trim();
    if (base === base.toUpperCase() || base === base.toLowerCase() || /\b[A-ZÁÉÍÓÚÑ]{4,}\b/.test(base)) base = capitaliza(base);
    return base.slice(0, 60).trim() || capitaliza(c);
  }
  // Clave estable para agrupar un mismo comercio o recibo.
  function claveConcepto(texto) {
    let t = normaliza(texto)
      .replace(/^(pago en|recibo|compra|pago bizum en|adeudo a su cargo n|cargo cuota de)\s+/, '')
      .replace(/\b\d{2,}\b/g, ' ')
      .replace(/\b(es|sl|s\.l\.?|sa|s\.a\.?|sau|slu)\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
    return t.split(' ').slice(0, 3).join(' ');
  }
  function hash(s) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  // ---------- Fechas ----------
  function pad(n) { return String(n).padStart(2, '0'); }
  function fechaISO(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') { // número de serie de Excel
      const ms = Math.round((v - 25569) * 86400000);
      const d = new Date(ms);
      return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    }
    if (v instanceof Date) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + pad(m[2]) + '-' + pad(m[1]); }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    return null;
  }
  function numero(v) {
    if (typeof v === 'number') return v;
    if (v == null) return NaN;
    let s = String(v).replace(/[€\s\u00a0]|eur/gi, '').replace(/[\u2212\u2013]/g, '-');
    if (/^[\d.,]+-$/.test(s)) s = '-' + s.slice(0, -1);
    if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
    if (!/\d/.test(s)) return NaN;
    if (/,\d{1,2}$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
    if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, '')); // 1.200 = mil doscientos
    return parseFloat(s.replace(/,/g, ''));
  }

  // ---------- Lectores ----------
  function buscaCabecera(filas, debe) {
    for (let i = 0; i < Math.min(filas.length, 30); i++) {
      const f = (filas[i] || []).map(c => normaliza(c));
      if (debe.every(d => f.some(c => c === d || c.startsWith(d)))) return i;
    }
    return -1;
  }
  function col(cab, ...nombres) {
    const n = cab.map(c => normaliza(c));
    for (const x of nombres) { const i = n.findIndex(c => c === x || c.startsWith(x)); if (i >= 0) return i; }
    return -1;
  }

  function leeBBVA(filas) {
    const h = buscaCabecera(filas, ['f.valor', 'concepto', 'importe']);
    if (h < 0) return null;
    const cab = filas[h];
    const iFV = col(cab, 'f.valor'), iF = col(cab, 'fecha'), iC = col(cab, 'concepto'), iM = col(cab, 'movimiento'),
      iI = col(cab, 'importe'), iD = col(cab, 'disponible'), iO = col(cab, 'observaciones');
    const movs = [];
    for (let r = h + 1; r < filas.length; r++) {
      const f = filas[r] || [];
      const fecha = fechaISO(f[iFV]) || fechaISO(f[iF]);
      const imp = numero(f[iI]);
      if (!fecha || isNaN(imp)) continue;
      const concepto = limpiaTarjeta(f[iC] || '').replace(/\s+/g, ' ').trim();
      const detalle = limpiaTarjeta(f[iM] || '').replace(/\s+/g, ' ').trim();
      const obs = limpiaTarjeta(f[iO] || '').replace(/\s+/g, ' ').trim();
      movs.push({ fecha, fechaContable: fechaISO(f[iF]) || fecha, concepto, detalle, extra: obs, importe: Math.round(imp * 100) / 100,
        saldo: iD >= 0 && !isNaN(numero(f[iD])) ? numero(f[iD]) : null });
    }
    return { banco: 'BBVA', cuentaId: 'bbva', cuentaNombre: 'BBVA', titular: null, movs };
  }

  function leeING(filas) {
    const h = buscaCabecera(filas, ['f. valor', 'descripcion', 'importe']);
    if (h < 0) return null;
    let last4 = '', titular = null;
    for (let i = 0; i < h; i++) {
      const f = filas[i] || [];
      for (let j = 0; j < f.length; j++) {
        const t = normaliza(f[j]);
        if (t.startsWith('numero de cuenta')) { const v = String(f[j + 1] || '').replace(/\D/g, ''); last4 = v.slice(-4); }
        if (t.startsWith('titular')) titular = String(f[j + 1] || '').trim() || null;
      }
    }
    const cab = filas[h];
    const iF = col(cab, 'f. valor'), iCat = col(cab, 'categoria'), iSub = col(cab, 'subcategoria'), iDes = col(cab, 'descripcion'),
      iCom = col(cab, 'comentario'), iI = col(cab, 'importe'), iS = col(cab, 'saldo');
    const movs = [];
    for (let r = h + 1; r < filas.length; r++) {
      const f = filas[r] || [];
      const fecha = fechaISO(f[iF]);
      const imp = numero(f[iI]);
      if (!fecha || isNaN(imp)) continue;
      movs.push({ fecha, fechaContable: fecha, concepto: limpiaTarjeta(f[iDes] || '').replace(/\s+/g, ' ').trim(),
        detalle: limpiaTarjeta(f[iCom] || '').trim(), extra: '', importe: Math.round(imp * 100) / 100,
        saldo: iS >= 0 && !isNaN(numero(f[iS])) ? numero(f[iS]) : null,
        bancoCat: iCat >= 0 ? (f[iCat] || '') : '', bancoSub: iSub >= 0 ? (f[iSub] || '') : '' });
    }
    const id = 'ing' + (last4 ? '-' + last4 : '');
    return { banco: 'ING', cuentaId: id, cuentaNombre: 'ING' + (last4 ? ' ···' + last4 : ''), titular, movs };
  }

  // ---------- Lector universal (cualquier banco) ----------
  const BANCOS = ['caja rural', 'ruralvia', 'unicaja', 'santander', 'caixabank', 'la caixa', 'sabadell', 'kutxabank', 'abanca', 'openbank',
    'bankinter', 'ibercaja', 'cajamar', 'cajasur', 'evo', 'revolut', 'n26', 'wizink', 'myinvestor', 'triodos', 'deutsche bank', 'imagin', 'bbva', 'ing'];
  const PISTAS = {
    fecha: [/^f\.? ?valor/, /^fecha valor/, /^fecha( de)? (operacion|movimiento)/, /^fecha/, /^f\.? ?oper/, /^date/, /^dia$/],
    concepto: [/^concepto/, /^descripcion/, /^detalle/, /^movimiento/, /^operacion/, /^observaciones/, /^referencia/, /^description/, /^texto/, /^comercio/, /^beneficiario/],
    importe: [/^importe/, /^cantidad/, /^amount/, /^euros$/, /^valor$/],
    cargo: [/^cargo/, /^debe/, /^gasto/, /^salida/, /^reintegro/, /^debito/],
    abono: [/^abono/, /^haber/, /^ingreso/, /^entrada/, /^credito/],
    saldo: [/^saldo/, /^disponible/, /^balance/]
  };
  function esFecha(v) { return !!fechaISO(v) && (typeof v !== 'number' || (v > 30000 && v < 60000)); }
  function esNumero(v) { return typeof v === 'number' || (!isNaN(numero(v)) && /^[\s\-\u2212+(]*[\d.,]+[\s)€-]*(eur)?$/i.test(String(v).trim())); }

  // Propone qué columna es cada cosa. Devuelve {h, mapa:{fecha, conceptos:[], importe|cargo+abono, saldo}, cabecera}
  function detectaColumnas(filas) {
    let mejor = { h: -1, puntos: 0 };
    for (let i = 0; i < Math.min(filas.length, 40); i++) {
      const f = (filas[i] || []).map(c => normaliza(c));
      let p = 0;
      ['fecha', 'concepto', 'importe', 'cargo', 'abono', 'saldo'].forEach(k => { if (f.some(c => PISTAS[k].some(re => re.test(c)))) p++; });
      if (p > mejor.puntos) mejor = { h: i, puntos: p };
    }
    const mapa = { fecha: -1, conceptos: [], importe: -1, cargo: -1, abono: -1, saldo: -1 };
    let h = mejor.puntos >= 2 ? mejor.h : -1;
    const ancho = Math.max(...filas.slice(0, 60).map(f => (f || []).length), 0);
    if (h >= 0) {
      const cab = (filas[h] || []).map(c => normaliza(c));
      const toma = (k, varias) => {
        const res = [];
        for (const re of PISTAS[k]) cab.forEach((c, i) => { if (re.test(c) && !res.includes(i)) res.push(i); });
        return varias ? res : (res.length ? res[0] : -1);
      };
      mapa.fecha = toma('fecha'); mapa.importe = toma('importe'); mapa.cargo = toma('cargo'); mapa.abono = toma('abono'); mapa.saldo = toma('saldo');
      mapa.conceptos = toma('concepto', true).filter(i => i !== mapa.fecha);
    }
    // Lo que falte se deduce mirando los datos.
    const datos = filas.slice(h + 1, h + 61).filter(f => f && f.some(c => c != null && c !== ''));
    const prop = (j, fn) => datos.length ? datos.filter(f => f[j] != null && f[j] !== '' && fn(f[j])).length / datos.length : 0;
    if (mapa.fecha < 0) { let b = 0; for (let j = 0; j < ancho; j++) { const x = prop(j, esFecha); if (x > b && x > 0.6) { b = x; mapa.fecha = j; } } }
    if (mapa.importe < 0 && mapa.cargo < 0) {
      const nums = [];
      for (let j = 0; j < ancho; j++) if (j !== mapa.fecha && j !== mapa.saldo && prop(j, esNumero) > 0.6) nums.push(j);
      if (nums.length) mapa.importe = nums.find(j => datos.some(f => numero(f[j]) < 0)) ?? nums[0];
      if (mapa.saldo < 0) mapa.saldo = nums.find(j => j !== mapa.importe) ?? -1;
    }
    if (!mapa.conceptos.length) {
      let b = -1, bj = -1;
      for (let j = 0; j < ancho; j++) {
        if ([mapa.fecha, mapa.importe, mapa.cargo, mapa.abono, mapa.saldo].includes(j)) continue;
        const largo = datos.reduce((s, f) => s + (typeof f[j] === 'string' ? f[j].length : 0), 0);
        if (largo > b) { b = largo; bj = j; }
      }
      if (bj >= 0) mapa.conceptos = [bj];
    }
    if (h < 0) h = filas.findIndex(f => f && mapa.fecha >= 0 && esFecha(f[mapa.fecha])) - 1; // puede quedar en -1: sin cabecera
    const cabecera = (filas[h] || []).map((c, i) => String(c == null || c === '' ? 'Columna ' + (i + 1) : c).trim());
    while (cabecera.length < ancho) cabecera.push('Columna ' + (cabecera.length + 1));
    return { h, mapa, cabecera };
  }

  function leeGenerico(filas, mapaForzado) {
    const det = detectaColumnas(filas);
    const mapa = mapaForzado || det.mapa;
    const h = det.h;
    if (mapa.fecha < 0 || (mapa.importe < 0 && mapa.cargo < 0 && mapa.abono < 0)) return null;
    // Banco y número de cuenta: se buscan en las filas de encabezado.
    const arriba = filas.slice(0, Math.max(h, 0) + (h >= 0 ? 0 : 0)).map(f => (f || []).join(' ')).join(' ');
    const txt = normaliza(arriba);
    const banco = BANCOS.find(b => new RegExp('\\b' + b + '\\b').test(txt)) || '';
    const cta = (String(arriba).match(/(?:ES\d{2}[\s\d]{18,30}|\b\d[\d\s-]{14,30}\d\b)/) || [''])[0].replace(/\D/g, '');
    const last4 = cta.slice(-4);
    const movs = [];
    for (let r = h + 1; r < filas.length; r++) {
      const f = filas[r] || [];
      const fecha = fechaISO(f[mapa.fecha]);
      let imp;
      if (mapa.importe >= 0) imp = numero(f[mapa.importe]);
      else {
        const c = mapa.cargo >= 0 ? numero(f[mapa.cargo]) : NaN, a = mapa.abono >= 0 ? numero(f[mapa.abono]) : NaN;
        imp = (isNaN(a) ? 0 : Math.abs(a)) - (isNaN(c) ? 0 : Math.abs(c));
        if (isNaN(a) && isNaN(c)) imp = NaN;
      }
      if (!fecha || isNaN(imp) || imp === 0) continue;
      const textos = (mapa.conceptos || []).map(i => limpiaTarjeta(f[i] == null ? '' : f[i]).replace(/\s+/g, ' ').trim()).filter(Boolean);
      movs.push({ fecha, fechaContable: fecha, concepto: textos[0] || 'Movimiento', detalle: textos.slice(1).join(' · '), extra: '',
        importe: Math.round(imp * 100) / 100, saldo: mapa.saldo >= 0 && !isNaN(numero(f[mapa.saldo])) ? numero(f[mapa.saldo]) : null });
    }
    const firma = hash(det.cabecera.map(c => normaliza(c)).join('|') + '|' + det.cabecera.length);
    const nombreBanco = banco ? capitaliza(banco).replace('Bbva', 'BBVA').replace('Ing', 'ING') : 'Cuenta';
    return { banco: nombreBanco, cuentaId: 'g-' + firma + (last4 ? '-' + last4 : ''), cuentaNombre: nombreBanco + (last4 ? ' ···' + last4 : ''),
      titular: null, movs, generico: true, firma, mapa, cabecera: det.cabecera };
  }

  // CSV: separador y codificación detectados, comillas respetadas.
  function leeCSV(texto) {
    const lineas = texto.replace(/^\ufeff/, '').split(/\r?\n/);
    const muestra = lineas.slice(0, 20).join('\n');
    const sep = [';', '\t', ',', '|'].map(c => [c, (muestra.match(new RegExp(c === '|' ? '\\|' : c, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
    const filas = [];
    let fila = [], campo = '', comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (comillas) {
        if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
        else campo += ch;
      } else if (ch === '"') comillas = true;
      else if (ch === sep) { fila.push(campo); campo = ''; }
      else if (ch === '\n') { fila.push(campo.replace(/\r$/, '')); filas.push(fila); fila = []; campo = ''; }
      else campo += ch;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.map(f => f.map(c => c.trim()));
  }

  // filas: matriz de celdas (primera hoja). mapa: columnas elegidas a mano (opcional).
  // cuenta: {id, nombre} cuando el usuario indica a qué cuenta pertenece el archivo (p. ej., una segunda cuenta del mismo banco).
  function leeExtracto(filas, mapa, cuenta) {
    const r = (!mapa && (leeBBVA(filas) || leeING(filas))) || leeGenerico(filas, mapa);
    if (!r) throw new Error('No encuentro las columnas de fecha e importe. Elige las columnas a mano.');
    if (cuenta && cuenta.id) { r.cuentaId = cuenta.id; r.cuentaNombre = cuenta.nombre || r.cuentaNombre; }
    if (!r.movs.length && !r.generico) throw new Error('El archivo no tiene movimientos.');
    // Huella estable de cada movimiento (con número de orden para repetidos idénticos del mismo día).
    const vistos = {};
    r.movs.forEach(m => {
      const base = [r.cuentaId, m.fecha, m.importe.toFixed(2), normaliza(m.concepto + ' ' + m.detalle)].join('|');
      vistos[base] = (vistos[base] || 0) + 1;
      m.huella = hash(base + '|' + vistos[base]);
      m.cuenta = r.cuentaId;
      m.nombre = nombreVisible(m.concepto, m.detalle);
    });
    return r;
  }
  // Para el ajuste manual: cabecera y propuesta de columnas.
  function columnas(filas) { return detectaColumnas(filas); }

  // ---------- Categorías ----------
  const R = (re, tipo, cat, sub) => ({ re, tipo, cat, sub });
  const REGLAS = [
    // Traspasos entre cuentas propias y ahorro
    R(/trp redondeo|trp fin mes|programa tu cuenta|movimiento ing|traspaso (emitido|recibido)|tu ahorro|cuenta naranja/, 'traspaso', 'Traspasos', 'Ahorro'),
    R(/trade republic|myinvestor|indexa|degiro|revolut/, 'traspaso', 'Traspasos', 'Inversión'),
    // Ingresos
    R(/nomina/, 'ingreso', 'Ingresos', 'Nómina'),
    R(/devoluciones tribut|aeat devol|devolucion/, 'ingreso', 'Ingresos', 'Devoluciones'),
    R(/bizum recibido/, 'ingreso', 'Ingresos', 'Bizum'),
    // Hogar
    R(/hipoteca|prestamo hipotec/, 'gasto', 'Hogar', 'Hipoteca'),
    R(/endesa|iberdrola(?! recarga)|naturgy|repsol luz|holaluz|octopus|totalenergies/, 'gasto', 'Hogar', 'Luz'),
    R(/pepe mobile|pepephone|movistar|vodafone|orange|digi spain|simyo|lowi|o2 |masmovil|yoigo|jazztel|fibra/, 'gasto', 'Hogar', 'Internet y móvil'),
    R(/ayuntamiento|aguas |emasa|aqualia/, 'gasto', 'Hogar', 'Agua y basura'),
    R(/spgr|recaudacion|diputacion|\bibi\b/, 'gasto', 'Hogar', 'IBI y tasas'),
    R(/gasoleo|gasoil|calefaccion|butano|pellet/, 'gasto', 'Hogar', 'Calefacción'),
    R(/ferreter|leroy merlin|bricomart|bricor|brico /, 'gasto', 'Hogar', 'Mantenimiento'),
    // Coche
    R(/\bitv\b|veiasa/, 'gasto', 'Coche', 'ITV'),
    R(/neumatic|norauto|midas|euromaster|feu vert|confortauto|taller/, 'gasto', 'Coche', 'Taller y ruedas'),
    R(/tesla|supercharg|zunder|ionity|wenea|recarga/, 'gasto', 'Coche', 'Recarga'),
    R(/\be\.s\.?(?=\s|[a-z])|pago en es (de|del)\b|^es de |estacion de servicio|gasolinera|repsol|cepsa|galp|petro|ballenoil|plenoil|shell|carburante|easygas|\bbp\b/, 'gasto', 'Coche', 'Combustible'),
    R(/parking|interparking|aparcamiento|peaje|telpark|easypark|via-t|viat/, 'gasto', 'Coche', 'Parking y peajes'),
    R(/\bdgt\b|trafico/, 'gasto', 'Coche', 'Sello e impuestos'),
    // Alimentación
    R(/\bdia\b|mercadona|lidl|carref|aldi|masymas|eroski|alcampo|hipercor|supermerc|alimentacion|fruter|carnicer|panader|covirán|coviran/, 'gasto', 'Alimentación', 'Supermercado'),
    // Salud
    R(/farmacia|fcia|parafarm/, 'gasto', 'Salud', 'Farmacia'),
    R(/optica|opticos/, 'gasto', 'Salud', 'Óptica'),
    R(/dermat|clinic|dental|medic|hospital|fisio|podolog|quiron|sanitas/, 'gasto', 'Salud', 'Médicos'),
    // Seguros (por asignar a su categoría)
    R(/seguro|helvetia|mapfre|nationale|allianz|\baxa\b|caser|mutua|linea directa|generali|santalucia|ocaso|reale/, 'gasto', 'Otros', 'Seguros'),
    // Ropa
    R(/decathlon|sprinter|forum sport|intersport/, 'gasto', 'Ropa', 'Deporte'),
    R(/stradivarius|bershka|zara|mango|\bh ?& ?m\b|\bhm\b|primark|pull ?& ?bear|newyorker|women ?secret|massimo|lefties|kiabi|calzedonia|springfield|cortefiel|zapat/, 'gasto', 'Ropa', 'Ropa y calzado'),
    // Ocio
    R(/spotify|netflix|hbo|\bmax\b|disney|google one|google play|google \*|anthropic|claude|chatgpt|openai|prime video|amazon digital|apple\.com|icloud|youtube|dazn|filmin/, 'gasto', 'Ocio', 'Suscripciones'),
    R(/restaurante|\bbar\b|cerveceria|cafeter|cafe |terraza|mcdonal|burger|telepizza|domino|kfc|taberna|tapas|pizz|asador|meson|kebab|sushi|wok/, 'gasto', 'Ocio', 'Restaurantes'),
    R(/hotel|booking|airbnb|viaje|renfe|vueling|ryanair|iberia|alsa|buscounchollo|parque|cine|teatro|entradas|ticketmaster/, 'gasto', 'Ocio', 'Viajes'),
    R(/\bgame\b|steam|playstation|nintendo|xbox/, 'gasto', 'Ocio', 'Juegos'),
    // Hijos y educación
    R(/academy|academia|idiomas|english/, 'gasto', 'Hijos y educación', 'Academia'),
    R(/kids|colegio|escuela|guarder|ampa|comedor/, 'gasto', 'Hijos y educación', 'Actividades'),
    R(/libreria|papeler|libros/, 'gasto', 'Hijos y educación', 'Material'),
    // Compras
    R(/paypal|amazon|miravia|aliexpress|shein|temu|ebay|cecotec/, 'gasto', 'Compras', 'Online'),
    R(/el corte ingles|financiera el corte/, 'gasto', 'Compras', 'Grandes almacenes'),
    R(/pcfix|informatica|mediamarkt|fnac|pccomponentes|worten/, 'gasto', 'Compras', 'Tecnología'),
    R(/bazar|chino/, 'gasto', 'Compras', 'Bazar'),
    R(/estanco|vape/, 'gasto', 'Compras', 'Estanco'),
    R(/primor|druni|perfumer|sephora|peluquer/, 'gasto', 'Compras', 'Cuidado personal'),
    // Otros
    R(/ret\. efectivo|retirada|reintegro|cajero/, 'gasto', 'Otros', 'Efectivo'),
    R(/bizum enviado|pago bizum/, 'gasto', 'Otros', 'Bizum'),
    R(/sindicato|afiliacion|asociacion|agrupacion|cuota socio/, 'gasto', 'Otros', 'Cuotas'),
    R(/comision|mantenimiento cuenta/, 'gasto', 'Otros', 'Comisiones'),
    R(/hacienda|aeat|impuesto|tributo/, 'gasto', 'Otros', 'Impuestos')
  ];

  const MAPA_ING = {
    'alimentacion': ['gasto', 'Alimentación', 'Otros'],
    'hogar': ['gasto', 'Hogar', 'Otros'],
    'vehiculo y transporte': ['gasto', 'Coche', 'Otros'],
    'ocio y viajes': ['gasto', 'Ocio', 'Otros'],
    'compras': ['gasto', 'Compras', 'Otros'],
    'nomina y otras prestaciones': ['ingreso', 'Ingresos', 'Nómina'],
    'otros ingresos': ['ingreso', 'Ingresos', 'Otros'],
    'movimientos excluidos': ['traspaso', 'Traspasos', 'Entre cuentas'],
    'inversion': ['traspaso', 'Traspasos', 'Inversión']
  };

  // titulares: nombres propios (el titular que aparece en el extracto) para reconocer transferencias a uno mismo.
  // reglasUsuario: [{patron, tipo, categoria, subcategoria}] aprendidas desde la app (tienen prioridad).
  function categoriza(m, reglasUsuario, titulares) {
    const texto = normaliza(m.concepto + ' ' + m.detalle + ' ' + (m.extra || ''));
    for (const r of (reglasUsuario || [])) {
      const p = normaliza(r.patron);
      if (p && texto.includes(p)) return { tipo: r.tipo, categoria: r.categoria, subcategoria: r.subcategoria, regla: 'usuario' };
    }
    for (const t of (titulares || [])) {
      const p = normaliza(t).split(' ').slice(0, 2).join(' ');
      if (p.length > 5 && texto.includes(p) && /transferencia|traspaso|bizum/.test(texto) && !/nomina/.test(texto))
        return { tipo: 'traspaso', categoria: 'Traspasos', subcategoria: 'Entre cuentas', regla: 'titular' };
    }
    for (const r of REGLAS) {
      if (r.re.test(texto)) {
        // Un ingreso nunca se clasifica como gasto (devoluciones de un comercio, por ejemplo).
        if (r.tipo === 'gasto' && m.importe > 0) return { tipo: 'gasto', categoria: r.cat, subcategoria: r.sub, regla: 'base' };
        return { tipo: r.tipo, categoria: r.cat, subcategoria: r.sub, regla: 'base' };
      }
    }
    const ic = normaliza(m.bancoCat);
    if (MAPA_ING[ic]) { const x = MAPA_ING[ic]; return { tipo: x[0], categoria: x[1], subcategoria: x[2], regla: 'banco' }; }
    if (m.importe > 0) return { tipo: 'ingreso', categoria: 'Ingresos', subcategoria: 'Otros', regla: 'ninguna' };
    return { tipo: 'gasto', categoria: 'Otros', subcategoria: 'Varios', regla: 'ninguna' };
  }

  // ---------- Detección de recibos e ingresos recurrentes ----------
  function mediana(a) { const s = a.slice().sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; }
  const ES_RECIBO = /^(recibo|adeudo|cargo cuota|cargo en cuenta)|adeudo|recibo/;

  // movs: movimientos ya categorizados. Devuelve propuestas para que el usuario las acepte o descarte.
  function detectaRecurrentes(movs) {
    if (!movs.length) return [];
    const fechas = movs.map(m => m.fecha).sort();
    const desde = fechas[0], hasta = fechas[fechas.length - 1];
    const mesesRango = (parseInt(hasta.slice(0, 4)) - parseInt(desde.slice(0, 4))) * 12 + (parseInt(hasta.slice(5, 7)) - parseInt(desde.slice(5, 7))) + 1;
    const grupos = {};
    for (const m of movs) {
      if (m.tipo === 'traspaso') continue;
      const k = m.tipo === 'ingreso' && m.subcategoria === 'Nómina' ? 'i:nomina ' + m.cuenta
        : (m.tipo === 'ingreso' ? 'i:' : 'g:') + claveConcepto(m.nombre || m.concepto);
      if (!k.slice(2)) continue;
      (grupos[k] = grupos[k] || []).push(m);
    }
    const props = [];
    for (const k in grupos) {
      const g = grupos[k];
      const ingreso = k[0] === 'i';
      const texto = normaliza(g[0].concepto + ' ' + g[0].detalle);
      const recibo = ES_RECIBO.test(texto) || /nomina/.test(texto);
      const porMes = {};
      g.forEach(m => { const mm = m.fecha.slice(0, 7); (porMes[mm] = porMes[mm] || []).push(m); });
      const mesesDistintos = Object.keys(porMes);
      const n = mesesDistintos.length;
      const imps = g.map(m => Math.abs(m.importe));
      const med = mediana(imps);
      const iguales = imps.filter(x => Math.abs(x - med) < 0.011).length / imps.length;
      const dias = g.map(m => parseInt(m.fecha.slice(8, 10)));
      // Suscripciones por tarjeta: mismo importe exacto en 4 o más meses.
      const suscripcion = !recibo && !ingreso && n >= 4 && iguales >= 0.8 && g.length <= n + 1;
      const nomina = ingreso && g[0].subcategoria === 'Nómina';
      if (!recibo && !suscripcion && !nomina) continue;
      if (ingreso && !nomina) continue;
      // Compras sueltas (varias al mes o tiendas online) no son recibos.
      if (!ingreso && ((n >= 3 && g.length > n * 1.5) || g[0].subcategoria === 'Online')) continue;
      // ¿Sigue activo? Racha de meses seguidos que llega hasta el final de los datos.
      const ordenados = mesesDistintos.slice().sort();
      const mesNum = mm => parseInt(mm.slice(0, 4)) * 12 + parseInt(mm.slice(5, 7));
      let racha = 1;
      for (let i = ordenados.length - 1; i > 0 && mesNum(ordenados[i]) - mesNum(ordenados[i - 1]) === 1; i--) racha++;
      const ultima = g.map(m => m.fecha).sort().pop();
      const activo = (Date.parse(hasta) - Date.parse(ultima)) / 86400000 <= 45;
      const mensual = n >= Math.max(3, Math.round(mesesRango * 0.75)) || (suscripcion && n >= Math.round(mesesRango * 0.6)) || (racha >= 3 && activo);
      // Importe por mes del año (suma de cargos de ese mes; la última vez que ocurrió).
      const importesMes = {};
      mesesDistintos.sort().forEach(mm => {
        const total = porMes[mm].reduce((s, m) => s + Math.abs(m.importe), 0);
        importesMes[parseInt(mm.slice(5, 7))] = Math.round(total * 100) / 100;
      });
      let meses = [], importe;
      if (mensual) {
        const excep = {};
        if (ingreso) {
          // Base: importe típico de un pago. Pagas extra: meses con un pago claramente mayor.
          importe = Math.round(mediana(imps) * 100) / 100;
          g.forEach(m => { if (Math.abs(m.importe) > importe * 1.4) excep[parseInt(m.fecha.slice(5, 7))] = Math.abs(m.importe); });
        } else {
          importe = Math.round(mediana(Object.values(importesMes)) * 100) / 100;
        }
        meses = [];
        props.push(propuesta(g, ingreso, 'mensual', meses, importe, excep, dias, imps, med));
      } else {
        meses = Object.keys(importesMes).map(Number).sort((a, b) => a - b);
        importe = Math.round(mediana(Object.values(importesMes)) * 100) / 100;
        props.push(propuesta(g, ingreso, 'meses', meses, importe, importesMes, dias, imps, med));
      }
    }
    // Primero lo que más pesa en el año.
    props.forEach(p => { p.anual = p.frecuencia === 'mensual' ? p.importe * 12 + Object.keys(p.importesMes).reduce((s, k) => s + p.importesMes[k] - p.importe, 0) : Object.values(p.importesMes).reduce((s, x) => s + x, 0); });
    return props.sort((a, b) => b.anual - a.anual);
  }
  function propuesta(g, ingreso, frecuencia, meses, importe, importesMes, dias, imps, med) {
    const ult = g.slice().sort((a, b) => a.fecha < b.fecha ? 1 : -1)[0];
    const variacion = imps.length > 1 ? (Math.max(...imps) - Math.min(...imps)) / (med || 1) : 0;
    const nomina = ingreso && ult.subcategoria === 'Nómina';
    return {
      nombre: nomina ? 'Nómina (' + (String(ult.cuenta).startsWith('bbva') ? 'BBVA' : 'ING') + ')' : (ult.nombre || nombreVisible(ult.concepto, ult.detalle)),
      patron: claveConcepto(ult.nombre || ult.concepto),
      tipo: ingreso ? 'ingreso' : 'gasto',
      categoria: ult.categoria, subcategoria: ult.subcategoria,
      cuenta: ult.cuenta,
      frecuencia, meses, importe, importesMes,
      dia: Math.round(mediana(dias)),
      estimado: variacion > 0.1,
      veces: g.length
    };
  }

  // ¿Este movimiento corresponde a este recurrente?
  function coincideRecurrente(m, r) {
    if (!r.patron) return false;
    if ((r.tipo === 'ingreso') !== (m.importe > 0)) return false;
    return claveConcepto(m.nombre || m.concepto).startsWith(normaliza(r.patron).split(' ').slice(0, 2).join(' '));
  }

  const api = { CATEGORIAS, REGLAS, leeExtracto, leeCSV, columnas, categoriza, detectaRecurrentes, coincideRecurrente, claveConcepto, normaliza, nombreVisible, limpiaTarjeta, hash, fechaISO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PreviumImport = api;
})(typeof self !== 'undefined' ? self : this);
