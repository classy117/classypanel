'use strict';
// Keeps the page and its files on the device, so the app opens right away instead of showing white until the first answer comes
// in over the internet. There's nothing private in them: everything about the server comes from /api, which is never kept.
//
// Only "/" comes from the device. Every other address goes out as usual, so "/?signin" always reaches the Cloudflare login.
const SHELL = 'shell';

// The page names the version of each file. The files go in first, so a page that's kept always has everything it needs.
async function keep() {
  const cache = await caches.open(SHELL);
  const page = await fetch('/', { cache: 'no-cache', redirect: 'manual' });
  if (!page.ok) throw new Error('no page');  // also when the Cloudflare login ran out
  const text = await page.clone().text();
  if (!text.includes('id="boot"')) throw new Error('not our page');
  const wanted = [...new Set([...text.matchAll(/(?:href|src)="(\/[\w-]+\.\w+\?v=\w+)"/g)].map((found) => found[1]))];
  await Promise.all(wanted.map(async (path) => {
    if (await cache.match(path, { ignoreVary: true })) return;
    const file = await fetch(path, { redirect: 'manual' });
    if (!file.ok) throw new Error('no ' + path);
    await cache.put(path, file);
  }));
  await cache.put('/', page);
  for (const old of await cache.keys()) {
    const url = new URL(old.url);
    if (url.pathname + url.search !== '/' && !wanted.includes(url.pathname + url.search)) await cache.delete(old);
  }
}

self.addEventListener('install', (event) => event.waitUntil(keep().then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// The page asks for this when the panel was updated. It loads itself again after the answer.
self.addEventListener('message', (event) => {
  const answer = (done) => event.ports[0].postMessage(done);
  event.waitUntil(keep().then(() => answer(true), () => answer(false)));
});

// A notification from the panel. iPhones stop passing them on if one isn't shown.
self.addEventListener('push', (event) => {
  let news = {};
  try { news = event.data.json(); } catch (error) { /* shown without its text */ }
  // where: the part of the page that's about it
  event.waitUntil(self.registration.showNotification(news.title || 'Something needs your attention', { body: news.text || 'Open the panel to see what it is.', tag: news.kind || 'panel', renotify: true, data: { where: String(news.open || '') }, icon: '/icon-app-192.png' }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const where = (event.notification.data || {}).where || '';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
    if (!open.length) return self.clients.openWindow('/#' + where);
    open[0].postMessage({ where });
    return open[0].focus();
  }));
});

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const page = request.mode === 'navigate' && url.pathname === '/' && !url.search;
  if (!page && !/^\?v=\w+$/.test(url.search)) return;
  event.respondWith(caches.open(SHELL).then((cache) => cache.match(page ? '/' : url.pathname + url.search, { ignoreVary: true }))
    .catch(() => undefined).then((kept) => kept || fetch(request)));
});
