// Service worker de dentro (M16-B): solo notificaciones. No guarda páginas ni datos.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // Mensaje dañado: se avisa sin detalle (el iPhone exige mostrar algo siempre).
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'dentro', {
      body: data.body || 'Tienes un aviso nuevo',
      icon: '/brand/app-192.png',
      tag: data.tag || 'dentro',
      renotify: true,
      lang: 'es-MX',
      data: { url: data.url || '/notificaciones' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin)
  // Solo se abre la propia app.
  const path = target.origin === self.location.origin ? target.pathname + target.search : '/'
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows[0]
      if (!open) return self.clients.openWindow(path)
      // Con la app abierta se navega dentro de ella, sin recargarla.
      await open.focus()
      open.postMessage({ type: 'dentro:abrir', path })
    })(),
  )
})
