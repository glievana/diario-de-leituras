// Diário de Leituras: guarda o app no aparelho para abrir rápido e sem internet.
const V = 'diario-v6';
const SHELL = ['./', 'index.html', 'config.js', 'supabase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'diario-img').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  // fotos guardadas: o endereço assinado muda, então guarda pelo caminho
  if (u.pathname.includes('/storage/v1/object/sign/')) {
    const key = u.origin + u.pathname;
    e.respondWith(caches.open('diario-img').then(async c => {
      const hit = await c.match(key); if (hit) return hit;
      const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(key, r.clone()); return r;
    }));
    return;
  }
  // capas do Google Books / Open Library e fontes: guarda depois da primeira vez
  if (/books\.google|googleusercontent|covers\.openlibrary|fonts\.(googleapis|gstatic)/.test(u.host)) {
    e.respondWith(caches.open('diario-img').then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r;
    }));
    return;
  }
  if (u.origin !== location.origin) return; // Supabase e Google: sempre pela internet
  // arquivos do app: tenta a internet primeiro (pega atualizações), senão usa o guardado
  e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(req, cp)); } return r; })
    .catch(() => caches.match(req).then(h => h || caches.match('index.html'))));
});
