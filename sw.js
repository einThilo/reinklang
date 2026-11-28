// Z7: Service Worker, damit Reinklang ohne Netz startet. Regel: zuerst aus dem Netz (neueste Fassung, wird
// gespeichert); antwortet das Netz nicht binnen WAIT_MS oder gar nicht, die gespeicherte Fassung.
// Läuft nur über https:// oder localhost. Umstellung auf „zuerst aus dem Speicher“ beim Beiseitelegen: Z16.
// S21: Neuer Name, wenn sich die Art des Speicherns ändert; beim Aktivieren werden andere Speicher gelöscht.
const CACHE = "reinklang-2";
const WAIT_MS = 3000;

// Alle Dateien der Seite, beim Einrichten gespeichert, damit sie nach dem ersten Öffnen ohne Netz läuft.
// Neue Dateien hier eintragen; tests/sw.test.js prüft das für index.html, css/, js/ und icons/.
const FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/style.css",
  "js/audio.js",
  "js/computerkeys.js",
  "js/diagnose.js",
  "js/harmony.js",
  "js/installed.js",
  "js/intervals.js",
  "js/instruments.js",
  "js/keyboard.js",
  "js/main.js",
  "js/options.js",
  "js/orientation.js",
  "js/player.js",
  "js/selectlist.js",
  "js/state.js",
  "js/steps.js",
  "js/tuning.js",
  "js/tuningeditor.js",
  "js/tuningpaste.js",
  "js/version.js",
  "js/wakelock.js",
  "js/zoom.js",
  "icons/apple-touch-icon.png",
  "icons/symbol-192.png",
  "icons/symbol-512.png",
  "icons/symbol.svg"
];

self.addEventListener("install", event => {
  // `no-cache`: am Browser-Zwischenspeicher vorbei beim Server nachfragen, damit nichts Altes gespeichert wird.
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(FILES.map(file => new Request(file, { cache: "no-cache" })))));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name !== CACHE).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});

// S21: gespeichert und gesucht ohne den Zusatz nach `?`, damit ?diagnose=1 oder ?layout=… dieselbe (neueste)
// Fassung finden. Nicht über `ignoreSearch`: Chrome liefert damit den ältesten Treffer, z. B. eine alte Seite.
function cacheKey(url) {
  const key = new URL(url);
  key.search = "";
  return key.href;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const key = cacheKey(request.url);
  // Über die Adresse statt über `request`: Chrome lehnt eine Seitenanfrage (mode „navigate“) mit Zusatzangaben
  // ab. `no-cache`: am Browser-Zwischenspeicher vorbei beim Server nachfragen (GitHub Pages: 10 min).
  const network = fetch(request.url, { cache: "no-cache" }).then(response => {
    if (response.ok) cache.put(key, response.clone());
    return response;
  });
  try {
    const timeout = new Promise(resolve => setTimeout(() => resolve(null), WAIT_MS));
    const response = await Promise.race([network, timeout]);
    if (response) return response;
  } catch {
    // ohne Netz: weiter mit der gespeicherten Fassung
  }
  const cached = await cache.match(key);
  return cached || network;
}
