// Garde l'application sur le téléphone : elle s'ouvre sans Internet. VERSION change à chaque mise à jour.
const VERSION = "crowai-073ce326f3", FICHIERS = ["./", "style.css", "moteur.js", "app.js", "manifest.webmanifest", "logo.png", "icone-180.png", "icone-192.png", "icone-512.png", "cerveau.bin", "pensee.bin", "anglais.txt", "envoi.txt"];
addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: "reload" })))).then(() => skipWaiting())));
addEventListener("activate", e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n.startsWith("crowai-") && n !== VERSION).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener("fetch", e => { if (e.request.method === "GET" && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request))); });
