/* MC Studio : fonctionnement hors connexion.
   - l'application (page, manifeste, icônes) est gardée sur l'appareil ;
   - les modèles de l'IA (MediaPipe) sont gardés après leur premier téléchargement. */
const APP_CACHE = 'mcstudio-app-v1';
const AI_CACHE = 'mcstudio-ai-v1';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './A5CC1F08-FCC7-47F1-B0C0-9F05C7F9D495.png'
];
const AI_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com'];
const NAV_TIMEOUT = 3500; // connexion lente : après 3,5 s on ouvre la version gardée

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP_CACHE).then(c =>
    Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))
  ));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k !== APP_CACHE && k !== AI_CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

async function navFetch(event) {
  const cache = await caches.open(APP_CACHE);
  const net = fetch(event.request).then(res => {
    if (res && res.ok) cache.put('./index.html', res.clone());
    return res;
  });
  event.waitUntil(net.catch(() => {}));
  try {
    return await Promise.race([
      net,
      new Promise((_, rej) => setTimeout(() => rej(new Error('lent')), NAV_TIMEOUT))
    ]);
  } catch (err) {
    return (await cache.match('./index.html')) || Response.error();
  }
}

async function assetFetch(event) {
  const cache = await caches.open(APP_CACHE);
  const hit = await cache.match(event.request, { ignoreSearch: true });
  const net = fetch(event.request).then(res => {
    if (res && res.ok) cache.put(event.request, res.clone());
    return res;
  }).catch(() => null);
  if (hit) { event.waitUntil(net); return hit; }
  return (await net) || Response.error();
}

async function aiFetch(event) {
  const cache = await caches.open(AI_CACHE);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  const res = await fetch(event.request);
  if (res && res.status === 200) cache.put(event.request, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (AI_HOSTS.includes(url.hostname)) { e.respondWith(aiFetch(e)); return; }
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { e.respondWith(navFetch(e)); return; }
  e.respondWith(assetFetch(e));
});
