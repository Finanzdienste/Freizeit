/*
 * Naturziele: Wald, Heide, Moor und Wasser rund um Hamburg, von Wandsbek aus
 * höchstens eine Stunde entfernt – daten/natur.json, mit Umriss oder Weg.
 * Gezeichnet werden sie auf der Karte (ansicht-natur.js).
 *
 * Jedes Ziel ist zugleich eine Idee mit dem Schlüssel i:<id>, damit Bock,
 * Einplanen und „Gemacht“ gehen wie bei allen Ideen. Kennt der Katalog
 * (daten/ideen.json) das Ziel schon, nennt das Feld `idee` seinen Eintrag, und
 * der gilt. Für die anderen baut naturIdeen() eine Idee (mit naturziel: true).
 * Sie stehen unter „Was immer geht“ hinter denen aus dem Katalog: in Hamburg
 * bei „Natur & Draußen“, außerhalb bei „Ausflüge“ – was näher liegt, zuerst.
 *
 * Wer im Programm nach der Kategorie „Natur“ filtert, sieht sie auch dort
 * (naturZiele): Termine dieser Art gibt es fast nie.
 */
import { sichererLink, REGIONEN } from './text.js';
import { ideenBereinigen, inSaison } from './ideen.js';
import { passt } from './filter.js';
import { entfernung } from './standort.js';

/** Die vier Gruppen: Kennung (Farbe --natur-… in styles.css), Name, kurz für die Legende. */
export const GRUPPEN = [
  ['wald', 'Wald & Park', 'Wald'],
  ['heide', 'Heide & Dünen', 'Heide'],
  ['moor', 'Moor & Wiesen', 'Moor'],
  ['wasser', 'Wasser & Ufer', 'Wasser'],
];
export const gruppenName = (art) => GRUPPEN.find(([k]) => k === art)[1];

/**
 * Bis hierhin gilt ein Ziel als gut mit Bus & Bahn: rund eine Stunde Fahrt
 * und der Weg zum Bahnhof. Was länger dauert, ist auf der Karte gestrichelt.
 */
const BAHN_HOECHSTENS = 70;
export const gutMitBahn = (g) => g.bahn > 0 && g.bahn <= BAHN_HOECHSTENS;

/** Der Schlüssel des Ziels als Idee. */
export const naturSchluessel = (g) => `i:${g.idee || g.id}`;

const KENNUNG = /^[a-z0-9-]+$/;
const text = (x) => (typeof x === 'string' ? x : '');
const minuten = (x) => (Number.isInteger(x) && x > 0 && x < 600 ? x : 0);
const punktOk = (g) => Array.isArray(g) && g.length === 2
  && g.every((x) => typeof x === 'number' && Number.isFinite(x))
  && Math.abs(g[0]) <= 90 && Math.abs(g[1]) <= 180;
/** Umrisse oder Wege: eine Liste aus Listen von Punkten, jede mit mindestens `n`. */
const zuegeOk = (z, n) => Array.isArray(z) && z.length > 0 && z.every((r) => Array.isArray(r) && r.length >= n && r.every(punktOk));

/** Naturziele prüfen: Kennung, Name, Gruppe, Einstieg und ein Umriss (`flaeche`) oder ein Weg (`linie`). */
export function naturBereinigen(roh, fehler = []) {
  if (!roh || typeof roh !== 'object' || roh.version !== 1 || !Array.isArray(roh.gebiete)) {
    fehler.push('natur.json ist leer oder hat ein unbekanntes Format');
    return null;
  }
  return roh.gebiete.filter((g) => {
    const ok = g && KENNUNG.test(text(g.id)) && text(g.name) && GRUPPEN.some(([k]) => k === g.art) && punktOk(g.start)
      && (zuegeOk(g.flaeche, 3) || zuegeOk(g.linie, 2));
    if (!ok) fehler.push(`Naturziel ohne Kennung, Gruppe, Einstieg oder Umriss übersprungen: ${JSON.stringify(g).slice(0, 80)}`);
    return ok;
  }).map((g) => ({
    id: g.id,
    name: g.name,
    art: g.art,
    idee: KENNUNG.test(text(g.idee)) ? g.idee : '',
    text: text(g.text),
    dauer: text(g.dauer),
    wo: g.wo === 'ausflug' ? 'ausflug' : 'hamburg',
    region: Object.hasOwn(REGIONEN, g.region) ? g.region : '',
    kostet: g.kostet === true,
    link: sichererLink(g.link),
    bahn: minuten(g.bahn),
    halt: text(g.halt),
    auto: minuten(g.auto),
    start: g.start,
    punkt: punktOk(g.punkt) ? g.punkt : null,
    flaeche: zuegeOk(g.flaeche, 3) ? g.flaeche : null,
    linie: zuegeOk(g.linie, 2) ? g.linie : null,
  }));
}

/** 45 → „ca. 45 Min.“, 60 → „ca. 1 Std.“, 65 → „ca. 1:05 Std.“ */
const dauerText = (m) => (m < 60 ? `ca. ${m} Min.` : `ca. ${Math.floor(m / 60)}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''} Std.`);

/** Wie man hinkommt – was besser passt, steht vorn. */
export function wegText(g) {
  const auto = g.auto ? `Auto ${dauerText(g.auto)}` : '';
  const bahn = g.bahn ? `Bus & Bahn ${dauerText(g.bahn)}${g.halt ? ` bis „${g.halt}“` : ''}` : 'mit Bus & Bahn viel länger';
  return `Ab Wandsbek: ${(gutMitBahn(g) ? [bahn, auto] : [auto, bahn]).filter(Boolean).join(', ')}`;
}

/** So lange braucht man mindestens – mit Bus & Bahn oder mit dem Auto. */
const fahrzeit = (g) => Math.min(g.bahn || Infinity, g.auto || Infinity);

/** Ideen für alle Ziele, die der Katalog nicht kennt – die nahen zuerst. */
export function naturIdeen(gebiete, katalog) {
  const da = new Set(katalog.map((x) => x.schluessel));
  const ideen = gebiete.filter((g) => !da.has(naturSchluessel(g))).sort((a, b) => fahrzeit(a) - fahrzeit(b)).map((g) => ({
    id: g.idee || g.id,
    titel: g.name,
    kategorie: g.wo === 'ausflug' ? 'ausflug' : 'natur',
    text: g.text,
    wirkung: ['bewegung', 'erholung'],
    mit: ['allein', 'zu zweit'],
    wo: g.wo,
    draussen: 'draußen',
    dauer: g.dauer,
    kostenlos: !g.kostet,
    anreise: wegText(g),
    link: g.link,
    orte: [{ name: g.name, geo: g.start }],
  }));
  return ideenBereinigen({ version: 1, ideen }).map((x) => ({ ...x, naturziel: true }));
}

/** Ideen mit Fläche oder Weg kennen ihre Karte (aufKarte) und die Region des Ziels (gegend) – der Katalog nennt außerhalb Hamburgs keine. */
export function mitFlaeche(ideen, gebiete) {
  const ziele = new Map(gebiete.map((g) => [naturSchluessel(g), g]));
  return ideen.map((x) => (ziele.has(x.schluessel) ? { ...x, aufKarte: true, gegend: ziele.get(x.schluessel).region } : x));
}

/**
 * Was zum Filter „Natur“ im Programm gehört: alle Naturziele und die Ideen
 * aus „Natur & Draußen“, die im Monat von `iso` Saison haben – mit denselben
 * Filtern wie die Termine (Regionen, Umkreis, kostenlos …). Mit Bezugspunkt
 * das Nächste zuerst; was schon abgehakt war (`vorher`), steht hinten.
 * Ist eine andere Kategorie gewählt oder keine: nichts.
 */
export function naturZiele(ideen, f, iso, vorher = new Set()) {
  if (f.kategorie !== 'Natur') return [];
  const weite = (x) => entfernung(f.bezug, x.geo) ?? Infinity;
  const gemacht = (x) => (vorher.has(x.schluessel) ? 1 : 0);
  return ideen.filter((x) => (x.kat === 'natur' || x.aufKarte) && inSaison(x, Number(iso.slice(5, 7)))
    && passt({ ...x, kategorie: 'Natur', region: x.region || x.gegend || '' }, f))
    .map((x) => ({ x, km: weite(x), hinten: gemacht(x) }))
    .sort((a, b) => a.hinten - b.hinten || (a.km === b.km ? 0 : a.km - b.km))
    .map(({ x }) => x);
}
