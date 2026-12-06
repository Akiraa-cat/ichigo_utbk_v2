const CACHE_NAME = 'utkb-static-v2-notifications'
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/assets/images/ichigo-logo.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('utbk-static-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('push', (event) => {
  let payload = null
  try {
    payload = event.data ? event.data.json() : null
  } catch {
    payload = null
  }
  if (!payload || typeof payload !== 'object') return

  const type = typeof payload.type === 'string' ? payload.type : 'ichigo'
  const title = typeof payload.title === 'string' ? payload.title : 'Ichigo'
  const body = typeof payload.body === 'string' ? payload.body : 'Ada pengingat baru dari Ichigo.'
  const rawDestination = typeof payload.destinationUrl === 'string' ? payload.destinationUrl : '/'
  let destination = '/'
  try {
    const candidate = new URL(rawDestination, self.location.origin)
    if (
      candidate.origin === self.location.origin &&
      candidate.pathname.startsWith('/') &&
      !candidate.pathname.startsWith('/api/') &&
      !candidate.pathname.startsWith('/auth/')
    ) {
      destination = `${candidate.pathname}${candidate.search}${candidate.hash}`
    }
  } catch {
    destination = '/'
  }

  const options = {
    body,
    icon: typeof payload.icon === 'string' ? payload.icon : '/icons/icon-192.png',
    badge: typeof payload.badge === 'string' ? payload.badge : '/icons/icon-192.png',
    tag: typeof payload.notificationId === 'string'
      ? `ichigo-${payload.notificationId}`
      : `ichigo-${type}`,
    renotify: true,
    data: {
      type,
      destinationUrl: destination,
      relatedEntityId: payload.relatedEntityId || null,
      notificationId: payload.notificationId || null,
    },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const rawDestination = event.notification.data?.destinationUrl
  let destination = '/'
  try {
    const candidate = new URL(typeof rawDestination === 'string' ? rawDestination : '/', self.location.origin)
    if (
      candidate.origin === self.location.origin &&
      candidate.pathname.startsWith('/') &&
      !candidate.pathname.startsWith('/api/') &&
      !candidate.pathname.startsWith('/auth/')
    ) {
      destination = `${candidate.pathname}${candidate.search}${candidate.hash}`
    }
  } catch {
    destination = '/'
  }

  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    })
    const ichigoClients = clientsList.filter((client) =>
      client.url && new URL(client.url).origin === self.location.origin,
    )
    const standaloneClient = ichigoClients.find((client) =>
      client.url && new URL(client.url).pathname !== '/login',
    )
    const target = standaloneClient || ichigoClients[0]
    if (target) {
      await target.navigate(destination)
      await target.focus()
      return
    }
    await self.clients.openWindow(destination)
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)

  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    request.mode === 'navigate'
  ) {
    return
  }

  if (
    !url.pathname.startsWith('/_nuxt/') &&
    !['manifest', 'script', 'style', 'font', 'image'].includes(request.destination)
  ) {
    return
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse

      return fetch(request).then((response) => {
        if (!response.ok || response.type !== 'basic') return response

        return caches
          .open(CACHE_NAME)
          .then((cache) => cache.put(request, response.clone()))
          .catch((error) => {
            console.warn('Static asset could not be cached.', error)
          })
          .then(() => response)
      })
    }),
  )
})
