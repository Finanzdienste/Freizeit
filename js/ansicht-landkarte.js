/*
 * Reiter „Karte“: was wo ist, auf OpenStreetMap.
 *
 * Ein Marker je Ort, darauf die Zahl der Termine dort im gewählten Zeitraum;
 * ein Tipp öffnet die Liste mit Bock-Knopf. Orange heißt: Du hast irgendwo
 * dort Bock, violett: die anderen, mit Rand: ein Treffer – ihr wollt
 * zusammen hin (siehe treffer() in gemeinsam.js). Mit „Ideen“ kommen
 * die Orte aus dem Ideen-Katalog dazu (eckige, gestrichelte Marker);
 * Eingeplantes steht wie ein Termin an seinem Tag.
 *
 * Mit Bezugspunkt (standort.js) steht er als eigener Punkt darauf, mit dem
 * Umkreis aus dem Filter als Kreis.
 *
 * Beim Gastgeber stehen dazu die, die ihm ihren Standort teilen
 * (standort-teilen.js): ein Schild mit Namen und „vor 25 Min.“ in der Farbe
 * der Person, blasser, wenn es länger her ist; ein Kreis, wenn er nur
 * ungefähr stimmt. Zeitraum und Filter gelten für sie nicht.
 *
 * Darunter liegen die Naturziele (ansicht-natur.js) – Wald, Heide, Moor und
 * Wasser als farbige Flächen und Wege, ein- und ausgeblendet mit dem Knopf
 * „Natur“ oben auf der Karte.
 *
 * Oben der Zeitraum (eine Auswahl) und dieselbe Filterleiste wie im
 * Programm; das Blatt hat dazu die Gruppe „Karte“: nur, worauf jemand Bock
 * hat, und die Orte aus den Ideen. Online & TV hat keinen Ort – die Zeile
 * unter der Karte sagt, wie viel davon im Zeitraum liegt.
 *
 * Leaflet (vendor/leaflet, im Offline-Vorrat) lädt erst, wenn der Reiter das
 * erste Mal aufgeht. Die Kacheln kommen von tile.openstreetmap.org und
 * brauchen Netz – alles andere hier nicht.
 *
 * Anders als die übrigen Reiter wird die Karte nicht bei jedem Tipp neu
 * gezeichnet: Ein Bock-Haken färbt nur die Marker um, damit die offene Liste
 * stehen bleibt.
 */
import { esc, anzahl, istOnline } from './text.js';
import {
  plusTage, montag, schonVorbei, zuletztText,
} from './zeit.js';
import { termineAm, laufendZwischen, letzterTag, filterFuer, umkreisAn } from './filter.js';
import { filterLeiste, chipsProgramm } from './ansicht-filter.js';
import { knopfName, genauText } from './standort.js';
import { eintragTermin, eintragLaufend, merkeEintrag, bockKnopf, wannKurz } from './karte.js';
import { meinBock } from './speicher.js';
import {
  andere, treffer, kuenstlerMarke, standorte,
} from './gemeinsam.js';
import { wieWeit } from './ansicht-teilen.js';
import { geplante } from './ideen.js';
import {
  naturLeiste, naturFuss, naturZeichnen, naturAuffrischen, naturZeigen,
} from './ansicht-natur.js';

export const ZEITRAEUME = [
  ['heute', 'Heute'],
  ['morgen', 'Morgen'],
  ['woche', 'Diese Woche'],
  ['naechste', 'Nächste Woche'],
  ['alles', 'Alles'],
];

let laden = null;

function skript(src) {
  return new Promise((ok, fehl) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => fehl(new Error('Die Karte ließ sich nicht laden.'));
    document.head.append(s);
  });
}

/**
 * Leaflet und das Zusammenfassen naher Marker (markercluster) einmal
 * nachladen – als klassische Skripte, sie legen window.L an.
 */
export function leafletLaden() {
  if (window.L && window.L.markerClusterGroup) return Promise.resolve(window.L);
  if (!laden) {
    // Vor die Stile der App, sonst gewinnen bei gleichem Gewicht die von Leaflet (weiße Schilder im dunklen Schema).
    for (const href of ['vendor/leaflet/leaflet.css', 'vendor/leaflet/MarkerCluster.css']) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = href;
      document.head.prepend(css);
    }
    laden = skript('vendor/leaflet/leaflet.js')
      .then(() => skript('vendor/leaflet/leaflet.markercluster.js'))
      .then(() => window.L)
      .catch((e) => { laden = null; throw e; });
  }
  return laden;
}

function zeitraum(raum, heute, p, plaene) {
  const weit = letzterTag(p, plaene.map((e) => e.datum));
  if (raum === 'heute') return [heute, heute];
  if (raum === 'morgen') return [plusTage(heute, 1), plusTage(heute, 1)];
  if (raum === 'naechste') {
    const m = plusTage(montag(heute), 7);
    return [m, plusTage(m, 6)];
  }
  if (raum === 'alles') return [heute, weit > heute ? weit : heute];
  return [heute, plusTage(montag(heute), 6)];
}

/**
 * Was im Zeitraum auf die Karte gehört – Termine je Tag, Laufendes und
 * Eingeplantes; mit „Orte aus Ideen zeigen“ (und bei „Nur mit Bock“) auch
 * die Orte der Ideen, je Ort ein Eintrag. Naturziele, die der Katalog nicht
 * kennt (naturziel), haben ihre Fläche – einen Marker am Einstieg gibt es erst
 * mit Bock. Online & TV ist dabei – ohne Ort, also nicht auf der Karte, nur
 * gezählt.
 */
export function eintraegeFuerKarte(p, st, heute, raum, ideen = []) {
  const f = filterFuer(st);
  const plaene = geplante(st);
  const [von, bis] = zeitraum(raum, heute, p, plaene);
  const mitBock = (x) => meinBock(x.schluessel) || andere(x.schluessel).length > 0;
  const liste = [];
  for (let d = von; d <= bis; d = plusTage(d, 1)) {
    const { tag, liste: termine } = termineAm(p, d, f);
    for (const e of termine) liste.push(eintragTermin(e, tag, p.tage));
  }
  for (const e of laufendZwischen(p, von, bis, f)) liste.push(eintragLaufend(e));
  for (const e of plaene) if (e.datum >= von && e.datum <= bis && !schonVorbei(e, e.datum)) liste.push(e);
  if (st.karteIdeen || st.karteBock) {
    for (const x of ideen) {
      if (x.naturziel && !mitBock(x)) continue;
      for (const o of x.orte) if (o.geo) liste.push({ ...x, ort: o.name, geo: o.geo, link: o.link || x.link });
    }
  }
  return st.karteBock ? liste.filter(mitBock) : liste;
}

/** Wie viele Einträge auf der Karte stehen – für den Knopf unten im Filter-Blatt. */
export const kartenZahl = (p, st, heute, raum, ideen) => (p ? eintraegeFuerKarte(p, st, heute, raum, ideen).filter((x) => x.geo).length : 0);

/** Nach Ort zusammenfassen: gleiche Koordinaten (auf etwa 10 m) sind ein Marker. */
function gruppieren(eintraege) {
  const gruppen = new Map();
  for (const x of eintraege) {
    if (!x.geo) continue;
    const k = `${x.geo[0].toFixed(4)},${x.geo[1].toFixed(4)}`;
    if (!gruppen.has(k)) gruppen.set(k, { geo: x.geo, eintraege: [] });
    gruppen.get(k).eintraege.push(x);
  }
  return [...gruppen.values()];
}

/** Farbe eines Markers (oder eines Haufens aus mehreren): wer dort Bock hat. */
function markerKlasse(gruppen, haufen = false) {
  let ich = false;
  let sie = false;
  let beide = false;
  let kuenstler = false;
  let nurIdeen = true;
  for (const g of gruppen) {
    for (const x of g.eintraege) {
      ich ||= meinBock(x.schluessel);
      sie ||= andere(x.schluessel).length > 0;
      beide ||= treffer(x.schluessel);
      kuenstler ||= x.kuenstler;
      nurIdeen &&= x.quelle === 'idee';
    }
  }
  return ['pin', haufen ? 'haufen' : '', beide ? 'treffer' : (ich ? 'ich' : (sie ? 'andere' : '')), kuenstler ? 'kuenstler' : '', nurIdeen ? 'idee' : '']
    .filter(Boolean).join(' ');
}

function sortierschluessel(x) {
  return `${x.datum || x.von || '9999'} ${String(x.zeit || '').match(/\d{1,2}:\d{2}/)?.[0].padStart(5, '0') || '99:99'}`;
}

function popup(gruppe) {
  const eintraege = [...gruppe.eintraege].sort((a, b) => sortierschluessel(a).localeCompare(sortierschluessel(b)));
  const orte = [...new Set(eintraege.map((x) => x.ort).filter(Boolean))];
  return `<div class="pop">
    <div class="pop-ort">${esc(orte[0] || 'Ort')}</div>
    <ul class="pop-liste">${eintraege.map((x) => {
    merkeEintrag(x);
    const idee = x.quelle === 'idee';
    const wann = idee ? `Idee · ${x.kategorie}` : [wannKurz(x), x.datum ? x.zeit : '', x.quelle === 'plan' ? 'eingeplant' : ''].filter(Boolean).join(' · ');
    return `<li>
        <div class="pop-wann">${esc(wann)}${x.kuenstler ? ` · <b>${esc(kuenstlerMarke())}</b>` : ''}</div>
        <div class="pop-titel">${esc(x.titel)}</div>
        ${x.ort && x.ort !== orte[0] ? `<div class="pop-unter">${esc(x.ort)}</div>` : ''}
        <div class="pop-aktionen">${bockKnopf(x)}${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">${idee ? 'Info' : 'Quelle'}</a>` : ''}${x.datum ? `<button type="button" class="textknopf" data-zu-tag="${x.datum}">im Programm</button>` : ''}${idee && !x.nurKarte ? `<button type="button" class="textknopf" data-zu-idee="${esc(x.schluessel)}">bei „Was immer geht“</button>` : ''}</div>
      </li>`;
  }).join('')}</ul>
  </div>`;
}

/** Der Kopf über der Karte: Zeitraum und Filterleiste – auch zum Auffrischen ohne neue Karte. */
export function karteKopf(st, raum) {
  const wahl = `<label class="raum-wahl"><span class="sr">Zeitraum</span>
      <select id="k-raum">${ZEITRAEUME.map(([k, text]) => `<option value="${k}"${raum === k ? ' selected' : ''}>${text}</option>`).join('')}</select>
    </label>`;
  return filterLeiste(chipsProgramm(st, { karte: true }), { vorn: wahl });
}

/** Die Seite: Kopf, die Karte – mit Naturzielen auch deren Knopf – und die Zeile darunter. */
export function landkarteGeruest(st, raum, mitNatur) {
  return `<header class="karte-kopf" id="karte-kopf">${karteKopf(st, raum)}</header>
  <div class="karte-rahmen">
    ${mitNatur ? naturLeiste(st) : ''}
    <div class="landkarte" id="landkarte" role="region" aria-label="Karte"></div>
  </div>
  ${mitNatur ? naturFuss(st) : ''}
  <p class="fein karte-fuss" id="karte-fuss"></p>`;
}

let karteL = null;
let ebene = null;
let bezugEbene = null; // Bezugspunkt und Umkreis – nicht in den Haufen
let leuteEbene = null; // wer dem Gastgeber seinen Standort teilt – auch nicht in den Haufen
let letzterRahmen = ''; // Zeitraum, Bezugspunkt und Umkreis, für die der Ausschnitt zuletzt gewählt wurde
let zurPerson = ''; // nach dem Zeichnen dorthin (aus „Wir“, „Wo sie sind“)
let zurNatur = ''; // … oder zu diesem Naturziel (aus „Wir“, ein geteilter Link)
const marker = [];
const leute = new Map(); // Kennung → { m, kreis, html } auf der leuteEbene

const pinIcon = (L, gruppe) => L.divIcon({
  className: 'pin-huelle',
  html: `<span class="${markerKlasse([gruppe])}">${gruppe.eintraege.length}</span>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -12],
});

/** Listen und Schilder: ganz im Bild und nicht unter dem Knopf „Natur“. */
const LISTE = {
  maxWidth: 280, autoPanPadding: [12, 12], autoPanPaddingTopLeft: [12, 52], keepInView: true,
};

/** Ab wann ein geteilter Standort blasser wird. */
const LANGE_HER = 3 * 60 * 60 * 1000;

/** Eine Person auf der Karte: ein Punkt mit Schild in ihrer Farbe – Name und wie lange es her ist. */
function leuteHtml(p) {
  const alt = Date.now() - Date.parse(p.zeit) > LANGE_HER;
  return `<span class="leute-pin p${p.nr % 4}${alt ? ' lange-her' : ''}"><span class="leute-punkt"></span><span class="leute-schild"><b>${esc(knopfName(p.name, 16))}</b> ${esc(zuletztText(p.zeit))}</span></span>`;
}

function leutePopup(id, st) {
  const p = standorte().find((x) => x.id === id);
  if (!p || !p.geo) return '';
  const weit = wieWeit(st, p.geo);
  return `<div class="pop">
    <div class="pop-ort">${esc(p.name)}</div>
    <div>${esc(zuletztText(p.zeit))}, ${esc(genauText(p.genau))}</div>
    ${weit ? `<div>${esc(weit)}</div>` : ''}
    <div class="pop-aktionen"><a href="https://www.google.com/maps/dir/?api=1&amp;destination=${p.geo[0]},${p.geo[1]}" target="_blank" rel="noopener">Route in Google Maps</a></div>
  </div>`;
}

/** Wer seinen Standort teilt: an Ort und Stelle nachziehen, damit ein offenes Schild offen bleibt. */
function leuteZeichnen(L, st) {
  const sie = standorte().filter((p) => p.geo);
  for (const [id, x] of leute) {
    if (sie.some((p) => p.id === id)) continue;
    x.m.remove();
    if (x.kreis) x.kreis.remove();
    leute.delete(id);
  }
  for (const p of sie) {
    const html = leuteHtml(p);
    const icon = () => L.divIcon({ className: 'bezug-huelle', html, iconSize: [18, 18], iconAnchor: [9, 9], popupAnchor: [0, -30] });
    let x = leute.get(p.id);
    if (!x) {
      const m = L.marker(p.geo, { icon: icon(), title: p.name, zIndexOffset: 900 })
        .bindPopup(() => leutePopup(p.id, st), LISTE).addTo(leuteEbene);
      x = { m, kreis: null, html };
      leute.set(p.id, x);
    } else {
      x.m.setLatLng(p.geo);
      if (x.html !== html) { x.m.setIcon(icon()); x.html = html; }
      if (x.m.isPopupOpen()) x.m.getPopup().update();
    }
    if (x.kreis) { x.kreis.remove(); x.kreis = null; }
    if (p.genau > 100) x.kreis = L.circle(p.geo, { radius: p.genau, className: `ungefaehr p${p.nr % 4}`, weight: 1, fillOpacity: 0.1, interactive: false }).addTo(leuteEbene);
  }
}

/** Beim nächsten Zeichnen auf diese Person zoomen und ihr Schild öffnen. */
export const personAufKarte = (id) => { zurPerson = id; };
/** Beim nächsten Zeichnen zu diesem Naturziel (Schlüssel der Idee) zoomen und sein Schild öffnen. */
export const naturAufKarte = (schluessel) => { zurNatur = schluessel; };

/** Marker setzen (und die Karte anlegen, falls ihr Element neu ist). `natur`: die Naturziele. */
export async function landkarteZeichnen(p, st, heute, raum, ideen = [], natur = []) {
  const el = document.getElementById('landkarte');
  if (!el || !p) return;
  let L;
  try {
    L = await leafletLaden();
  } catch (e) {
    el.innerHTML = `<div class="leer">${esc(e.message)} Ohne Netz geht das beim ersten Mal nicht.</div>`;
    zurPerson = '';
    zurNatur = '';
    return;
  }
  if (!document.body.contains(el)) return; // Reiter inzwischen gewechselt
  if (!karteL || karteL.getContainer() !== el) {
    if (karteL) karteL.remove();
    karteL = L.map(el, { zoomControl: false });
    L.control.zoom({ position: 'bottomleft' }).addTo(karteL);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      // Mit CORS, damit der Service Worker angesehene Kacheln für unterwegs ohne Netz speichern darf (sw.js)
      crossOrigin: true,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende',
    }).addTo(karteL);
    // Nahe Marker werden zu einem Haufen mit der Summe; ein Tipp zoomt hinein.
    ebene = L.markerClusterGroup({
      maxClusterRadius: 42,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      iconCreateFunction: (haufen) => {
        const kinder = haufen.getAllChildMarkers();
        const n = kinder.reduce((summe, m) => summe + m.options.gruppe.eintraege.length, 0);
        return L.divIcon({
          className: 'pin-huelle',
          html: `<span class="${markerKlasse(kinder.map((m) => m.options.gruppe), true)}">${n}</span>`,
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
      },
    }).addTo(karteL);
    bezugEbene = L.layerGroup().addTo(karteL);
    leuteEbene = L.layerGroup().addTo(karteL);
    leute.clear();
    karteL.setView([53.55, 10.0], 10);
    letzterRahmen = '';
  }
  // Eine offene Liste gehört zu den alten Markern – sie ginge sonst nicht mehr zu.
  karteL.closePopup();
  ebene.clearLayers();
  marker.length = 0;
  const eintraege = eintraegeFuerKarte(p, st, heute, raum, ideen);
  const gruppen = gruppieren(eintraege);
  // Der Bezugspunkt (Gerät oder Adresse) als eigener Punkt, mit dem Umkreis als Kreis.
  const f = filterFuer(st);
  bezugEbene.clearLayers();
  let kreis = null;
  if (f.bezug) {
    const name = st.standort.art === 'geraet' ? 'Du' : knopfName(st.standort.name, 24);
    L.marker(f.bezug, {
      icon: L.divIcon({ className: 'bezug-huelle', html: `<span class="bezug-punkt"></span><span class="bezug-schild">${esc(name)}</span>`, iconSize: [18, 18], iconAnchor: [9, 9] }),
      interactive: false, keyboard: false, zIndexOffset: 1000, title: name,
    }).addTo(bezugEbene);
    if (umkreisAn(f)) kreis = L.circle(f.bezug, { radius: f.umkreis * 1000, className: 'umkreis', weight: 2, fillOpacity: 0.06, interactive: false }).addTo(bezugEbene);
  }
  const neue = gruppen.map((g) => {
    const m = L.marker(g.geo, { icon: pinIcon(L, g), title: g.eintraege[0].ort || '', gruppe: g })
      .bindPopup(() => popup(g), { ...LISTE, minWidth: 210 });
    marker.push({ m, g });
    return m;
  });
  ebene.addLayers(neue);
  const rahmenSchluessel = `${raum}|${f.bezug || ''}|${umkreisAn(f) ? f.umkreis : 0}`;
  if (rahmenSchluessel !== letzterRahmen) {
    // Das meiste liegt in Hamburg. Ein Rahmen um alles (bis Kiel und Soltau)
    // drückte die Stadt auf ein paar Haufen zusammen – also erst Hamburg (und
    // Ahrensburg nebenan), das Umland ist einen Fingerzug entfernt. Mit
    // Umkreis zeigt die Karte ihn ganz; mit Bezugspunkt liegt der mit im Rahmen.
    const nah = gruppen.filter((g) => g.eintraege.some((x) => x.region === 'HH' || x.region === 'AHR'));
    const rahmen = (nah.length ? nah : gruppen).map((g) => g.geo).concat(f.bezug ? [f.bezug] : []);
    // Ohne Zoom-Animation: Wer gleich den Reiter wechselt, entfernt die Karte
    // mitten im Zoomen – Leaflet stolperte dann 250 ms später über die fehlende Ebene.
    if (kreis) karteL.fitBounds(kreis.getBounds(), { padding: [16, 16], animate: false });
    else if (rahmen.length) karteL.fitBounds(L.latLngBounds(rahmen), { padding: [24, 24], maxZoom: 14, animate: false });
    letzterRahmen = rahmenSchluessel;
  }
  naturZeichnen(L, karteL, natur, ideen, st);
  if (zurNatur) {
    naturZeigen(zurNatur);
    zurNatur = '';
  }
  leuteZeichnen(L, st);
  if (zurPerson) {
    const x = leute.get(zurPerson);
    zurPerson = '';
    if (x) {
      if (x.kreis) karteL.fitBounds(x.kreis.getBounds(), { padding: [16, 16], maxZoom: 15, animate: false });
      else karteL.setView(x.m.getLatLng(), 15, { animate: false });
      x.m.openPopup();
    }
  }
  const online = eintraege.filter((x) => istOnline(x)).length;
  const ohne = eintraege.filter((x) => !x.geo && !istOnline(x)).length;
  const ideenOrte = eintraege.filter((x) => x.quelle === 'idee').length;
  const fuss = document.getElementById('karte-fuss');
  if (fuss) {
    fuss.textContent = `${anzahl(eintraege.length - ohne - online, 'Eintrag', 'Einträge')} an ${anzahl(gruppen.length, 'Ort', 'Orten')}${ideenOrte ? `, davon ${ideenOrte} aus den Ideen` : ''}${ohne ? ` · ${ohne} ohne Ortsangabe nicht auf der Karte` : ''}${online ? ` · ${online} online, nur im Programm` : ''}${umkreisAn(f) ? ` · Termine bis ${f.umkreis} km` : ''}`;
  }
  setTimeout(() => karteL && karteL.invalidateSize(), 0);
}

/** Nach einem Haken, einem Abgleich oder dem Knopf „Natur“: nur die Farben der Marker und Haufen, die Naturziele und wer wo ist – die offene Liste bleibt. */
export function landkarteAuffrischen(st) {
  if (!karteL || !window.L) return;
  naturAuffrischen(window.L, st);
  leuteZeichnen(window.L, st);
  for (const { m, g } of marker) {
    const neu = markerKlasse([g]);
    const el = m.getElement() && m.getElement().querySelector('.pin');
    if (el) el.className = neu;
    else m.options.icon = pinIcon(window.L, g); // steckt im Haufen – gilt beim Auffächern
  }
  ebene.refreshClusters();
}

/** Die Zahl der Orte auf der Karte – für die Tests. */
export const markerZahl = () => marker.length;

/**
 * Den Marker eines Orts zeigen und seine Liste öffnen (Haufen werden dafür
 * aufgefächert) – für die Tests. zoomToShowLayer meldet sich nicht, wenn das
 * Hineinzoomen die Karte gar nicht bewegt (dann kommt kein „moveend“); nach
 * anderthalb Sekunden geht es deshalb ohne Animation auf die größte Stufe.
 */
export function markerOeffnen(ortText) {
  const treffer = marker.find(({ g }) => g.eintraege.some((x) => (x.ort || '').includes(ortText)));
  if (!treffer || !ebene) return Promise.resolve(false);
  return new Promise((fertig) => {
    let erledigt = false;
    const auf = () => {
      if (erledigt) return;
      erledigt = true;
      treffer.m.openPopup();
      fertig(true);
    };
    ebene.zoomToShowLayer(treffer.m, auf);
    setTimeout(() => {
      if (erledigt || !karteL) return;
      karteL.setView(treffer.m.getLatLng(), karteL.getMaxZoom(), { animate: false });
      setTimeout(auf, 100);
    }, 1500);
  });
}
