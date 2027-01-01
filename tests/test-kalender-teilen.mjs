/*
 * Google Kalender teilen (js/kalender-teilen.js, js/kalender-seite.js,
 * js/ansicht-teilen.js): Kim ist eingeladen und zeigt Tobi, wann sie belegt
 * ist – freiwillig, bis sie es beendet.
 *
 * Geprüft wird der ganze Weg: Schalter, Google (nachgestellt), zurück über
 * kalender.html in die App; was Tobi sieht und Jo nicht; abgelehnt, ohne
 * Netz, auf einem Gerät, das den Antrag nicht kennt (iPhone); getrennt, zu
 * alt, ausgeschaltet – auch ohne Netz. Und: Ohne Client-ID steht nichts da.
 */
import { oeffne, fakeServer, testProgramm, APP_URL, MO, DI, MI } from './hilfe.mjs';

const server = fakeServer();
const KUNDE = 'test-kunde.apps.googleusercontent.com';
const A = await oeffne({ tag: MO, server, google: KUNDE });
const { check } = A;
let versatz = await A.page.evaluate(() => Date.now()) - Date.now();
server.jetzt = () => new Date(Date.now() + versatz).toISOString();
const raum = () => [...server.raeume.values()][0];
const beim = (name) => raum().personen.find((p) => p.name === name);
const rufe = (name) => server.aufrufe.filter((a) => a.name === name);
async function bis(fn, ms = 6000) {
  for (const ende = Date.now() + ms; Date.now() < ende;) {
    if (fn()) return true;
    await new Promise((f) => { setTimeout(f, 40); });
  }
  return false;
}
const steht = (x, sel, text, ms = 6000) => x.page.waitForFunction(({ s, t }) => {
  const el = document.querySelector(s);
  return Boolean(el) && el.innerText.includes(t);
}, { s: sel, t: text }, { timeout: ms }).then(() => true, () => false);
async function zurueck(x) {
  const n = server.aufrufe.length;
  await x.page.evaluate(() => document.dispatchEvent(new window.Event('visibilitychange')));
  if (!server.offline) await bis(() => server.aufrufe.length > n);
  await x.page.waitForTimeout(250);
}
const schalter = (x) => x.page.locator('#e-kalender [data-aktion="kalender-schalter"]');
const an = async (x) => (await schalter(x).getAttribute('aria-checked')) === 'true';
const netz = (x) => { server.offline = false; return x.page.evaluate(() => window.dispatchEvent(new window.Event('online'))); };

// Kims Kalender: heute 9–17 und 19–20:30, morgen frei, Mittwoch ganzer Tag.
server.google = () => ({ z: { [MO]: [[540, 1020], [1140, 1230], [2880, 4320]] } });
/** Google: fragt nach und schickt zurück. */
let google = (u) => `${u.searchParams.get('redirect_uri')}?state=${u.searchParams.get('state')}&code=code-1&scope=x`;
const beiGoogle = [];
const mitGoogle = (x) => x.ctx.route('https://accounts.google.com/**', (route) => {
  const u = new URL(route.request().url());
  beiGoogle.push(u);
  return route.fulfill({ status: 302, headers: { location: google(u) } });
});

// --- Tobi lädt ein, Kim und Jo sind dabei
await A.reiter('wir');
await A.page.fill('#wir-name', 'Tobi');
await A.page.click('[data-aktion="starten"]');
const code = (await A.page.locator('#einladungslink').inputValue()).split('#einladung=')[1];
const dabei = async (name, mehr = {}) => {
  const x = await oeffne({ tag: MO, server, hash: `einladung=${code}`, browser: A.browser, google: KUNDE, ...mehr });
  await mitGoogle(x);
  await x.page.fill('#wir-name', name);
  await x.page.click('[data-aktion="beitreten"]');
  await steht(x, '#ansicht', `${name} (du)`);
  return x;
};
const [B, C] = await Promise.all([dabei('Kim'), dabei('Jo', { google: '' })]);

// --- Nicht eingerichtet: nichts davon zu sehen
await C.reiter('wir');
check(await C.page.locator('#wir-kalender-teilen').count() === 0, 'ohne Client-ID steht in „Wir“ nichts vom Kalender');
await C.einstellungen();
check(await C.page.locator('#e-kalender').count() === 0 && await C.page.locator('#e-teilen').count() === 1, '… und in den Einstellungen auch nicht');

// --- Kim: das Angebot, von selbst passiert nichts
await B.reiter('wir');
check((await B.page.locator('#wir-kalender-teilen').innerText()).trim() === 'Google Kalender mit Tobi teilen', 'Kim: in „Wir“ das Angebot');
await B.page.click('[data-aktion="kalender-oeffnen"]');
const text = await B.page.locator('#e-kalender').innerText();
check(!(await an(B)) && text.includes('Tobi sieht dann, wann du Zeit hast.') && text.includes('nicht, was du vorhast') && text.includes('Ausschalten löscht'), '… es führt zum Schalter: aus, mit dem, was dann passiert');
await A.einstellungen();
check(await A.page.locator('#e-kalender').count() === 0, 'beim Gastgeber gibt es den Schalter nicht');
check(!rufe('freizeit_kalender_antrag').length && !beiGoogle.length, 'ohne Tipp geht nichts raus');

// --- Ohne Netz: geht nicht, mit einem Satz
server.offline = true;
await schalter(B).click();
check(await steht(B, '#e-kalender [role="alert"]', 'Dafür braucht es Netz') && !(await an(B)) && !beiGoogle.length, 'ohne Netz: ein Satz, dass es Netz braucht – der Schalter bleibt aus');
await netz(B);
await zurueck(B);

// --- Bei Google abgebrochen
google = (u) => `${u.searchParams.get('redirect_uri')}?state=${u.searchParams.get('state')}&error=access_denied`;
await schalter(B).click();
check(await steht(B, '#kalender-seite', 'Du hast bei Google abgebrochen. Geteilt wird nichts.') && !beim('Kim').kalender, 'bei Google abgebrochen: kalender.html sagt es, geteilt wird nichts');
const g = beiGoogle[0].searchParams;
check(beiGoogle[0].pathname === '/o/oauth2/v2/auth' && g.get('client_id') === KUNDE && g.get('scope') === 'https://www.googleapis.com/auth/calendar.freebusy' && g.get('response_type') === 'code'
  && g.get('access_type') === 'offline' && g.get('prompt') === 'consent' && /^.{64}$/.test(g.get('state')) && g.get('redirect_uri') === new URL('kalender.html', APP_URL).href,
'zu Google: nur das Recht auf belegt/frei, dauerhaft, zurück auf kalender.html');
await B.page.click('#kalender-seite a');
await steht(B, '#ansicht', 'Kim (du)');
check(B.page.url().endsWith('#wir'), '„Zurück zu Freizeit“ führt zu „Wir“');

// --- Der Server sagt nein (Häkchen fehlt)
google = (u) => `${u.searchParams.get('redirect_uri')}?state=${u.searchParams.get('state')}&code=code-1`;
const echt = server.google;
server.google = () => ({ fehler: 'Bei Google war das Häkchen nicht gesetzt.' });
await B.einstellungen();
await schalter(B).click();
check(await steht(B, '#kalender-seite', 'Bei Google war das Häkchen nicht gesetzt.') && !B.page.url().includes('code='), 'lehnt der Server ab, steht sein Satz da; der Code bleibt nicht in der Adresse');
server.google = echt;
await B.page.click('#kalender-seite a');
await steht(B, '#ansicht', 'Kim (du)');

// --- Verbunden: von selbst zurück in die App
await B.einstellungen();
await schalter(B).click();
check(await steht(B, '#wir-kalender-teilen', 'Tobi sieht auch, wann du laut Google Kalender belegt bist. Beenden'), 'Ja bei Google: ohne weitere Frage zurück in „Wir“, dort steht, dass es an ist');
check(rufe('freizeit-kalender').at(-1).p.code === 'code-1' && await B.page.evaluate(() => localStorage.getItem('freizeit.kalender.antrag')) === null, '… der Code ging an die Edge Function, der Antrag ist vergessen');
await B.einstellungen();
check(await an(B) && (await schalter(B).innerText()).includes('An. Zuletzt bei Google nachgesehen: gerade eben'), 'der Schalter ist an');

// --- Tobi sieht, wann Kim Zeit hat; Jo nicht
await A.reiter('wir');
await zurueck(A);
check(await steht(A, '#wir-zeiten', 'Kim') && (await A.page.locator('#wir-zeiten summary').innerText()).replace(/\s+/g, ' ').includes('Kim belegt bis 17:00'), 'Tobi: „Wann sie Zeit haben“ – Kim, belegt bis 17:00 (es ist 10 Uhr)');
await A.page.click('#wir-zeiten summary');
const tage = (await A.page.locator('#wir-zeiten li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
check(tage.length === 7 && tage[0].endsWith('belegt 09:00–17:00, 19:00–20:30') && tage[1].endsWith('frei') && tage[2].endsWith('ganzen Tag belegt'), `aufgeklappt die Tage: ${tage.slice(0, 3).join(' | ')}`);
await zurueck(A);
check(await A.page.locator('#wir-zeiten details[open]').count() === 1, '… und es bleibt beim Abgleich aufgeklappt');
await zurueck(C);
const beiJo = JSON.stringify(await C.gespeichert());
check(!beiJo.includes('"kalender":') && !beiJo.includes('Kim'), 'Jo bekommt davon nichts');

const p = testProgramm();
const probe = (id, datum, zeit, ende) => ({ id, titel: `Probe ${id}`, daten: [datum], zeit, ende, kategorie: 'Bühne', ort: 'Haus', region: 'HH', preis: '10 €', beschreibung: 'x' });
p.termine = [probe('passt-nicht', MO, '19:30', '21:00'), probe('passt', DI, '19:30', '21:00'), probe('ganz-zu', MI, '19:30', '21:00')];
await A.datenTauschen(p);
const zeile = async (tag, titel) => {
  await A.zeigeTag(tag);
  return (await A.page.locator(`#tag-${tag} .karte`, { hasText: titel }).locator('.zeit-hinweis').allInnerTexts()).join('|');
};
check(await zeile(MO, 'Probe passt-nicht') === 'Kim ist da schon verplant' && await zeile(DI, 'Probe passt') === '✓ Kim hat da Zeit'
  && await zeile(MI, 'Probe ganz-zu') === 'Kim ist da schon verplant', 'an den Terminen steht, ob Kim Zeit hat');

// --- Zu alt: keine geratenen Zeiten
beim('Kim').kalender.stand = new Date(Date.parse(server.jetzt()) - 25 * 3600000).toISOString();
await A.reiter('wir');
await zurueck(A);
check(await steht(A, '#wir-zeiten', 'seit über einem Tag nichts Neues') && await A.page.locator('#wir-zeiten li').count() === 0, 'über einen Tag alt: Tobi sieht keine Zeiten mehr, nur dass nichts Neues kam');

// --- Google hat getrennt
beim('Kim').kalender = { fehler: 'getrennt' };
await zurueck(A);
check(await steht(A, '#wir-zeiten', 'Verbindung zu Google beendet'), 'getrennt: Tobi sieht, dass die Verbindung beendet ist');
await B.reiter('wir');
await zurueck(B);
check(await steht(B, '#wir-kalender-teilen', 'Neu verbinden'), '… und Kim den Weg zum Neuverbinden');
await B.page.click('[data-aktion="kalender-oeffnen"]');
await B.page.click('[data-aktion="kalender-verbinden"]');
check(await steht(B, '#wir-kalender-teilen', 'Beenden') && Boolean(beim('Kim').kalender.z), 'neu verbunden');

// --- Ausschalten ohne Netz: gemerkt, auch über ein Neuladen
server.offline = true;
await B.page.click('[data-aktion="kalender-beenden"]');
check(await steht(B, '#wir-kalender-teilen', 'nicht mehr geteilt, sobald Netz da ist'), 'ausschalten ohne Netz: Die App sagt, dass es noch aussteht');
await B.page.reload({ waitUntil: 'networkidle' });
await B.einstellungen();
check(!(await an(B)) && (await schalter(B).innerText()).includes('Bis dahin sieht Tobi die Zeiten noch') && Boolean(beim('Kim').kalender), '… auch nach dem Neuladen');
await netz(B);
check(await bis(() => !beim('Kim').kalender) && await steht(B, '#e-kalender', 'Tobi sieht dann, wann du Zeit hast.'), 'wieder Netz: Der Server löscht es von selbst, alles steht wie am Anfang');
await zurueck(B);
check(rufe('freizeit_kalender_aus').filter((a) => a.p).length >= 1 && !(await B.gespeichert()).gemeinsam.kalenderAus, '… und nichts bleibt offen');
await zurueck(A);
check(await A.page.locator('#wir-zeiten').count() === 0, 'bei Tobi ist der Abschnitt weg');

// --- Ein Fenster, das den Antrag nicht kennt: erst fragen
let ziel = '';
google = (u) => { ziel = `${u.searchParams.get('redirect_uri')}?state=${u.searchParams.get('state')}&code=code-2`; return `${APP_URL}#wir`; };
await schalter(B).click();
await bis(() => ziel);
await C.page.goto(ziel, { waitUntil: 'networkidle' });
check(await steht(C, '#kalender-seite', 'Kim, deinen Kalender mit Tobi teilen?') && !beim('Kim').kalender, 'kennt das Fenster den Antrag nicht (iPhone), fragt die Seite erst, wer da mit wem teilt');
server.offline = true;
await C.page.click('#ja');
check(await steht(C, '#kalender-seite', 'Keine Verbindung'), 'ohne Netz: „Noch einmal versuchen“');
server.offline = false;
await C.page.click('#nochmal');
check(await steht(C, '#kalender-seite', 'Verbunden') && Boolean(beim('Kim').kalender), '… dann ist es verbunden');

// --- Ein Server, der es noch nicht kann: Das Ausschalten bleibt liegen, der Rest läuft
server.ohneKalender = true;
await B.page.goto(`${APP_URL}#wir`, { waitUntil: 'networkidle' });
await B.page.reload({ waitUntil: 'networkidle' });
await steht(B, '#wir-kalender-teilen', 'Beenden');
await B.page.click('[data-aktion="kalender-beenden"]');
await B.page.waitForTimeout(400);
check((await B.gespeichert()).gemeinsam.kalenderAus === true && server.aufrufe.at(-1).name !== 'freizeit_kalender_aus', 'kennt der Server es nicht: Der Abgleich läuft weiter');
server.ohneKalender = false;

await B.ende({ schliessen: false });
await C.ende({ schliessen: false });
await A.ende();
