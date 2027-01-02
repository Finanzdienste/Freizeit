/*
 * Freizeit – was in Hamburg und Umgebung los ist, mit den Konzerten deiner
 * Künstler, als Tag, Woche und Monat, auf der Karte, mit Ideen für alles ohne
 * Termin („Was immer geht“), und gemeinsam mit deinen Leuten.
 *
 * Einstieg: Daten laden, Reiter zeichnen, Knöpfe verdrahten, den gemeinsamen
 * Plan abgleichen. Das Programm schreibt ein geplanter Lauf am Ersten jedes
 * Monats früh nach daten/, den Ideen-Katalog pflegt man von Hand; die App
 * selbst ändert beides nie.
 *
 * Wo was ist: unten die Reiter Programm, Karte, Wir und Einstellungen. Im
 * Programm oben Tag · Woche · Monat und der Knopf „Filter“ mit dem Blatt von
 * unten (blatt.js, ansicht-filter.js), ganz unten „Was immer geht“ mit
 * eigenem Filter; auf der Karte derselbe Filter. Alles Einmalige – welche
 * Reiter unten stehen, Standort, Mitteilungen, der Plan, die App – steht im
 * Reiter Einstellungen (#einstellungen). Ein ausgeblendeter Reiter bleibt
 * über Links erreichbar; unten ist dann keiner markiert.
 */
import {
  laden, speichern, aktuell, bockUmschalten, bockWeg, meinBock, istAbgehakt, abhaken, gemachtSpeichern, gemachtWeg,
  LEERER_FILTER, LEERER_IDEENFILTER, ARTEN, INHALTS_REITER, regionenPruefen,
} from './speicher.js';
import { ladeAlles } from './daten.js';
import {
  heute, wochentagKurz, tagMonat, jetzt, schonVorbei, datumMitTag,
} from './zeit.js';
import { anzahl } from './text.js';
import {
  SCHALTER, passt, termineAm, filterFuer, istOnline,
} from './filter.js';
import { programmAnsicht, programmZahlText, ANSICHTEN } from './ansicht-programm.js';
import {
  landkarteGeruest, landkarteZeichnen, landkarteAuffrischen, personAufKarte, naturAufKarte, karteKopf, kartenZahl, ZEITRAEUME,
} from './ansicht-landkarte.js';
import {
  wasImmerGeht, ideeAnker, ideenZahl, planSpanne, meldungBox,
} from './ansicht-ideen.js';
import {
  filmeAnsicht, filmeTuer, filmListeNeu, filmAnker,
} from './ansicht-filme.js';
import { filmEintraege } from './filme.js';
import { naturIdeen, mitFlaeche } from './natur.js';
import { wirAnsicht, vorbei } from './ansicht-wir.js';
import {
  einstellungenAnsicht, bildschirmzeitTeil, teilenTeil, kalenderTeil,
} from './ansicht-einstellungen.js';
import { teilenZeile, teilenHinweis, kalenderZeile } from './ansicht-teilen.js';
import {
  kalenderUi, kalenderStand, googleLink, ANTRAG,
} from './kalender-teilen.js';
import { programmBlatt, ideenBlatt } from './ansicht-filter.js';
import {
  blattOeffnen, blattSchliessen, blattAuffrischen, blattArt,
} from './blatt.js';
import {
  alleIdeen, planEintrag, neueIdee, BEWERTUNG, geplante,
} from './ideen.js';
import {
  eintragZu, vergessen as karteVergessen, bockKnopf, aufklappen, abschnittUmschalten, istAuf, kennung, bockFrisch, liveAuffrischen,
} from './karte.js';
import { darstellungSetzen, darstellungAnwenden } from './darstellung.js';
import { pushEinschalten, pushAusschalten } from './push.js';
import { ortsbilderSetzen, motivHtml } from './bilder.js';
import {
  geraetStandort, adresseSuchen, standortUi, UMKREISE,
} from './standort.js';
import {
  teilenUi, teilenStand, teilenEinschalten, teilenAusschalten, teilenAuffrischen, teilenNachmessen,
} from './standort-teilen.js';
import {
  planStarten, beitreten, codeLesen, zugangLesen, zugangUebernehmen, einladungAnsehen, abgleichen, geoeffnet, umbenennen, verlassen,
  vergessen as planVergessen, wiederBeitreten, entfernen, neuesterAndererHaken, rolle, kalenderAntrag,
} from './gemeinsam.js';
import {
  bildschirmzeitStarten, bildschirmzeitStand, bildschirmzeitTrennen, BZ_EREIGNIS,
} from './bildschirmzeit.js';

// Als Erstes die Bildschirmzeit für Tobis Widget (js/bildschirmzeit.js): Ein
// Link aus der Widget-App (#bildschirmzeit=…) verbindet und verschwindet
// sofort aus der Adresse – bevor diese Datei location.hash liest
// (adresseLesen ganz unten) oder auf hashchange hört; die Datei hört auch
// zuerst. Die Module oben lesen beim Laden keine Adresse. Ohne den Link tut
// sie nichts. Ihre Hinweise kommen frühestens im nächsten Takt – dann steht
// hier alles.
bildschirmzeitStarten('freizeit', { meldung: (text) => bildschirmzeitHinweis(text) });

// Die Reiter unten: drei mit Inhalt (abschaltbar) und Einstellungen, immer da.
const SEITEN = [...INHALTS_REITER, 'einstellungen'];
// Adressen aus früheren Fassungen (Lesezeichen) landen sinnvoll – #ideen bei „Was immer geht“.
const ALTE_REITER = {
  woche: 'programm', konzerte: 'programm', kalender: 'programm', merkliste: 'wir', ideen: 'programm',
};
// Nach dem Zeichnen dorthin scrollen (etwa „Was immer geht“ nach #ideen).
let springeZu = '';
/** Ein Link aus einer Nachricht (#eintrag=…, teilen.js appLink) – gefolgt wird ihm, sobald die Daten da sind. */
let linkZiel = null;
const $ = (s) => document.querySelector(s);

let daten = {
  programm: null, ideen: null, ideenStand: '', natur: null, fehler: [],
};
let ideenListe = []; // Katalog, Ausflugsziele aus dem Programm (ideen.js, alleIdeen) und die Naturziele (natur.js)
let geladen = false;
let reiter = 'programm';
// Programm: die Ansicht (tag, woche, monat) und der gewählte Tag – die Woche
// zeigt seine Woche, der Monat seinen Monat.
const prog = { ansicht: 'tag', datum: '' };
let raum = 'woche'; // Zeitraum auf der Karte
// Wir und Einstellungen: offene Felder, die Person, die gleich herausgenommen
// wird, wer zu einem Einladungslink einlädt, aufgeklappte Abschnitte
// (data-offen), ein Fehler und wo er hingehört (wir, plan, push).
const ui = {
  einladen: false, umbenennen: false, verlassen: false, geraet: false, hilfe: false, entfernen: '', fehler: '', fehlerOrt: '', laeuft: false,
  einladungVon: null, offen: new Set(),
  zeitenWoche: '', // Montag der Woche in „Wann hat … Zeit?“
};
// „Was immer geht“ (unten im Programm): offene Formulare („bereich|schlüssel“), aufgeklappte Kategorien, letzte Meldung,
// und was beim letzten Wechsel schon abgehakt war (vorher – danach ordnet der Katalog, siehe zeichnen)
const uiIdeen = {
  neu: false, planen: '', planFehler: '', bewerten: '', offen: new Set(), saisonAlle: false, vorher: null, meldung: null, fehler: '',
};
// IMDb Top 250 (ansicht-filme.js): eine eigene Seite im Programm (#filme) – Suche, Genre, Auswahl
let filmListe = [];
let filmInfo = { stand: '', quelle: '' };
const uiFilme = {
  offen: false, suche: '', genre: '', nur: 'alle',
};
let installEreignis = null;
// Ein Hinweis der Bildschirmzeit (verbunden, getrennt) – oben auf der Seite, bis ✕ oder zum nächsten Reiter.
let bzHinweis = '';

/**
 * Einladung oder Zugang aus dem Link übernehmen, Reiter aus der Adresse
 * lesen. Code und Schlüssel verschwinden danach aus der Adresszeile.
 */
function adresseLesen() {
  const h = decodeURIComponent(location.hash.slice(1));
  // #filme ist die IMDb Top 250 im Programm; jede andere Adresse schließt sie.
  uiFilme.offen = h === 'filme';
  if (uiFilme.offen) return 'programm';
  // #eintrag=t:…:2026-11-07 – ein geteilter Link: zum Eintrag, die Adresse danach wieder schlicht.
  if (/^#eintrag=/.test(location.hash)) {
    const z = new URLSearchParams(location.hash.slice(1));
    linkZiel = { schluessel: z.get('eintrag') || '', tag: z.get('tag') || '' };
    history.replaceState(null, '', location.pathname + location.search);
    return 'programm';
  }
  const einladung = h.match(/^einladung=([a-z0-9-]+)$/i);
  const zugang = /^geraet=/i.test(h) ? zugangLesen(h) : null;
  if (einladung || zugang) {
    const st = aktuell();
    const code = einladung ? codeLesen(einladung[1]) : '';
    if (code && !(st.gemeinsam && st.gemeinsam.code === code && !st.gemeinsam.raus)) st.einladung = code;
    if (zugang) st.zugang = `${zugang.code}.${zugang.person}${zugang.schluessel ? `.${zugang.schluessel}` : ''}`;
    speichern();
    history.replaceState(null, '', `${location.pathname}${location.search}#wir`);
    return 'wir';
  }
  if (SEITEN.includes(h)) return h;
  if (h === 'ideen') springeZu = 'was-immer-geht';
  return ALTE_REITER[h] || null;
}

/** Wer zum Einladungslink einlädt – für die Begrüßung. Ohne Netz eben ohne Namen. */
async function einladungPruefen() {
  const code = aktuell().einladung;
  if (!code || (ui.einladungVon && ui.einladungVon.code === code)) return;
  try {
    ui.einladungVon = { code, ...(await einladungAnsehen(code)) };
    if (reiter === 'wir' && geladen && !wirEingabeOffen()) zeichnen({ behalteScroll: true });
  } catch { /* dann ohne */ }
}

/** Die Reiter, die unten stehen, in der Reihenfolge der Leiste – Einstellungen zuletzt und immer. */
const sichtbareReiter = () => [...INHALTS_REITER.filter((r) => !aktuell().reiterAus.includes(r)), 'einstellungen'];

/** Womit die App aufgeht, wenn die Adresse nichts sagt: der erste Reiter, der an ist. */
const startReiter = () => sichtbareReiter()[0];

/** Der Reiter steht in der Adresse, damit Neuladen ihn behält – ohne neuen Eintrag im Verlauf. Der Start-Reiter braucht keinen. */
function adresseSetzen(r) {
  if (r === 'programm' && uiFilme.offen) history.replaceState(history.state, '', '#filme');
  else history.replaceState(null, '', r === startReiter() ? location.pathname + location.search : `#${r}`);
}

function leisteAktualisieren() {
  const st = aktuell();
  const sichtbar = sichtbareReiter();
  const leiste = $('.reiterleiste');
  leiste.querySelectorAll('[data-reiter]').forEach((b) => {
    b.hidden = !sichtbar.includes(b.dataset.reiter);
    // Über einen Link in einem ausgeblendeten Reiter: Dann ist unten keiner markiert.
    if (b.dataset.reiter === reiter && !b.hidden) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  // Wie viele Reiter unten stehen – für Tests und Gestaltung.
  leiste.dataset.anzahl = String(sichtbar.length);
  // Der Punkt gehört zu „Wir“ – ist der Reiter aus, gibt es ihn nicht, auch nicht anderswo.
  const neu = neuesterAndererHaken();
  $('#wir-neu').hidden = !(sichtbar.includes('wir') && st.gemeinsam && neu && neu > (st.gesehen.andere || '') && reiter !== 'wir');
}

/**
 * Woran sich ein Knopf nach dem Neuzeichnen wiederfinden lässt: id oder
 * seine data-Attribute. So bleibt der Fokus, wo er war – wichtig für alle,
 * die mit der Tastatur unterwegs sind.
 */
function fokusSchluessel(el) {
  const ansicht = $('#ansicht');
  if (!el || el === ansicht || !ansicht.contains(el)) return '';
  if (el.id) return `#${CSS.escape(el.id)}`;
  const teile = ['aktion', 'filter', 'ifilter', 'kalAnsicht', 'reiter', 'chip', 'person', 'idee', 'bereich', 'plan', 'wert', 'km', 'bock', 'mitwem', 'auf', 'waehle', 'tag']
    .filter((a) => el.dataset && el.dataset[a] !== undefined)
    .map((a) => `[data-${a.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${CSS.escape(el.dataset[a])}"]`);
  return teile.join('');
}

/** Solange die Daten kommen: Platzhalter in der Form der Seite. */
const LADEN = `<div class="lade" aria-busy="true"><p class="sr">Lädt …</p>
  <i class="lk"></i><i class="lt"></i><i class="lz"></i><i class="lz"></i><i class="lz"></i></div>`;

/**
 * Blättern mit Bewegung: Der neue Tag (die Woche, das Monatsblatt) gleitet aus
 * der Richtung herein, in die es geht – html[data-richtung], styles.css. Sofort
 * gezeichnet und nur hereingeblendet, nie abgewartet: Wer schnell oft auf ›
 * tippt, verliert keinen Tipp (View Transitions schluckten die Tipps während
 * des Übergangs). Bei „weniger Bewegung“ ohne (CSS); im ferngesteuerten
 * Browser (Tests) auch ohne, dort zählt der neue Stand sofort.
 */
let richtungUhr = 0;
function blaetternMit(richtung, aendern) {
  if (!navigator.webdriver) {
    document.documentElement.dataset.richtung = richtung;
    clearTimeout(richtungUhr);
    richtungUhr = setTimeout(() => { delete document.documentElement.dataset.richtung; }, 400);
  }
  aendern();
}

/** Marker, Naturziele und Leute auf der Karte – sie selbst bleibt stehen, mit Ausschnitt und Zoom. */
const karteZeichnen = () => landkarteZeichnen(daten.programm, aktuell(), heute(), raum, ideenListe, daten.natur || []);

function zeichnen({ nachOben = false, behalteScroll = false } = {}) {
  const st = aktuell();
  const h = heute();
  const y = window.scrollY;
  const fokus = fokusSchluessel(document.activeElement);
  if (reiter !== 'karte') karteVergessen();
  // Abgehakte Ideen rücken erst beim nächsten Wechsel nach hinten (oder mit „Nur Neues“ weg), nicht unter dem Finger.
  // Wohin ein Sprung führt, das steht immer da.
  if (nachOben || !uiIdeen.vorher) uiIdeen.vorher = new Set(Object.keys(st.abgehakt).filter((k) => ideeAnker(k) !== springeZu));
  let html;
  if (reiter === 'einstellungen') {
    html = einstellungenAnsicht(st, ui, {
      p: daten.programm, ideenStand: daten.ideenStand, datenFehler: daten.fehler, installierbar: Boolean(installEreignis), bildschirmzeit: bildschirmzeitStand(),
    });
  } else if (!geladen) html = LADEN;
  else if (reiter === 'karte') html = landkarteGeruest(st, raum, Boolean(daten.natur));
  else if (reiter === 'wir') html = wirAnsicht(daten.programm, [...ideenListe, ...filmListe], st, h, ui);
  else if (uiFilme.offen) html = filmeAnsicht(filmListe, filmInfo, st, uiFilme);
  else html = programmAnsicht(daten.programm, st, h, { ...prog, planen: uiIdeen.planen, planFehler: uiIdeen.planFehler, meldung: uiIdeen.meldung, ideen: ideenListe, ideenUi: uiIdeen, hinweis: teilenHinweis(st.gemeinsam) }) + wasImmerGeht(ideenListe, Boolean(daten.ideen), st, h, uiIdeen, filmeTuer(filmListe));
  $('#ansicht').innerHTML = bildschirmzeitHinweisHtml() + html;
  if (geladen && reiter === 'karte') karteZeichnen();
  if (reiter === 'wir' && st.gemeinsam) {
    const neu = neuesterAndererHaken();
    if (neu && neu !== st.gesehen.andere) {
      st.gesehen.andere = neu;
      speichern();
    }
  }
  leisteAktualisieren();
  blattAuffrischen();
  if (fokus && !blattArt() && !nachOben) {
    const wieder = document.querySelector(`#ansicht ${fokus}`);
    if (wieder) wieder.focus({ preventScroll: true });
  }
  // Ohne Gleiten: Nach einem Seitenwechsel steht man sofort oben (das sanfte Scrollen aus dem CSS gilt nur für Sprünge).
  if (nachOben) window.scrollTo({ top: 0, behavior: 'instant' });
  else if (behalteScroll) window.scrollTo({ top: y, behavior: 'instant' });
  // Ein Sprung (#ideen, zu einer Idee, zu „Wollen wir mal“, zu einer Karte) – fehlt das Ziel, dann „Was immer geht“;
  // fehlt eine Karte (Filter, 21:30), bleibt man oben am Tag.
  if (springeZu && geladen && reiter === 'programm') {
    const ziel = document.getElementById(springeZu) || (springeZu.startsWith('k-') ? null : document.getElementById('was-immer-geht'));
    springeZu = '';
    if (ziel) ziel.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  zeitMarkeZuletzt = zeitMarke();
}

/** Wo ein Knopf gerade steht: in welcher Karte oder welchem Abschnitt (dieselbe Idee kann zweimal auf der Seite sein), wie hoch, ob mit Fokus. */
const stelleVon = (z) => ({
  wer: `#${CSS.escape(z.closest('[id]').id)} ${fokusSchluessel(z)}`, oben: z.getBoundingClientRect().top, fokus: z === document.activeElement,
});

/**
 * Neu zeichnen, und der getippte Knopf bleibt unter dem Finger – auch wenn
 * weiter oben etwas dazukommt: eine Karte in „Wollen wir mal“, eine Zeile im
 * Kopf. Gibt es ihn dort nicht mehr, bleibt nur der Ausschnitt.
 */
function zeichnenBei({ wer, oben, fokus }) {
  zeichnen({ behalteScroll: true });
  const neu = document.querySelector(wer);
  if (!neu) return;
  window.scrollBy({ top: neu.getBoundingClientRect().top - oben, behavior: 'instant' });
  if (fokus) neu.focus({ preventScroll: true });
}

/**
 * Nur einen Abschnitt nachziehen, statt alles neu zu zeichnen: Eingaben, der
 * Fokus und der Ausschnitt bleiben. Gibt es ihn auf der Seite noch nicht,
 * kommt einmal alles – außer jemand tippt gerade.
 */
function nachziehen(id, html) {
  const alt = document.getElementById(id);
  const vorlage = document.createElement('template');
  vorlage.innerHTML = html;
  const neu = vorlage.content.firstElementChild;
  if (!alt) {
    if (neu && !wirEingabeOffen()) zeichnen({ behalteScroll: true });
    return;
  }
  if (neu && alt.isEqualNode(neu)) return;
  const fokus = fokusSchluessel(alt.contains(document.activeElement) ? document.activeElement : null);
  if (neu) alt.replaceWith(neu);
  else alt.remove();
  if (fokus) ((neu && neu.querySelector(fokus)) || $('#ansicht')).focus({ preventScroll: true });
}

// --- Die Zeit läuft: Was vorbei ist, verschwindet auch, während die App offen bleibt

let zeitMarkeZuletzt = '';
/** Woran man merkt, dass seit dem letzten Zeichnen etwas vorbei ist: der Tag und wie viel heute schon zu Ende ist. */
function zeitMarke() {
  const j = jetzt();
  const p = daten.programm;
  const termine = p ? p.termine.filter((e) => e.daten.includes(j.datum) && schonVorbei(e, j.datum, j)).length : 0;
  const plaene = geplante().filter((e) => e.datum === j.datum && schonVorbei(e, j.datum, j)).length;
  return `${j.datum}|${termine}|${plaene}`;
}

/** Ist inzwischen etwas vorbei (oder ein neuer Tag)? Dann neu zeichnen – nicht, solange jemand tippt, ein Formular oder ein Blatt offen ist. */
function zeitAuffrischen() {
  if (!geladen || document.visibilityState !== 'visible' || zeitMarke() === zeitMarkeZuletzt) return;
  if (ideenFormularOffen() || wirEingabeOffen() || blattArt() || uiFilme.offen) return;
  if (reiter === 'karte') {
    // Die Karte nur auffrischen, nicht neu aufbauen – Ausschnitt und Zoom bleiben.
    karteZeichnen();
    zeitMarkeZuletzt = zeitMarke();
  } else if (reiter === 'programm' || reiter === 'wir') zeichnen({ behalteScroll: true });
}

function wechseln(neu) {
  if (!SEITEN.includes(neu)) return;
  blattSchliessen();
  // Was in den Einstellungen offen war, geht beim Verlassen zu.
  if (reiter === 'einstellungen' && neu !== 'einstellungen') Object.assign(ui, { umbenennen: false, verlassen: false, geraet: false, hilfe: false });
  reiter = neu;
  ui.fehler = '';
  ui.fehlerOrt = '';
  ui.entfernen = '';
  teilenUi.fehler = '';
  kalenderUi.fehler = '';
  Object.assign(uiIdeen, {
    neu: false, planen: '', planFehler: '', bewerten: '', meldung: null, fehler: '',
  });
  bzHinweis = '';
  adresseSetzen(neu);
  zeichnen({ nachOben: true });
  $('#ansicht').focus({ preventScroll: true });
}

// --- Gemeinsamer Plan: abgleichen, wenn sich etwas tut, und jede Minute

let syncUhr = null;
const fingerabdruck = () => {
  const st = aktuell();
  // Ohne die geteilten Standorte: Wo sie stehen, ziehen teilenZeigen() und die Karte sie einzeln nach.
  // Von den geteilten Kalendern zählen nur die Zeiten, nicht, dass der Server eben nachgesehen hat.
  const ohneUhr = (k, v) => {
    if (k === 'standort') return undefined;
    return k === 'kalender' && v ? { ...v, stand: Boolean(v.stand) } : v;
  };
  return JSON.stringify([st.gemeinsam && st.gemeinsam.stand, Object.keys(st.bock).sort(), st.warteschlange.length], ohneUhr);
};

/** Steht gerade ein Formular in „Was immer geht“ offen? Dann nicht dazwischen neu zeichnen. */
const ideenFormularOffen = () => reiter === 'programm' && Boolean(uiIdeen.neu || uiIdeen.planen || uiIdeen.bewerten);
/** Tippt man gerade in ein Feld? Dann auch nicht – die Eingabe ginge verloren. */
const wirEingabeOffen = () => Boolean(document.activeElement && document.activeElement.matches('#ansicht input, #ansicht textarea, #ansicht select'));

/** Abgleichen. In den Einstellungen zeichnet nur ein Tipp auf „Jetzt abgleichen“ neu – oder wenn sich etwas getan hat. */
async function abgleichJetzt({ manuell = false } = {}) {
  einladungPruefen();
  if (!aktuell().gemeinsam) return;
  const vorher = fingerabdruck();
  await abgleichen();
  if (!geladen && reiter !== 'einstellungen') return;
  if (ideenFormularOffen() || wirEingabeOffen() || blattArt()) { leisteAktualisieren(); return; }
  if (reiter === 'karte') landkarteAuffrischen(aktuell());
  else if (vorher !== fingerabdruck() || reiter === 'wir' || (reiter === 'einstellungen' && manuell)) zeichnen({ behalteScroll: true });
  else teilenZeigen();
  leisteAktualisieren();
}

function abgleichSpaeter(ms = 600) {
  clearTimeout(syncUhr);
  syncUhr = setTimeout(abgleichJetzt, ms);
}

/**
 * Etwas mit dem Server tun und solange „Einen Moment …“ zeigen. Ein Fehler
 * steht dort, wo man getippt hat (`ort`: wir, plan, push); `danach` läuft
 * nur, wenn es geklappt hat – statt des Neuzeichnens.
 */
async function mitWarten(aufgabe, { ort = 'wir', danach = null } = {}) {
  ui.laeuft = true;
  ui.fehler = '';
  ui.fehlerOrt = ort;
  zeichnen({ behalteScroll: true });
  let ok = false;
  try {
    await aufgabe();
    ok = true;
  } catch (e) {
    ui.fehler = e && e.message && !/fetch|network|abort/i.test(e.message) ? e.message : 'Keine Verbindung zum Server. Später noch einmal versuchen.';
  } finally {
    ui.laeuft = false;
    if (ok && danach) danach();
    else zeichnen({ behalteScroll: true });
  }
}

const wert = (sel) => ($(sel) ? $(sel).value.trim() : '');

async function kopieren(text, knopf) {
  try {
    await navigator.clipboard.writeText(text);
    const vorher = knopf.textContent;
    knopf.textContent = 'Kopiert ✓';
    setTimeout(() => { knopf.textContent = vorher; }, 2000);
  } catch {
    // Ohne Zwischenablage: den Text im Feld zeigen und markieren, zum Kopieren von Hand.
    const feld = $(knopf.dataset.feld || '#einladungslink');
    if (feld) {
      const huelle = feld.closest('details');
      if (huelle) huelle.open = true;
      feld.select();
    }
  }
}

/** Den Bezugspunkt übernehmen (standort.js) – nur hier auf dem Gerät. */
function standortSetzen({ art, name, geo }) {
  const st = aktuell();
  st.standort = {
    art, name, geo, zeit: new Date().toISOString(),
  };
  Object.assign(standortUi, { fehler: '', treffer: [] });
  if (art === 'adresse') standortUi.eingabe = '';
  speichern();
}

/** Standort bestimmen oder Adresse suchen: solange es läuft, steht das da; ein Fehler als Satz. */
function standortHolen(aufgabe, was) {
  Object.assign(standortUi, { laeuft: was, fehler: '', treffer: [] });
  zeichnen({ behalteScroll: true });
  aufgabe()
    .catch((e) => { standortUi.fehler = e && e.message ? e.message : 'Das hat nicht geklappt.'; })
    .finally(() => {
      standortUi.laeuft = '';
      zeichnen({ behalteScroll: true });
    });
}

// --- Standort teilen (standort-teilen.js): dem Gastgeber zeigen, wo man ist

/** Was davon auf der Seite steht, nachziehen – nur das. Die Karte frischt der Abgleich auf. */
function teilenZeigen() {
  const st = aktuell();
  if (reiter === 'einstellungen') {
    nachziehen('e-teilen', teilenTeil(st));
    nachziehen('e-kalender', kalenderTeil(st));
  } else if (!geladen) return;
  else if (reiter === 'wir' && $('#wir-teilen')) {
    nachziehen('wir-teilen', teilenZeile(st.gemeinsam));
    nachziehen('wir-kalender-teilen', kalenderZeile(st.gemeinsam));
  }
  else if (reiter === 'programm' && !uiFilme.offen && !ideenFormularOffen() && !blattArt()) nachziehen('teilen-hinweis', teilenHinweis(st.gemeinsam));
}

let teilenNr = 0;
/** Ein Tipp: einschalten („an“), „auffrischen“ oder „aus“ – und gleich abgleichen. Ausschalten geht auch, während noch gemessen wird. */
async function teilen(was) {
  const g = aktuell().gemeinsam;
  if (!g || (teilenUi.laeuft && was !== 'aus')) return;
  teilenNr += 1;
  const nr = teilenNr;
  Object.assign(teilenUi, { laeuft: was !== 'aus', fehler: '' });
  if (was === 'aus') teilenAusschalten(g);
  else {
    teilenZeigen();
    let fehler = '';
    try {
      if (was === 'an') await teilenEinschalten(g, () => nr === teilenNr && aktuell().gemeinsam === g && !g.raus);
      else await teilenAuffrischen(g);
    } catch (e) {
      fehler = e.message;
    }
    if (nr !== teilenNr) return; // inzwischen ausgeschaltet
    Object.assign(teilenUi, { laeuft: false, fehler });
  }
  speichern();
  const abgleich = abgleichJetzt();
  teilenZeigen(); // „Geht an Tobi …“
  await abgleich;
  teilenZeigen();
}

/** Die App ist offen: Teilt dieses Gerät seinen Standort, misst es nach – und schickt ihn, wenn es sich lohnt. */
async function standortNachmessen() {
  if (await teilenNachmessen(aktuell().gemeinsam)) {
    speichern();
    await abgleichJetzt();
  }
  teilenZeigen();
}

/** Google Kalender teilen (kalender-teilen.js): einschalten heißt zu Google gehen – zurück kommt man über kalender.html. */
async function kalenderVerbinden() {
  if (kalenderUi.laeuft) return;
  Object.assign(kalenderUi, { laeuft: true, fehler: '' });
  teilenZeigen();
  try {
    const antrag = await kalenderAntrag();
    try { localStorage.setItem(ANTRAG, antrag); } catch { /* dann fragt kalender.html nach */ }
    location.assign(googleLink(antrag));
  } catch (e) {
    kalenderUi.fehler = e && e.status ? e.message : 'Dafür braucht es Netz – Google fragt dich einmal, ob das in Ordnung ist.';
  }
  kalenderUi.laeuft = false;
  if (kalenderUi.fehler) teilenZeigen();
}

/** Ausschalten: gilt hier sofort, der Server erfährt es beim Abgleich – ohne Netz beim nächsten. */
async function kalenderBeenden() {
  const g = aktuell().gemeinsam;
  if (!g) return;
  kalenderUi.fehler = '';
  g.kalenderAus = true;
  speichern();
  const abgleich = abgleichJetzt();
  teilenZeigen();
  await abgleich;
  teilenZeigen();
}

/** Nur eines der Felder unter „Wir“ bzw. in den Einstellungen ist offen. */
function wirFeld(name) {
  const offen = ui[name];
  Object.assign(ui, {
    einladen: false, umbenennen: false, verlassen: false, geraet: false, hilfe: false,
  });
  ui[name] = !offen;
  zeichnen({ behalteScroll: true });
}

// --- Filter: das Blatt von unten, die Chips, Zurücksetzen

/** Was im Blatt steht – Termine (Programm, Karte), mit der Zahl der Treffer für den Knopf unten. */
function blattBauen() {
  const st = aktuell();
  const h = heute();
  if (reiter === 'karte') {
    return programmBlatt(daten.programm, st, { karte: true, zahlText: anzahl(kartenZahl(daten.programm, st, h, raum, ideenListe), 'Eintrag', 'Einträge') });
  }
  return programmBlatt(daten.programm, st, { zahlText: programmZahlText(daten.programm, st, h, { ...prog, ideen: ideenListe, ideenUi: uiIdeen }) });
}

/** Das Blatt für „Was immer geht“. */
function ideenBlattBauen() {
  const st = aktuell();
  return ideenBlatt(st.ideenFilter, uiIdeen.saisonAlle, anzahl(ideenZahl(ideenListe, st, heute(), uiIdeen), 'Idee', 'Ideen'));
}

/** Nach einer Wahl: speichern, die Seite dahinter neu, das Blatt mit. Die Karte bleibt stehen, nur Kopf und Marker kommen neu. */
function filterGeaendert() {
  speichern();
  uiIdeen.vorher = null;
  if (reiter === 'karte') {
    const kopf = $('#karte-kopf');
    if (kopf) kopf.innerHTML = karteKopf(aktuell(), raum);
    karteZeichnen();
    blattAuffrischen();
  } else {
    zeichnen({ behalteScroll: true });
  }
}

/**
 * Alle Filter zurück – der Termine oder („ideen“) von „Was immer geht“. Die
 * Reihenfolge am Tag bleibt, sie ist kein Filter. „Alle zeigen“ (spaetBehalten)
 * lässt auch eine abgestellte 21:30-Regel abgestellt – zeigen heißt nicht
 * wieder ausblenden; „Zurücksetzen“ im Blatt stellt sie wieder an.
 */
function filterZuruecksetzen(art = '', { spaetBehalten = false } = {}) {
  const st = aktuell();
  if (art === 'ideen') {
    st.ideenFilter = LEERER_IDEENFILTER();
    uiIdeen.saisonAlle = false;
  } else {
    st.filter = { ...LEERER_FILTER(), nachZeit: st.filter.nachZeit, nachEntfernung: st.filter.nachEntfernung, auchSpaet: spaetBehalten && st.filter.auchSpaet };
    if (reiter === 'karte') Object.assign(st, { karteBock: false, karteIdeen: false });
  }
  filterGeaendert();
}

/** Einen Chip wegnehmen: sein Filter geht zurück. `ideen`: ein Chip von „Was immer geht“. */
function chipWeg(k, ideen = false) {
  const st = aktuell();
  const f = st.filter;
  const fi = st.ideenFilter;
  const [art, rest] = k.includes(':') ? k.split(':') : ['', k];
  if (ideen) {
    if (art === 'w') fi.wirkung = fi.wirkung.filter((w) => w !== rest);
    else if (art === 'wo') fi.wo = '';
    else if (art === 'x' && Object.hasOwn(fi, rest)) fi[rest] = false;
    else if (k === 'saison') uiIdeen.saisonAlle = false;
  } else if (art === 'r') f.regionen = f.regionen.filter((r) => r !== rest);
  else if (k === 'art' || k === 'kategorie') f[k] = '';
  else if (k === 'umkreis') f.umkreis = 0;
  else if (k === 'karte-bock') st.karteBock = false;
  else if (k === 'karte-ideen') st.karteIdeen = false;
  else if (k === 'auchSpaet') f.auchSpaet = false;
  else if (SCHALTER.some(([s]) => s === k)) f[k] = false;
  filterGeaendert();
  // Der Chip ist weg – der Fokus geht auf den Filter-Knopf.
  const knopf = $(`#ansicht [data-aktion="${ideen ? 'ideen-filter-auf' : 'filter-auf'}"]`);
  if (knopf) knopf.focus({ preventScroll: true });
}

function aktion(name, z) {
  const st = aktuell();
  const h = heute();
  switch (name) {
    case 'reiter-an': {
      // Einstellungen → Reiter unten: einen der drei ein- oder ausblenden. Der letzte bleibt.
      const r = z.dataset.wert;
      if (!INHALTS_REITER.includes(r) || z.getAttribute('aria-disabled') === 'true') break;
      const aus = st.reiterAus.includes(r) ? st.reiterAus.filter((x) => x !== r) : [...st.reiterAus, r];
      if (aus.length >= INHALTS_REITER.length) break;
      st.reiterAus = INHALTS_REITER.filter((x) => aus.includes(x));
      speichern();
      zeichnen({ behalteScroll: true });
      break;
    }
    case 'filter-auf':
      blattOeffnen(reiter === 'karte' ? 'karte' : 'programm', blattBauen, '#ansicht [data-aktion="filter-auf"]');
      break;
    case 'ideen-filter-auf':
      blattOeffnen('ideen', ideenBlattBauen, '#ansicht [data-aktion="ideen-filter-auf"]');
      break;
    case 'blatt-zu':
      blattSchliessen();
      break;
    case 'blatt-zuruecksetzen':
      filterZuruecksetzen(blattArt());
      break;
    case 'filter-weg':
      filterZuruecksetzen('', { spaetBehalten: true });
      break;
    case 'ideen-filter-weg':
      filterZuruecksetzen('ideen');
      break;
    case 'chip-weg':
      chipWeg(z.dataset.chip || '');
      break;
    case 'ichip-weg':
      chipWeg(z.dataset.chip || '', true);
      break;
    case 'art':
      if (ARTEN.includes(z.dataset.wert)) st.filter.art = z.dataset.wert;
      filterGeaendert();
      break;
    case 'region': {
      // „Alle“ nimmt jede Wahl zurück; sonst schaltet ein Tipp die eine Region an oder aus.
      const r = z.dataset.wert || '';
      const f = st.filter;
      f.regionen = !r ? [] : regionenPruefen(f.regionen.includes(r) ? f.regionen.filter((x) => x !== r) : [...f.regionen, r]);
      filterGeaendert();
      break;
    }
    case 'umkreis': {
      const km = Number(z.dataset.km);
      st.filter.umkreis = UMKREISE.includes(km) ? km : 0;
      filterGeaendert();
      break;
    }
    case 'reihenfolge':
      st.filter.nachEntfernung = z.dataset.wert === 'entfernung';
      st.filter.nachZeit = z.dataset.wert === 'zeit';
      filterGeaendert();
      break;
    case 'karte-bock':
      st.karteBock = !st.karteBock;
      filterGeaendert();
      break;
    case 'karte-ideen':
      st.karteIdeen = !st.karteIdeen;
      filterGeaendert();
      break;
    case 'karte-natur':
      // Kein Filter: Die Marker bleiben, wie sie sind – nur die Naturziele gehen an oder aus.
      st.karteNatur = !st.karteNatur;
      speichern();
      z.setAttribute('aria-pressed', String(st.karteNatur));
      landkarteAuffrischen(st);
      break;
    case 'saison-alle':
      uiIdeen.saisonAlle = !uiIdeen.saisonAlle;
      filterGeaendert();
      break;
    case 'standort-festlegen':
      // Aus dem Filter-Blatt: in die Einstellungen, gleich zu „Mein Standort“ (steht unter „Reiter unten“).
      wechseln('einstellungen');
      $('#e-standort')?.scrollIntoView({ block: 'start' });
      break;
    case 'teilen-oeffnen':
      // Aus „Wir“: zum Schalter – dort steht auch, wer den Standort sieht.
      wechseln('einstellungen');
      $('#e-teilen')?.scrollIntoView({ block: 'start' });
      break;
    case 'kalender-oeffnen':
      wechseln('einstellungen');
      $('#e-kalender')?.scrollIntoView({ block: 'start' });
      break;
    case 'kalender-schalter':
      if (kalenderStand(st.gemeinsam).an) kalenderBeenden();
      else kalenderVerbinden();
      break;
    case 'kalender-verbinden':
      kalenderVerbinden();
      break;
    case 'kalender-beenden':
      kalenderBeenden();
      break;
    case 'teilen-schalter':
      teilen(teilenStand(st.gemeinsam).an ? 'aus' : 'an');
      break;
    case 'teilen-hier':
      teilen('an');
      break;
    case 'teilen-auffrischen':
      teilen('auffrischen');
      break;
    case 'teilen-beenden':
      teilen('aus');
      break;
    case 'zum-standort':
      personAufKarte(z.dataset.person);
      wechseln('karte');
      break;
    case 'kal-zurueck':
    case 'kal-vor':
      if (z.dataset.datum) {
        blaetternMit(name === 'kal-vor' ? 'vor' : 'zurueck', () => { prog.datum = z.dataset.datum; zeichnen({ nachOben: true }); });
      }
      break;
    case 'kal-heute':
      blaetternMit((prog.datum || h) > h ? 'zurueck' : 'vor', () => { prog.datum = h; zeichnen({ nachOben: true }); });
      break;
    case 'darstellung':
      darstellungSetzen(z.dataset.wert);
      zeichnen({ behalteScroll: true });
      break;
    case 'spaet-zeigen': {
      // Beim Tag, im Hinweis zu einem Link: auch zeigen, was erst nach 21:30 endet – gilt wie der Filter „Bis 21:30“ aus.
      const ziel = uiIdeen.meldung && uiIdeen.meldung.knopf && uiIdeen.meldung.knopf.aktion === 'spaet-zeigen' ? uiIdeen.meldung.eintrag : null;
      aktuell().filter.auchSpaet = true;
      if (ziel) {
        uiIdeen.meldung = null;
        speichern();
        zuEintrag(ziel);
      } else filterGeaendert();
      break;
    }
    case 'spaet-ausblenden':
      aktuell().filter.auchSpaet = false;
      filterGeaendert();
      break;
    case 'zu-laufend':
      // „12 laufend“ oben: den Kasten aufklappen und hinscrollen.
      abschnittUmschalten('laufend', true);
      zeichnen({ behalteScroll: true });
      $('#abschnitt-laufend')?.scrollIntoView({ block: 'start' });
      break;
    case 'filme-auf':
      uiFilme.offen = true;
      history.pushState({ filme: true }, '', '#filme');
      zeichnen({ nachOben: true });
      break;
    case 'filme-zu':
      // Zurück dorthin, wo die Tür steht. War die Seite mit „Zurück“ erreichbar, dann so (Wischgeste, Zurück-Taste).
      springeZu = 'was-immer-geht';
      if (history.state && history.state.filme) history.back();
      else {
        uiFilme.offen = false;
        adresseSetzen('programm');
        zeichnen();
      }
      break;
    case 'filme-nur':
      uiFilme.nur = z.dataset.wert || 'alle';
      zeichnen({ behalteScroll: true });
      break;
    case 'filme-alle':
      Object.assign(uiFilme, { suche: '', genre: '', nur: 'alle' });
      zeichnen({ behalteScroll: true });
      break;
    case 'zu-filme':
      // Aus „Wir“: die Filme mit Bock.
      Object.assign(uiFilme, {
        offen: true, nur: 'bock', suche: '', genre: '',
      });
      if (reiter === 'programm') {
        adresseSetzen('programm');
        zeichnen({ nachOben: true });
      } else wechseln('programm');
      break;
    case 'zum-eintrag':
      zuEintrag(z.dataset);
      break;
    case 'idee-karte':
      zurFlaeche(z.dataset.idee);
      break;
    case 'zu-ideen':
      // Aus „Wir“: ins Programm, nach unten zu „Was immer geht“.
      springeZu = 'abschnitt-wollen';
      if (reiter === 'programm') zeichnen({ behalteScroll: true });
      else wechseln('programm');
      break;
    case 'standort-geraet':
      standortHolen(() => geraetStandort().then((geo) => standortSetzen({ art: 'geraet', name: 'Dein Standort', geo })), 'geraet');
      break;
    case 'standort-suchen': {
      const text = wert('#standort-adresse');
      standortUi.eingabe = text;
      if (!text) {
        standortUi.fehler = 'Tipp eine Adresse oder einen Ort ein, etwa „Wandsbeker Marktstraße 1“ oder „Rahlstedt“.';
        standortUi.treffer = [];
        zeichnen({ behalteScroll: true });
        break;
      }
      standortHolen(() => adresseSuchen(text).then((treffer) => {
        if (!treffer.length) throw new Error(`Nichts gefunden für „${text}“. Mit Stadt probieren, etwa „${text}, Hamburg“.`);
        if (treffer.length === 1) standortSetzen({ art: 'adresse', ...treffer[0] });
        else standortUi.treffer = treffer;
      }), 'suche');
      break;
    }
    case 'standort-waehlen': {
      const t = standortUi.treffer[Number(z.dataset.nr)];
      if (t) standortSetzen({ art: 'adresse', ...t });
      zeichnen({ behalteScroll: true });
      break;
    }
    case 'bildschirmzeit-trennen':
      // Einstellungen → Bildschirmzeit: nichts mehr messen, nichts mehr schicken (das Ereignis nimmt den Abschnitt weg).
      bzHinweis = '';
      bildschirmzeitTrennen();
      zeichnen({ behalteScroll: true });
      break;
    case 'meldung-weg':
      // ✕ am Hinweis der Bildschirmzeit nimmt nur ihn weg, ohne Neuzeichnen (die Karte bliebe sonst nicht stehen).
      if (z.closest('#bz-hinweis')) bildschirmzeitHinweis('');
      else ideenAktion(name, z);
      break;
    case 'standort-weg':
      st.standort = null;
      st.filter.umkreis = 0;
      st.filter.nachEntfernung = false;
      Object.assign(standortUi, { fehler: '', treffer: [], eingabe: '' });
      speichern();
      zeichnen({ behalteScroll: true });
      break;
    case 'vorbei-weg':
      for (const [k, v] of Object.entries(st.bock)) if (vorbei(v, h)) bockWeg(k);
      zeichnen({ behalteScroll: true });
      if (st.gemeinsam) abgleichSpaeter(100);
      break;
    case 'starten': {
      const name2 = wert('#wir-name');
      if (!name2) { ui.fehler = 'Bitte deinen Namen eintragen.'; zeichnen(); break; }
      mitWarten(async () => { await planStarten(name2); ui.einladen = true; });
      break;
    }
    case 'beitreten': {
      const name2 = wert('#wir-name');
      if (!name2) { ui.fehler = 'Bitte deinen Namen eintragen.'; zeichnen(); break; }
      mitWarten(() => beitreten(st.einladung, name2));
      break;
    }
    case 'beitreten-code': {
      const text = wert('#wir-code');
      const zugang = zugangLesen(text);
      const name2 = wert('#wir-name-code');
      if (zugang) { mitWarten(() => zugangUebernehmen(zugang)); break; }
      const m = text.match(/einladung=([a-z0-9-]+)/i);
      const code = codeLesen(m ? m[1] : text);
      if (!code) { ui.fehler = 'Der Code hat 12 Zeichen, etwa abcd-efgh-jkmn.'; zeichnen(); break; }
      if (!name2) { ui.fehler = 'Bitte deinen Namen eintragen.'; zeichnen(); break; }
      mitWarten(() => beitreten(code, name2));
      break;
    }
    case 'einfuegen':
      navigator.clipboard.readText().then((text) => {
        const feld = $('#wir-code');
        const m = String(text).match(/einladung=([a-z0-9-]+)/i);
        if (feld) feld.value = zugangLesen(text) ? String(text).trim() : (codeLesen(m ? m[1] : text) || String(text).trim());
      }).catch(() => { /* abgelehnt – dann von Hand */ });
      break;
    case 'code-kopieren':
      kopieren(z.dataset.code, z);
      break;
    case 'einladen':
    case 'umbenennen':
    case 'verlassen':
    case 'geraet':
    case 'hilfe':
      ui.fehler = '';
      wirFeld(name);
      break;
    case 'zeiten-zurueck':
    case 'zeiten-vor':
      ui.zeitenWoche = z.dataset.woche || '';
      zeichnen({ behalteScroll: true });
      break;
    case 'hilfe-weg':
      st.hilfeWeg = true;
      ui.hilfe = false;
      speichern();
      zeichnen({ behalteScroll: true });
      break;
    case 'abgleichen':
      abgleichJetzt({ manuell: true });
      break;
    case 'push-an':
      mitWarten(() => pushEinschalten(), { ort: 'push' });
      break;
    case 'push-aus':
      mitWarten(() => pushAusschalten(), { ort: 'push' });
      break;
    case 'name-speichern': {
      const name2 = wert('#wir-neuname');
      if (!name2) break;
      mitWarten(async () => { await umbenennen(name2); ui.umbenennen = false; }, { ort: 'plan' });
      break;
    }
    case 'verlassen-ja':
      // Danach geht es nach „Wir“: Dort steht jetzt, wie man einen neuen Plan startet. Ist
      // „Wir“ ausgeblendet, bleibt man hier – der Abschnitt zeigt dann den Weg dorthin.
      mitWarten(async () => { await verlassen(); ui.verlassen = false; }, {
        ort: 'plan', danach: () => (sichtbareReiter().includes('wir') ? wechseln('wir') : zeichnen({ behalteScroll: true })),
      });
      break;
    case 'zugang-uebernehmen':
      mitWarten(async () => {
        await zugangUebernehmen(st.zugang);
        Object.assign(ui, {
          einladen: false, umbenennen: false, verlassen: false, geraet: false,
        });
      });
      break;
    case 'zugang-weg':
      st.zugang = '';
      speichern();
      ui.fehler = '';
      zeichnen({ behalteScroll: true });
      break;
    case 'wieder-beitreten':
      mitWarten(() => wiederBeitreten());
      break;
    case 'vergessen':
      planVergessen();
      ui.fehler = '';
      zeichnen({ nachOben: true });
      break;
    case 'entfernen':
      ui.entfernen = ui.entfernen === z.dataset.person ? '' : z.dataset.person;
      zeichnen({ behalteScroll: true });
      break;
    case 'entfernen-ja':
      mitWarten(async () => { await entfernen(z.dataset.person); ui.entfernen = ''; });
      break;
    case 'installieren':
      if (installEreignis) {
        const e = installEreignis;
        installEreignis = null;
        e.prompt();
        zeichnen({ behalteScroll: true });
      }
      break;
    default:
      ideenAktion(name, z);
  }
}

/** Ein Feld im selben Formular wie der Knopf. */
const imFormular = (z, sel) => {
  const f = z.closest('.formular');
  return f ? f.querySelector(sel) : null;
};

/** Wer eingeladen ist, wählt im Formular, mit wem – sonst bleibt es leer. */
function mitWemIm(z, klasse) {
  if (rolle() !== 'mitglied') return '';
  const f = z.closest('.formular');
  const gewaehlt = f && f.querySelector(`${klasse}:checked`);
  return gewaehlt && gewaehlt.value === 'andere' ? 'andere' : 'gastgeber';
}

/** Eine Meldung mit „Rückgängig“; `wo` { ort: 'programm', tag } zeigt sie am Tag im Programm statt bei „Was immer geht“. */
function melden(text, rueckgaengig = null, wo = {}) {
  uiIdeen.meldung = { text, rueckgaengig, ...wo };
}

function ideenAktion(name, z) {
  const st = aktuell();
  const h = heute();
  const neuZeichnen = () => zeichnen({ behalteScroll: true });
  switch (name) {
    case 'idee-neu':
      uiIdeen.neu = !uiIdeen.neu;
      uiIdeen.fehler = '';
      neuZeichnen();
      break;
    case 'idee-speichern': {
      const titel = (imFormular(z, '.idee-titel')?.value || '').trim();
      if (!titel) { uiIdeen.fehler = 'Was ist die Idee? Ein paar Worte reichen.'; neuZeichnen(); break; }
      const x = neueIdee({
        titel: titel.slice(0, 80),
        text: (imFormular(z, '.idee-text')?.value || '').trim().slice(0, 300),
        wo: imFormular(z, '.idee-wo')?.value || 'hamburg',
        wirkung: [...(z.closest('.formular')?.querySelectorAll('.idee-wirkung:checked') || [])].map((c) => c.value),
        urheber: st.gemeinsam ? st.gemeinsam.ich.name : '',
      });
      bockUmschalten(x, mitWemIm(z, '.idee-mitwem'));
      uiIdeen.neu = false;
      uiIdeen.fehler = '';
      melden(`Gespeichert: ${x.titel}`, { bock: x.schluessel });
      neuZeichnen();
      if (st.gemeinsam) abgleichSpaeter();
      break;
    }
    case 'planen': {
      // Eine Idee – oder Laufendes aus dem Programm (data-idee ist dann sein Schlüssel l:…).
      const hier = `${z.dataset.bereich}|${z.dataset.idee}`;
      uiIdeen.planen = uiIdeen.planen === hier ? '' : hier;
      uiIdeen.planFehler = '';
      uiIdeen.bewerten = '';
      neuZeichnen();
      break;
    }
    case 'plan-speichern': {
      const x = eintragZu(z.dataset.idee);
      const datum = imFormular(z, '.plan-datum')?.value || '';
      if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) break;
      const laufend = x.quelle === 'laufend';
      const { ab, bis } = planSpanne(x, h);
      if (datum < ab || datum > bis) {
        // Laufendes geht nur, solange es läuft – das sagt das Formular. Bei Ideen hält der Kalender selbst Vergangenes fern.
        if (laufend) {
          uiIdeen.planFehler = `Geht nur zwischen ${wochentagKurz(ab)} ${tagMonat(ab)} und ${wochentagKurz(bis)} ${tagMonat(bis)} – so lange läuft es.`;
          neuZeichnen();
        }
        break;
      }
      const ort = imFormular(z, '.plan-ort')?.value;
      const plan = planEintrag(x, datum, imFormular(z, '.plan-zeit')?.value || '', ort ? Number(ort) : null);
      if (!meinBock(plan.schluessel)) bockUmschalten(plan, mitWemIm(z, '.plan-mitwem'));
      uiIdeen.planen = '';
      uiIdeen.planFehler = '';
      if (laufend || z.dataset.bereich === 'prog') {
        // Gleich zum Tag: Dort steht es jetzt oben unter „Eingeplant“, darüber die Meldung.
        melden(`Eingeplant: ${x.titel}, ${wochentagKurz(datum)} ${tagMonat(datum)}`, { bock: plan.schluessel }, { ort: 'programm', tag: datum });
        zuTag(datum);
      } else {
        melden(`Eingeplant: ${x.titel}, ${wochentagKurz(datum)} ${tagMonat(datum)} – steht im Programm.`, { bock: plan.schluessel });
        neuZeichnen();
      }
      if (st.gemeinsam) abgleichSpaeter();
      break;
    }
    case 'plan-weg':
      bockWeg(z.dataset.plan);
      neuZeichnen();
      if (st.gemeinsam) abgleichSpaeter();
      break;
    case 'abhaken': {
      // „Gemacht“ an einer Idee: ein Tipp hakt ab, ein zweiter nimmt den Haken wieder weg.
      const an = !istAbgehakt(z.dataset.idee);
      abhaken(z.dataset.idee, an, h);
      if (an && typeof navigator.vibrate === 'function') navigator.vibrate(12);
      if (!an) uiIdeen.bewerten = '';
      if (reiter === 'karte') {
        // Am Schild eines Naturziels: nur der Knopf und die Fläche – das Schild bleibt offen.
        z.setAttribute('aria-pressed', String(an));
        landkarteAuffrischen(st);
      } else zeichnenBei(stelleVon(z));
      break;
    }
    case 'gemacht': {
      // „Wie war's?“ – an einer abgehakten Idee und nach einem eingeplanten Tag.
      const hier = `${z.dataset.bereich}|${z.dataset.plan || z.dataset.idee}`;
      uiIdeen.bewerten = uiIdeen.bewerten === hier ? '' : hier;
      uiIdeen.planen = '';
      neuZeichnen();
      break;
    }
    case 'gemacht-abbrechen':
      uiIdeen.bewerten = '';
      neuZeichnen();
      break;
    case 'gemacht-speichern': {
      const plan = z.dataset.plan || '';
      const gewaehlt = z.closest('.formular')?.querySelector('input[type="radio"]:checked');
      const bewertung = gewaehlt ? Number(gewaehlt.value) : 0;
      const flow = Boolean(imFormular(z, '.gemacht-flow')?.checked);
      const datum = plan ? plan.slice(2, 12) : (imFormular(z, '.gemacht-datum')?.value || h);
      const titel = (eintragZu(plan) || eintragZu(z.dataset.idee) || {}).titel || '';
      const abgehakt = istAbgehakt(z.dataset.idee);
      const stelle = gemachtSpeichern({
        schluessel: z.dataset.idee, titel, datum: datum > h ? h : datum, bewertung, flow, plan,
      });
      uiIdeen.bewerten = '';
      melden(`Gemacht: ${titel}${bewertung ? ` ${BEWERTUNG[bewertung][0]}` : ''}${flow ? ' ⚡' : ''}`, { verlauf: stelle, haken: abgehakt ? '' : z.dataset.idee }, z.closest('#natur-ziele') ? { ort: 'programm', tag: prog.datum || h } : {});
      neuZeichnen();
      break;
    }
    case 'rueckgaengig': {
      const r = uiIdeen.meldung && uiIdeen.meldung.rueckgaengig;
      if (r && r.verlauf !== undefined) gemachtWeg(r.verlauf);
      if (r && r.haken) abhaken(r.haken, false);
      if (r && r.bock) {
        bockWeg(r.bock);
        if (st.gemeinsam) abgleichSpaeter();
      }
      uiIdeen.meldung = null;
      neuZeichnen();
      break;
    }
    case 'meldung-weg':
      uiIdeen.meldung = null;
      neuZeichnen();
      break;
    default:
  }
}

/** Filter von „Was immer geht“: „w:flow“ (Wirkung), „wo:hamburg“, „x:kostenlos“. */
function ideenFilterUmschalten(wahl) {
  const f = aktuell().ideenFilter;
  const [art, k] = wahl.split(':');
  if (art === 'w') f.wirkung = f.wirkung.includes(k) ? f.wirkung.filter((w) => w !== k) : [...f.wirkung, k];
  else if (art === 'wo') f.wo = f.wo === k ? '' : k;
  else if (art === 'x' && Object.hasOwn(f, k)) f[k] = !f[k];
  filterGeaendert();
}

/** Zur Fläche eines Naturziels auf der Karte („Auf der Karte“ an seiner Idee). Was sie verdeckte, geht dafür an oder aus. */
function zurFlaeche(schluessel) {
  Object.assign(aktuell(), { karteNatur: true, karteBock: false });
  speichern();
  naturAufKarte(schluessel);
  wechseln('karte');
}

/** Zu einer Idee (aus der Karte, aus „Wir“, aus einem Link): ins Programm, „Was immer geht“, Kategorie auf, hinscrollen. */
function zuIdee(schluessel) {
  const x = ideenListe.find((i) => i.schluessel === schluessel);
  if (x) uiIdeen.offen.add(x.kat);
  // Eigene Ideen (e:…) stehen unter „Eigene Ideen“ – fehlt der Anker (Filter), dann „Was immer geht“.
  springeZu = x || schluessel.startsWith('e:') ? ideeAnker(schluessel) : 'was-immer-geht';
  wechseln('programm');
}

/**
 * Aus „Wir“ (Pro Person) zu einem Eintrag: Termine und Eingeplantes an ihren Tag, Laufendes an den
 * ersten Tag ab heute in seinen Kasten – die Karte jeweils aufgeklappt und im Blick –, Ideen nach
 * „Was immer geht“, Filme in die Top 250.
 */
function zuEintrag({
  schluessel, quelle, datum, von, titel,
}) {
  if (!schluessel) return;
  if (!istAuf(schluessel)) aufklappen(schluessel);
  if (quelle === 'idee') {
    zuIdee(schluessel);
    return;
  }
  if (quelle === 'film') {
    Object.assign(uiFilme, {
      offen: true, nur: 'alle', suche: '', genre: '',
    });
    springeZu = filmAnker(schluessel);
    if (reiter === 'programm') {
      adresseSetzen('programm');
      zeichnen({ nachOben: true });
    } else wechseln('programm');
    return;
  }
  const h = heute();
  const tag = datum && datum >= h ? datum : (von && von > h ? von : h);
  const ziel = `k-${schluessel.replace(/[^a-z0-9-]/gi, '-')}`;
  if (quelle === 'laufend') abschnittUmschalten('laufend', true);
  springeZu = ziel;
  zuTag(tag);
  // Steht die Karte dort nicht, sagt oben am Tag ein Hinweis, warum – statt still nichts zu zeigen.
  if (geladen && !document.getElementById(ziel)) {
    const grund = quelle !== 'laufend' && datum && datum < h ? `war am ${datumMitTag(datum)} – das ist vorbei.` : warumNichtDa(schluessel, quelle, tag);
    // Nur die 21:30-Regel steht im Weg: ein Knopf stellt sie ab und springt hin.
    const spaet = /nach 21:30\.$/.test(grund);
    melden(`${titel ? `„${titel}“` : 'Der Eintrag aus dem Link'} ${grund}`, null, {
      ort: 'programm',
      tag,
      ...(spaet ? {
        knopf: { aktion: 'spaet-zeigen', text: 'Zeigen' },
        eintrag: {
          schluessel, quelle, datum, von, titel,
        },
      } : {}),
    });
    zeichnen({ nachOben: true });
  }
}

const ISO_TAG = /^\d{4}-\d{2}-\d{2}$/;
/** Einem geteilten Link folgen (#eintrag=…): wie ein Tipp in „Wir“, Titel und Laufzeit aus den Daten. */
function linkFolgen() {
  const { schluessel, tag } = linkZiel;
  linkZiel = null;
  const p = daten.programm;
  if (schluessel.startsWith('t:')) {
    const datum = schluessel.slice(-10);
    const e = p && p.termine.find((x) => `t:${kennung(x)}:${datum}` === schluessel);
    zuEintrag({
      schluessel, quelle: 'termin', datum: ISO_TAG.test(datum) ? datum : '', titel: e ? e.titel : '',
    });
  } else if (schluessel.startsWith('l:')) {
    const e = p && p.laufend.find((x) => `l:${kennung(x)}` === schluessel);
    zuEintrag({
      schluessel, quelle: 'laufend', datum: ISO_TAG.test(tag) ? tag : '', von: e ? e.von : '', titel: e ? e.titel : '',
    });
  } else if (/^[ie]:/.test(schluessel)) zuEintrag({ schluessel, quelle: 'idee' });
  else if (schluessel.startsWith('f:')) zuEintrag({ schluessel, quelle: 'film' });
  else zeichnen();
}

/** Warum eine Karte nach dem Sprung nicht an ihrem Tag steht: nicht mehr im Programm, vorbei, Filter oder 21:30. */
function warumNichtDa(schluessel, quelle, tag) {
  const p = daten.programm;
  const f = filterFuer(aktuell());
  const nichtMehr = 'steht nicht mehr im Programm – vielleicht verschoben oder abgesagt.';
  const filter = 'ist gerade ausgeblendet – durch deine Filter oben.';
  if (quelle === 'laufend') {
    const e = p.laufend.find((x) => `l:${kennung(x)}` === schluessel);
    if (!e || e.bis < tag) return nichtMehr;
    return passt(e, f) ? 'ist hier gerade nicht zu sehen.' : filter;
  }
  if (quelle !== 'termin') return 'ist hier gerade nicht zu sehen.';
  const e = p.termine.find((x) => x.daten.includes(tag) && `t:${kennung(x)}:${tag}` === schluessel);
  if (!e) return nichtMehr;
  if (schonVorbei(e, tag)) return 'ist schon vorbei.';
  if (termineAm(p, tag, { ...LEERER_FILTER(), bezug: f.bezug }).liste.includes(e)) return filter;
  return `ist ausgeblendet – es ${istOnline(e) ? 'beginnt' : 'endet'} erst nach 21:30.`;
}

/** Im Programm die Ansicht wechseln – und merken. */
function ansichtWechseln(ansicht) {
  prog.ansicht = ansicht;
  aktuell().programmAnsicht = ansicht;
  speichern();
}

/** Einen Tag in der Ansicht Tag öffnen – auch aus einem anderen Reiter (Karte, Wir). */
function zuTag(tag) {
  prog.datum = tag;
  ansichtWechseln('tag');
  if (reiter !== 'programm') {
    blattSchliessen();
    reiter = 'programm';
    adresseSetzen('programm');
  }
  zeichnen({ nachOben: true });
}

/** Eine Woche in der Ansicht Woche öffnen. */
function zuWoche(datum) {
  prog.datum = datum;
  ansichtWechseln('woche');
  if (reiter !== 'programm') {
    reiter = 'programm';
    adresseSetzen('programm');
  }
  zeichnen({ nachOben: true });
}

document.addEventListener('click', (ev) => {
  const z = ev.target.closest('[data-reiter], [data-bock], [data-auf], [data-filter], [data-ifilter], [data-aktion], [data-kal-ansicht], [data-waehle], [data-tag], [data-zu-woche], [data-zu-tag], [data-zu-idee]');
  if (!z || z.disabled) return;
  const st = aktuell();
  if (z.dataset.auf !== undefined) {
    // Eine Karte auf- oder zuklappen – ohne Neuzeichnen, der Rest steht schon da.
    const auf = aufklappen(z.dataset.auf);
    const karte = z.closest('.karte');
    if (karte) karte.classList.toggle('auf', auf);
    z.setAttribute('aria-expanded', String(auf));
    return;
  }
  if (z.dataset.reiter) {
    // Ein Reiter (auch „Programm“ selbst) schließt die Filmliste.
    uiFilme.offen = false;
    if (z.dataset.kalWechsel) ansichtWechseln(z.dataset.kalWechsel);
    wechseln(z.dataset.reiter);
  } else if (z.dataset.bock) {
    const eintrag = eintragZu(z.dataset.bock);
    if (!eintrag) return;
    const stelle = reiter === 'programm' ? stelleVon(z) : null;
    bockUmschalten(eintrag, z.dataset.mitwem || '');
    // Ein kurzes Antippen in der Hand (wo das Gerät es kann), und das Herz schlägt einmal.
    if (meinBock(eintrag.schluessel) && typeof navigator.vibrate === 'function') navigator.vibrate(12);
    bockFrisch(eintrag.schluessel);
    // Alle Knöpfe desselben Eintrags neu – auch in der offenen Liste der Karte.
    document.querySelectorAll('[data-bock-feld]').forEach((feld) => {
      if (feld.dataset.bockFeld === z.dataset.bock) feld.outerHTML = bockKnopf(eintrag);
    });
    // Die Karte frischt ihre Marker auf; sonst alles neu – Punkte, Zeitstreifen und „Wollen wir mal“ zeigen den Haken.
    if (reiter === 'karte') landkarteAuffrischen(st);
    else if (stelle) zeichnenBei(stelle);
    else if (reiter === 'wir') zeichnen({ behalteScroll: true });
    bockFrisch('');
    leisteAktualisieren();
    if (st.gemeinsam) abgleichSpaeter();
  } else if (z.dataset.ifilter !== undefined) {
    const imKopf = z.closest('#ideen-gemacht');
    ideenFilterUmschalten(z.dataset.ifilter);
    // „Nur Neues zeigen“ steht danach nicht mehr da – der Fokus geht auf seinen Chip.
    if (imKopf) $('#ansicht .filterchip[data-chip="x:neues"]')?.focus({ preventScroll: true });
  } else if (z.dataset.zuIdee) {
    zuIdee(z.dataset.zuIdee);
  } else if (z.dataset.filter) {
    st.filter[z.dataset.filter] = !st.filter[z.dataset.filter];
    filterGeaendert();
  } else if (z.dataset.kalAnsicht) {
    ansichtWechseln(z.dataset.kalAnsicht);
    zeichnen({ nachOben: true });
  } else if (z.dataset.waehle) {
    // Im Monat: ein Tipp wählt den Tag (darunter seine Vorschau), ein zweiter öffnet ihn.
    if (z.dataset.waehle === prog.datum) zuTag(z.dataset.waehle);
    else {
      prog.datum = z.dataset.waehle;
      zeichnen({ behalteScroll: true });
    }
  } else if (z.dataset.tag) {
    // Aus der Tagesleiste: gleitet wie ‹ ›, in die Richtung des Tags.
    const ziel = z.dataset.tag;
    if (reiter === 'programm' && prog.ansicht === 'tag' && prog.datum && ziel !== prog.datum) blaetternMit(ziel > prog.datum ? 'vor' : 'zurueck', () => zuTag(ziel));
    else zuTag(ziel);
  } else if (z.dataset.zuWoche) {
    zuWoche(z.dataset.zuWoche);
  } else if (z.dataset.zuTag) {
    zuTag(z.dataset.zuTag);
  } else if (z.dataset.aktion) {
    aktion(z.dataset.aktion, z);
  }
});

document.addEventListener('change', (ev) => {
  const st = aktuell();
  if (ev.target.id === 'filme-genre') {
    uiFilme.genre = ev.target.value;
    filmListeAktualisieren();
    return;
  }
  if (ev.target.id === 'f-kategorie') st.filter.kategorie = ev.target.value;
  else if (ev.target.id === 'k-raum') {
    if (ZEITRAEUME.some(([k]) => k === ev.target.value)) raum = ev.target.value;
    karteZeichnen();
    return;
  } else return;
  filterGeaendert();
});

// Enter oder Leertaste auf einer Kopfzeile klappt die Karte auf.
document.addEventListener('keydown', (ev) => {
  if ((ev.key !== 'Enter' && ev.key !== ' ') || !ev.target.matches || !ev.target.matches('[data-auf]')) return;
  ev.preventDefault();
  ev.target.click();
});

// Enter im Adressfeld des Standorts sucht.
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || !ev.target.matches || !ev.target.matches('#standort-adresse')) return;
  ev.preventDefault();
  const knopf = document.querySelector('[data-aktion="standort-suchen"]');
  if (knopf && !knopf.disabled) knopf.click();
});

// Enter in einem Eingabefeld drückt den Hauptknopf daneben.
document.addEventListener('keydown', (ev) => {
  const felder = '.einrichten input, .einladung input, .formular input, .einstellung-feld input';
  if (ev.key !== 'Enter' || !ev.target.matches || !ev.target.matches(felder)) return;
  const knopf = ev.target.closest('.einrichten, .einladung, .formular, .einstellung-feld').querySelector('.knopf.haupt');
  if (knopf) {
    ev.preventDefault();
    knopf.click();
  }
});

// Aufgeklappte Kategorien in „Was immer geht“ und Abschnitte unter „Wir“ merken,
// damit Neuzeichnen sie offen lässt. Nur, was man selbst antippt – nicht, was
// ein Filter aufklappt.
document.addEventListener('click', (ev) => {
  const summary = ev.target.closest && ev.target.closest('details.kategorie > summary, details[data-offen] > summary');
  if (!summary) return;
  const d = summary.parentElement;
  if (d.classList.contains('aufklappbar')) { abschnittUmschalten(d.dataset.offen, !d.open); return; }
  const [menge, k] = d.dataset.kat ? [uiIdeen.offen, d.dataset.kat] : [ui.offen, d.dataset.offen];
  if (d.open) menge.delete(k); // klappt gleich zu
  else menge.add(k);
}, true);

// Lädt ein Ortsfoto nicht, steht das Motiv da (klein) bzw. fällt das große Foto samt Nachweis weg.
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (!img || img.tagName !== 'IMG') return;
  if (img.matches('img.bildchen')) img.outerHTML = motivHtml(img.dataset.motiv || 'sonst');
  else if (img.closest('.ortsfoto')) {
    img.closest('.karte')?.classList.remove('mit-foto');
    img.closest('.ortsfoto').remove();
  }
}, true);

// #programm, #karte, #wir und #einstellungen öffnen die Seite direkt; #ideen führt zu „Was immer geht“.
window.addEventListener('hashchange', (ev) => {
  // Ein Link aus der Widget-App in der offenen App: bildschirmzeit.js hat ihn
  // schon herausgenommen (sie hört zuerst). Man bleibt, wo man war – auch in
  // der Adresse (#karte, #einstellungen, #filme); adresseLesen schlösse sonst
  // die IMDb-Seite, und nach dem Neuladen stünde der Start-Reiter da.
  if (/#bildschirmzeit=/.test(ev.newURL || '')) {
    adresseSetzen(reiter);
    return;
  }
  const filmeVorher = uiFilme.offen;
  const r = adresseLesen();
  if (linkZiel) {
    if (geladen) linkFolgen();
  } else if (r && r !== reiter) wechseln(r);
  else if (r === 'wir' || springeZu || uiFilme.offen !== filmeVorher) zeichnen({ nachOben: uiFilme.offen });
  einladungPruefen();
});

/** Suche und Genre der Filme: nur die Liste neu, damit das Suchfeld den Fokus behält. */
function filmListeAktualisieren() {
  const { html, zahl } = filmListeNeu(filmListe, uiFilme);
  const liste = $('#filmliste');
  const zaehler = $('#filme-zahl');
  if (liste) liste.innerHTML = html;
  if (zaehler) zaehler.textContent = zahl;
}
document.addEventListener('input', (ev) => {
  if (ev.target.id !== 'filme-suche') return;
  uiFilme.suche = ev.target.value;
  filmListeAktualisieren();
});

// Wischen im Programm blättert – Tag, Woche oder Monat, wie ‹ und ›. Nur bei
// einer klar waagrechten, zügigen Geste; nicht in „Was immer geht“ und nicht
// in Eingabefeldern.
// Während des Wischens folgt das Blatt dem Finger ein Stück – so sieht man, dass es geht.
let wisch = null;
const wischBlatt = () => $('#ansicht .tag[id^="tag-"], #ansicht .wochen-liste, #ansicht .kalender');
const ruhig = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function blattLoslassen(el) {
  if (!el || !el.style.transform) return;
  el.style.transition = 'transform .2s ease-out, opacity .2s ease-out';
  el.style.transform = '';
  el.style.opacity = '';
  setTimeout(() => { el.style.transition = ''; }, 220);
}
document.addEventListener('touchstart', (ev) => {
  wisch = null;
  if (reiter !== 'programm' || blattArt() || ev.touches.length !== 1) return;
  if (ev.target.closest && ev.target.closest('#was-immer-geht, input, textarea, select, .leaflet-container')) return;
  const t = ev.touches[0];
  wisch = { x: t.clientX, y: t.clientY, zeit: Date.now(), quer: null };
}, { passive: true });
document.addEventListener('touchmove', (ev) => {
  if (!wisch || ruhig()) return;
  const t = ev.touches[0];
  const dx = t.clientX - wisch.x;
  const dy = t.clientY - wisch.y;
  if (wisch.quer === null && Math.abs(dx) + Math.abs(dy) > 12) wisch.quer = Math.abs(dx) > 2 * Math.abs(dy);
  if (!wisch.quer) return;
  const el = wischBlatt();
  if (!el) return;
  const weg = Math.max(-56, Math.min(56, dx * 0.35));
  el.style.transform = `translateX(${weg}px)`;
  el.style.opacity = String(1 - Math.abs(weg) / 220);
}, { passive: true });
document.addEventListener('touchend', (ev) => {
  if (!wisch) return;
  const t = ev.changedTouches[0];
  const dx = t.clientX - wisch.x;
  const dy = t.clientY - wisch.y;
  const zuegig = Date.now() - wisch.zeit < 700;
  wisch = null;
  const knopf = $(`#ansicht .blaettern [data-aktion="${dx < 0 ? 'kal-vor' : 'kal-zurueck'}"]`);
  if (!zuegig || Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy) || !knopf || knopf.disabled) {
    blattLoslassen(wischBlatt());
    return;
  }
  knopf.click();
}, { passive: true });
document.addEventListener('touchcancel', () => { wisch = null; blattLoslassen(wischBlatt()); }, { passive: true });

// Chrome & Co. bieten „Installieren“ an – der Knopf dafür steht in den Einstellungen.
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  installEreignis = ev;
  if (reiter === 'einstellungen') zeichnen({ behalteScroll: true });
});
window.addEventListener('appinstalled', () => {
  installEreignis = null;
  if (reiter === 'einstellungen') zeichnen({ behalteScroll: true });
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  zeitAuffrischen();
  liveAuffrischen();
  bildschirmzeitAuffrischen();
  // Zurück in der App: Das zählt wie Öffnen (der Gastgeber sieht, wann jemand da war).
  geoeffnet();
  abgleichJetzt();
  standortNachmessen();
});
window.addEventListener('online', () => {
  abgleichJetzt();
  standortNachmessen();
});
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  zeitAuffrischen();
  liveAuffrischen();
  bildschirmzeitAuffrischen();
  abgleichJetzt();
  standortNachmessen();
}, 60000);

// --- Bildschirmzeit (js/bildschirmzeit.js): der Hinweis oben und der Abschnitt in den Einstellungen.
// Nicht verbunden, gibt es beides nicht – für alle ohne das Widget bleibt die App, wie sie war.

/** Der Hinweis als Meldung wie in „Was immer geht“ – leer, wenn keiner da ist. */
function bildschirmzeitHinweisHtml() {
  return bzHinweis ? `<div id="bz-hinweis">${meldungBox({ text: bzHinweis })}</div>` : '';
}

/** Hinweis setzen ('' nimmt ihn weg) – nur oben auf der Seite, ohne Neuzeichnen: Eingaben, Formulare und der Ausschnitt der Karte bleiben. */
function bildschirmzeitHinweis(text) {
  bzHinweis = text;
  const alt = document.getElementById('bz-hinweis');
  const fokus = alt && alt.contains(document.activeElement);
  if (alt) alt.remove();
  if (bzHinweis) $('#ansicht').insertAdjacentHTML('afterbegin', bildschirmzeitHinweisHtml());
  if (fokus) $('#ansicht').focus({ preventScroll: true });
}

/** Den Abschnitt in den Einstellungen nachziehen, wenn sie zu sehen sind. */
function bildschirmzeitAuffrischen() {
  if (reiter === 'einstellungen' && document.visibilityState === 'visible') nachziehen('e-bildschirmzeit', bildschirmzeitTeil(bildschirmzeitStand()));
}

// Verbunden, gemeldet, nicht durchgekommen, getrennt: Die Einstellungen zeigen den neuen Stand.
window.addEventListener(BZ_EREIGNIS, () => bildschirmzeitAuffrischen());

// Bei „Automatisch“ folgt die Farbe der Browserleiste dem Gerät, auch wenn es umschaltet.
window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => darstellungAnwenden());

// Die Fassung dieses Codes – dieselbe wie VERSION in sw.js und oben in
// index.html (tests/test-offline.mjs vergleicht alle drei). Daran erkennt der
// Service Worker, dass Seite und Code zusammengehören.
const FASSUNG = 'v62';

// Offline-Betrieb, nur über http(s). Nach einer neuen Fassung einmal neu
// laden – aber nur, wenn vorher schon der eigene Worker die Seite hatte (beim
// allerersten Besuch gibt es noch keinen, ein Neuladen brächte nichts). Einmal
// je Fassung, nicht je Sitzung (bis v50): Die installierte App bleibt tagelang
// dieselbe Sitzung, und jede weitere Fassung kam dann erst beim übernächsten
// Öffnen.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const eigenerWorker = new URL('./sw.js', location.href).href;
  const hatteWorker = navigator.serviceWorker.controller?.scriptURL === eigenerWorker;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hatteWorker) return;
    try {
      const schon = (sessionStorage.getItem('freizeit.neugeladen') || '').split(',').filter(Boolean);
      if (schon.includes(FASSUNG)) return;
      sessionStorage.setItem('freizeit.neugeladen', [...schon, FASSUNG].join());
    } catch { return; }
    location.reload();
  });
  const anmelden = () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* dann ohne Offline-Betrieb */ }); };
  // Hat index.html erst im Vorrat nachgesehen, ist „load“ womöglich schon vorbei.
  if (document.readyState === 'complete') anmelden(); else window.addEventListener('load', anmelden);
}

laden();
// „Für dich“ mit Claude gibt es seit v43 nicht mehr (das Programm sortiert nach Score): den Schlüssel
// und die gemerkten Tipps dieses Geräts wegräumen – den von Boxenstopp (boxenstopp.ki.v1) nicht.
try { localStorage.removeItem('freizeit.ki.v1'); } catch { /* ohne Speicher gibt es nichts wegzuräumen */ }
// Ein gespeichertes „liste“ (bis v18) öffnet als Tag.
prog.ansicht = ANSICHTEN.some(([k]) => k === aktuell().programmAnsicht) ? aktuell().programmAnsicht : 'tag';
reiter = adresseLesen() || startReiter();
zeichnen();
// Der erste Abgleich nach dem Laden sagt dem Server, dass die App offen ist.
geoeffnet();
ladeAlles().then((d) => {
  daten = d;
  ortsbilderSetzen(d.ortsbilder);
  const katalog = alleIdeen(d.ideen || [], d.programm);
  const natur = d.natur || [];
  ideenListe = mitFlaeche([...katalog, ...naturIdeen(natur, katalog)], natur);
  filmListe = filmEintraege(d.filme);
  filmInfo = { stand: d.filme ? d.filme.stand : '', quelle: d.filme ? d.filme.quelle : '' };
  geladen = true;
  zeichnen();
  if (linkZiel) linkFolgen();
  abgleichJetzt();
  standortNachmessen();
});

// Bis hierher gekommen: Diese Fassung läuft. Damit weiß index.html beim
// nächsten Start, dass Seite und Code zusammenpassen, und dass die App selbst
// entscheidet, wann sie für eine neue Fassung neu lädt.
if (window.SEITE) window.SEITE.laeuft = true;
try { localStorage.setItem('freizeit.fassung', FASSUNG); } catch { /* dann sieht sie eben jedes Mal nach */ }
