# Hábitos Diarios · PWA instalable

## Ejecutar
1. Descomprime el ZIP y abre la carpeta `PWA_Habitos_Diarios` en Visual Studio Code.
2. Abre `index.html` → clic derecho → **Open with Live Server**.
3. La URL debe empezar por `http://127.0.0.1` o `http://localhost` (o `https://` si la publicas).

## Importante: ¿por qué «no funcionaban los botones»?
Si abres `index.html` en una **vista previa** (la de un chat, un visor de ZIP o un iframe), el navegador bloquea el guardado y el envío de formularios, y los botones parecían no hacer nada.
Desde la versión 2.2 la app funciona igual en esos casos: guarda en memoria y muestra el aviso «Vista previa: los datos no se guardan al cerrar».
Para que tus datos **se guarden** y puedas **instalarla**, ábrela con Live Server (o publicada en HTTPS).

## Instalar la app
- **Chrome / Edge (PC o Android):** aparece el botón **⬇ Instalar app** arriba a la derecha, o el icono de instalar en la barra de direcciones.
- **iPhone / iPad (Safari):** Compartir → **Agregar a pantalla de inicio** (la app muestra esta instrucción la primera vez).
- Publicada en GitHub Pages, Netlify o Vercel funciona igual (requieren HTTPS, que ya traen).

## Novedades de la versión 2.2
- Todos los botones funcionan también en vistas previas y abriendo el archivo directo (sin depender de `confirm()` ni del envío de formularios).
- «Borrar todos» e «Importar» ya no piden confirmación con ventana emergente: muestran **Deshacer**.
- «Exportar» también copia la copia de seguridad al portapapeles; «Compartir» copia el texto si el menú de compartir no está disponible.

## Novedades de la versión 2.1
- **Metas con contador:** «Veces al día» (por ejemplo, 8 vasos de agua). Cada toque suma uno; el icono se va llenando.
- **Ficha de cada hábito:** toca el nombre para ver la racha actual, la mejor racha, las veces cumplido, el porcentaje de cumplimiento y un **calendario mensual** donde puedes marcar días.
- **Pausar hábitos:** deja de contarlos sin perder su historial (se ven en «Todos» y se reactivan con ▶️).
- **Reordenar** con ↑ ↓ desde la ficha.
- **Compartir progreso** (menú de compartir del teléfono o se copia al portapapeles).
- **Capturas en el manifest:** Chrome y Android muestran una ventana de instalación más completa.

## Novedades de la versión 2
- **Instalable:** iconos 192/512 px, icono *maskable* para Android, icono de Apple, accesos directos (clic derecho sobre el icono: «Nuevo hábito», «Pendientes»).
- **Días personalizados:** elige qué días de la semana toca cada hábito (o usa Diario / Entre semana / Fines de semana).
- **Rachas 🔥** por hábito y mejor racha activa.
- **Últimos 7 días** en cada hábito; toca un día pasado para corregirlo.
- **Anillo de progreso**, porcentaje de los últimos 30 días y **mapa de calor** de 15 semanas.
- **Filtros** Hoy / Pendientes / Todos.
- **Editar** hábitos (nombre, icono, días) y **Deshacer** al eliminar.
- **Tema claro / oscuro** (respeta el del sistema).
- **Recordatorio diario** con notificación si quedan pendientes (mientras la app esté abierta o en segundo plano).
- **Exportar / importar** copia de seguridad en JSON.
- **Contador de pendientes** sobre el icono de la app instalada (donde el sistema lo admite).
- **Aviso de nueva versión** con botón «Actualizar».
- Celebración con confeti al completar el día, vibración al marcar, accesibilidad mejorada.
- Los datos de la versión 1 se migran automáticamente.

## Probar (F12 → Application)
- **Manifest:** sin errores, con iconos y accesos directos.
- **Service Workers:** `sw.js` activo.
- **Cache Storage:** `habitos-pwa-v2.2.0`.
- **Sin conexión:** Network → Offline y recarga.
- **Actualizaciones:** cambia `VERSION` en `sw.js`, recarga y verás el aviso «Hay una nueva versión».

## Archivos
- `index.html` – interfaz · `styles.css` – diseño · `app.js` – lógica y almacenamiento
- `manifest.json` – configuración PWA · `sw.js` – caché, modo sin conexión y notificaciones
- `icons/` – iconos de la app (el original está en `icon.svg`)
- `screenshots/` – capturas que se ven en la ventana de instalación

Nota: los datos se guardan en el navegador (localStorage). Usa Exportar/Importar para pasarlos a otro dispositivo.
