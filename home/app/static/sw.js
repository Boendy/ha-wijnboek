// Laat home openen als er even geen verbinding is. Alleen voor home.boendy.com, niet binnen Home Assistant.
// De gegevens zelf bewaart offline.js; hier staan alleen de pagina en wat daarbij hoort.
'use strict';
const VAK = 'app', PAGINA = '/app/', LETTER = '/app/source-sans-3.woff2', WACHT = 4000;
const goed = r => r.ok && r.type === 'basic' && !r.redirected; // bij een verlopen login komt er een doorverwijzing

// Bewaart de pagina pas als alles wat erin staat ook binnen is, zodat oud en nieuw niet door elkaar lopen.
async function bewaar(antwoord) {
  const vak = await caches.open(VAK), html = await antwoord.clone().text();
  const nodig = [LETTER, ...[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])].map(u => new URL(u, self.location.origin + PAGINA).href);
  await Promise.all(nodig.map(async u => {
    if (await vak.match(u)) return;
    const r = await fetch(u, { redirect: 'manual' });
    if (!goed(r)) throw new Error(u);
    await vak.put(u, r);
  }));
  await vak.put(PAGINA, antwoord);
  for (const q of await vak.keys()) if (q.url !== self.location.origin + PAGINA && !nodig.includes(q.url)) await vak.delete(q);
}
async function pagina(e) {
  const url = new URL(e.request.url), kopie = url.searchParams.has('inloggen') ? null : await caches.match(PAGINA);
  const bewaard = kopie && url.pathname !== PAGINA ? Response.redirect(PAGINA) : kopie; // het beginscherm opent op /, de app staat onder /app/
  const net = fetch(e.request).then(r => {
    if (url.pathname === PAGINA && goed(r)) e.waitUntil(bewaar(r.clone()).catch(() => {}));
    if (r.status >= 500 && bewaard) throw new Error('server weg');
    return r;
  });
  if (!bewaard) return net;
  let klok;
  const teLaat = new Promise(ok => { klok = setTimeout(() => ok(bewaard), WACHT); });
  e.waitUntil(net.catch(() => {}));
  return Promise.race([net.catch(() => bewaard), teLaat]).finally(() => clearTimeout(klok));
}
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(fetch(PAGINA, { redirect: 'manual' }).then(r => goed(r) && bewaar(r)).catch(() => {}));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  if (e.request.mode === 'navigate') {
    if (['/', PAGINA].includes(url.pathname)) e.respondWith(pagina(e));
  } else e.respondWith(caches.open(VAK).then(v => v.match(e.request)).then(r => r || fetch(e.request)));
});
