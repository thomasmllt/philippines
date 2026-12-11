// Service worker : met tout le site en cache pour un usage hors ligne.
const VERSION = "72929b990e";
const PRECACHE = ["./","app.js","icon-180.png","icon-512.png","icon.svg","index.html","manifest.webmanifest","style.css","meta.json","v/89b6e0490c7fddc3.bin","v/ece8d06d401ed369.bin","v/b67298e4601e50f9.bin","v/55f6dac697191d92.bin","v/66b484a294927952.bin","v/f3c9ce52855ab250.bin","v/e863ce29ccdc1179.bin","v/eeec3118b2db75d4.bin","v/3865167daeaa2591.bin","v/160768a93e2a1882.bin","v/d9eaae227ad60e09.bin","v/772e4e85e80ef888.bin","v/cbd7f8ce885cdbfe.bin","v/102c8afc3ba3b5f2.bin","v/7a689f85fdea9c94.bin","v/80f9d471404fd804.bin","v/4408af9d1ab6e409.bin","v/b30e226da6ffbac7.bin","v/189944088559ad5d.bin","v/eb42e7b86356c2de.bin","v/f93aaaaf67be295c.bin","v/1e2c19a3d73f0d6d.bin","v/2d9355eca9298947.bin","v/53a95788896088c9.bin","v/92b38f2cc0716fb7.bin","v/d590400e0938cfde.bin","v/7b78b669a86d3942.bin","v/c2bdbe249e078b53.bin","v/06342ea65d6d845a.bin","v/f58c43f494c0c4cb.bin","v/8720d67176eb0f06.bin","v/3936e13d01f33237.bin","v/788551d863e7062f.bin","v/656565616e5a5bf2.bin","v/47055d9210274201.bin","v/dff44b558a84b3fe.bin","v/27ed8a040c59b4b6.bin","v/317a2dfa2766473c.bin","v/c57a9dedb365794e.bin","v/8c2e1639a4a2bec3.bin","v/2394dcb012810908.bin","v/7f88503843222901.bin"];
const CACHE = "voyage-" + VERSION;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" }))))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("voyage-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  const url = new URL(req.url);
  // meta.json et la page : réseau d'abord (pour les mises à jour), cache sinon
  const networkFirst = req.mode === "navigate" || url.pathname.endsWith("/meta.json");
  if (networkFirst) {
    event.respondWith(
      fetch(req).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("./")))
    );
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});

self.addEventListener("message", (event) => {
  if (event.data === "version") event.source.postMessage({ version: VERSION });
});
