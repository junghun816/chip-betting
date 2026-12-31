// 한 번 접속하면 인터넷 없이도 열리게 한다. 화면(HTML)은 최신본 우선, 해시가 붙은 파일은 저장본 우선.
const CACHE = 'chips-v1';

async function savePage(res) {
  const cache = await caches.open(CACHE);
  const html = await res.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => new URL(m[1], self.registration.scope).href);
  await cache.addAll(files);
  await cache.put('./', res);
  for (const req of await cache.keys()) {
    if (req.url.includes('/assets/') && !files.includes(req.url)) await cache.delete(req);
  }
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(fetch('./', { cache: 'no-cache' }).then(savePage));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) e.waitUntil(savePage(res.clone()).catch(() => {}));
          return res;
        })
        .catch(() => caches.match('./', { ignoreVary: true })),
    );
  } else {
    e.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit ?? fetch(request)));
  }
});
