# Prévium

Previsión de recibos y economía familiar. La app vive en GitHub Pages y guarda los datos en **tu** hoja de Google, a través de un pequeño servidor de Apps Script. Los avisos de recibos llegan a un calendario propio llamado «Prévium».

> Este repositorio es público: aquí solo hay código. Tus movimientos, la URL del servidor y la clave **nunca** se suben aquí.

## Puesta en marcha (una sola vez, desde el ordenador)

1. **Hoja de Google.** Crea una hoja nueva llamada «Prévium datos».
2. **Servidor.** En la hoja: *Extensiones › Apps Script*. Borra lo que haya en `Code.gs`, pega entero el archivo [`servidor/Code.gs`](servidor/Code.gs) y guarda.
3. **Instalar.** Arriba, elige la función `instalar` y pulsa *Ejecutar*. Acepta los permisos (hoja y calendario). Al terminar, abre *Registro de ejecución*: ahí aparece tu **CLAVE**. Cópiala.
4. **Publicar.** *Implementar › Nueva implementación › Tipo: Aplicación web*.
   - Ejecutar como: **yo**.
   - Quién tiene acceso: **cualquier usuario**.
   - Copia la **URL** que termina en `/exec`.
5. **GitHub Pages.** En este repositorio: *Settings › Pages › Branch: main / (root) › Save*. La app queda en `https://egarluq292.github.io/previum/`.
6. **Abrir la app** en el móvil, pegar la URL y la clave, y crear tu PIN. Después te ofrecerá entrar con la huella.
7. **Primera importación.** *Importar* → elige los Excel de BBVA e ING del último año. Revisa los recibos detectados y acepta los buenos.

### Si cambias el servidor
Cada vez que se actualice `servidor/Code.gs`: pégalo de nuevo y en *Implementar › Gestionar implementaciones › Editar (lápiz) › Versión: nueva versión › Implementar*. La URL no cambia.

### Si crees que alguien ha visto tu clave
Ejecuta `cambiarClave` en Apps Script y pon la nueva en *Ajustes › Conexión* de la app.

## Uso semanal
- Los lunes a las 18:00 te avisa el calendario «Prévium» para importar.
- Descarga «Últimos movimientos» de BBVA y los movimientos de ING, y súbelos en *Importar*. Lo repetido se descarta solo.
- Lo que apuntes a mano queda como provisional y se une con el movimiento del banco al importar (mismo importe, hasta 4 días de diferencia).

## Cómo decide las cosas
- **Categorías:** reglas generales + las que tú enseñas al marcar «Aplicar a todos los parecidos».
- **Traspasos** (redondeo, «Programa tu cuenta», Naranja, transferencias a tu nombre): ni gasto ni ingreso; no inflan las estadísticas.
- **Hucha:** suma al año de los recibos que no son mensuales, dividida entre 12.
- **Previsto a fin de mes:** saldo + ingresos fijos que faltan − recibos que faltan − gasto diario medio de los últimos 90 días (sin recibos ni traspasos) × días que quedan.
- **Avisos:** los recibos de los próximos 4 meses se copian al calendario «Prévium», con aviso a las 9:00 los días que elijas antes.

## Archivos
| Archivo | Qué es |
|---|---|
| `index.html`, `styles.css`, `js/app.js` | La app |
| `js/importador.js` | Lectura de extractos de BBVA e ING, categorías y detección de recibos |
| `servidor/Code.gs` | Servidor en Apps Script (hoja + calendario) |
| `sw.js`, `manifest.webmanifest`, `iconos/` | App instalable y sin conexión |
| `vendor/xlsx.full.min.js` | Lector de Excel (SheetJS, licencia Apache 2.0) |

En cada versión: subir `APP_VERSION` en `js/app.js`, `CACHE` en `sw.js` y añadir la entrada en `CAMBIOS.md`.
