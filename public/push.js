// Shows a reminder that arrives while Forge is closed. Part of the service worker.
// Newer iPhones can show the message by themselves. Everything else comes through here.
self.addEventListener('push', (event) => {
  let n = {}
  try { n = event.data.json().notification || {} } catch { /* Something always has to be shown, so use the words below. */ }
  event.waitUntil(self.registration.showNotification(n.title || 'Time for your Monday check-in', {
    body: n.body || 'Open Forge to check in.', icon: 'icon-192.png', lang: 'en-GB', tag: 'forge-check-in', data: n.navigate,
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const home = self.registration.scope
  const wanted = new URL(event.notification.data || '#/check-in', home).href
  const url = wanted.startsWith(home) ? wanted : home
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' })
    if (!open) return self.clients.openWindow(url)
    await open.navigate(url)
    return open.focus()
  })())
})
