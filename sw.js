const PREFIX = "capital79-";
const CACHE = PREFIX + "v20";
const CORE = ["./", "./index.html", "./app.css", "./storage.js?v=20", "./styles.js?v=20",
  "./reminders.js?v=20", "./pwa.js", "./manifest.json",
  "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
const OPTIONAL = [
  "./sua-foto-v2.webp",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"
];
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map(path=>new Request(new URL(path,self.registration.scope),{cache:"reload"})));
    await Promise.allSettled(OPTIONAL.map(url => cache.add(url)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys())
      .filter(key => key.startsWith(PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  const local = url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
  const optional = OPTIONAL.some(path => new URL(path, scope).href === url.href);
  if (!local && !optional) return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try { return await fetch(request); }
      catch {
        return await caches.match("./index.html", {cacheName: CACHE}) || Response.error();
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cached = await caches.match(request, {cacheName: CACHE});
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
