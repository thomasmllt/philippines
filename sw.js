// Service worker : met tout le site en cache pour un usage hors ligne.
const VERSION = "b97f2adeff";
const PRECACHE = ["./","app.js","icon-180.png","icon-512.png","icon.svg","index.html","manifest.webmanifest","style.css","meta.json","v/3826a3f8eaa60de6.bin","v/ca116f32609dfba2.bin","v/a643e2a5923f3600.bin","v/fc8da40e917a0d67.bin","v/c0090d425da98fab.bin","v/bfecc682061d7691.bin","v/ce3d0f1aac6acc0f.bin","v/26b65bca9c6d6785.bin","v/4380ed8975b08185.bin","v/823e8fbb6a8378c9.bin","v/87b38d3f2cbf53e4.bin","v/766445350b460685.bin","v/d00d0cc01216f3ed.bin","v/106ad5cf074e4aa6.bin","v/99c1e925623261b6.bin","v/9679111d95be24be.bin","v/75106e613cdee1ed.bin","v/772edeb4948fa30d.bin","v/a22fd0af8abc310b.bin","v/3b6797d4faab8c31.bin","v/2510249de979cdc3.bin","v/79b0937af5936821.bin","v/64375de0d1d445e8.bin","v/13c36c68d194133d.bin","v/65cd1716e9519986.bin","v/9822432bc4eb81f4.bin","v/ed4595cb3e57d69a.bin","v/dc284845c83357a9.bin","v/25200148ded8387b.bin","v/2e1cf61623d82bb9.bin","v/dc41cf3601318549.bin","v/0992d07049d766d3.bin","v/241c28cbae3bb9cf.bin","v/b4e6c528110bc4bb.bin","v/f14dee5f9052c71d.bin","v/c4bf8293424ff065.bin","v/2492e4d5f0f6e320.bin","v/fd90f86b6ecd8a18.bin","v/cc3e946a325ea5e9.bin","v/1f100d56afa07d36.bin","v/7acff8e483483811.bin","v/8fd31f3f34788742.bin","v/29d98cae55f97dcb.bin","v/78347fb1a7328c30.bin","v/ee43936b42498a73.bin","v/a35f82e58ffe9283.bin","v/d37233e2c7c0ccfc.bin","v/fdbeab9e8fd7fbdd.bin","v/289f9f56e000ffd9.bin","v/26ebe12cdf2bd46e.bin"];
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
