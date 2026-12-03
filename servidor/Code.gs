/**
 * Prévium · servidor en Google Apps Script.
 * Va dentro de tu hoja de Google «Prévium datos» (Extensiones › Apps Script).
 * Guarda los datos en la hoja y crea los avisos en un calendario propio llamado «Prévium».
 *
 * Instalación (una sola vez):
 *  1. Pega este archivo entero en Code.gs y guarda.
 *  2. Ejecuta la función «instalar» (te pedirá permisos para la hoja y el calendario).
 *  3. Implementar › Nueva implementación › Aplicación web:
 *     «Ejecutar como: yo» y «Quién tiene acceso: cualquier usuario».
 *  4. Abre «Ver registro de ejecución» de «instalar»: ahí está tu CLAVE.
 *     La URL de la aplicación web y esa clave se ponen en Prévium la primera vez.
 * Nunca pegues la clave en el repositorio: es lo único que protege tus datos.
 */

var ZONA = 'Europe/Madrid';
var VERSION_SERVIDOR = '1.0.0';

var HOJAS = {
  Movimientos: ['id', 'cuenta', 'fecha', 'nombre', 'concepto', 'detalle', 'importe', 'tipo', 'categoria', 'subcategoria', 'nota', 'estado', 'recurrente', 'creado'],
  Recurrentes: ['id', 'nombre', 'tipo', 'categoria', 'subcategoria', 'cuenta', 'frecuencia', 'meses', 'dia', 'importe', 'importesMes', 'estimado', 'patron', 'avisoDias', 'vehiculo', 'activo', 'ajustes'],
  Mantenimiento: ['id', 'vehiculo', 'fecha', 'tipo', 'km', 'taller', 'importe', 'nota', 'proxima', 'movimiento'],
  Reglas: ['patron', 'tipo', 'categoria', 'subcategoria'],
  Cuentas: ['id', 'nombre', 'clase', 'saldoBase', 'fechaBase', 'orden'],
  Config: ['clave', 'valor']
};

// ---------- Instalación ----------
function instalar() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  libro.setSpreadsheetTimeZone(ZONA);
  Object.keys(HOJAS).forEach(function (nombre) {
    var h = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
    var cab = HOJAS[nombre];
    h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
    h.setFrozenRows(1);
    // Texto plano: así las fechas e importes no se transforman al guardarse.
    h.getRange(1, 1, h.getMaxRows(), cab.length).setNumberFormat('@');
  });
  var hoja1 = libro.getSheetByName('Hoja 1') || libro.getSheetByName('Sheet1');
  if (hoja1 && hoja1.getLastRow() === 0 && libro.getSheets().length > 1) libro.deleteSheet(hoja1);
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLAVE')) props.setProperty('CLAVE', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8));
  calendario_();
  Logger.log('Instalación terminada. Tu CLAVE para Prévium es: ' + props.getProperty('CLAVE'));
}

// Por si necesitas volver a ver la clave.
function verClave() { Logger.log(PropertiesService.getScriptProperties().getProperty('CLAVE')); }

// Si crees que alguien ha visto tu clave: genera otra y ponla de nuevo en la app.
function cambiarClave() {
  PropertiesService.getScriptProperties().setProperty('CLAVE', Utilities.getUuid().replace(/-/g, ''));
  verClave();
}

// ---------- Web ----------
function doGet() {
  return salida_({ ok: true, app: 'Prévium', version: VERSION_SERVIDOR });
}

function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    var clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
    if (!clave || p.clave !== clave) return salida_({ ok: false, error: 'Clave incorrecta' });
    var datos = p.datos || {};
    switch (p.accion) {
      case 'hola': return salida_({ ok: true, version: VERSION_SERVIDOR });
      case 'todo': return salida_({ ok: true, datos: todo_() });
      case 'guardar': return salida_(conBloqueo_(function () { return guardar_(datos.hoja, datos.filas || []); }));
      case 'borrar': return salida_(conBloqueo_(function () { return borrar_(datos.hoja, datos.ids || []); }));
      case 'calendario': return salida_(conBloqueo_(function () { return sincronizaCalendario_(datos); }));
      default: return salida_({ ok: false, error: 'Acción desconocida' });
    }
  } catch (err) {
    return salida_({ ok: false, error: String(err && err.message || err) });
  }
}

function salida_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function conBloqueo_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function hoja_(nombre) {
  if (!HOJAS[nombre]) throw new Error('Hoja no permitida: ' + nombre);
  var h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre);
  if (!h) throw new Error('Falta la hoja «' + nombre + '». Ejecuta «instalar» de nuevo.');
  return h;
}

// ---------- Lectura ----------
function todo_() {
  var r = {};
  Object.keys(HOJAS).forEach(function (n) { r[n] = leer_(n); });
  return r;
}

function leer_(nombre) {
  var h = hoja_(nombre), cab = HOJAS[nombre], n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 1, n, cab.length).getDisplayValues().filter(function (f) { return f[0] !== ''; }).map(function (f) {
    var o = {};
    cab.forEach(function (c, i) { o[c] = f[i]; });
    return o;
  });
}

// ---------- Escritura (alta o cambio por la primera columna) ----------
function guardar_(nombre, filas) {
  var h = hoja_(nombre), cab = HOJAS[nombre];
  var n = Math.max(h.getLastRow() - 1, 0);
  var tabla = n ? h.getRange(2, 1, n, cab.length).getDisplayValues() : [];
  var pos = {};
  tabla.forEach(function (f, i) { if (f[0] !== '') pos[f[0]] = i; });
  var nuevas = [], cambiadas = 0;
  filas.forEach(function (o) {
    var k = String(o[cab[0]] == null ? '' : o[cab[0]]);
    if (!k) return;
    var fila = cab.map(function (c) { var v = o[c]; return v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)); });
    if (pos[k] !== undefined && pos[k] >= 0) { tabla[pos[k]] = fila; cambiadas++; }
    else if (pos[k] === undefined) { nuevas.push(fila); pos[k] = -1; }
  });
  // Se reescribe la tabla de una vez: mucho más rápido que fila a fila.
  if (cambiadas) h.getRange(2, 1, tabla.length, cab.length).setNumberFormat('@').setValues(tabla);
  if (nuevas.length) h.getRange(h.getLastRow() + 1, 1, nuevas.length, cab.length).setNumberFormat('@').setValues(nuevas);
  return { ok: true, nuevas: nuevas.length, cambiadas: cambiadas };
}

function borrar_(nombre, ids) {
  var h = hoja_(nombre), n = h.getLastRow() - 1;
  if (n < 1 || !ids.length) return { ok: true, borradas: 0 };
  var quitar = {};
  ids.forEach(function (k) { quitar[String(k)] = true; });
  var claves = h.getRange(2, 1, n, 1).getDisplayValues();
  var borradas = 0;
  for (var i = claves.length - 1; i >= 0; i--) {
    if (quitar[claves[i][0]]) { h.deleteRow(i + 2); borradas++; }
  }
  return { ok: true, borradas: borradas };
}

// ---------- Calendario ----------
function config_(clave, valor) {
  var props = PropertiesService.getScriptProperties();
  if (valor === undefined) return props.getProperty(clave);
  props.setProperty(clave, valor);
}

function calendario_() {
  var id = config_('CALENDARIO');
  var cal = id ? CalendarApp.getCalendarById(id) : null;
  if (!cal) {
    cal = CalendarApp.createCalendar('Prévium', { timeZone: ZONA, color: '#0B8043', summary: 'Recibos previstos y avisos de Prévium' });
    config_('CALENDARIO', cal.getId());
  }
  return cal;
}

// datos.eventos: [{clave, titulo, fecha:'AAAA-MM-DD', descripcion, avisoDias}]
// datos.importar: {dia:'MONDAY', hora:18} aviso semanal para importar extractos (o null para quitarlo)
function sincronizaCalendario_(datos) {
  var cal = calendario_();
  var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  var hasta = new Date(hoy.getTime() + 400 * 86400000);
  // Se borran solo los eventos que creó Prévium (llevan «previum:» en la descripción).
  var existentes = cal.getEvents(new Date(hoy.getTime() - 86400000), hasta);
  var borrados = 0;
  existentes.forEach(function (ev) {
    if (ev.isRecurringEvent()) return;
    if ((ev.getDescription() || '').indexOf('previum:') >= 0) { ev.deleteEvent(); borrados++; }
  });
  var creados = 0;
  (datos.eventos || []).forEach(function (e) {
    var fecha = Utilities.parseDate(e.fecha, ZONA, 'yyyy-MM-dd');
    var ev = cal.createAllDayEvent(e.titulo, fecha, { description: (e.descripcion || '') + '\n\nprevium:' + e.clave });
    ev.removeAllReminders();
    var dias = Math.max(1, Math.min(28, parseInt(e.avisoDias, 10) || 3));
    ev.addPopupReminder(dias * 1440 - 9 * 60); // a las 9:00, «dias» antes
    creados++;
  });
  var serieId = config_('SERIE_IMPORTAR');
  if (datos.importar && !serieId) {
    var inicio = proximoDia_(datos.importar.dia || 'MONDAY', datos.importar.hora || 18);
    var fin = new Date(inicio.getTime() + 10 * 60000);
    var regla = CalendarApp.newRecurrence().addWeeklyRule().onlyOnWeekday(CalendarApp.Weekday[datos.importar.dia || 'MONDAY']);
    var serie = cal.createEventSeries('Importar extractos en Prévium', inicio, fin, regla,
      { description: 'Descarga los movimientos de BBVA e ING y súbelos a Prévium.\n\nprevium-serie' });
    serie.removeAllReminders();
    serie.addPopupReminder(0);
    config_('SERIE_IMPORTAR', serie.getId());
  } else if (!datos.importar && serieId) {
    try { cal.getEventSeriesById(serieId).deleteEventSeries(); } catch (err) {}
    PropertiesService.getScriptProperties().deleteProperty('SERIE_IMPORTAR');
  }
  return { ok: true, creados: creados, borrados: borrados };
}

function proximoDia_(dia, hora) {
  var dias = { SUNDAY: 0, MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6 };
  var d = new Date();
  var delta = (dias[dia] - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + delta);
  d.setHours(hora, 0, 0, 0);
  if (d < new Date()) d.setDate(d.getDate() + 7);
  return d;
}
