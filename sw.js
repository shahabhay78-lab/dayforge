/* ============================================
   sw.js — Service Worker: installability + offline
   app shell caching + notification display.

   NOTE: this does NOT make setTimeout-scheduled alerts
   survive a closed tab/browser — that needs real Web
   Push (FCM) with a backend, which is a bigger, separate
   piece of work. What this DOES fix: Android Chrome
   throws on `new Notification(...)` called directly from
   a page (requires going through a service worker via
   registration.showNotification instead), and it makes
   the app installable + usable offline once visited.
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
