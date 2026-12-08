// Çevrimdışı çalışma: dosyalar ilk açılışta telefona kaydedilir.
// Uygulama dosyaları: önce internetten (güncel sürüm), yoksa kayıttan.
// Yazı tanıma dosyaları (büyük): önce kayıttan.
const CACHE = 'koordinat-v3';
const APP = ['./', 'index.html', 'style.css', 'app.js', 'parse.js', 'core.js', 'manifest.webmanifest',
  'masaustu.html', 'masaustu.css', 'masaustu.js', 'masaustu.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const LIB = [
  'lib/tesseract.min.js', 'lib/worker.min.js',
  'lib/core/tesseract-core-lstm.wasm.js', 'lib/core/tesseract-core-simd-lstm.wasm.js', 'lib/core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'lib/lang/eng.traineddata.gz',
  'lib/pdf/pdf.min.mjs', 'lib/pdf/pdf.worker.min.mjs', 'lib/pdf/wasm/jbig2.wasm', 'lib/pdf/wasm/openjpeg.wasm', 'lib/pdf/wasm/qcms_bg.wasm',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP.concat(LIB))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes('/lib/')) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
