/*
 * Standort teilen (js/standort-teilen.js, js/ansicht-teilen.js): Kim ist
 * eingeladen und teilt Tobi ihren Standort – freiwillig, bis sie es beendet.
 *
 * Geprüft wird, was dabei zählt: Von selbst passiert nichts, und wer ablehnt,
 * teilt nichts. Tobi sieht Kim unter „Wir“ und auf der Karte, Jo nie. Kim
 * sieht, dass es an ist, und kann jederzeit aufhören. Aufgefrischt wird bei
 * offener App, ohne Netz nachgereicht (mit seinem Alter), auch das Beenden.
 * Dazu: zweites Gerät, ein Browser, der jedes Mal neu fragt (iPhone), ein
 * Gerät ohne Standort, Herausnehmen, ein Server, der es noch nicht kann.
 *
 * Der Standort des Browsers ist nachgestellt (setGeolocation), der Server
 * nachgebaut (hilfe.mjs) – seine Uhr geht mit der festen Uhr der App mit.
 */
import { oeffne, fakeServer, MO } from './hilfe.mjs';

const server = fakeServer();
let versatz = 0;
server.jetzt = () => new Date(Date.now() + versatz).toISOString();

const A = await oeffne({ tag: MO, server });
const { check } = A;
versatz = await A.page.evaluate(() => Date.now()) - Date.now();

const rufe = () => server.aufrufe.filter((a) => a.name === 'freizeit_standort').map((a) => a.p);
const raum = () => [...server.raeume.values()][0];
const beim = (name) => raum().personen.find((p) => p.name === name);
/** Bis etwas beim Server angekommen ist (oder nicht – dann false). */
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
const weg = (x, sel, ms = 6000) => x.page.waitForFunction((s) => !document.querySelector(s), sel, { timeout: ms }).then(() => true, () => false);
/** Die Zeit vergeht: auf allen offenen Geräten und beim Server. */
async function vergehen(minuten, ...geraete) {
  versatz += minuten * 60000;
  for (const x of geraete) await x.page.evaluate((m) => window.__uhrVor(m), minuten);
}
/** Neu laden, ohne dass die feste Uhr der App zurückspringt – die anderen Geräte und der Server gehen mit. */
async function neuLaden(x, ...andere) {
  await x.page.evaluate(() => {
    const d = new Date(Date.now() + 60000);
    const zwei = (n) => String(n).padStart(2, '0');
    localStorage.setItem('__testtag', `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`);
    localStorage.setItem('__testzeit', `${zwei(d.getHours())}:${zwei(d.getMinutes())}`);
  });
  await x.page.reload({ waitUntil: 'networkidle' });
  await vergehen((await x.page.evaluate(() => Date.now()) - Date.now() - versatz) / 60000, ...andere);
}
/** Zurück in die App: Dann misst sie nach und gleicht ab – und fertig, wenn der Abgleich durch ist. */
async function zurueck(x) {
  const n = server.aufrufe.length;
  await x.page.evaluate(() => document.dispatchEvent(new window.Event('visibilitychange')));
  if (!server.offline) await bis(() => server.aufrufe.length > n);
  await x.page.waitForTimeout(250);
}
const ort = (x, latitude, longitude, accuracy = 28) => x.ctx.setGeolocation({ latitude, longitude, accuracy });
/**
 * Zählt mit, wie oft die App das Gerät nach seinem Standort fragt. Ohne den
 * Zwischenspeicher des Browsers (maximumAge): Der geht nach der echten Uhr –
 * hier vergehen Stunden in Sekunden.
 */
const zaehlen = () => {
  const echt = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
  window.__gemessen = 0;
  Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
    configurable: true,
    value: (ja, nein, o) => { window.__gemessen++; return echt(ja, nein, { ...o, maximumAge: 0 }); },
  });
};
const gemessen = (x) => x.page.evaluate(() => window.__gemessen);
const schalter = (x) => x.page.locator('#e-teilen [data-aktion="teilen-schalter"]');
const an = async (x) => (await schalter(x).getAttribute('aria-checked')) === 'true';
const teilt = async (x) => (await x.gespeichert()).gemeinsam.teilt;

// --- Tobi lädt ein, Kim und Jo sind dabei
await A.reiter('wir');
await A.page.fill('#wir-name', 'Tobi');
await A.page.click('[data-aktion="starten"]');
const code = (await A.page.locator('#einladungslink').inputValue()).split('#einladung=')[1];
const dabei = async (name) => {
  const x = await oeffne({ tag: MO, server, hash: `einladung=${code}`, browser: A.browser });
  await x.ctx.addInitScript(zaehlen);
  await x.page.fill('#wir-name', name);
  await x.page.click('[data-aktion="beitreten"]');
  await steht(x, '#ansicht', `${name} (du)`);
  await x.page.reload({ waitUntil: 'networkidle' }); // ab hier zählt die Attrappe mit
  return x;
};
const [B, C] = await Promise.all([dabei('Kim'), dabei('Jo')]);

// --- Von selbst passiert nichts
await B.reiter('wir');
check((await B.page.locator('.wir-kopf .wer-sieht').innerText()) === 'Tobi sieht deine Haken und wann du zuletzt in der App warst.'
  && (await B.page.locator('#wir-teilen').innerText()).trim() === 'Standort mit Tobi teilen', 'Kim, nichts geteilt: oben in „Wir“ das Angebot, sonst alles wie vorher');
await B.page.click('[data-aktion="teilen-oeffnen"]');
check(!(await an(B)) && (await schalter(B).innerText()).includes('Mit Tobi teilen') && (await schalter(B).innerText()).includes('Tobi sieht dann auf der Karte, wo du bist.'),
  '… es führt zum Schalter in den Einstellungen – der ist aus und sagt, was dann passiert');
const fussnote = await B.page.locator('#e-teilen .e-unter').innerText();
check(fussnote.startsWith('Nur Tobi sieht ihn') && fussnote.includes('keinen Verlauf') && fussnote.includes('im Hintergrund darf eine Web-App das nicht') && fussnote.includes('Ausschalten löscht ihn'),
  '… darunter: wer ihn sieht, kein Verlauf, nur bei offener App, Ausschalten löscht ihn');
await A.einstellungen();
check(await A.page.locator('#e-teilen').count() === 0, 'beim Gastgeber gibt es den Schalter nicht – er teilt mit niemandem');
await A.reiter('wir');
check(await A.page.locator('#wir-standorte, #wir-teilen').count() === 0, '… und solange niemand teilt, steht bei ihm nichts davon');
check(await gemessen(B) === 0 && await gemessen(C) === 0 && rufe().length === 0, 'ohne Tipp fragt die App das Gerät nicht nach dem Standort und schickt nichts');

// --- Abgelehnt: Es bleibt aus
await schalter(B).click();
check(await steht(B, '#e-teilen [role="alert"]', 'nicht freigegeben') && !(await an(B)) && rufe().length === 0 && !(await teilt(B)),
  'Kim lehnt die Frage des Browsers ab: Der Schalter bleibt aus, mit einem Satz, wie es doch geht – beim Server kommt nichts an');

// --- Eingeschaltet
await B.ctx.grantPermissions(['geolocation']);
await ort(B, 53.5503412, 9.9937188);
await schalter(B).click();
check(await steht(B, '#e-teilen', 'An. Zuletzt geschickt: gerade eben') && await an(B) && await B.page.locator('#e-teilen [role="alert"]').count() === 0,
  'mit Erlaubnis: der Schalter ist an, „Zuletzt geschickt: gerade eben“');
const erster = rufe()[0];
check(rufe().length === 1 && erster.p_neu === true && erster.p_standort.geo.join() === '53.55034,9.99372' && erster.p_standort.genau === 28 && erster.p_standort.alter <= 2 && !('p_schluessel' in erster),
  'beim Server: ein Aufruf, als neu eingeschaltet, auf fünf Stellen, mit Genauigkeit und Alter');
await B.reiter('wir');
check((await B.page.locator('#wir-teilen').innerText()).includes('Tobi sieht auch deinen Standort (zuletzt: gerade eben). Beenden'), 'oben in „Wir“ sieht Kim, dass es an ist, und kann es beenden');

// --- Tobi sieht sie, Jo nicht
await zurueck(A);
check(await steht(A, '#wir-standorte', 'Kim') && (await A.page.locator('#wir-standorte').innerText()).includes('gerade eben') && await A.page.locator('#wir-standorte .standort-zeile').count() === 1,
  'Tobi: „Wo sie sind“ in „Wir“, mit Kim und „gerade eben“');
await zurueck(C);
const beiJo = JSON.stringify(await C.gespeichert());
check(!beiJo.includes('53.55034') && !beiJo.includes('"standort":{') && !beiJo.includes('Kim'), 'Jo bekommt davon nichts, auch nicht im Speicher der App');

await A.ctx.grantPermissions(['geolocation']);
await ort(A, 53.5727, 10.0880);
await A.einstellungen();
await A.page.click('[data-aktion="standort-geraet"]');
await steht(A, '#e-standort', 'Dein Standort');
await A.reiter('wir');
check((await A.page.locator('#wir-standorte').innerText()).includes('gerade eben · 6,7 km von deinem Standort'), 'mit eigenem Bezugspunkt steht dabei, wie weit weg Kim ist');
check(!server.aufrufe.some((a) => JSON.stringify(a.p || {}).includes('53.5727')) && rufe().length === 1, '… Tobis eigener Standort geht dafür nicht an den Server');

await A.page.click('[data-aktion="zum-standort"]');
check(await steht(A, '.leaflet-popup-content', 'Kim') && (await A.page.locator('.leaflet-popup-content').innerText()).includes('gerade eben, auf 30 m genau'),
  'ein Tipp auf Kim: die Karte, bei ihr, mit offenem Schild – von wann, wie genau');
check((await A.page.locator('.leaflet-popup-content a').getAttribute('href')) === 'https://www.google.com/maps/dir/?api=1&destination=53.55034,9.99372', '… und dem Weg dorthin');
const schild = A.page.locator('.leute-schild');
const mitte = await A.page.evaluate(() => {
  const k = document.querySelector('#landkarte').getBoundingClientRect();
  const p = document.querySelector('.leute-punkt').getBoundingClientRect();
  return [Math.abs(p.x + p.width / 2 - k.x - k.width / 2), Math.abs(p.y + p.height / 2 - k.y - k.height / 2)];
});
check(await schild.count() === 1 && (await schild.innerText()) === 'Kim gerade eben' && mitte[0] < 60 && mitte[1] < 160, `auf der Karte ein Schild „Kim gerade eben“, in der Mitte (${mitte.map(Math.round)})`);
check(await A.page.locator('path.ungefaehr').count() === 0 && await A.page.locator('.lange-her').count() === 0, 'genau und frisch: kein Kreis, nicht blass');

// --- Aufgefrischt, solange die App offen ist – aber nur, wenn es sich lohnt
await vergehen(3, A, B);
await ort(B, 53.5504, 9.9938);
await zurueck(B);
check(rufe().length === 1, 'nach drei Minuten und ein paar Metern: nichts zu schicken');
await vergehen(1, A, B);
await ort(B, 53.5600, 10.0100, 450);
await zurueck(B);
check(rufe().length === 1, 'gemessen wird höchstens alle zwei Minuten');
await vergehen(2, A, B);
await zurueck(B);
check(await bis(() => rufe().length === 2) && !('p_neu' in rufe()[1]) && rufe()[1].p_standort.geo.join() === '53.56,10.01',
  'Kim ist weiter weg: der neue Standort geht raus – ohne „neu“, damit er nichts wieder einschaltet');
await vergehen(4, A, B);
await zurueck(A);
check(await steht(A, '.leute-schild', 'Kim vor 4 Min.') && await A.page.locator('.leaflet-popup-content').count() === 1 && (await A.page.locator('.leaflet-popup-content').innerText()).includes('vor 4 Min., auf 500 m genau'),
  'auf Tobis Karte zieht das Schild mit, die offene Karte daran bleibt offen');
check(await A.page.locator('path.ungefaehr').count() === 1, 'nur auf 450 m genau: ein Kreis drumherum');
await vergehen(200, A, B);
await zurueck(A);
check(await A.page.locator('.leute-pin.lange-her').count() === 1 && (await schild.innerText()).includes('heute, '), 'über drei Stunden her: das Schild wird blasser und sagt die Uhrzeit');

// --- Ohne Netz: gemerkt und nachgereicht, mit seinem Alter
server.offline = true;
await ort(B, 53.5700, 10.0300);
await zurueck(B);
check((await teilt(B)).punkt.geo.join() === '53.57,10.03' && rufe().length === 2, 'ohne Netz misst Kims App weiter und merkt sich den letzten Standort');
await vergehen(40, A, B);
await B.ctx.setGeolocation(null);
await neuLaden(B, A);
check((await teilt(B)).punkt.geo.join() === '53.57,10.03' && rufe().length === 2, '… auch über ein Neuladen');
server.offline = false;
await B.page.evaluate(() => window.dispatchEvent(new window.Event('online')));
check(await bis(() => rufe().length > 2) && rufe()[2].p_standort.geo.join() === '53.57,10.03' && Math.abs(rufe()[2].p_standort.alter - 2430) < 90,
  `wieder Netz: Er geht von selbst raus – als 40 Minuten alt (${rufe()[2]?.p_standort.alter} s)`);
await zurueck(A);
check(/vor 4[01] Min\./.test(await schild.innerText()), '… und so steht er bei Tobi');

// --- Beenden, auch ohne Netz
await B.reiter('wir');
server.offline = true;
const vorBeenden = rufe().length;
await B.page.click('[data-aktion="teilen-beenden"]');
check(await steht(B, '#wir-teilen', 'nicht mehr geteilt, sobald Netz da ist'), 'Beenden ohne Netz: Die App sagt, dass es noch aussteht');
await B.einstellungen();
check(!(await an(B)) && (await schalter(B).innerText()).includes('Bis dahin sieht Tobi noch den letzten'), '… in den Einstellungen ist der Schalter aus, mit demselben Hinweis');
await ort(B, 53.5800, 10.0400);
await vergehen(10, A, B);
const bisher = await gemessen(B);
await zurueck(B);
await B.page.waitForTimeout(300);
check(await gemessen(B) === bisher && (await teilt(B)).punkt === null && Boolean(beim('Kim').standort), '… gemessen wird schon nicht mehr');
server.offline = false;
await B.page.evaluate(() => window.dispatchEvent(new window.Event('online')));
check(await bis(() => !beim('Kim').standort) && rufe().slice(vorBeenden).every((p) => p.p_standort === null), 'wieder Netz: Der Server löscht ihn, und kein neuer kommt an');
await zurueck(B);
check(!(await teilt(B)) && await steht(B, '#e-teilen', 'Tobi sieht dann auf der Karte, wo du bist.'), '… danach steht bei Kim alles wie am Anfang');
await zurueck(A);
check(await weg(A, '.leute-schild') && await A.page.locator('.leaflet-popup-content').count() === 0, 'von Tobis Karte ist sie verschwunden');
await A.reiter('wir');
check(await A.page.locator('#wir-standorte').count() === 0, '… und aus „Wir“ auch');

// --- Das Gerät findet keinen Standort: an, und der erste geht raus
await B.ctx.setGeolocation(null);
await schalter(B).click();
check(await steht(B, '#e-teilen', 'findet gerade keinen Standort') && await an(B) && !beim('Kim').standort, 'findet das Gerät keinen Standort, ist es trotzdem an und sagt das');
await ort(B, 53.5503, 9.9937);
await zurueck(B);
check(await bis(() => beim('Kim').standort) && rufe().at(-1).p_neu === true, '… sobald es einen findet, geht er raus');

// --- Ein zweites Gerät von Kim
await B.aktion('geraet');
const zugang = (await B.page.locator('#geraetlink').inputValue()).split('#')[1];
const B2 = await oeffne({ tag: MO, server, hash: zugang, browser: A.browser });
const uebernehmen = B2.page.locator('#ansicht .knopf.haupt').first();
if (await uebernehmen.count()) await uebernehmen.click();
await steht(B2, '#ansicht', 'Kim (du)');
await B2.einstellungen();
check(await an(B2) && (await schalter(B2).innerText()).includes('An, über ein anderes Gerät von dir') && await B2.page.locator('[data-aktion="teilen-hier"]').count() === 1 && !(await teilt(B2)),
  'auf Kims zweitem Gerät: an, über das andere – selbst schickt es nichts, bis man es will');
await schalter(B2).click();
check(await bis(() => !beim('Kim').standort) && await steht(B2, '#e-teilen', 'Tobi sieht dann auf der Karte, wo du bist.'), 'dort ausgeschaltet: beim Server gelöscht');
await vergehen(10, B, B2);
await ort(B, 53.5900, 10.0500);
await zurueck(B);
check(await steht(B, '#e-teilen', 'Tobi sieht dann auf der Karte, wo du bist.') && !(await teilt(B)) && !beim('Kim').standort,
  '… das erste Gerät hört dann auch auf, statt es wieder einzuschalten');
await B2.ende({ schliessen: false });

// --- Ein Browser, der nach jedem Öffnen neu fragt (iPhone)
await schalter(B).click();
await bis(() => beim('Kim').standort);
await B.ctx.addInitScript(() => {
  Object.defineProperty(navigator.permissions, 'query', { configurable: true, value: async () => ({ state: 'prompt' }) });
});
await B.reiter('programm');
await vergehen(45, A, B);
await neuLaden(B, A);
check(await steht(B, '#teilen-hinweis', 'Dein Standort für Tobi ist nicht mehr frisch') && await gemessen(B) === 0,
  'fragt der Browser jedes Mal neu, misst die App nicht ungefragt – im Programm steht, dass der Standort alt ist');
await B.page.click('#teilen-hinweis [data-aktion="teilen-auffrischen"]');
const frisch = rufe().length;
check(await weg(B, '#teilen-hinweis') && await gemessen(B) === 1 && await bis(() => rufe().at(-1).p_standort.geo.join() === '53.59,10.05') && frisch >= 1,
  'ein Tipp auf „Auffrischen“: gemessen, geschickt, und die Zeile ist weg');
await vergehen(8, B);
await zurueck(B);
check(await gemessen(B) === 2 && await B.page.locator('#teilen-hinweis').count() === 0, '… in dieser Sitzung misst sie danach wieder von selbst');

// --- Ein Server, der freizeit_standort noch nicht kennt: Der Rest geht weiter
server.ohneStandort = true;
await vergehen(8, B);
await ort(B, 53.6000, 10.0600);
await zurueck(B);
const nachher = await B.gespeichert();
check(rufe().at(-1).p_standort.geo.join() === '53.6,10.06' && nachher.gemeinsam.teilt.gesendet.geo.join() === '53.59,10.05' && server.aufrufe.at(-1).name !== 'freizeit_standort',
  'kennt der Server das Teilen nicht: Der Standort bleibt liegen, der Abgleich läuft weiter');
server.ohneStandort = false;

// --- Herausgenommen: vorbei, und wer wieder beitritt, fängt ohne an
await zurueck(A);
const zeile = A.page.locator('.person-zeile').filter({ has: A.page.locator('summary .person', { hasText: /^Kim$/ }) });
await zeile.locator('summary').click();
await zeile.locator('[data-aktion="entfernen"]').click();
await A.page.locator('[data-aktion="entfernen-ja"]').first().click();
await bis(() => !beim('Kim'));
await zurueck(B);
await B.reiter('wir');
check((await B.gespeichert()).gemeinsam.raus === 'weg' && !(await teilt(B)), 'Tobi nimmt Kim heraus: Das Teilen ist damit vorbei');
await B.einstellungen();
check(await B.page.locator('#e-teilen').count() === 0, '… auch der Schalter ist weg');
await B.reiter('wir');
await B.page.click('[data-aktion="wieder-beitreten"]');
await steht(B, '#ansicht', 'Kim (du)');
check((await B.page.locator('#wir-teilen').innerText()).trim() === 'Standort mit Tobi teilen' && !beim('Kim').standort, 'wieder dabei: Geteilt wird erst nach einem neuen Tipp');

await B.ende({ schliessen: false });
await C.ende({ schliessen: false });
await A.ende();
