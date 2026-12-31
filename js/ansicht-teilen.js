/*
 * Was man vom geteilten Standort sieht (standort-teilen.js):
 *
 *   Einstellungen   wer eingeladen ist: der Schalter „Mit Tobi teilen“, was
 *                   gerade gilt, und in einem Satz, wer ihn sieht
 *   Wir             wer eingeladen ist: eine Zeile oben – teilen oder beenden;
 *                   der Gastgeber: „Wo sie sind“, je Person eine Zeile, ein
 *                   Tipp zeigt sie auf der Karte
 *   Programm        nur wer teilt und wessen Browser erst wieder fragen muss
 *                   (iPhone): eine Zeile mit „Auffrischen“
 *
 * Auf der Karte zeichnet ihn ansicht-landkarte.js. Überall steht dabei, von
 * wann er ist: Aufgefrischt wird er nur bei offener App.
 *
 * Schalter, Zeile und Hinweis sind je ein Element mit eigener id – app.js
 * zieht sie einzeln nach (teilenZeigen), ohne die Seite neu zu zeichnen.
 */
import { esc } from './text.js';
import { zuletztText } from './zeit.js';
import {
  bezugVon, entfernung, entfernungText, knopfName,
} from './standort.js';
import { teilenUi, teilenStand, auffrischenNoetig } from './standort-teilen.js';
import { gastgeberName, standorte, syncStatus } from './gemeinsam.js';

const gastgeber = () => gastgeberName() || 'Der Gastgeber';

/** Was gerade gilt, in einem Satz (ohne esc). */
function standText(t) {
  const n = gastgeber();
  if (teilenUi.laeuft) return 'Standort wird bestimmt …';
  if (t.wartet === 'aus') return `Endet, sobald Netz da ist. Bis dahin sieht ${n} noch den letzten.`;
  if (!t.an) return `${n} sieht dann auf der Karte, wo du bist.`;
  const zuletzt = `Zuletzt geschickt: ${zuletztText(t.zeit) || 'vor über einer Woche'}`;
  if (!t.hier) return `An, über ein anderes Gerät von dir. ${zuletzt}`;
  if (t.wartet === 'punkt') return 'An. Dein Gerät findet gerade keinen Standort – sobald es einen hat, geht er raus.';
  if (t.wartet === 'an') return syncStatus().laeuft ? `Geht an ${n} …` : `An. Geht an ${n}, sobald Netz da ist.`;
  return `An. ${zuletzt}`;
}

const auffrischen = (klasse, wort) => `<button type="button" class="${klasse}" data-aktion="teilen-auffrischen"${teilenUi.laeuft ? ' disabled' : ''}>${wort}</button>`;
const BEENDEN = '<button type="button" class="textknopf" data-aktion="teilen-beenden">Beenden</button>';

/** Einstellungen → „Standort teilen“: der Schalter und was dazu zu tun ist. */
export function teilenZeilen(g) {
  const t = teilenStand(g);
  let dazu = '';
  if (t.hier && teilenUi.darf === 'denied') {
    dazu = '<div class="e-zeile fein">Dein Browser gibt den Standort nicht mehr heraus. Erlaub ihn in den Einstellungen des Browsers für diese Seite – sonst bleibt es beim letzten.</div>';
  } else if (t.hier && teilenUi.darf === 'prompt') {
    dazu = `<div class="e-zeile">${auffrischen('knopf', 'Standort auffrischen')}<span class="fein">Dein Browser fragt nach jedem Öffnen neu.</span></div>`;
  } else if (t.an && !t.hier) {
    dazu = `<div class="e-zeile"><button type="button" class="knopf" data-aktion="teilen-hier"${teilenUi.laeuft ? ' disabled' : ''}>Von diesem Gerät teilen</button></div>`;
  }
  // Beim Einschalten wartet der Schalter auf die Messung; ausschalten geht immer.
  return `<button type="button" class="schalter-zeile" role="switch" aria-checked="${t.an}" data-aktion="teilen-schalter"${teilenUi.laeuft && !t.an ? ' aria-disabled="true"' : ''}>
      <span class="schalter-name">Mit ${esc(gastgeber())} teilen<span class="fein">${esc(standText(t))}</span></span>
      <span class="kippschalter" aria-hidden="true"></span></button>
    ${dazu}
    ${teilenUi.fehler ? `<div class="e-zeile"><p class="standort-fehler" role="alert">${esc(teilenUi.fehler)}</p></div>` : ''}`;
}

/** Der Satz darunter: wer ihn sieht, und was nicht geht. */
export const teilenFussnote = () => `Nur ${esc(gastgeber())} sieht ihn, und immer nur den letzten, keinen Verlauf. Aufgefrischt wird er, solange du die App offen hast – im Hintergrund darf eine Web-App das nicht. Ausschalten löscht ihn.`;

/** „Wir“, für Eingeladene: teilen – oder dass es an ist, mit „Beenden“. */
export function teilenZeile(g) {
  const t = teilenStand(g);
  const n = esc(gastgeber());
  let zeile = `📍 ${n} sieht auch deinen Standort (zuletzt: ${esc(zuletztText(t.zeit) || (t.wartet ? 'noch keinen' : 'vor über einer Woche'))}). ${auffrischenNoetig(g) ? `${auffrischen('textknopf', 'Auffrischen')} · ` : ''}${BEENDEN}`;
  if (t.wartet === 'aus') zeile = '📍 Dein Standort wird nicht mehr geteilt, sobald Netz da ist.';
  else if (!t.an) zeile = `<button type="button" class="textknopf" data-aktion="teilen-oeffnen">Standort mit ${n} teilen</button>`;
  return `<div id="wir-teilen"><p class="fein">${zeile}</p>
    ${teilenUi.fehler ? `<div class="fehlerbox" role="alert">${esc(teilenUi.fehler)}</div>` : ''}</div>`;
}

/**
 * Programm: Wer teilt, dessen Browser aber nach jedem Öffnen neu fragt, tippt
 * hier einmal – sonst bliebe der Standort beim Gastgeber stehen, ohne dass es
 * jemand merkt. Für alle anderen ''.
 */
export function teilenHinweis(g) {
  if (!g || g.raus) return '';
  const t = teilenStand(g);
  if (!t.hier || !(auffrischenNoetig(g) || teilenUi.fehler || teilenUi.laeuft)) return '';
  const n = esc(gastgeber());
  let was = t.zeit ? `Dein Standort für ${n} ist nicht mehr frisch (zuletzt: ${esc(zuletztText(t.zeit))}).` : `${n} hat noch keinen frischen Standort von dir.`;
  if (teilenUi.laeuft) was = 'Standort wird bestimmt …';
  else if (teilenUi.fehler) was = `<span role="alert">${esc(teilenUi.fehler)}</span>`;
  return `<div class="banner" id="teilen-hinweis">📍 ${was} ${auffrischen('textknopf', 'Auffrischen')} · ${BEENDEN}</div>`;
}

/** Wie weit es bis dorthin ist: „3,2 km von deinem Standort“, „3,2 km von Wandsbek Markt“ – ohne Bezugspunkt ''. */
export function wieWeit(st, geo) {
  const km = entfernung(bezugVon(st), geo);
  return km === null ? '' : `${entfernungText(km)} von ${st.standort.art === 'geraet' ? 'deinem Standort' : knopfName(st.standort.name, 24)}`;
}

/** „Wir“, beim Gastgeber: „Wo sie sind“ – nur, wer teilt. */
export function woSieSind(st) {
  const sie = standorte();
  if (!sie.length) return '';
  const zeilen = sie.map((p) => {
    const wer = `<span class="person p${p.nr % 4}">${esc(p.name)}</span>`;
    if (!p.geo) return `<div class="e-zeile standort-zeile"><span class="standort-wer">${wer}<span class="fein">seit über einer Woche nichts Neues</span></span></div>`;
    return `<button type="button" class="zeilen-knopf standort-zeile" data-aktion="zum-standort" data-person="${esc(p.id)}">
        <span class="standort-wer">${wer}<span class="fein">${esc([zuletztText(p.zeit), wieWeit(st, p.geo)].filter(Boolean).join(' · '))}</span></span>
        <span class="pfeil-rechts" aria-hidden="true"></span></button>`;
  }).join('');
  return `<section class="abschnitt" id="wir-standorte"><h2 class="abschnitt-titel">Wo sie sind</h2>
    <p class="fein">Von dem Moment, als die App dort zuletzt offen war.</p>
    <div class="e-gruppe">${zeilen}</div></section>`;
}
