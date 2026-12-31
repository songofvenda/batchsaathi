// Caches the whole app (models, alert list, voices) on first visit, then answers everything from the phone.
const V = 'bs-v4', A = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'js/app.js', 'js/text.js', 'js/ocr.js', 'js/match.js', 'js/ledger.js', 'vendor/ort.wasm.min.js', 'vendor/jsQR.js', 'vendor/ort-wasm-simd-threaded.mjs', 'vendor/ort-wasm-simd-threaded.wasm', 'models/det.onnx', 'models/rec.onnx', 'models/keys.txt', 'ledger/manifest.json', 'icons/icon-192.png',
  ...['en', 'hi', 'mr'].flatMap(l => ['MATCH', 'NEAR', 'NOT_LISTED', 'UNREAD'].map(v => `audio/${l}_${v}.mp3`)), ...[1, 2, 3, 4, 5].map(i => `samples/pack${i}.jpg`)];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(A)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// These two headers let the text reader use several CPU cores; static hosts cannot set them, so the worker does.
const iso = r => { if (!r || r.status === 0 || r.status === 206) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.searchParams.has('fresh')) return e.respondWith(fetch(e.request).then(iso));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(async h => { if (h) return iso(h); const r = await fetch(e.request); if (r.ok && r.status === 200 && u.pathname.includes('/ledger/')) (await caches.open(V)).put(e.request, r.clone()); return iso(r); })); });
