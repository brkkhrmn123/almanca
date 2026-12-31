// İnternetteki sürüm için: uygulama ve kartlar bağlantı yokken de açılır. Videolar saklanmaz.
const DEPO = "akis-1";
const DOSYALAR = ["./", "stil.css", "simge.png", "uygulama.webmanifest", "veri/icerik.json", "veri/meclis.json",
  ...["app", "akis", "kartlar", "video", "depo", "tekrar", "metin", "arac"].map((a) => `js/${a}.js`)];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(DEPO).then((d) => d.addAll(DOSYALAR)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((a) => a !== DEPO).map((a) => caches.delete(a)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // Önce ağ: güncelleme hemen gelir. Ağ yoksa saklanan kopya.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((y) => {
    if (y.ok) { const k = y.clone(); caches.open(DEPO).then((d) => d.put(e.request, k)); }
    return y;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((y) => y ?? Response.error())));
});
