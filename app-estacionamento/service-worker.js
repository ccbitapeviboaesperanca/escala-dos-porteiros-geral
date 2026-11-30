/* Funcionamento offline – Escala Irmãos do Estacionamento
   A CADA ATUALIZAÇÃO PUBLICADA NO GITHUB, aumente o número abaixo (3 → 4 → ...).
   A escala em si NÃO depende disso: ela vem do servidor (Google Planilhas). */
const PREFIXO = 'escala-estac-v';
const CACHE = PREFIXO + '3';
const ARQUIVOS = [
  './',
  './index.html',
  './style.css',
  './config.js',
  './escala-core.js',
  './app.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});

// remove SOMENTE versões antigas deste app (não mexe nos outros apps do mesmo site)
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIXO) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// arquivos do app: rede primeiro; sem internet, usa a cópia guardada.
// O servidor da escala (script.google.com) não passa por aqui.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-store' }).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
      return r;
    }).catch(() =>
      caches.match(e.request, { ignoreSearch: true, cacheName: CACHE })
        .then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html', { cacheName: CACHE }) : undefined))
    )
  );
});
