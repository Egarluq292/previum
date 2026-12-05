# Cambios

## 1.8.0 · 5 de diciembre de 2026
- PC y tableta en horizontal: menú lateral (con Buscar y Ajustes), contenido en dos columnas (tres en pantallas muy anchas) y ventanas centradas.

## 1.7.0 · 5 de diciembre de 2026
- El buscador mira también el historial de los coches («rueda», «aceite», «ITV»…).
- Próxima revisión por kilómetros: cada coche guarda sus kilómetros, Prévium calcula cuántos haces al año y estima cuándo toca.
- «Lo pagó otra persona»: queda en el historial del coche, pero no cuenta en tus gastos.
- Cada anotación guarda qué se le hizo (aceite, filtros, pastillas…).

## 1.6.1 · 4 de diciembre de 2026
- Modo de prueba: el bazar de ejemplo ya viene categorizado.

## 1.6.0 · 4 de diciembre de 2026
- Pantalla de bienvenida: «Probar con datos de ejemplo». Datos inventados, solo en memoria (no toca Google ni el móvil), con una guía rápida de 7 pasos.
- Ajustes › «Ver la guía rápida» para repasarla cuando quieras.

## 1.5.11 · 4 de diciembre de 2026
- Límite diario del banco: mensaje claro y sin reintentos que gasten consultas; el banco se consulta solo cada 8 h y, al tirar hacia abajo, solo si han pasado 3 h.
- Intermediario (versión 2): indica al banco que estás delante, para evitar el límite de 4 consultas al día.

## 1.5.10 · 4 de diciembre de 2026
- Corregido: «Nueva cuenta de ahorro» no creaba la cuenta si ya había otra con el mismo número de banco en su identificador.

## 1.5.9 · 4 de diciembre de 2026
- Separar cuentas unidas por error: al llevar una cuenta del banco a otra cuenta de Prévium, sus movimientos pasados se mueven con ella, sin duplicarse.

## 1.5.8 · 4 de diciembre de 2026
- «Otros › Varios» se muestra como «Sin categoría», y Guardar avisa si no has elegido otra.

## 1.5.7 · 4 de diciembre de 2026
- Al descargar de Google, los cambios aún no subidos se aplican encima en vez de perderse o de bloquear la descarga.
- Las reglas de «Aplicar a todos» se aplican siempre al abrir.

## 1.5.6 · 4 de diciembre de 2026
- Botón del ojo en el inicio: oculta el saldo, lo que te quedará, el ahorro y lo que falta en recibos. Se recuerda en ese móvil.

## 1.5.5 · 4 de diciembre de 2026
- Corregido: si categorizabas mientras la app descargaba tus datos, el cambio se perdía en pantalla. Ahora se respeta.
- Lo que siga sin categoría y encaje con una regla tuya se categoriza solo al abrir o actualizar.

## 1.5.4 · 4 de diciembre de 2026
- Inicio: el ahorro se ve a simple vista; al tocarlo, todas tus cuentas con su saldo y el total.

## 1.5.3 · 4 de diciembre de 2026
- Previsión reordenada: «Recibos por mes» arriba; al tocar un mes se ve qué llega y por qué está cargado.
- «Lo que viene»: los botones 30 días, 3 meses y 12 meses están junto a la lista que cambian y muestran el total.
- «Apartar» (inicio) abre su explicación directamente y deja claro que la transferencia se hace en el banco.

## 1.5.2 · 4 de diciembre de 2026
- El aviso con «Deshacer» ocupa el ancho de la pantalla y acorta los nombres largos del banco.

## 1.5.1 · 4 de diciembre de 2026
- Corregido: el aviso «no ha llegado» salía con la nómina de BBVA aunque sí había llegado (por las dos cuentas de BBVA aún sin unir). Los movimientos se vuelven a unir solos.
- Texto del aviso más claro.

## 1.5.0 · 4 de diciembre de 2026
- Textos más claros: «Apartar para recibos grandes» (antes «Hucha de irregulares»), con explicación y lista de esos recibos; «Aproximado» en lugar de «Estimado · por confirmar»; «Te quedará a fin de mes».
- Inicio: con el banco conectado, el botón «Importar» pasa a ser «Actualizar»; sin banco sigue saliendo «Importar».
- La previsión aprende sola: cuando llega un recibo, se queda con el importe real (y las pagas extra en su mes); avisa si un recibo sube o baja, si uno no ha llegado y si dos fijos parecen el mismo.
- Los fijos con cuenta solo se unen a movimientos de esa cuenta (la nómina de un banco ya no se mezcla con la del otro).
- Categorizar con un toque desde las categorías más usadas, con «Deshacer».
- Tirar hacia abajo actualiza los datos sin recargar la app y sin pedir el PIN o la huella.

## 1.4.3 · 4 de diciembre de 2026
- Recibos e ingresos mensuales: se pueden poner meses con otro importe (pagas extra, recibos de invierno).

## 1.4.2 · 4 de diciembre de 2026
- Borrar pide un segundo toque de confirmación y, después, deja «Deshacer» durante 8 segundos (recibos, apuntes, mantenimientos, reglas, categorías y sugerencias descartadas). Desconectar un banco y unir cuentas también piden confirmación.

## 1.4.1 · 4 de diciembre de 2026
- Las nóminas detectadas llevan el nombre real de su cuenta (antes, una nómina de BBVA conectada por el banco podía salir como «ING»).

## 1.4.0 · 4 de diciembre de 2026
- Unir cuentas: si dos cuentas son la misma (la del Excel y la del banco), se unen desde Ajustes › Cuentas y se quitan los movimientos repetidos.
- Al conectar un banco con varias cuentas, ya no se crea una cuenta nueva por defecto si hay dudas: hay que elegir.

## 1.3.3 · 4 de diciembre de 2026
- Importar un extracto de una cuenta ya conectada al banco no duplica los movimientos que llegaron por la conexión.

## 1.3.2 · 4 de diciembre de 2026
- Intermediario: si la dirección se pega sin «https://» o con algo detrás, se corrige sola.

## 1.3.1 · 4 de diciembre de 2026
- Conexión con el banco: si el ID de la aplicación se pega con «.pem» al final, se quita solo.

## 1.3.0 · 3 de diciembre de 2026
- Conexión directa con el banco (Enable Banking): trae solos los movimientos y el saldo al abrir la app; avisa antes de que caduque el permiso y se renueva con un botón. Sin duplicar lo ya importado por archivo.

## 1.2.1 · 3 de diciembre de 2026
- Al crear una categoría o subcategoría, el campo ocupa todo el ancho y el nombre se lee entero.

## 1.2.0 · 3 de diciembre de 2026
- Categorías y subcategorías propias: se crean desde cualquier desplegable («+ Nueva…») o en Ajustes › Categorías, y se guardan en tu hoja.

## 1.1.1 · 3 de diciembre de 2026
- Importar: se puede elegir a qué cuenta pertenece cada archivo (útil con dos cuentas del mismo banco, como las de ahorro), o crear otra cuenta nueva.

## 1.1.0 · 3 de diciembre de 2026
- La app se actualiza sola, también estando abierta: busca versión nueva al volver a ella y cada 15 minutos, y se recarga cuando no estás haciendo nada, sin pedir el PIN y en la misma pantalla.

## 1.0.2 · 3 de diciembre de 2026
- Coches: botón «Añadir o quitar» para gestionar los coches desde su propia pantalla.

## 1.0.0 · 3 de diciembre de 2026
Primera versión.
- Cada persona entra con su cuenta de Google; la app crea sola su hoja en Drive y su calendario «Prévium».
- Importación de extractos de cualquier banco (Excel o CSV) sin duplicados: BBVA e ING automáticos; otros bancos, eligiendo las columnas una vez. El número de tarjeta no se guarda.
- Categorías automáticas, reglas aprendidas y detección de traspasos entre cuentas propias y ahorro.
- Recibos e ingresos fijos detectados a partir del historial (mensuales y de meses concretos, con pagas extra).
- Inicio: saldo de hoy, previsto a fin de mes con desglose, próximos recibos y buscador.
- Previsión: hucha de irregulares, recibos por mes y lista de los próximos 30 días, 3 meses o 12 meses; confirmar importes estimados.
- Estadísticas por mes y por categoría, comparadas con tu media.
- Coches: historial de mantenimiento (ITV, revisiones, ruedas…), próximas fechas y gastos del banco sin asignar.
- Avisos en el calendario «Prévium» y recordatorio semanal para importar.
- PIN y huella en cada móvil.
- App instalable que abre sin conexión; los cambios se envían cuando vuelve la red.
