/*
 * Was man vom geteilten Google Kalender (kalender-teilen.js) sieht, steht
 * unten. Zuerst, was man vom geteilten Standort sieht (standort-teilen.js):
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
import {
  zuletztText, heute, jetztMinuten, plusTage, uhrzeit, wochentagKurz, tagMonat,
} from './zeit.js';
import {
  bezugVon, entfernung, entfernungText, knopfName,
} from './standort.js';
import { teilenUi, teilenStand, auffrischenNoetig } from './standort-teilen.js';
import { kalenderUi, kalenderStand, kalenderGeht } from './kalender-teilen.js';
import { leuteBelegung, bekannt, belegtAm } from './zeiten.js';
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

// --- Google Kalender: der Schalter, die Zeile unter „Wir“ – und beim Gastgeber, wann wer Zeit hat

function kalenderText(t) {
  const n = gastgeber();
  if (kalenderUi.laeuft) return 'Weiter zu Google …';
  if (t.wartet) return `Endet, sobald Netz da ist. Bis dahin sieht ${n} die Zeiten noch.`;
  if (!t.an) return `${n} sieht dann, wann du Zeit hast.`;
  if (t.getrennt) return `Google hat die Verbindung beendet. ${n} sieht gerade nichts.`;
  return t.stand ? `An. Zuletzt bei Google nachgesehen: ${zuletztText(t.stand)}` : 'An. Die Zeiten kommen in ein paar Minuten.';
}

/** Einstellungen → „Kalender teilen“: der Schalter. Beim Einschalten geht es zu Google. */
export function kalenderZeilen(g) {
  const t = kalenderStand(g);
  return `<button type="button" class="schalter-zeile" role="switch" aria-checked="${t.an}" data-aktion="kalender-schalter"${kalenderUi.laeuft ? ' aria-disabled="true"' : ''}>
      <span class="schalter-name">Google Kalender mit ${esc(gastgeber())} teilen<span class="fein">${esc(kalenderText(t))}</span></span>
      <span class="kippschalter" aria-hidden="true"></span></button>
    ${t.an && t.getrennt ? `<div class="e-zeile"><button type="button" class="knopf" data-aktion="kalender-verbinden"${kalenderUi.laeuft ? ' disabled' : ''}>Neu verbinden</button></div>` : ''}
    ${kalenderUi.fehler ? `<div class="e-zeile"><p class="standort-fehler" role="alert">${esc(kalenderUi.fehler)}</p></div>` : ''}`;
}

export const kalenderFussnote = () => `Nur ${esc(gastgeber())} sieht es, und nur, wann du belegt bist – nicht, was du vorhast. Es zählt der Hauptkalender deines Google-Kontos. Beim Einschalten fragt Google dich einmal; danach aktualisiert es sich alle paar Minuten, auch wenn die App zu ist. Ausschalten löscht die Zeiten und die Freigabe bei Google. <a href="datenschutz.html#google-kalender">Datenschutz</a>`;

/** „Wir“, für Eingeladene: teilen – oder dass es an ist, mit „Beenden“. Nicht eingerichtet und nicht an: nichts. */
export function kalenderZeile(g) {
  const t = kalenderStand(g);
  const n = esc(gastgeber());
  let zeile = `🗓 ${n} sieht auch, wann du laut Google Kalender belegt bist. <button type="button" class="textknopf" data-aktion="kalender-beenden">Beenden</button>`;
  if (t.wartet) zeile = '🗓 Dein Kalender wird nicht mehr geteilt, sobald Netz da ist.';
  else if (!t.an && !kalenderGeht()) return '';
  else if (!t.an) zeile = `<button type="button" class="textknopf" data-aktion="kalender-oeffnen">Google Kalender mit ${n} teilen</button>`;
  else if (t.getrennt) zeile = `🗓 Google hat die Verbindung zu deinem Kalender beendet. <button type="button" class="textknopf" data-aktion="kalender-oeffnen">Neu verbinden</button>`;
  return `<div id="wir-kalender-teilen"><p class="fein">${zeile}</p></div>`;
}

const TAG_ENDE = 24 * 60;
const MORGENS = 7 * 60;

/** Ein Tag in einem Satz: „frei“, „belegt 09:00–17:00, 19:00–20:30“. Vor 7 Uhr zählt nicht. */
function tagText(d, p) {
  const belegt = belegtAm(d, p).filter(([, b]) => b > MORGENS);
  if (!belegt.length) return 'frei';
  if (belegt.length === 1 && belegt[0][0] <= MORGENS && belegt[0][1] >= TAG_ENDE) return 'ganzen Tag belegt';
  return `belegt ${belegt.map(([a, b]) => `${uhrzeit(a)}–${b >= TAG_ENDE ? '24:00' : uhrzeit(b)}`).join(', ')}`;
}

/** Was gerade gilt: „belegt bis 17:00“, „frei bis 19:00“, „heute frei“. */
function geradeText(p) {
  const d = heute();
  if (p.getrennt) return 'Verbindung zu Google beendet';
  if (!bekannt(d, p)) return p.stand ? 'seit über einem Tag nichts Neues' : 'noch keine Zeiten';
  const t = jetztMinuten();
  const jetzt = belegtAm(d, p).find(([a, b]) => a <= t && b > t);
  if (jetzt) return jetzt[1] >= TAG_ENDE ? 'heute belegt' : `belegt bis ${uhrzeit(jetzt[1])}`;
  const danach = belegtAm(d, p).find(([a]) => a > t);
  return danach ? `frei bis ${uhrzeit(danach[0])}` : 'heute frei';
}

/** „Wir“, beim Gastgeber: „Wann sie Zeit haben“ – nur, wer teilt. Aufgeklappt die nächsten sieben Tage. */
export function wannSieZeitHaben(ui = {}) {
  const sie = leuteBelegung();
  if (!sie.length) return '';
  const tage = Array.from({ length: 7 }, (_, i) => plusTage(heute(), i));
  const zeilen = sie.map((p) => {
    const kopf = `<span class="person p${p.nr % 4}">${esc(p.name)}</span><span class="fein">${esc(geradeText(p))}</span>`;
    const da = tage.filter((d) => bekannt(d, p));
    if (!da.length) return `<div class="person-zeile"><div class="standort-wer">${kopf}</div></div>`;
    return `<details class="person-zeile" data-offen="kalender:${esc(p.id)}"${ui.offen && ui.offen.has(`kalender:${p.id}`) ? ' open' : ''}>
      <summary>${kopf}</summary>
      <ul class="kalender-tage">${da.map((d) => `<li><b>${wochentagKurz(d)} ${tagMonat(d)}</b><span>${esc(tagText(d, p))}</span></li>`).join('')}</ul>
      <p class="fein">Nachgesehen: ${esc(zuletztText(p.stand))}</p>
    </details>`;
  }).join('');
  return `<section class="abschnitt" id="wir-zeiten"><h2 class="abschnitt-titel">Wann sie Zeit haben</h2>
    <p class="fein">Aus ihrem Google Kalender. An jedem Termin steht auch, wer da Zeit hat.</p>
    ${zeilen}</section>`;
}
