// Guarda o app no aparelho para abrir sem internet. Ao publicar uma versão nova, mude VERSAO.
const VERSAO = 'forca-1';
const ARQUIVOS = ['./', 'index.html', 'style.css', 'app.js', 'nucleo.js', 'dados.js', 'graficos.js', 'firebase-sdk.js', 'config.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'icone-mascara.png', 'icone-apple.png'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(VERSAO);
  await c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('forca-') && k !== VERSAO) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSAO);
    // O config.js pode mudar sem nova versão do app: busca na rede e usa a cópia se não houver resposta.
    if (u.pathname.endsWith('/config.js')) {
      const rede = fetch(new Request(u.href, { cache: 'no-cache' })).then((r) => { if (r.ok) c.put(u.href, r.clone()); return r.ok ? r : Promise.reject(); });
      const copia = await c.match(u.href);
      if (!copia) return rede;
      return Promise.race([rede, new Promise((_, f) => setTimeout(f, 4000))]).catch(() => copia);
    }
    return (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request);
  })());
});
