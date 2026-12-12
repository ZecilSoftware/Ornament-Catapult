// The build supplies the release ID and the files for that release.
const scope = self.registration.scope;
const cachePrefix = `ornament-catapult:${scope}:`;
const cacheName = `${cachePrefix}${release}`;
const shell = new URL('index.html', scope).href;
const assets = new Set(files.map((file) => new URL(file, scope).href));

self.addEventListener('install', (event) => {
  const requests = Array.from(assets, (url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const oldReleases = keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName);
    await Promise.all(oldReleases.map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isLaunch = request.mode === 'navigate' && (url.origin + url.pathname === scope
    || url.origin + url.pathname === shell);
  if (!isLaunch && !assets.has(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    // Precached files are the same response for all same-origin clients, including module requests.
    return await cache.match(isLaunch ? shell : request.url, { ignoreVary: true }) ?? fetch(request);
  })());
});
