/**
 * Service Worker PWA — WiFi Manager.
 * Strategi konservatif: jangan pernah cache API/HTML agar data transaksi
 * selalu segar; cache statis (_next/static, ikon) cache-first; navigasi
 * network-first dengan halaman offline sebagai cadangan.
 */

// Naikkan versi setiap kali aset publik (ikon/maskot) berubah agar cache lama dibuang.
const CACHE = 'wifi-manager-v2';
const OFFLINE_URL = '/offline';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll([OFFLINE_URL, '/icons/icon-192.png'])).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // API selalu dari jaringan (data harus segar); offline → biarkan gagal normal
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/api/proxy')) return;

  // Navigasi halaman: network-first, fallback halaman offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
          return res;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match(OFFLINE_URL)))
    );
    return;
  }

  // Aset statis & ikon: cache-first
  if (
    url.pathname.startsWith('/_next/static') ||
    url.pathname.startsWith('/icons') ||
    /\.(png|jpg|jpeg|svg|webp|woff2?)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(request, copy));
            return res;
          })
      )
    );
  }
});
