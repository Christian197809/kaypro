// Service Worker: Die App funktioniert offline (außer der Spracherkennung, die braucht Internet).
// Strategie „zuerst Netz, sonst Cache“: Online kommt immer die neueste Version
// (auch ein geändertes Drehbuch), offline die zuletzt geladene.

const CACHE = 'buehne-frei-v5';
const AUDIO_CACHE = 'buehne-frei-audio'; // Profi-Stimmen (füllt die App selbst, siehe js/profi.js)
const NETZ_TIMEOUT_MS = 4000;

const DATEIEN = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'data/stueck.json.enc',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'js/app.js',
  'js/aufnahmen.js',
  'js/auswertung.js',
  'js/belohnung.js',
  'js/data.js',
  'js/fortschritt.js',
  'js/luecken.js',
  'js/prompter.js',
  'js/pwa.js',
  'js/recognition.js',
  'js/rekorder-ui.js',
  'js/sound.js',
  'js/speech.js',
  'js/store.js',
  'js/ui.js',
  'js/voices.js',
  'js/profi.js',
  'js/modes/index.js',
  'js/modes/kennenlernen.js',
  'js/modes/training.js',
  'js/modes/generalprobe.js',
  'js/modes/hoeren.js',
  'js/schloss.js',
  'js/screens/start.js',
  'js/screens/szene.js',
  'js/screens/stimmen.js',
  'js/screens/einstellungen.js',
  'js/screens/aufnahmen.js',
  'js/screens/eltern.js',
  'js/screens/setup.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(DATEIEN.map((d) => c.add(new Request(d, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

// Nur eigene Speicher aufräumen: Auf GitHub Pages teilen sich mehrere Apps dieselbe Adresse.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('buehne-frei-') && k !== CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function mitTimeout(promise, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), ms);
    promise.then((r) => { clearTimeout(t); res(r); }, (e) => { clearTimeout(t); rej(e); });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Profi-Stimmen: Dateinamen enthalten einen Hash, ändern sich also nie → zuerst aus dem Speicher.
  if (url.pathname.includes('/audio/profi/') && /\.(mp3|bin)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const treffer = await caches.match(req, { ignoreSearch: true });
      if (treffer) return treffer;
      const antwort = await fetch(req);
      if (antwort.ok && antwort.status === 200) (await caches.open(AUDIO_CACHE)).put(req, antwort.clone());
      return antwort;
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // no-cache: beim Server nachfragen, sonst zeigt der Browser bis zu 10 Minuten lang eine alte Version.
    try {
      const antwort = await mitTimeout(fetch(req, { cache: 'no-cache' }), NETZ_TIMEOUT_MS);
      if (antwort.ok) cache.put(req, antwort.clone());
      return antwort;
    } catch {
      const treffer = await cache.match(req, { ignoreSearch: true });
      if (treffer) return treffer;
      if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});
