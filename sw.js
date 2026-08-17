/* ============================================
   sw.js — Service Worker: installability + offline
   app shell caching + notification display + real push.

   Two independent notification paths live here:
   1. In-page `setTimeout` alerts (js/notifications.js) call
      registration.showNotification() through this worker —
      needed because Android Chrome throws on `new
      Notification(...)` called directly from a page.
   2. Real push (this file's `push` handler below), sent by
      api/send-due-notifications.js via Firebase Cloud
      Messaging. This is what fires with the tab/app fully
      closed — delivery happens at the OS/push-service level,
      not in page JS, so the page doesn't need to be running.
   ============================================ */

const CACHE_NAME = 'dayforge-shell-v1';

// Stable, non-versioned paths safe to precache. JS files carry a `?v=N`
// cache-buster in index.html and get cached opportunistically as they're
// fetched instead, so this list never goes stale when that version bumps.
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './styles/main.css',
  './styles/animations.css',
  './styles/timetable.css',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    ).then(() => self.clients.claim())
  );
});

// Network-first for same-origin GETs (keeps app code fresh), falling back
// to cache when offline; opportunistically caches whatever succeeds.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req))
  );
});

// Real push, delivered via FCM even with the app fully closed. Payload
// shape comes from api/send-due-notifications.js's `webpush.notification`
// field; parsed defensively since the exact wire shape FCM wraps it in
// isn't something we can unit-test without a live Firebase project.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = {};
  }
  const n = payload.notification || payload.data || payload;
  const title = n.title || 'DayForge';
  const options = {
    body: n.body || '',
    icon: n.icon || '/icon.svg',
    badge: '/icon.svg',
    tag: n.tag || ('dayforge-push-' + Date.now()),
    requireInteraction: false,
    silent: false,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});
