/* Offline support. Pages, code and lessons: network first, saved copy when offline. Sounds and pictures never change, so the saved copy comes first.
   "Save for offline" in the app fills the same cache with everything. */
const CACHE = 'music-study-v1', RELEASE = '20261228040154';
const CORE = ['./', 'style.css', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png', 'js/glyphs.js', 'js/texts.js', 'js/instruments.js', 'js/music.js', 'js/store.js', 'js/mic.js', 'js/ble.js', 'js/midi.js', 'js/pianoout.js', 'js/feel.js', 'js/grade.js', 'js/xmlscore.js', 'js/coach.js', 'js/print.js', 'js/practice.js', 'js/app.js', 'js/sync.js', 'js/daily.js', 'js/plan.js', 'js/events.js', 'js/game.js', 'js/review.js', 'js/real.js', 'js/listen.js', 'js/tap.js', 'js/family.js', 'js/figures.js', 'js/first.js', 'js/own.js', 'js/offline.js', 'js/shop.js', 'content/sheets/index.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('music-study-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()).then(() => retire())));
// tells every open tab which release is out; a tab with an older one loads it as soon as nobody is playing there (js/app.js)
async function retire() { for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ release: RELEASE }); }
const keyOf = u => u.origin + u.pathname;              // one copy per file, whatever its ?v=
// Safari asks for sound files in pieces, so answer range requests from the saved copy
async function part(req, res) {
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || ''); if (!m) return res;
  const b = await res.arrayBuffer(), a = +m[1], z = m[2] ? Math.min(+m[2], b.byteLength - 1) : b.byteLength - 1;
  return new Response(b.slice(a, z + 1), { status: 206, headers: { 'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg', 'Content-Range': `bytes ${a}-${z}/${b.byteLength}`, 'Content-Length': z - a + 1, 'Accept-Ranges': 'bytes' } });
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  if (u.searchParams.has('h') || u.searchParams.has('t') || u.pathname.endsWith('/files.json')) return;      // js/offline.js is filling the saved copy itself
  if (e.request.mode === 'navigate') e.waitUntil(new Promise(ok => setTimeout(ok, 4000)).then(retire));
  const fixed = /\/(samples|vendor)\//.test(u.pathname) || u.pathname.endsWith('.png');
  e.respondWith((async () => {
    const c = await caches.open(CACHE), k = keyOf(u), had = await c.match(k);
    if (fixed && had) return part(e.request, had);
    try {
      // on a very weak connection the saved copy wins after 5 seconds
      const net = fetch(e.request.mode === 'navigate' ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : e.request), r = await (had ? Promise.race([net, new Promise((_, no) => setTimeout(no, 5000, new Error('slow')))]) : net);
      if (r.status === 200) c.put(k, r.clone());
      return r.ok || !had ? r : part(e.request, had);
    } catch (err) { if (had) return part(e.request, had); if (e.request.mode === 'navigate') { const h = await c.match(scope.href); if (h) return h; } throw err; }
  })());
});
