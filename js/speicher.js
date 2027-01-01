/*
 * Was die App auf dem Gerät behält: Filter, die eigenen Bock-Haken, den
 * gemeinsamen Plan (Code, wer man selbst ist, zuletzt abgeholter Stand) und
 * was noch zum Server muss.
 *
 * Alles in einem Schlüssel im localStorage. Der kann fehlen (privates Fenster,
 * gelöschte Websitedaten) oder beim Schreiben scheitern (voller Speicher) –
 * dann läuft die App mit dem Stand im Speicher weiter, nur ohne Gedächtnis.
 *
 * Der Schlüssel heißt noch …v1; die Fassung steht im Inhalt. Ein Stand der
 * ersten Fassung (Merkliste) wird beim Laden übernommen: Was gemerkt war,
 * ist jetzt ein eigener Bock-Haken.
 */

import { UMKREISE, standortPruefen } from './standort.js';
import { ORTE } from './text.js';

export const SCHLUESSEL = 'freizeit.stand.v1';

/** Die Wahl „Art“ im Filter: alles, nur vor Ort, nur Online & TV. */
export const ARTEN = ['', 'vorort', 'online'];

/** Die Reiter unten, die man ausblenden kann – Einstellungen sind immer da. (Bis v18 gab es „ideen“; heute steht das unten im Programm.) */
export const INHALTS_REITER = ['programm', 'karte', 'wir'];

/** Ausgeblendete Reiter, geprüft: nur bekannte, jeder einmal – und nie alle (dann gilt: alle an). */
function reiterAusPruefen(roh) {
  const aus = Array.isArray(roh) ? [...new Set(roh.filter((r) => INHALTS_REITER.includes(r)))] : [];
  return aus.length >= INHALTS_REITER.length ? [] : aus;
}

/**
 * Filter im Programm (und auf der Karte). regionen: keine = alle, sonst jede
 * gewählte (bis v21 gab es nur eine: region). umkreis (km, 0 = alle) gilt nur
 * mit Bezugspunkt (standort, siehe unten); nachZeit und nachEntfernung sind
 * kein Filter, sondern die Reihenfolge am Tag (ohne beide: das Beste zuerst,
 * nach Score) – Zurücksetzen lässt sie stehen.
 */
export const LEERER_FILTER = () => ({
  art: '', regionen: [], kategorie: '', kostenlos: false, feierabend: false, drinnen: false, draussen: false, hohwacht: false, kuenstler: false,
  umkreis: 0, nachZeit: false, nachEntfernung: false,
  // Die 21:30-Regel ist an, bis man sie abstellt: auchSpaet zeigt auch, was erst später endet (filter.js, termineAm).
  auchSpaet: false,
});

/** Filter von „Was immer geht“: Wirkungen (alle müssen passen), wo, und Schalter; neues: ohne, was man abgehakt hat. */
export const LEERER_IDEENFILTER = () => ({
  wirkung: [], wo: '', drinnen: false, draussen: false, kostenlos: false, kurz: false, zuZweit: false, neues: false,
});

const LEER = () => ({
  version: 2,
  filter: LEERER_FILTER(),
  ideenFilter: LEERER_IDEENFILTER(),
  // Was man gemacht hat und wie es war – nur auf diesem Gerät:
  // [{ schluessel, titel, datum, bewertung (0–3), flow, plan? }]
  verlauf: [],
  // Ideen, die man abgehakt hat („Gemacht“) – auch nur auf diesem Gerät: schluessel → Tag
  abgehakt: {},
  // Karte: Orte aus den Ideen dazu; nur, worauf jemand Bock hat
  karteIdeen: false,
  karteBock: false,
  // Karte: die Naturziele (natur.js) – an, bis man sie ausblendet
  karteNatur: true,
  // Programm: zuletzt gewählte Ansicht (tag, woche, monat; ein altes „liste“ öffnet als Tag)
  programmAnsicht: 'tag',
  // Reiter, die unten nicht stehen sollen (Einstellungen → Reiter unten); leer: alle da
  reiterAus: [],
  // schluessel → Schnappschuss des Eintrags (siehe schnappschuss()) + gesetzt,
  // im Plan als Mitglied auch mitwem: 'gastgeber' oder 'andere'
  bock: {},
  // Der gemeinsame Plan (gemeinsam.js) oder null: { code, ich: { id, name },
  // rolle: 'gastgeber' | 'mitglied', schluessel (nur der Gastgeber),
  // stand: { rolle, personen: [], bock: [] }, gastgeber (Name), abgeholt,
  // raus: '' | 'weg' | 'aufgeloest' | 'schluessel', teilt: der eigene
  // Standort für den Gastgeber (standort-teilen.js) – fehlt, wenn dieses
  // Gerät nichts teilt, kalenderAus: true, solange der Server noch nicht
  // weiß, dass man den Kalender nicht mehr teilt (kalender-teilen.js) }
  gemeinsam: null,
  // Was noch zum Server muss: [{ eintrag, bock, daten }], in dieser Reihenfolge
  warteschlange: [],
  // Code aus einem Einladungslink, bis man beigetreten ist
  einladung: '',
  // Zugang aus einem Link „Weiteres Gerät“ (code.person[.schlüssel]), bis er übernommen ist
  zugang: '',
  // Wann zuletzt in „Wir“ geschaut wurde – für den Punkt an der Leiste
  gesehen: { andere: '' },
  vergangeneTage: false,
  // „So funktioniert's“ unter „Wir“ weggeklickt
  hilfeWeg: false,
  // Push-Mitteilungen auf diesem Gerät an (push.js): { code, endpunkt } oder null
  push: null,
  // Bezugspunkt für Entfernungen (standort.js) – nur auf diesem Gerät:
  // { art: 'geraet' | 'adresse', name, geo: [lat, lon], zeit } oder null
  standort: null,
});

/** Gewählte Regionen: nur bekannte Orte, jeder einmal, in der Reihenfolge der Auswahl im Filter. */
export const regionenPruefen = (liste) => ORTE.map(([k]) => k).filter((k) => liste.includes(k));

/** Ein gespeicherter Filter mit allen Feldern, der Umkreis eine der erlaubten Weiten. */
function filterPruefen(roh) {
  const f = { ...LEERER_FILTER(), ...(roh && typeof roh === 'object' ? roh : {}) };
  f.art = ARTEN.includes(f.art) ? f.art : '';
  f.regionen = regionenPruefen(Array.isArray(f.regionen) && f.regionen.length ? f.regionen : [f.region]);
  delete f.region;
  f.umkreis = UMKREISE.includes(Number(f.umkreis)) ? Number(f.umkreis) : 0;
  f.nachEntfernung = f.nachEntfernung === true;
  f.auchSpaet = f.auchSpaet === true;
  return f;
}

/** Abgehakte Ideen, geprüft. Ein Stand von vor v54 kennt sie nicht: Dort gilt als abgehakt, was im Verlauf steht. */
function abgehaktPruefen(roh, verlauf) {
  if (roh && typeof roh === 'object' && !Array.isArray(roh)) return Object.fromEntries(Object.entries(roh).filter(([, tag]) => typeof tag === 'string'));
  return Object.fromEntries(verlauf.map((v) => [v.schluessel, String(v.datum || '')]));
}

let stand = LEER();

function ausErsterFassung(roh) {
  const st = LEER();
  st.filter = filterPruefen(roh.filter);
  for (const m of Array.isArray(roh.merkliste) ? roh.merkliste : []) {
    if (m && m.schluessel && m.titel) st.bock[m.schluessel] = { ...schnappschuss(m), gesetzt: m.gemerktAm || '' };
  }
  st.vergangeneTage = Boolean(roh.vergangeneTage);
  return st;
}

export function laden() {
  try {
    const roh = JSON.parse(localStorage.getItem(SCHLUESSEL) || 'null');
    if (roh && roh.version === 1) {
      stand = ausErsterFassung(roh);
      speichern();
    } else if (roh && roh.version === 2) {
      const leer = LEER();
      const verlauf = Array.isArray(roh.verlauf) ? roh.verlauf.filter((v) => v && typeof v.schluessel === 'string') : [];
      stand = {
        ...leer,
        ...roh,
        filter: filterPruefen(roh.filter),
        ideenFilter: { ...leer.ideenFilter, ...(roh.ideenFilter || {}) },
        verlauf,
        abgehakt: abgehaktPruefen(roh.abgehakt, verlauf),
        gesehen: { ...leer.gesehen, ...(roh.gesehen || {}) },
        bock: roh.bock && typeof roh.bock === 'object' ? roh.bock : {},
        warteschlange: Array.isArray(roh.warteschlange) ? roh.warteschlange : [],
        standort: standortPruefen(roh.standort),
        reiterAus: reiterAusPruefen(roh.reiterAus),
      };
    }
  } catch { /* ohne Gedächtnis weiter */ }
  return stand;
}

export function speichern() {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(stand));
    return true;
  } catch {
    return false;
  }
}

export const aktuell = () => stand;

/** Hat man selbst Bock auf diesen Eintrag? */
export const meinBock = (schluessel) => Object.hasOwn(stand.bock, schluessel);

const FELDER = ['quelle', 'titel', 'ort', 'datum', 'zeit', 'von', 'bis', 'ganztags', 'endeMin', 'link', 'kategorie',
  'region', 'online', 'kuenstler', 'preis', 'kostenlos', 'anreise', 'beschreibung', 'geo',
  // Ideen (ideen.js): Kategorie, Wirkung, wo, wer sie angelegt hat; beim Eingeplanten die Idee dahinter
  'kat', 'wirkung', 'wo', 'draussen', 'dauer', 'mit', 'urheber', 'idee'];
const bytes = (o) => new TextEncoder().encode(JSON.stringify(o)).length;

/**
 * Was von einem Eintrag mit dem Haken mitgeht – damit er auch dann noch
 * vollständig dasteht, wenn er aus den Daten gefallen ist (vorbei, oder ein
 * neuer Monatslauf hat ihn umbenannt). Der Server nimmt höchstens 2000 Byte;
 * hier bleibt es unter 1800.
 */
export function schnappschuss(e) {
  const s = {};
  for (const k of FELDER) {
    const v = e[k];
    if (v !== undefined && v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length)) s[k] = v;
  }
  if (s.beschreibung) s.beschreibung = String(s.beschreibung).slice(0, 200);
  for (const weg of ['beschreibung', 'anreise', 'preis', 'geo', 'region']) {
    if (bytes(s) <= 1800) break;
    delete s[weg];
  }
  if (bytes(s) > 1800) {
    s.titel = String(s.titel || '').slice(0, 100);
    s.ort = String(s.ort || '').slice(0, 80);
    s.link = String(s.link || '').slice(0, 400);
  }
  return s;
}

/**
 * Bock an oder aus. Mit `mitwem` ('gastgeber' oder 'andere' – so wählen die
 * Eingeladenen) heißt dieselbe Wahl noch einmal „aus“ und die andere
 * „umentschieden“. Im gemeinsamen Plan geht die Änderung zusätzlich in die
 * Warteschlange für den Server (siehe gemeinsam.js). Zurück: an oder aus.
 */
export function bockUmschalten(eintrag, mitwem = '') {
  const vorher = stand.bock[eintrag.schluessel];
  const wieVorher = vorher && (vorher.mitwem === 'andere' ? 'andere' : 'gastgeber');
  const an = mitwem ? wieVorher !== mitwem : !vorher;
  if (an) stand.bock[eintrag.schluessel] = { ...schnappschuss(eintrag), gesetzt: new Date().toISOString(), ...(mitwem ? { mitwem } : {}) };
  else delete stand.bock[eintrag.schluessel];
  if (stand.gemeinsam) {
    // Ein früherer, noch nicht gesendeter Wunsch für denselben Eintrag ist überholt.
    stand.warteschlange = stand.warteschlange.filter((w) => w.eintrag !== eintrag.schluessel);
    stand.warteschlange.push({ eintrag: eintrag.schluessel, bock: an, daten: an ? stand.bock[eintrag.schluessel] : null });
  }
  speichern();
  return an;
}

/** Eigene Haken wegräumen, ohne Umweg über die Karte (Merkliste „Vorbei entfernen“). */
export function bockWeg(schluessel) {
  if (!meinBock(schluessel)) return;
  const roh = { schluessel };
  bockUmschalten(roh);
}

/** Hat man diese Idee abgehakt („Gemacht“)? */
export const istAbgehakt = (schluessel) => Object.hasOwn(stand.abgehakt, schluessel);

/**
 * Eine Idee abhaken oder den Haken wegnehmen – mehr als den Tag braucht es
 * dafür nicht. Der Verlauf („Wie war's?“) bleibt beim Wegnehmen stehen.
 */
export function abhaken(schluessel, an, tag = '') {
  if (an) stand.abgehakt[schluessel] = tag;
  else delete stand.abgehakt[schluessel];
  speichern();
}

/**
 * „Wie war's?“ festhalten – damit ist die Idee auch abgehakt. Bleibt auf dem
 * Gerät; daraus wird „Tut dir gut“. Zurück: die Stelle im Verlauf (für
 * Rückgängig).
 */
export function gemachtSpeichern({ schluessel, titel, datum, bewertung = 0, flow = false, plan = '' }) {
  stand.verlauf.push({
    schluessel, titel: String(titel || '').slice(0, 100), datum, bewertung: [1, 2, 3].includes(bewertung) ? bewertung : 0, flow: Boolean(flow),
    ...(plan ? { plan } : {}),
  });
  if (stand.verlauf.length > 1000) stand.verlauf.splice(0, stand.verlauf.length - 1000);
  if (!istAbgehakt(schluessel)) stand.abgehakt[schluessel] = datum;
  speichern();
  return stand.verlauf.length - 1;
}

export function gemachtWeg(stelle) {
  if (stelle >= 0 && stelle < stand.verlauf.length) stand.verlauf.splice(stelle, 1);
  speichern();
}
