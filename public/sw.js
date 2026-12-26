const CACHE_NAME = 'krikbuzz-shell-v1';
const APP_SHELL = ['/', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key.startsWith('krikbuzz-') && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname === '/api/matches/demo/scorecard') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return await cache.match(request) || new Response(
          JSON.stringify({ error: 'Offline scorecard is not cached yet' }),
          { status: 503, headers: { 'content-type': 'application/json' } }
        );
      }
    })());
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (
      await caches.match('/') || new Response('Krikbuzz Live is offline.', { status: 503 })
    )));
    return;
  }

  if (['/manifest.webmanifest', '/icon.svg'].includes(url.pathname)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'cache-scorecard' || !event.data.snapshot) return;
  event.waitUntil(caches.open(CACHE_NAME).then(cache => {
    const request = new Request('/api/matches/demo/scorecard');
    const response = new Response(JSON.stringify(event.data.snapshot), {
      headers: { 'content-type': 'application/json' }
    });
    return cache.put(request, response);
  }));
});

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text() || 'A wicket fell in the live match.' };
  }
  event.waitUntil(self.registration.showNotification(data.title || 'Krikbuzz Live', {
    body: data.body || 'A wicket fell in the live match.',
    icon: '/icon.svg',
    badge: '/icon.svg',
    data: { url: data.url || '/' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const open = windows.find(client => client.url === target);
    return open ? open.focus() : self.clients.openWindow(target);
  }));
});
