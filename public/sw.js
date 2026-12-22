// Handles admin order alerts only. It does not cache pages, so updates always show.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {}
  event.waitUntil(self.registration.showNotification(data.title ?? 'New order', {
    body: data.body,
    tag: data.tag,
    icon: '/icon-192.png',
    requireInteraction: true,
    data: { url: '/admin' },
  }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const admin = windows.find((client) => new URL(client.url).pathname.startsWith('/admin'))
    return admin ? admin.focus() : self.clients.openWindow('/admin')
  })())
})
