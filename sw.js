/*
 * Service Worker der Freizeit-App – macht sie ohne Netz benutzbar.
 *
 * Sein Geltungsbereich ist /Freizeit/. Im selben Ursprung
 * (finanzdienste.github.io) liegt unter /Workout/ die Workout-App mit eigenem
 * Worker; die Bereiche überschneiden sich nicht. Bis v1 lag diese App in
 * /Workout/freizeit/ – Android hat sie dort der Workout-App zugerechnet und
 * nicht als eigene App installiert. Darum das eigene Repository.
 *
 * Drei Strategien:
 *
 *   Die Fassung     (SHELL) Seite wie Code nur aus dem Vorrat dieser Fassung –
 *                   die App geht sofort auf, und nie mischen sich zwei
 *                   Fassungen. Vom Netz nur, wenn der Vorrat weg ist.
 *   daten/*.json    erst Netz, bei Fehlschlag der Zwischenspeicher – das
 *                   Programm ändert sich jede Woche, der Ideen-Katalog ab und
 *                   zu; eine alte Fassung darf nur ohne Netz kommen. Andere
 *                   Seiten im Ordner genauso.
 *   Alles andere    (die Fotos der Orte) sofort aus dem Zwischenspeicher,
 *                   parallel erneuern.
 *
 * Bis v50 kam die Seite frisch vom Netz und der Code aus dem Vorrat, und jede
 * Datei wurde nebenbei einzeln erneuert: Beim ersten Öffnen nach einem Update
 * lief die neue Seite mit altem Code (README „Seite und Code aus einer
 * Fassung“).
 *
 * Dazu die Kartenkacheln von tile.openstreetmap.org in einem eigenen Vorrat
 * (KACHELN), der Updates übersteht: Was man auf der Karte schon angesehen
 * hat, ist auch ohne Netz da. Nur Angesehenes, nichts im Voraus – das
 * verbietet die Nutzungsregel von OSM. Bis zu sieben Tage gilt die
 * gespeicherte Kachel (so viel erlaubt die Regel), danach wird sie mit Netz
 * erneuert, ohne Netz weiter gezeigt. Gespeichert werden nur Antworten mit
 * CORS (die Karte lädt die Kacheln mit crossOrigin) – undurchsichtige
 * Antworten rechnet Chrome mit mehreren MB je Stück auf den Speicher an,
 * und den teilen sich alle Apps unter finanzdienste.github.io.
 *
 * VERSION bei jeder Änderung an einer der unten gelisteten Dateien
 * hochzählen; dieselbe Fassung steht als FASSUNG in js/app.js und oben in
 * index.html (tests/test-offline.mjs vergleicht alle drei). Die Daten stehen
 * bewusst nicht in SHELL: Sie ändern sich jede Woche, und ein geplanter Lauf
 * soll sie schreiben können, ohne an diese Datei zu müssen.
 */

const VERSION = 'v61';
const CACHE = `freizeit-${VERSION}`;
// Absichtlich nicht „freizeit-…“: activate räumt alles mit diesem Anfang weg
const KACHELN = 'kacheln-freizeit-v1';
const KACHEL_FRISCH_MS = 7 * 24 * 60 * 60 * 1000;
const KACHELN_HOECHSTENS = 2500; // rund 50 MB; die ältesten fliegen zuerst raus

const SHELL = [
  './',
  './index.html',
  './kalender.html',
  './datenschutz.html',
  './css/styles.css',
  './js/app.js',
  './js/config.js',
  './js/zeit.js',
  './js/text.js',
  './js/daten.js',
  './js/filter.js',
  './js/speicher.js',
  './js/gemeinsam.js',
  './js/teilen.js',
  './js/karte.js',
  './js/ansicht-programm.js',
  './js/ansicht-landkarte.js',
  './js/ansicht-natur.js',
  './js/ansicht-ideen.js',
  './js/ansicht-wir.js',
  './js/ideen.js',
  './js/natur.js',
  './js/zeiten.js',
  './js/zeiten-rechnen.js',
  './js/push.js',
  './js/standort.js',
  './js/standort-teilen.js',
  './js/kalender-teilen.js',
  './js/kalender-seite.js',
  './js/blatt.js',
  './js/ansicht-filter.js',
  './js/ansicht-einstellungen.js',
  './js/ansicht-teilen.js',
  './js/filme.js',
  './js/ansicht-filme.js',
  './js/bilder.js',
  './js/darstellung.js',
  './js/bildschirmzeit.js',
  './schrift/archivo-latin.woff2',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/leaflet.markercluster.js',
  './vendor/leaflet/MarkerCluster.css',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './manifest.webmanifest',
];

const GEHOERT_DAZU = new Set(SHELL.map((url) => new URL(url, self.location).href));
/* Darin steht die Fassung als Text; daran erkennt fuellen(), dass alles aus derselben Auslieferung ist. */
const MIT_FASSUNG = ['./', './index.html', './js/app.js'];

/*
 * Am Zwischenspeicher des Browsers vorbei laden: GitHub Pages schickt die
 * Dateien mit zehn Minuten Haltbarkeit, ein gewöhnliches fetch() bekäme die
 * alte Fassung.
 */
const frisch = (eingabe) => fetch(new Request(eingabe, { cache: 'reload' }));

const gut = (res) => res && res.ok && !res.redirected && res.type === 'basic';

/*
 * Erst alles holen und prüfen, dann ablegen: Ein Vorrat ist ganz da oder gar
 * nicht. Jede Datei wird gleich ganz gelesen – eine ungelesene Antwort hält
 * ihre Verbindung fest, und über HTTP/1.1 hat der Browser nur sechs je
 * Server; dann wartete das Einrichten auf sich selbst.
 */
async function fuellen() {
  const dateien = await Promise.all(SHELL.map(async (url) => {
    const res = await frisch(url);
    if (!gut(res)) throw new Error(`${url}: ${res ? res.status : 'keine Antwort'}`);
    return { url, art: res.headers.get('content-type') || '', inhalt: await res.arrayBuffer() };
  }));
  const text = (url) => new TextDecoder().decode(dateien.find((d) => d.url === url).inhalt);
  if (!MIT_FASSUNG.every((url) => text(url).includes(`'${VERSION}'`))) throw new Error('zwei Fassungen gemischt');
  const schonDa = await caches.has(CACHE);
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(dateien.map((d) => cache.put(d.url, new Response(d.inhalt, { headers: { 'content-type': d.art } }))));
  } catch (e) {
    if (!schonDa) await caches.delete(CACHE);
    throw e;
  }
}

/*
 * Das zuletzt geladene Programm zieht aus der alten Fassung mit um: Sonst
 * stünde, wer das Update holt und gleich danach kein Netz mehr hat, vor einer
 * App ohne Termine.
 */
async function datenMitnehmen() {
  try {
    const ordner = new URL('./daten/', self.location).href;
    const cache = await caches.open(CACHE);
    for (const name of (await caches.keys()).filter((k) => k.startsWith('freizeit-') && k !== CACHE)) {
      const alt = await caches.open(name);
      for (const k of (await alt.keys()).filter((r) => r.url.startsWith(ordner))) {
        if (!await cache.match(k)) await cache.put(k, await alt.match(k));
      }
    }
  } catch { /* dann kommen sie mit dem nächsten Netz */ }
}

/* Nie auf Verdacht öffnen: caches.open() legte einen weggeräumten Vorrat leer wieder an, und er sähe aus, als wäre er da. */
const imVorrat = (was) => caches.has(CACHE)
  .then((da) => (da ? caches.open(CACHE).then((c) => c.match(was)) : undefined));

self.addEventListener('install', (event) => {
  // Ganz oder gar nicht: Fehlt eine Datei (schlechtes Netz, die Auslieferung läuft noch), bleibt der alte Worker
  // mit seinem vollständigen Vorrat, und der Browser versucht es beim nächsten Öffnen wieder.
  event.waitUntil(fuellen().then(datenMitnehmen).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Nur die eigenen alten Fassungen – die Vorräte anderer Apps im selben
      // Ursprung (etwa der Workout-App) gehen diesen Worker nichts an.
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('freizeit-') && k !== CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

let kachelnSeitAufraeumen = 0;
async function kachelnAufraeumen(vorrat) {
  const keys = await vorrat.keys(); // in der Reihenfolge des Speicherns, erneuerte rücken nach hinten
  for (const k of keys.slice(0, Math.max(0, keys.length - KACHELN_HOECHSTENS))) await vorrat.delete(k);
}

async function kachel(request) {
  const vorrat = await caches.open(KACHELN);
  const hit = await vorrat.match(request.url);
  const alter = hit ? Date.now() - Number(hit.headers.get('x-gespeichert') || 0) : Infinity;
  if (hit && alter < KACHEL_FRISCH_MS) return hit;
  try {
    const res = await fetch(request);
    if (res.ok && res.type === 'cors') {
      const bild = await res.clone().blob();
      await vorrat.put(request.url, new Response(bild, {
        headers: { 'content-type': res.headers.get('content-type') || 'image/png', 'x-gespeichert': String(Date.now()) },
      }));
      kachelnSeitAufraeumen += 1;
      if (kachelnSeitAufraeumen >= 50) { kachelnSeitAufraeumen = 0; await kachelnAufraeumen(vorrat); }
    }
    return res;
  } catch (e) {
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.hostname === 'tile.openstreetmap.org' && request.mode === 'cors') {
    event.respondWith(kachel(request));
    return;
  }
  if (url.origin !== self.location.origin) return;

  const seite = request.mode === 'navigate';
  const stueck = url.origin + url.pathname;

  // Die Fassung: Seite und Code aus demselben Vorrat. Bei einem Seitenaufruf ist gleich, was hinter ? steht;
  // wer eine Datei mit ? holt, will sie frisch.
  if (GEHOERT_DAZU.has(stueck) && (seite || !url.search)) {
    event.respondWith(imVorrat(stueck).then((hit) => hit || frisch(request).then((res) => {
      // Fehlt die Seite, ist der Vorrat weg (eine andere App im selben Ursprung hat ihn geräumt, oder der Browser
      // brauchte Platz) oder leer wieder da (eine Anfrage war gerade unterwegs): neu füllen.
      if (seite && gut(res)) event.waitUntil(fuellen().catch(() => null));
      return res;
    })));
    return;
  }

  // Alles andere darf in den Vorrat dieser Fassung dazu – solange es ihn gibt.
  const daneben = () => caches.has(CACHE).then((da) => (da ? caches.open(CACHE) : null));
  const ausVorrat = () => daneben().then((c) => (c ? c.match(request, { ignoreSearch: true }) : undefined));
  const ablegen = (res) => {
    const kopie = res.clone();
    event.waitUntil(daneben().then((c) => c && c.put(request, kopie)).catch(() => null));
    return res;
  };

  const erstNetz = (fallback) => frisch(request)
    .then((res) => (gut(res) ? ablegen(res) : fallback().then((hit) => hit || res)))
    .catch(() => fallback().then((hit) => hit || Response.error()));

  if (seite) {
    event.respondWith(erstNetz(() => ausVorrat().then((hit) => hit || imVorrat('./index.html'))));
    return;
  }
  if (url.pathname.startsWith(new URL('./daten/', self.location).pathname)) {
    event.respondWith(erstNetz(ausVorrat));
    return;
  }

  event.respondWith(ausVorrat().then((hit) => {
    const erneuern = frisch(request).then((res) => (gut(res) ? ablegen(res) : res));
    if (!hit) return erneuern;
    event.waitUntil(erneuern.catch(() => null));
    return hit;
  }));
});

/*
 * Push-Mitteilungen (js/push.js): Die Edge Function freizeit-push schickt
 * { titel, text, tag, url } – verschlüsselt, der Browser packt es aus. Der
 * tag lässt eine neuere Mitteilung derselben Person die ältere ersetzen. Ein
 * Tipp darauf öffnet die App unter „Wir“ – ein schon offenes Fenster wird
 * geholt statt ein zweites aufzumachen.
 */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { text: event.data ? event.data.text() : '' }; }
  if (!d || typeof d !== 'object') d = {};
  const titel = typeof d.titel === 'string' && d.titel ? d.titel : 'Freizeit';
  event.waitUntil(self.registration.showNotification(titel, {
    body: typeof d.text === 'string' ? d.text : '',
    tag: typeof d.tag === 'string' && d.tag ? d.tag : undefined,
    renotify: Boolean(d.tag),
    icon: './icon-192.png',
    badge: './icon-192.png',
    data: { url: typeof d.url === 'string' && d.url.startsWith('./') ? d.url : './#wir' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const ziel = new URL((event.notification.data && event.notification.data.url) || './#wir', self.location.href).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenster) => {
    const offen = fenster.find((f) => f.url.startsWith(new URL('./', self.location.href).href));
    if (offen) {
      return (offen.navigate ? offen.navigate(ziel) : Promise.resolve(offen)).then((f) => (f || offen).focus());
    }
    return self.clients.openWindow(ziel);
  }));
});

