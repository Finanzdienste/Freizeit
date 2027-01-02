/*
 * Die Naturziele auf der Karte (natur.js): Flächen und Wege in vier Farben.
 *
 * Oben auf der Karte der Knopf „Natur“, der sie ein- und ausblendet (gemerkt
 * auf dem Gerät), daneben, welche Farbe was ist. Durchgezogen heißt gut mit
 * Bus & Bahn, gestrichelt besser mit dem Auto. Ein Tipp auf ein Ziel öffnet
 * sein Schild: ein Satz, der Weg ab Wandsbek, Bock, „Gemacht“ und die Route in
 * Google Maps.
 *
 * Was beim gezeigten Zoom kleiner als ein Fingerabdruck ist, bekommt einen
 * Punkt dazu; Wege haben einen breiten, unsichtbaren Griff. Worauf jemand Bock
 * hat, trägt ein Herz, Abgehaktes ist blass und trägt einen Haken. Nah heran
 * wird die Füllung blasser, damit die Wege auf der Karte zu sehen sind.
 *
 * Zeitraum und Filter gelten hier nicht – nur „Nur mit Bock“. Ohne Netz stehen
 * die Flächen auch ohne Kacheln da (die Daten liegen im Vorrat von sw.js).
 */
import { esc } from './text.js';
import { DAUER } from './ideen.js';
import { merkeEintrag, bockKnopf } from './karte.js';
import { gemachtKnopf } from './ansicht-ideen.js';
import { whatsappLink } from './teilen.js';
import { meinBock, istAbgehakt } from './speicher.js';
import { andere, treffer } from './gemeinsam.js';
import {
  GRUPPEN, gruppenName, gutMitBahn, naturSchluessel, wegText,
} from './natur.js';

const BAUM = '<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21v-4M12 3 7 9.5h2.6L5.5 17h13l-4.1-7.5H17z"/></svg>';
const HERZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 12.9a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1z"/></svg>';
const HAKEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.3 4.3 8.7-9.3" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** Der Knopf und die Legende – oben auf der Karte, im Dokument davor. */
export const naturLeiste = (st) => `<div class="natur-leiste">
    <button type="button" class="natur-knopf" data-aktion="karte-natur" aria-pressed="${st.karteNatur}">${BAUM}<span>Natur</span></button>
    <ul class="natur-legende" id="natur-legende" aria-label="Farben der Naturziele"${st.karteNatur ? '' : ' hidden'}>${GRUPPEN
  .map(([k, , kurz]) => `<li class="natur-farbe ${k}">${kurz}</li>`).join('')}</ul>
  </div>`;

/** Die Zeile unter der Karte: bis wohin, und was gestrichelt heißt. */
export const naturFuss = (st) => `<p class="fein karte-fuss" id="natur-fuss"${st.karteNatur ? '' : ' hidden'}>Naturziele bis etwa 1 Std. ab Wandsbek. Gestrichelt: besser mit dem Auto.</p>`;

/** Ab dieser Größe (in Pixeln) ist eine Fläche ohne Punkt zu sehen und zu treffen. */
const KLEIN = 16;
/** Ab diesem Zoom zeigt die Karte Wanderwege – dann ist die Füllung blass. */
const NAH = 13;
/** Bis zu diesem Zoom ist Hamburg nur eine Handbreit groß – Punkte und Wege sind schmaler. */
const WEIT = 9;

let karteL = null; // die Karte, für die gezeichnet ist
let ebene = null; // alles zusammen – an oder aus
let schild = null;
const ziele = new Map(); // Schlüssel der Idee → { g, x (Idee), gruppe, formen, rahmen, mitte, punkt (mit kreis), klein, zeichen, marke }

function schildHtml({ g, x }) {
  merkeEintrag(x);
  // Der Katalog nennt seine Idee oft genauer („Höltigbaum: Wilde Weiden“) – dann reicht ihr Titel.
  const name = x.titel.startsWith(g.name) ? x.titel : g.name;
  const modus = gutMitBahn(g) ? 'transit' : 'driving';
  return `<div class="pop natur-schild">
    <div class="pop-ort">${esc(name)}</div>
    <div class="pop-wann natur-farbe ${g.art}">${esc([gruppenName(g.art), DAUER[x.dauer]].filter(Boolean).join(' · '))}</div>
    ${x.titel !== name ? `<div class="pop-titel">${esc(x.titel)}</div>` : ''}
    ${x.beschreibung ? `<p>${esc(x.beschreibung)}</p>` : ''}
    <p class="natur-weg">${esc(wegText(g))}</p>
    <div class="pop-aktionen">${bockKnopf(x)}${gemachtKnopf(x.schluessel, 'karte')}</div>
    <div class="pop-aktionen"><a href="https://www.google.com/maps/dir/?api=1&amp;destination=${g.start[0]},${g.start[1]}&amp;travelmode=${modus}" target="_blank" rel="noopener">Route in Google Maps</a><a href="${esc(whatsappLink(x))}" target="_blank" rel="noopener">WhatsApp</a>${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">Info</a>` : ''}<button type="button" class="textknopf" data-zu-idee="${esc(x.schluessel)}">bei „Was immer geht“</button></div>
  </div>`;
}

/** Solange das Schild offen ist, ist sein Ziel kräftiger. */
function hervorheben(ziel, an) {
  for (const f of ziel.formen) f.getElement()?.classList.toggle('offen', an);
}

function oeffnen(ziel, stelle) {
  schild.close();
  schild.setLatLng(stelle).setContent(() => schildHtml(ziel)).openOn(karteL);
  hervorheben(ziel, true);
  schild.once('remove', () => hervorheben(ziel, false));
}

/** Eine Form, die auf Tippen das Schild öffnet – auch mit der Tastatur; der Name steht als <title> daran. */
function griff(L, form, ziel) {
  form.on('click', (ev) => { L.DomEvent.stopPropagation(ev); oeffnen(ziel, ev.latlng); });
  form.on('add', () => {
    const el = form.getElement();
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    const name = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    name.textContent = ziel.g.name;
    el.append(name);
    el.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      oeffnen(ziel, ziel.mitte);
    });
  });
  return form;
}

function anlegen(L, karte, gebiete, ideen) {
  karteL = karte;
  ziele.clear();
  // Über den Kacheln, aber unter Umkreis, Markern und Listen; die Punkte über allen Flächen.
  karte.createPane('natur').style.zIndex = 350;
  karte.createPane('natur-punkte').style.zIndex = 360;
  ebene = L.layerGroup();
  schild = L.popup({
    maxWidth: 280, minWidth: 230, autoPanPadding: [12, 12], autoPanPaddingTopLeft: [12, 52], keepInView: true,
  });
  const nachSchluessel = new Map(ideen.map((x) => [x.schluessel, x]));
  for (const g of gebiete) {
    const x = nachSchluessel.get(naturSchluessel(g));
    if (!x) continue;
    const klasse = `${g.art}${gutMitBahn(g) ? '' : ' fern'}`;
    const ziel = {
      g, x, gruppe: L.layerGroup(), formen: [], klein: false, marke: null, zeichen: '',
    };
    if (g.flaeche) {
      const flaeche = L.polygon(g.flaeche.map((r) => [r]), { pane: 'natur', className: `natur ${klasse}`, weight: 2, fillOpacity: 0.3 });
      ziel.rahmen = flaeche.getBounds();
      ziel.mitte = L.latLng(g.punkt || ziel.rahmen.getCenter()); // der Punkt liegt sicher in der Fläche, die Mitte des Rahmens nicht
      ziel.formen.push(griff(L, flaeche, ziel));
      // Ein Punkt für kleine Flächen, mit einem Griff in Fingergröße
      ziel.kreis = L.circleMarker(ziel.mitte, { pane: 'natur-punkte', className: `natur natur-punkt ${klasse}`, radius: 5, weight: 2, fillOpacity: 1, interactive: false });
      ziel.punkt = L.layerGroup([
        griff(L, L.circleMarker(ziel.mitte, { pane: 'natur-punkte', className: 'natur-griff', radius: 14, weight: 0, fillOpacity: 0 }), ziel),
        ziel.kreis,
      ]);
    } else {
      const weg = L.polyline(g.linie, { pane: 'natur', className: `natur natur-linie ${klasse}`, weight: 5, interactive: false });
      const laengster = [...g.linie].sort((a, b) => b.length - a.length)[0];
      ziel.rahmen = weg.getBounds();
      ziel.mitte = L.latLng(laengster[Math.floor(laengster.length / 2)]);
      ziel.formen.push(weg);
      ziel.gruppe.addLayer(griff(L, L.polyline(g.linie, { pane: 'natur', className: 'natur-griff', weight: 24, opacity: 0 }), ziel));
    }
    for (const f of ziel.formen) ziel.gruppe.addLayer(f);
    ziele.set(x.schluessel, ziel);
  }
  karte.on('zoomend', groessen);
}

/** Beim Zoomen: Punkte dorthin, wo die Fläche zu klein ist; nah heran blassere Flächen, von weitem kleinere Punkte. */
function groessen() {
  const zoom = karteL.getZoom();
  for (const name of ['natur', 'natur-punkte']) karteL.getPane(name).classList.toggle('weit', zoom <= WEIT);
  karteL.getPane('natur').classList.toggle('nah', zoom >= NAH);
  for (const ziel of ziele.values()) {
    if (!ziel.punkt) continue;
    ziel.kreis.setRadius(zoom <= WEIT ? 3.5 : 5);
    const { x, y } = karteL.project(ziel.rahmen.getNorthEast()).subtract(karteL.project(ziel.rahmen.getSouthWest()));
    const klein = Math.max(Math.abs(x), Math.abs(y)) < KLEIN;
    if (klein === ziel.klein) continue;
    ziel.klein = klein;
    if (klein) ziel.gruppe.addLayer(ziel.punkt); else ziel.gruppe.removeLayer(ziel.punkt);
  }
}

/** Herz (in der Farbe dessen, der Bock hat) oder Haken mitten auf dem Ziel; leer: nichts. */
function zeichenZu(schluessel) {
  if (treffer(schluessel)) return 'treffer';
  if (meinBock(schluessel)) return 'ich';
  if (andere(schluessel).length) return 'andere';
  return istAbgehakt(schluessel) ? 'fertig' : '';
}

/** Nach einem Tipp auf den Knopf, einem Haken oder einem Abgleich: was zu sehen ist und wie – das offene Schild bleibt. */
export function naturAuffrischen(L, st) {
  if (!karteL) return;
  const an = st.karteNatur;
  for (const id of ['natur-legende', 'natur-fuss']) {
    const el = document.getElementById(id);
    if (el) el.hidden = !an;
  }
  if (!an) schild.close();
  if (an) ebene.addTo(karteL); else ebene.remove();
  for (const [schluessel, ziel] of ziele) {
    const zeichen = zeichenZu(schluessel);
    const zeigen = !st.karteBock || (zeichen && zeichen !== 'fertig');
    if (zeigen) ebene.addLayer(ziel.gruppe); else ebene.removeLayer(ziel.gruppe);
    for (const f of ziel.formen) f.getElement()?.classList.toggle('gemacht', istAbgehakt(schluessel));
    if (zeichen === ziel.zeichen) continue;
    ziel.zeichen = zeichen;
    if (ziel.marke) ziel.gruppe.removeLayer(ziel.marke);
    ziel.marke = zeichen ? L.marker(ziel.mitte, {
      pane: 'natur-punkte', keyboard: false, zIndexOffset: 1000, title: ziel.g.name,
      icon: L.divIcon({ className: 'pin-huelle', html: `<span class="natur-zeichen ${zeichen}">${zeichen === 'fertig' ? HAKEN : HERZ}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] }),
    }).on('click', (ev) => { L.DomEvent.stopPropagation(ev); oeffnen(ziel, ziel.mitte); }) : null;
    if (ziel.marke) ziel.gruppe.addLayer(ziel.marke);
  }
}

/** Auf die Karte bringen (einmal je Karte) und auffrischen. */
export function naturZeichnen(L, karte, gebiete, ideen, st) {
  if (karte !== karteL) anlegen(L, karte, gebiete, ideen);
  groessen();
  naturAuffrischen(L, st);
}

/** Zu einem Ziel: ganz in den Blick, Schild auf. */
export function naturZeigen(schluessel) {
  const ziel = ziele.get(schluessel);
  if (!ziel || !karteL.hasLayer(ziel.gruppe)) return;
  karteL.fitBounds(ziel.rahmen, { paddingTopLeft: [24, 60], paddingBottomRight: [24, 24], maxZoom: 14, animate: false });
  oeffnen(ziel, ziel.mitte);
}

/** Wie viele Ziele gerade zu sehen sind – für die Tests. */
export const naturZahl = () => (karteL ? [...ziele.values()].filter((z) => karteL.hasLayer(z.gruppe)).length : 0);
