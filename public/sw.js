// Monelle's service worker: shows reminders and opens Monelle when one is tapped.
// It caches nothing, so no money information is stored by it on the device.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const discreet = data.discreet === true
  // The server never sends amounts or details; the text is still length-limited here.
  const title = typeof data.title === 'string' ? data.title.slice(0, 40) : discreet ? 'Notes' : 'Monelle'
  const body = typeof data.body === 'string' ? data.body.slice(0, 140) : 'You have a new reminder.'
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: discreet ? '/icons/notes-192.png' : '/icons/monelle-192.png',
      tag: 'mona-reminder',
      data: { url: '/home' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus()
      }
      return self.clients.openWindow('/home')
    }),
  )
})
