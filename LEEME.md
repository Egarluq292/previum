# Prévium

Previsión de recibos y economía familiar. Cada persona entra con **su cuenta de Google**: la primera vez, Prévium crea en su Drive la hoja «Prévium datos» y en su Google Calendar el calendario «Prévium». No hay servidor propio: los datos de cada uno están en su propia cuenta y nadie más los ve.

> Este repositorio es público: aquí solo hay código. Ningún movimiento, saldo ni dato personal se sube aquí.

## Puesta en marcha (solo el administrador, una vez, desde el ordenador)

### 1. Proyecto de Google Cloud
1. Entra en <https://console.cloud.google.com> con tu cuenta y crea un proyecto llamado **Prévium**.
2. *APIs y servicios › Biblioteca*: activa **Google Sheets API**, **Google Drive API** y **Google Calendar API**.
3. *Google Auth Platform* (o *Pantalla de consentimiento de OAuth*) › **Empezar**:
   - Nombre de la app: **Prévium**. Correo de asistencia: el tuyo.
   - Audiencia: **Externa**.
   - Datos de contacto: tu correo. Acepta y crea.
4. *Acceso a datos › Añadir o quitar permisos*: añade estos dos y guarda:
   - `https://www.googleapis.com/auth/drive.file`
   - `https://www.googleapis.com/auth/calendar.app.created`
5. *Audiencia › Usuarios de prueba › Añadir usuarios*: tu correo y el de cada persona que vaya a usar la app (por ejemplo, Manolo). Deja la app en **Prueba**: así solo entra quien tú añadas.
6. *Clientes › Crear cliente*:
   - Tipo: **Aplicación web**. Nombre: Prévium.
   - *Orígenes de JavaScript autorizados*: `https://egarluq292.github.io`
   - Crea y copia el **ID de cliente** (termina en `.apps.googleusercontent.com`).
7. Pon ese ID en [`js/config.js`](js/config.js), en `googleClientId`. No es secreto: solo funciona desde la dirección autorizada.

### 2. GitHub Pages
En este repositorio: *Settings › Pages › Branch: main / (root) › Save*. La app queda en `https://egarluq292.github.io/previum/`.

## Para cada persona
1. Abrir `https://egarluq292.github.io/previum/` en el móvil y pulsar **Entrar con Google**.
2. Google avisará de que la app no está verificada: *Configuración avanzada › Ir a Prévium* y marcar los dos permisos (Drive y Calendar).
3. Crear un PIN (y, si quiere, activar la huella). Instalarla desde el menú del navegador: *Añadir a pantalla de inicio*.
4. *Importar* → elegir los movimientos del último año de cada banco y revisar los recibos detectados.

## Conexión directa con el banco (opcional)
Prévium puede traer solos los movimientos y el saldo mediante **Enable Banking** (PSD2), en su modo gratuito para uso personal: cada persona se registra y vincula **sus** cuentas. El permiso del banco dura hasta 180 días; Prévium avisa antes de que caduque y se renueva con un botón.

1. En <https://enablebanking.com/cp> entra con tu correo.
2. *API applications › Register new application*:
   - Environment: **Production**. Nombre: Prévium.
   - Allowed redirect URLs: `https://egarluq292.github.io/previum/`
   - URLs de privacidad y condiciones: puedes poner la misma dirección.
   - Deja que el navegador **genere la clave privada**: se descarga un archivo `.pem` cuyo nombre es el ID de la aplicación.
3. *Activate by linking accounts*: vincula tus cuentas (BBVA, ING…) con tus claves, en la página de cada banco.
4. En Prévium, en el dispositivo que más uses: *Ajustes › Conexión con el banco › Configurar*: el ID de la aplicación y el archivo `.pem`. La clave queda guardada solo en ese dispositivo.
5. *Conectar un banco* → elige el banco → da el permiso → elige a qué cuenta de Prévium va cada una.

Si Prévium avisa de que hace falta el **intermediario**: en Cloudflare, *Workers y Pages › Crear › Worker*, pega [`herramientas/intermediario-cloudflare.js`](herramientas/intermediario-cloudflare.js), despliega y pon su dirección en *Configuración*. No guarda nada ni tiene claves: solo reenvía.

## Uso semanal
- Los lunes a las 18:00 avisa el calendario «Prévium» para importar.
- Sirve el Excel o CSV de cualquier banco. BBVA e ING se leen solos; con otros bancos, la primera vez se comprueban las columnas (fecha, concepto, importe o cargo/abono) y Prévium lo recuerda.
- Lo repetido se descarta solo. Lo apuntado a mano queda como provisional y se une con el movimiento del banco (mismo importe, hasta 4 días de diferencia).
- La sesión de Google dura una hora; al abrir la app se renueva sola. Si no puede, aparece el botón **Conectar** y, mientras tanto, los cambios se guardan en el móvil.

## Cómo decide las cosas
- **Categorías:** reglas generales + las que cada uno enseña al marcar «Aplicar a todos los parecidos».
- **Traspasos** (entre cuentas propias, redondeos, ahorro): ni gasto ni ingreso.
- **Hucha:** suma al año de los recibos que no son mensuales, dividida entre 12.
- **Previsto a fin de mes:** saldo + ingresos fijos que faltan − recibos que faltan − gasto diario medio de los últimos 90 días (sin recibos ni traspasos) × días que quedan.
- **Avisos:** los recibos de los próximos 4 meses van al calendario «Prévium», con aviso a las 9:00 los días elegidos antes.

## Archivos
| Archivo | Qué es |
|---|---|
| `index.html`, `styles.css`, `js/app.js` | La app |
| `js/google.js` | Entrada con Google, hoja en Drive y calendario |
| `js/banco.js` | Conexión directa con el banco (Enable Banking) |
| `herramientas/intermediario-cloudflare.js` | Intermediario opcional para la conexión con el banco |
| `js/importador.js` | Lectura de extractos (BBVA, ING y cualquier Excel o CSV), categorías y detección de recibos |
| `js/config.js` | ID de cliente de Google |
| `sw.js`, `manifest.webmanifest`, `iconos/` | App instalable y sin conexión |
| `vendor/xlsx.full.min.js` | Lector de Excel (SheetJS, licencia Apache 2.0) |

En cada versión: subir `APP_VERSION` en `js/app.js`, `CACHE` en `sw.js` y añadir la entrada en `CAMBIOS.md`.
