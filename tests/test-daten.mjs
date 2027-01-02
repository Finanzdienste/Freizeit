/*
 * Ist daten/programm.json so, wie die App sie braucht?
 *
 * Ohne Browser und ohne Server, ohne npm ci. Der Monatslauf schreibt
 * daten/programm.json (und pflegt daten/orte.json) und prüft vor dem Commit
 * – geprüft werden dabei auch der Ideen-Katalog daten/ideen.json und die
 * Naturziele der Karte daten/natur.json:
 *
 *     node tests/test-daten.mjs
 *
 * Das Format steht in README.md. Geprüft wird vor allem, was die App sonst
 * still falsch zeigen würde: Tage außerhalb des Zeitraums, Uhrzeiten, mit
 * denen die Zeitregeln nicht rechnen können, doppelte Kennungen (Bock-Haken
 * hängen daran), fehlende Links und Orte für die Karte. Online & TV (Region
 * ONL, `online: true`) hat keinen Ort: kein geo, keine Anreise – und zählt
 * bei der Quote für die Karte nicht mit.
 *
 * Dazu kommt, was der Lauf beim Fortschreiben leicht übersieht. Dafür liest
 * der Test den vorigen Stand aus der Git-Geschichte: Was es schon gab, behält
 * seine id, und dasselbe steht nicht unter zwei Kennungen da.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { programmBereinigen } from '../js/daten.js';
import { ideenBereinigen, KATEGORIEN, WIRKUNG, WO, DAUER } from '../js/ideen.js';
import { beginn, plusTage, wochentag } from '../js/zeit.js';
import { REGIONEN, ORTE, DRAUSSEN, istOnline, AUSGEBLENDET } from '../js/text.js';
import { filmeBereinigen } from '../js/filme.js';
import {
  naturBereinigen, naturIdeen, naturSchluessel, GRUPPEN,
} from '../js/natur.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// FREIZEIT_DATEN: ein anderer Ordner – etwa um einen zusammengeführten Lauf vor dem Kopieren nach daten/ zu prüfen.
const ORDNER = process.env.FREIZEIT_DATEN || path.join(REPO, 'daten');

let fails = 0;
let oks = 0;
const check = (c, m) => {
  console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`);
  if (c) oks++; else fails++;
};
const name = (x) => (x && (x.id || x.titel)) || JSON.stringify(x).slice(0, 50);
/** Eine Regel für viele Einträge – nennt die ersten, die sie nicht erfüllen. */
const alle = (liste, ok, m) => {
  const schlecht = liste.filter((x) => !ok(x));
  check(!schlecht.length, `${m}${schlecht.length ? ` – nicht bei ${schlecht.length}: ${schlecht.slice(0, 5).map(name).join(', ')}` : ''}`);
};
const eindeutig = (werte, m) => {
  const doppelt = [...new Set(werte.filter((w, i) => werte.indexOf(w) !== i))];
  check(!doppelt.length, `${m}${doppelt.length ? ` – doppelt: ${doppelt.slice(0, 5).join(', ')}` : ''}`);
};

function lies(datei) {
  try {
    return JSON.parse(readFileSync(path.join(ORDNER, datei), 'utf8'));
  } catch (e) {
    check(false, `${datei} lässt sich als JSON lesen (${e.message})`);
    return null;
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const echtesDatum = (s) => ISO.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const STAND = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const UHR = /^([01]?\d|2[0-3]):[0-5]\d$/;
const KENNUNG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LINK = /^https?:\/\/[^\s/]+\.[^\s]+$/;
const text = (s) => typeof s === 'string' && s.trim() !== '';
const jaNein = (x) => x === undefined || typeof x === 'boolean';
const mitUhrzeit = (s) => typeof s === 'string' && beginn(s) !== null;
const istListe = (x) => Array.isArray(x);
/** Koordinaten [Breite, Länge] irgendwo in Deutschland – ein Dreher (Länge, Breite) fällt auf. */
const geoOk = (g) => istListe(g) && g.length === 2 && g.every((x) => typeof x === 'number' && Number.isFinite(x))
  && g[0] >= 47 && g[0] <= 55.2 && g[1] >= 5.8 && g[1] <= 15.1;
const tageZwischen = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);

/** Die Wörter eines Textes, klein und ohne Akzente: „Ein Mel-Brooks-Musical“ ist dasselbe wie »Ein Mel Brooks Musical«. */
const worte = (s, ab = 1) => [...new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9ß]+/g) || [])]
  .filter((w) => w.length >= ab);
/** Der Titel ohne Zusätze in Klammern (Regie, Fassung, Untertitel). */
const kern = (e) => worte(String(e.titel || '').replace(/\([^)]*\)/g, ' '));
/** Steht der kürzere Titel ganz im längeren? „Boomer Party – 70er bis 90er“ und „Boomer Party – Party-Mix 70er bis 90er“. */
const einesImAnderen = (a, b) => {
  const [kurz, lang] = a.length <= b.length ? [a, b] : [b, a];
  return kurz.length > 0 && kurz.every((w) => lang.includes(w));
};
const haus = (e) => worte(e.ort).join(' ');
const beginnAm = (e, tag) => beginn((e.zeiten && e.zeiten[tag]) || e.zeit || '');
/** Der Stand des vorigen Laufs – null ohne Git und im flachen Klon der CI, dort fehlt die Geschichte. */
function vorigerStand(anders) {
  const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    for (const h of git('log', '-n', '60', '--format=%H', '--', 'daten/programm.json').trim().split('\n')) {
      const alt = JSON.parse(git('show', `${h}:daten/programm.json`));
      if (anders(alt)) return alt;
    }
  } catch { /* kein Git – dann ohne Vergleich */ }
  return null;
}

const p = lies('programm.json');
if (p) {
  check(p.version === 2, 'programm.json: version 2');
  check(STAND.test(p.stand || ''), `programm.json: stand als „JJJJ-MM-TTTHH:MM“ (${p.stand})`);
  const montag = echtesDatum(p.von || '') && wochentag(p.von) === 'Montag';
  check(montag, `programm.json: von ist ein Montag (${p.von})`);
  const sonntag = echtesDatum(p.bis || '') && wochentag(p.bis) === 'Sonntag';
  check(sonntag, `programm.json: bis ist ein Sonntag (${p.bis})`);
  const spanne = montag && sonntag ? tageZwischen(p.von, p.bis) + 1 : 0;
  check(spanne >= 7 && spanne <= 56, `programm.json: eine bis acht Wochen (${spanne} Tage)`);
  const imZeitraum = (d) => d >= p.von && d <= p.bis;
  const zeitraum = spanne ? Array.from({ length: spanne }, (_, i) => plusTage(p.von, i)) : [];

  check(istListe(p.tage) && JSON.stringify(p.tage.map((t) => t.datum)) === JSON.stringify(zeitraum), 'tage: jeder Tag von–bis genau einmal, der Reihe nach');
  const tage = istListe(p.tage) ? p.tage : [];
  alle(tage, (t) => jaNein(t.feiertag) && jaNein(t.vorFeiertag), 'tage: feiertag und vorFeiertag sind true/false');
  alle(tage.filter((t) => t.vorFeiertag), (t) => wochentag(t.datum) === 'Sonntag', 'tage: vorFeiertag steht nur am Sonntag');

  const termine = istListe(p.termine) ? p.termine : [];
  check(termine.length >= 10, `termine: mindestens zehn – weniger heißt, das Absuchen ist schiefgegangen (${termine.length})`);
  alle(termine, (e) => KENNUNG.test(e.id || ''), 'termine: id klein, mit Bindestrichen');
  eindeutig(termine.map((e) => e.id), 'termine: jede id nur einmal');
  alle(termine, (e) => text(e.titel), 'termine: Titel');
  alle(termine, (e) => e.ganzeWoche === undefined, 'termine: kein ganzeWoche mehr – was über Tage läuft, gehört nach laufend');
  const weit = (e) => e.kuenstler || e.tipp;
  alle(termine, (e) => istListe(e.daten) && e.daten.length > 0 && e.daten.every((d) => echtesDatum(d)
    && (imZeitraum(d) || (weit(e) && d >= p.von && tageZwischen(p.von, d) <= 400))),
  'termine: daten nicht leer und alle im Zeitraum (Konzerte der eigenen Künstler und Tipps bis zu 400 Tage voraus)');
  alle(termine, (e) => !istListe(e.daten) || new Set(e.daten).size === e.daten.length, 'termine: kein Tag doppelt in daten');
  alle(termine, (e) => (e.ganztags ? text(e.zeit) : mitUhrzeit(e.zeit)), 'termine: zeit mit Uhrzeit „HH:MM“ (frei formuliert nur bei ganztags)');
  alle(termine, (e) => e.zeiten === undefined || (typeof e.zeiten === 'object' && Object.entries(e.zeiten).every(([d, z]) => (e.daten || []).includes(d) && mitUhrzeit(z))),
    'termine: zeiten nur für eigene Tage, jeweils mit Uhrzeit');
  alle(termine, (e) => e.ende === undefined || UHR.test(e.ende), 'termine: ende als „HH:MM“');
  alle(termine, (e) => e.dauer === undefined || (Number.isInteger(e.dauer) && e.dauer > 0 && e.dauer <= 720), 'termine: dauer in Minuten (1–720)');
  alle(termine, (e) => Object.hasOwn(REGIONEN, e.region), `termine: region eine von ${Object.keys(REGIONEN).join(', ')}`);
  alle(termine, (e) => text(e.kategorie), 'termine: Kategorie');
  alle(termine.filter((e) => e.kuenstler), (e) => e.kategorie === 'Konzert', 'termine: Konzerte der eigenen Künstler haben die Kategorie Konzert');
  alle(termine, (e) => e.draussen === undefined || Object.hasOwn(DRAUSSEN, e.draussen), 'termine: draussen ist drinnen, draußen oder beides');
  alle(termine, (e) => LINK.test(e.link || ''), 'termine: Link mit http(s)');
  alle(termine, (e) => ['ganztags', 'kostenlos', 'hohwacht', 'kuenstler', 'neu', 'ausverkauft', 'tipp', 'online'].every((f) => jaNein(e[f])),
    'termine: ganztags, kostenlos, hohwacht, kuenstler, neu, ausverkauft, tipp, online sind true/false');
  // Online & TV: beides gehört zusammen, und ohne Ort gibt es weder Koordinaten noch Anreise.
  alle(termine.filter(istOnline), (e) => e.online === true && e.region === 'ONL', 'termine: Online & TV hat online: true und Region ONL – immer beides');
  alle(termine.filter(istOnline), (e) => e.geo === undefined && e.anreise === undefined && text(e.ort), 'termine: Online & TV ohne geo und anreise, in ort der Sender');
  alle(termine, (e) => e.imdb === undefined || text(String(e.imdb)), 'termine: imdb ist ein Platz');
  // Der Score sortiert jede Liste im Programm (filter.js: rang) – Pflicht für alles, was dasteht.
  const scoreOk = (e) => Number.isInteger(e.score) && e.score >= 0 && e.score <= 100;
  alle([...termine, ...(istListe(p.laufend) ? p.laufend : [])], scoreOk, 'termine/laufend: score ist eine ganze Zahl 0–100');
  alle([...termine, ...(istListe(p.laufend) ? p.laufend : [])], (e) => e.einordnung === undefined || (typeof e.einordnung === 'string' && e.einordnung.trim().length >= 40 && e.einordnung.length <= 900),
    'termine/laufend: einordnung (wenn da) ist ein Text mit 40–900 Zeichen');
  alle(termine, (e) => e.geo === undefined || geoOk(e.geo), 'termine: geo ist [Breite, Länge] in Deutschland');
  const vorOrt = termine.filter((e) => !istOnline(e));
  const mitGeo = vorOrt.filter((e) => e.geo).length;
  check(!vorOrt.length || mitGeo >= vorOrt.length * 0.8, `termine: mindestens 80 % der Termine vor Ort mit Ort für die Karte (${mitGeo} von ${vorOrt.length}; Online & TV zählt nicht)`);

  const laufend = istListe(p.laufend) ? p.laufend : [];
  alle(laufend, (e) => KENNUNG.test(e.id || ''), 'laufend: id klein, mit Bindestrichen');
  eindeutig(laufend.map((e) => e.id), 'laufend: jede id nur einmal');
  alle(laufend, (e) => text(e.titel) && text(e.zeit), 'laufend: Titel und Zeiten (Text)');
  alle(laufend, (e) => echtesDatum(e.von || '') && echtesDatum(e.bis || '') && e.von <= e.bis, 'laufend: von und bis als Tage, von ≤ bis');
  alle(laufend, (e) => e.bis >= p.von && e.von <= p.bis, 'laufend: überschneidet sich mit dem Zeitraum');
  alle(laufend, (e) => Object.hasOwn(REGIONEN, e.region) && text(e.kategorie) && LINK.test(e.link || ''), 'laufend: Region, Kategorie und Link');
  alle(laufend, (e) => e.geo === undefined || geoOk(e.geo), 'laufend: geo ist [Breite, Länge] in Deutschland');

  // „immer“ gibt es nur noch aus älteren Läufen – die Ausflugsziele stehen im Ideen-Katalog.
  const immer = istListe(p.immer) ? p.immer : [];
  alle(immer, (e) => KENNUNG.test(e.id || ''), 'immer (falls vorhanden): id klein, mit Bindestrichen');
  eindeutig(immer.map((e) => e.id), 'immer: jede id nur einmal');
  alle(immer, (e) => text(e.titel) && Object.hasOwn(REGIONEN, e.region) && LINK.test(e.link || ''), 'immer: Titel, Region und Link');
  alle(immer, (e) => e.draussen === undefined || Object.hasOwn(DRAUSSEN, e.draussen), 'immer: draussen ist drinnen, draußen oder beides');
  alle(immer, (e) => e.geo === undefined || geoOk(e.geo), 'immer: geo ist [Breite, Länge] in Deutschland');

  for (const feld of ['infos', 'highlights', 'hinweise']) {
    const liste = p[feld] === undefined ? [] : p[feld];
    check(istListe(liste) && liste.every((x) => x && text(x.text)), `${feld}: Liste von Einträgen mit text`);
  }
  // Der Monatslauf gibt Highlights ihren Tag (die App zeigt sie in dessen Woche) und Infos ein Ende.
  const tagOk = (d) => d === undefined || echtesDatum(d);
  alle(istListe(p.highlights) ? p.highlights : [], (h) => tagOk(h.datum) && (h.datum === undefined || imZeitraum(h.datum)), 'highlights: datum (wenn da) ist ein Tag im Zeitraum');
  alle(istListe(p.infos) ? p.infos : [], (i) => tagOk(i.von) && tagOk(i.bis) && (!i.von || !i.bis || i.von <= i.bis), 'infos: von/bis (wenn da) sind Tage, von ≤ bis');

  // Sport bleibt bei den nächsten beiden außen vor: Zwei Heimspiele gegen denselben Gegner sind zwei Termine.
  const alles = [...termine, ...laufend];
  const kulturVorOrt = (liste) => liste.filter((e) => !istOnline(e) && e.kategorie !== 'Sport');
  const vorher = vorigerStand((alt) => alt.stand !== p.stand);
  const ids = new Set(alles.map((e) => e.id));
  const altes = vorher ? [...(vorher.termine || []), ...(vorher.laufend || [])] : [];
  const altIds = new Set(altes.map((e) => e.id));
  const verschwunden = kulturVorOrt(altes).filter((e) => !ids.has(e.id));
  const umbenannt = kulturVorOrt(alles).filter((e) => !altIds.has(e.id))
    .map((e) => [e, verschwunden.find((a) => haus(a) === haus(e) && einesImAnderen(kern(a), kern(e)))]).filter(([, a]) => a);
  check(!umbenannt.length, `termine/laufend: was es im vorigen Stand schon gab, behält seine id, auch nach einer Pause${vorher ? ` (verglichen mit ${vorher.stand})` : ' (kein voriger Stand zum Vergleichen)'}${
    umbenannt.length ? ` – neue id durch die alte ersetzen: ${umbenannt.map(([e, a]) => `${e.id} → ${a.id}`).join(', ')}` : ''}`);
  const zweimal = new Set();
  const belegt = new Map();
  for (const e of termine.filter((x) => !istOnline(x) && !x.ganztags && istListe(x.daten))) {
    for (const tag of e.daten) {
      const k = `${haus(e)}|${tag}|${beginnAm(e, tag)}`;
      const da = belegt.get(k) || [];
      da.filter((x) => worte(x.titel, 5).some((w) => worte(e.titel, 5).includes(w))).forEach((x) => zweimal.add(`${x.id} + ${e.id} (${tag})`));
      belegt.set(k, [...da, e]);
    }
  }
  check(!zweimal.size, `termine: derselbe Abend nicht unter zwei Kennungen${zweimal.size ? ` – zusammenlegen, die ältere id bleibt: ${[...zweimal].join(', ')}` : ''}`);
  const kinos = new Map();
  termine.filter((e) => e.kategorie === 'Kino' && !istOnline(e)).forEach((e) => {
    const film = kern(e).join(' ');
    kinos.set(film, (kinos.get(film) || new Set()).add(haus(e)));
  });
  const zuViele = [...kinos].filter(([, k]) => k.size > 3).map(([film, k]) => `${film} (${k.size})`);
  check(!zuViele.length, `termine: je Film höchstens drei Kinos, weitere nur in der beschreibung${zuViele.length ? ` – zu viele: ${zuViele.join(', ')}` : ''}`);
  const hinweise = istListe(p.hinweise) ? p.hinweise : [];
  const laenge = hinweise.reduce((n, h) => n + String((h && h.text) || '').length, 0);
  check(hinweise.length <= 30 && laenge <= 10000, `hinweise: höchstens 30 und zusammen höchstens 10 000 Zeichen, die App zeigt sie alle (${hinweise.length}, ${laenge})`);
  // Das Repo ist öffentlich: Die Texte beschreiben den Termin, nicht, wer wo wohnt und wen besucht.
  // („Erinnert an Tobis Künstler“ ist in Ordnung, „fast vor Tobis Haustür“ nicht.)
  const privat = JSON.stringify(p).match(/.{0,30}\b(Tobis (Wohnung|Zuhause|Haus|Haustür|Adresse|Straße|Arbeit|Büro|Freundin|Familie|Eltern|Großeltern|Kalender)|Tobi mit \d\d|bei (den|deinen|euren|meinen|seinen) (Groß|Schwieger)?eltern)(?![a-zäöüß]).{0,30}/gi) || [];
  check(!privat.length, `programm.json: nichts Privates in den Texten${privat.length ? ` – neutral schreiben: ${privat.slice(0, 8).map((x) => `„…${x}…“`).join(', ')}` : ''}`);

  const fehler = [];
  programmBereinigen(p, fehler);
  check(!fehler.length, `die App übernimmt das Programm ohne Beanstandung${fehler.length ? `: ${fehler.slice(0, 3).join(' | ')}` : ''}`);
  // Ausgeblendete Regionen (zurzeit Hannover) lässt die App beim Laden still weg.
  const weg = [...AUSGEBLENDET];
  const probe = programmBereinigen({
    version: 2, von: p.von, bis: p.bis,
    termine: [{ titel: 'Hier', daten: [p.von], region: 'HH' }, ...weg.map((r) => ({ titel: `Dort ${r}`, daten: [p.von], region: r }))],
    laufend: weg.map((r) => ({ titel: `Läuft ${r}`, von: p.von, bis: p.bis, region: r })),
  }, fehler);
  check(probe && probe.termine.length === 1 && !probe.laufend.length && !fehler.length,
    `die App blendet ${weg.map((r) => REGIONEN[r]).join(', ') || 'nichts'} aus – ohne Fehlermeldung`);
}

// Der Ideen-Katalog (von Hand gepflegt, Format in README.md).
const id = lies('ideen.json');
if (id) {
  const ideen = istListe(id.ideen) ? id.ideen : [];
  check(id.version === 1 && istListe(id.ideen), 'ideen.json: version 1 mit ideen');
  check(ideen.length >= 50, `ideen.json: genug Ideen (${ideen.length})`);
  alle(ideen, (x) => KENNUNG.test(x.id || ''), 'ideen: id klein, mit Bindestrichen');
  eindeutig(ideen.map((x) => x.id), 'ideen: jede id nur einmal – Bock-Haken und Verlauf hängen daran');
  alle(ideen, (x) => text(x.titel) && text(x.text), 'ideen: Titel und Text');
  alle(ideen, (x) => KATEGORIEN.some(([k]) => k === x.kategorie), `ideen: kategorie eine von ${KATEGORIEN.map(([k]) => k).join(', ')}`);
  alle(ideen, (x) => istListe(x.wirkung) && x.wirkung.every((w) => Object.hasOwn(WIRKUNG, w)), `ideen: wirkung aus ${Object.keys(WIRKUNG).join(', ')}`);
  alle(ideen, (x) => istListe(x.mit) && x.mit.length > 0 && x.mit.every((m) => ['allein', 'zu zweit', 'gruppe'].includes(m)), 'ideen: mit aus allein, zu zweit, gruppe');
  alle(ideen, (x) => Object.hasOwn(WO, x.wo), `ideen: wo eins von ${Object.keys(WO).join(', ')}`);
  alle(ideen, (x) => Object.hasOwn(DRAUSSEN, x.draussen), 'ideen: draussen ist drinnen, draußen oder beides');
  alle(ideen, (x) => Object.hasOwn(DAUER, x.dauer), `ideen: dauer eins von ${Object.keys(DAUER).join(', ')}`);
  alle(ideen, (x) => x.saison === undefined || (istListe(x.saison) && x.saison.length > 0 && x.saison.every((m) => Number.isInteger(m) && m >= 1 && m <= 12)),
    'ideen: saison sind Monate 1–12');
  alle(ideen, (x) => jaNein(x.kostenlos) && jaNein(x.hohwacht), 'ideen: kostenlos und hohwacht sind true/false');
  alle(ideen, (x) => x.link === undefined || LINK.test(x.link), 'ideen: Link mit http(s)');
  alle(ideen, (x) => ['preis', 'ziel', 'braucht', 'zeiten', 'anreise'].every((k) => x[k] === undefined || text(x[k])), 'ideen: preis, ziel, braucht, zeiten, anreise sind Text');
  alle(ideen, (x) => x.orte === undefined || (istListe(x.orte) && x.orte.every((o) => o && text(o.name)
    && (o.geo === undefined || geoOk(o.geo)) && (o.link === undefined || LINK.test(o.link)))), 'ideen: Orte mit Name, geo in Deutschland, Link mit http(s)');
  alle(ideen.filter((x) => x.wo === 'ausflug'), (x) => text(x.anreise), 'ideen: Ausflüge mit Anreise');
  const fehler = [];
  const sauber = ideenBereinigen(id, fehler);
  check(!fehler.length && sauber && sauber.length === ideen.length, `die App übernimmt alle Ideen${fehler.length ? `: ${fehler.slice(0, 3).join(' | ')}` : ''}`);
}

// Die Naturziele der Karte (von Hand gepflegt, Format in README.md).
if (existsSync(path.join(ORDNER, 'natur.json'))) {
  const n = lies('natur.json');
  if (n) {
    const ziele = istListe(n.gebiete) ? n.gebiete : [];
    const katalog = (id && ideenBereinigen(id)) || [];
    const imKatalog = new Set(katalog.map((x) => x.schluessel));
    const zug = (z, min) => istListe(z) && z.length > 0 && z.every((r) => istListe(r) && r.length >= min && r.every(geoOk));
    check(n.version === 1 && ISO.test(n.stand || '') && ziele.length >= 50, `natur.json: version 1, stand und genug Ziele (${ziele.length})`);
    check(/OpenStreetMap/.test(n.quelle || '') && /ODbL/.test(n.quelle || ''), 'natur.json: nennt OpenStreetMap und die Lizenz ODbL – beides verlangt sie');
    alle(ziele, (x) => KENNUNG.test(x.id || '') && text(x.name), 'natur: id klein, mit Bindestrichen, und ein Name');
    eindeutig(ziele.map(naturSchluessel), 'natur: jeder Schlüssel nur einmal – Bock-Haken und „Gemacht“ hängen daran');
    alle(ziele, (x) => GRUPPEN.some(([k]) => k === x.art), `natur: art eine von ${GRUPPEN.map(([k]) => k).join(', ')}`);
    alle(ziele.filter((x) => x.idee), (x) => imKatalog.has(naturSchluessel(x)), 'natur: jede genannte idee steht in ideen.json');
    alle(ziele.filter((x) => !x.idee), (x) => !imKatalog.has(naturSchluessel(x)) && text(x.text) && x.text.length <= 200 && Object.hasOwn(DAUER, x.dauer),
      'natur: ohne idee ein eigener Text (bis 200 Zeichen), eine dauer und eine id, die der Katalog nicht hat');
    alle(ziele, (x) => geoOk(x.start) && (x.linie !== undefined || geoOk(x.punkt)), 'natur: start ist der Einstieg, punkt bei Flächen die Mitte [Breite, Länge]');
    alle(ziele, (x) => (x.linie === undefined ? zug(x.flaeche, 3) : x.flaeche === undefined && zug(x.linie, 2)), 'natur: entweder flaeche (Umrisse) oder linie (Wege), alle Punkte in Deutschland');
    alle(ziele, (x) => [x.auto, x.bahn].some((m) => Number.isInteger(m) && m > 0 && m <= 60), 'natur: höchstens eine Stunde – mit dem Auto oder mit Bus & Bahn');
    alle(ziele, (x) => (x.bahn === undefined) === (x.halt === undefined), 'natur: zu bahn gehört halt, die Haltestelle');
    alle(ziele, (x) => jaNein(x.kostet) && (x.link === undefined || LINK.test(x.link)) && (x.wo === undefined || x.wo === 'ausflug'), 'natur: kostet true/false, Link mit http(s), wo nur „ausflug“');
    const ausflug = new Set(lies('ideen.json').ideen.filter((x) => x.wo === 'ausflug').map((x) => `i:${x.id}`));
    alle(ziele, (x) => (x.wo === 'ausflug' || ausflug.has(naturSchluessel(x)) ? ORTE.some(([k]) => k === x.region && k !== 'HH') : x.region === undefined), 'natur: außerhalb Hamburgs eine region – danach filtert das Programm');
    const fehler = [];
    const sauber = naturBereinigen(n, fehler);
    check(!fehler.length && sauber && sauber.length === ziele.length && naturIdeen(sauber, katalog).length === ziele.filter((x) => !x.idee).length,
      `die App übernimmt alle Naturziele${fehler.length ? `: ${fehler.slice(0, 3).join(' | ')}` : ''}`);
  }
}

// Die IMDb Top 250 (von Hand aktualisiert, siehe README).
if (existsSync(path.join(ORDNER, 'filme.json'))) {
  const fd = lies('filme.json');
  if (fd) {
    const filme = istListe(fd.filme) ? fd.filme : [];
    check(fd.version === 1 && /^\d{4}-\d{2}-\d{2}$/.test(fd.stand || '') && text(fd.quelle) && filme.length === 250,
      `filme.json: version 1, stand, quelle und 250 Filme (${filme.length})`);
    check(filme.every((f, i) => f && f.platz === i + 1), 'filme.json: Platz 1 bis 250 der Reihe nach');
    alle(filme, (f) => text(f.titel) && Number.isInteger(f.jahr) && f.jahr >= 1900 && f.jahr <= 2030, 'filme: Titel und Jahr');
    alle(filme, (f) => istListe(f.genre) && f.genre.length > 0 && f.genre.every(text), 'filme: mindestens ein Genre');
    alle(filme, (f) => text(f.beschreibung) && f.beschreibung.length >= 30 && f.beschreibung.length <= 200, 'filme: Beschreibung mit 30–200 Zeichen');
    alle(filme, (f) => f.laenge === undefined || (Number.isInteger(f.laenge) && f.laenge > 30 && f.laenge < 600), 'filme: Länge in Minuten');
    alle(filme, (f) => (f.wertung === undefined || (typeof f.wertung === 'number' && f.wertung >= 1 && f.wertung <= 10))
      && (f.stimmen === undefined || Number.isInteger(f.stimmen)) && (f.schluessel === undefined || /^f:[a-z0-9-]{3,90}$/.test(f.schluessel)), 'filme: Bewertung 1–10, Stimmen, Schlüssel f:…');
    const ids = filme.map((f) => f.imdb).filter((x) => x !== undefined);
    check(ids.every((x) => /^tt\d{6,10}$/.test(x)) && new Set(ids).size === ids.length, 'filme: IMDb-IDs gültig und einmalig');
    const fehler = [];
    const sauber = filmeBereinigen(fd, fehler);
    check(!fehler.length && sauber && sauber.filme.length === filme.length, 'die App übernimmt alle Filme');
  }
}

// Die Ortsliste des Laufs (nur seine Hilfe – die App liest sie nicht).
if (existsSync(path.join(ORDNER, 'orte.json'))) {
  const o = lies('orte.json');
  if (o) {
    check(o.version === 1 && o.orte && typeof o.orte === 'object', 'orte.json: version 1 mit orte');
    const schlecht = Object.entries(o.orte || {}).filter(([, g]) => !geoOk(g)).map(([k]) => k);
    check(!schlecht.length, `orte.json: jede Angabe ist [Breite, Länge] in Deutschland${schlecht.length ? ` – nicht bei: ${schlecht.slice(0, 5).join(', ')}` : ''}`);
  }
}

// Was dem Lauf leicht entgeht, ohne dass die Datei falsch wäre – darum nur ein Hinweis: Am 1.1.2027 fehlte vielen
// Häusern der ganze Februar, Reihen endeten genau dort, wo der vorige Zeitraum aufgehört hatte, und einige Häuser
// (Ohnsorg, Opernloft, JazzHall …) waren ganz verschwunden.
if (p && istListe(p.termine) && echtesDatum(p.von || '') && echtesDatum(p.bis || '')) {
  const aufBuehnen = (termine) => termine.filter((t) => t && !istOnline(t) && t.kategorie !== 'Kino' && text(t.ort) && istListe(t.daten));
  // „Kammerspiele, Theater Lübeck“ zählt zum Theater Lübeck, „Logo, Grindelallee“ zum Logo.
  const hausVon = (ort) => (ort.match(/Theater Lübeck|Theater Lüneburg/) || [ort.split(/[,(]/)[0].trim()])[0];
  const vorOrt = aufBuehnen(p.termine);
  const vorn = plusTage(p.von, 27);
  const hinten = plusTage(p.bis, -20);
  const haeuser = new Map();
  for (const t of vorOrt) {
    const haus = hausVon(t.ort);
    const h = haeuser.get(haus) || { vorn: new Set(), hinten: 0 };
    for (const d of t.daten) {
      if (d >= p.von && d <= vorn) h.vorn.add(d);
      else if (d >= hinten && d <= p.bis) h.hinten += 1;
    }
    haeuser.set(haus, h);
  }
  const leer = [...haeuser].filter(([, h]) => h.vorn.size >= 4 && !h.hinten).sort((a, b) => b[1].vorn.size - a[1].vorn.size);
  if (leer.length) {
    console.log(`HINWEIS In den letzten drei Wochen ohne Termin: ${leer.map(([n, h]) => `${n} (davor ${h.vorn.size} Tage)`).join(', ')} – stimmt das, oder fehlt der Spielplan?`);
  }
  const davor = vorigerStand((alt) => alt.von !== p.von);
  if (davor && istListe(davor.termine)) {
    const jetzt = new Set([...vorOrt, ...(istListe(p.laufend) ? p.laufend : [])].map((t) => hausVon(t.ort || '')));
    const weg = new Map();
    for (const t of aufBuehnen(davor.termine)) {
      if (['Markt', 'Fest & Saisonal'].includes(t.kategorie) || jetzt.has(hausVon(t.ort))) continue;
      weg.set(hausVon(t.ort), new Set([...(weg.get(hausVon(t.ort)) || []), ...t.daten]));
    }
    const fehlen = [...weg].filter(([, tage]) => tage.size >= 3).sort((a, b) => b[1].size - a[1].size);
    if (fehlen.length) {
      console.log(`HINWEIS Im vorigen Programm dabei, jetzt ohne einen einzigen Termin: ${fehlen.map(([n, tage]) => `${n} (davor ${tage.size} Tage)`).join(', ')} – stimmt das, oder fehlt der Spielplan?`);
    }
  }
  const abgerissen = vorOrt.filter((t) => {
    const d = t.daten.filter((x) => x <= p.bis).sort();
    if (d.length < 3 || d.at(-1) > plusTage(p.bis, -14)) return false;
    const woche = (a, b) => b === plusTage(a, 7) || b === plusTage(a, 14);
    return woche(d.at(-2), d.at(-1)) && woche(d.at(-3), d.at(-2));
  });
  if (abgerissen.length) {
    console.log(`HINWEIS Reihen, die vor dem Ende des Zeitraums aufhören: ${abgerissen.map((t) => `${t.titel} (bis ${t.daten.at(-1)})`).join(', ')} – weiterführen, wenn die Quelle neue Termine nennt.`);
  }
}

console.log(`${fails ? 'FEHLER' : 'Alles gut'}: ${oks} von ${oks + fails} Prüfungen bestanden.`);
process.exit(fails || !oks ? 1 : 0);
