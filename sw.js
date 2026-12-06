// Service Worker de Hábitos Diarios
// Cambia VERSION cada vez que modifiques un archivo para que los usuarios reciban la actualización.
const VERSION = "v2.2.0";
const CACHE_NAME = `habitos-pwa-${VERSION}`;
const FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/shortcut-96.png"
];
// Las capturas de pantalla (screenshots/) solo las usa el diálogo de instalación; no se guardan en caché.

// Instalación: guarda en caché los archivos principales.
// No llamamos a skipWaiting aquí: la app muestra un aviso "Nueva versión" y el usuario decide cuándo actualizar.
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(FILES)));
});

// Activación: elimina cachés de versiones anteriores.
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("habitos-pwa-") && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// La página pide activar la nueva versión.
self.addEventListener("message", event => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  if (event.data === "GET_VERSION") event.source?.postMessage({ type: "VERSION", version: VERSION });
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  // Navegación (HTML): primero la red, si falla usa la caché. Así siempre ves lo último cuando hay conexión.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put("./index.html", copy));
          return res;
        })
        .catch(() => caches.match("./index.html", { ignoreSearch: true }))
    );
    return;
  }

  // Resto de archivos: responde desde caché al instante y actualiza en segundo plano (stale-while-revalidate).
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      const network = fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

// Al tocar una notificación, abre (o enfoca) la app.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      const open = list.find(c => "focus" in c);
      return open ? open.focus() : self.clients.openWindow("./index.html?filtro=pendientes");
    })
  );
});
