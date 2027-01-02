/*
 * Die Naturziele auf der Karte (js/natur.js, js/ansicht-natur.js): Flächen und
 * Wege in vier Farben, der Knopf „Natur“, das Schild mit Weg, Bock und
 * „Gemacht“, dieselben Ziele unter „Was immer geht“ mit dem Weg hin und
 * zurück, der Filter „Natur“ im Programm – und was nicht passieren soll: ein Ziel doppelt, ein Schild, das beim
 * Haken zugeht, ein Fehler, wenn die Datei fehlt.
 */
import {
  oeffne, testNatur, testIdeen, fakeServer, MO,
} from './hilfe.mjs';
import {
  naturBereinigen, naturIdeen, wegText, gutMitBahn,
} from '../js/natur.js';
import { ideenBereinigen } from '../js/ideen.js';

const A = await oeffne({ tag: MO, zeit: '10:00' });
const { page, check, reiter, imFilter, gespeichert } = A;

// --- Ohne Browser: die Daten
{
  const fehler = [];
  const roh = testNatur();
  const [wald] = roh.gebiete;
  roh.gebiete.push(
    { ...wald, id: 'Groß' }, { ...wald, id: 'a', art: 'wiese' }, { ...wald, id: 'b', name: '' }, { ...wald, id: 'c', start: [10] },
    { ...wald, id: 'd', flaeche: [[[53, 10], [54, 10]]] }, { ...wald, id: 'e', flaeche: undefined }, null,
    { ...wald, id: 'gut', link: 'javascript:alert(1)', bahn: '20', auto: -5, wo: 'mond', idee: 'Böse' },
  );
  const sauber = naturBereinigen(roh, fehler);
  check(sauber.length === 6 && fehler.length === 7, `kaputte Ziele fallen heraus (${sauber.length} bleiben, ${fehler.length} gemeldet)`);
  const gut = sauber.at(-1);
  check(gut.link === '' && gut.bahn === 0 && gut.auto === 0 && gut.wo === 'hamburg' && gut.idee === '', 'krumme Angaben gelten nicht: Link, Zeiten, Ort, Idee');
  const leer = [];
  check(naturBereinigen(null, leer) === null && naturBereinigen({ version: 2, gebiete: [] }, leer) === null && leer.length === 2, 'keine oder fremde Datei: keine Ziele, eine Meldung');

  const [nordwald, fernheide, , strand] = sauber;
  check(wegText(nordwald) === 'Ab Wandsbek: Bus & Bahn ca. 1 Std. bis „Nordwald Süd“, Auto ca. 25 Min.' && gutMitBahn(nordwald), 'der Weg: gut mit der Bahn – Bus & Bahn steht vorn');
  check(wegText(fernheide) === 'Ab Wandsbek: Auto ca. 55 Min., mit Bus & Bahn viel länger' && !gutMitBahn(fernheide), 'ohne Verbindung: das Auto, und dass es sonst viel länger dauert');
  check(wegText(strand) === 'Ab Wandsbek: Auto ca. 1 Std., Bus & Bahn ca. 1:30 Std. bis „Strand“' && !gutMitBahn(strand), 'lange Fahrt mit der Bahn: das Auto steht vorn');

  const katalog = ideenBereinigen(testIdeen());
  const ideen = naturIdeen(sauber, katalog);
  check(ideen.length === 5 && ideen.every((x) => x.naturziel) && !ideen.some((x) => x.schluessel === 'i:timmendorf'),
    'was der Katalog kennt, bekommt keine zweite Idee – alles andere eine eigene');
  check(ideen.map((x) => `${x.schluessel} ${x.kat}`).join() === 'i:bachweg natur,i:kleinmoor natur,i:nordwald natur,i:fernheide ausflug,i:gut natur',
    `in Hamburg bei „Natur & Draußen“, außerhalb bei „Ausflüge“, die nahen zuerst, ohne Fahrzeit zuletzt (${ideen.map((x) => x.schluessel).join()})`);
  const wald2 = ideen.find((x) => x.schluessel === 'i:nordwald');
  check(wald2.titel === 'Nordwald' && wald2.kostenlos && wald2.anreise.startsWith('Ab Wandsbek: Bus & Bahn') && wald2.orte[0].geo[0] === 53.64
    && !ideen.find((x) => x.schluessel === 'i:fernheide').kostenlos, 'mit Titel, Anreise und Einstieg; „kostet“ zählt');
  check(naturIdeen(sauber, []).some((x) => x.schluessel === 'i:timmendorf'), 'fehlt die Idee im Katalog, springt das Ziel selbst ein – unter demselben Schlüssel');
}

// --- Auf der Karte
const natur = (fn, arg) => page.evaluate(async ({ f, a }) => (await import('./js/ansicht-natur.js'))[f](a), { f: fn, a: arg });
const landkarte = (fn, arg) => page.evaluate(async ({ f, a }) => (await import('./js/ansicht-landkarte.js'))[f](a), { f: fn, a: arg });
const zahl = () => natur('naturZahl');
/** Die sichtbare Form eines Ziels – an ihr oder an ihrem Griff hängt der Name. */
const form = (art) => page.locator(`path.natur.${art}:not(.natur-punkt)`);
const stil = (ort, was) => ort.evaluate((el, w) => window.getComputedStyle(el)[w], was);
const schild = page.locator('.leaflet-popup .natur-schild');
const knopf = page.locator('.natur-knopf');
const ruhe = () => page.waitForTimeout(300);

await reiter('karte');
await page.waitForSelector('path.natur', { state: 'attached', timeout: 10000 });
await page.waitForSelector('.leaflet-marker-icon');
const marker = await landkarte('markerZahl');
check(await zahl() === 5 && await knopf.getAttribute('aria-pressed') === 'true', 'von Anfang an: alle fünf Ziele, der Knopf „Natur“ ist an');
check((await page.locator('#natur-legende li').allInnerTexts()).join() === 'Wald,Heide,Moor,Wasser' && (await page.locator('#natur-fuss').innerText()).includes('Gestrichelt: besser mit dem Auto'),
  'daneben, welche Farbe was ist – und unter der Karte, was gestrichelt heißt');
const farben = await page.evaluate(() => {
  const s = window.getComputedStyle(document.documentElement);
  const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  return Object.fromEntries(['wald', 'heide', 'moor', 'wasser'].map((k) => [k, rgb(s.getPropertyValue(`--natur-${k}`).trim())]));
});
check(new Set(Object.values(farben)).size === 4 && await stil(form('wald'), 'stroke') === farben.wald && await stil(form('heide'), 'stroke') === farben.heide
  && await stil(form('wasser').first(), 'stroke') === farben.wasser, 'jede Gruppe hat ihre eigene Farbe');
check(await stil(form('wald'), 'strokeDasharray') === 'none' && await stil(form('heide'), 'strokeDasharray') !== 'none', 'gut mit der Bahn ist durchgezogen, besser mit dem Auto gestrichelt');
check(await page.locator('path.natur-punkt.moor').count() === 1 && await page.locator('path.natur-punkt').count() === 1, 'nur das winzige Moor bekommt einen Punkt, damit man es sieht und trifft');
const kiste = await page.locator('.natur-leiste').boundingBox();
const rahmen = await page.locator('#landkarte').boundingBox();
check(kiste.x >= rahmen.x && kiste.x + kiste.width <= rahmen.x + rahmen.width && await page.evaluate(() => document.documentElement.scrollWidth) <= 390
  && (await page.locator('#natur-legende').boundingBox()).x >= rahmen.x, 'Knopf und Legende passen in Handybreite auf die Karte');

// Das Schild
await natur('naturZeigen', 'i:nordwald');
await schild.waitFor();
const text = await schild.innerText();
check(await schild.locator('.pop-ort').innerText() === 'Nordwald' && text.includes('Wald & Park · halber Tag') && text.includes('Aussichtsturm') && text.includes('Bus & Bahn ca. 1 Std. bis „Nordwald Süd“, Auto ca. 25 Min.'),
  'das Schild: Name, Gruppe und Dauer, ein Satz, der Weg');
check(await schild.locator('a', { hasText: 'Route' }).getAttribute('href') === 'https://www.google.com/maps/dir/?api=1&destination=53.64,10.06&travelmode=transit'
  && await schild.locator('a', { hasText: 'Info' }).getAttribute('href') === 'https://example.org/nordwald', 'die Route in Google Maps führt mit Bus & Bahn zum Einstieg, daneben die Quelle');
const waZiel = decodeURIComponent((await schild.locator('a', { hasText: 'WhatsApp' }).getAttribute('href')).split('text=')[1]);
check(waZiel.includes('*Nordwald*') && waZiel.endsWith('#eintrag=i:nordwald') && !waZiel.includes('Wandsbek'), 'und WhatsApp: der Link führt zum Ziel in der App, ohne den Weg ab Wandsbek');
check(await schild.locator('[data-zu-idee="i:nordwald"]').count() === 1, 'daneben der Weg zu „Was immer geht“');
await page.keyboard.press('Escape');
await ruhe();

// Ein echter Tipp auf die Fläche, neben der Mitte (dort könnte ein Marker liegen)
const flaeche = await form('wald').boundingBox();
await page.mouse.click(flaeche.x + flaeche.width * 0.8, flaeche.y + flaeche.height * 0.8);
await schild.waitFor();
check(await schild.locator('.pop-ort').innerText() === 'Nordwald' && await form('wald').evaluate((el) => el.classList.contains('offen')), 'ein Tipp auf die Fläche öffnet das Schild, die Fläche wird kräftiger');

// Bock und „Gemacht“ – das Schild bleibt offen
await schild.locator('[data-bock]').click();
check(await schild.count() === 1 && await schild.locator('[data-bock]').getAttribute('aria-pressed') === 'true' && await page.locator('.natur-zeichen.ich').count() === 1, 'Bock: der Knopf zeigt es, die Fläche trägt dein Herz, das Schild bleibt offen');
await schild.locator('[data-aktion="abhaken"]').click();
check(await schild.count() === 1 && await schild.locator('[data-aktion="abhaken"]').getAttribute('aria-pressed') === 'true' && await form('wald').evaluate((el) => el.classList.contains('gemacht'))
  && (await gespeichert()).abgehakt['i:nordwald'] === MO, '„Gemacht“: abgehakt und gespeichert, die Fläche wird blasser');
await schild.locator('[data-bock]').click();
check(await page.locator('.natur-zeichen.fertig').count() === 1 && await page.locator('.natur-zeichen.ich').count() === 0, 'ohne Bock steht statt des Herzens der Haken');
await schild.locator('[data-aktion="abhaken"]').click();
check(await page.locator('.natur-zeichen').count() === 0 && !(await form('wald').evaluate((el) => el.classList.contains('gemacht'))), 'beides wieder zurück: keine Zeichen mehr');
await schild.locator('[data-bock]').click();

// Aus und an
await knopf.click();
check(await zahl() === 0 && await page.locator('path.natur').count() === 0 && await knopf.getAttribute('aria-pressed') === 'false' && !(await page.locator('#natur-legende').isVisible()) && !(await page.locator('#natur-fuss').isVisible()),
  'der Knopf blendet alles aus, auch Legende und Erklärung');
await ruhe();
check(await page.locator('.leaflet-popup').count() === 0 && await landkarte('markerZahl') === marker, 'das offene Schild geht mit, die Termine bleiben');
await page.reload({ waitUntil: 'networkidle' });
await reiter('karte');
await page.waitForSelector('.leaflet-marker-icon');
check((await gespeichert()).karteNatur === false && await zahl() === 0 && await knopf.getAttribute('aria-pressed') === 'false', 'ausgeblendet bleibt es auch nach dem Neuladen');
await knopf.click();
check(await zahl() === 5 && await page.locator('#natur-legende').isVisible() && await page.locator('.natur-zeichen.ich').count() === 1, 'wieder an – mit dem Herz von vorhin');

// „Nur mit Bock“ gilt auch hier, der Zeitraum nicht
await page.selectOption('#k-raum', 'heute');
await ruhe();
check(await zahl() === 5, 'der Zeitraum ändert an den Naturzielen nichts');
await imFilter(() => page.click('#blatt [data-aktion="karte-bock"]'));
await ruhe();
check(await zahl() === 1 && await landkarte('markerZahl') === 1, '„Nur mit Bock“: nur der Wald – als Fläche und als Marker am Einstieg');
await page.click('.karte-kopf .filterchip[data-chip="karte-bock"]');
await ruhe();
check(await zahl() === 5 && await page.locator('.natur-zeichen.ich').count() === 1, '… und alle wieder da');

// Ein Ziel, das der Katalog kennt: seine Idee, mit dem Weg dorthin zurück
await natur('naturZeigen', 'i:timmendorf');
await schild.waitFor();
check(await schild.locator('.pop-ort').innerText() === 'Ostseestrand' && await schild.locator('.pop-titel').innerText() === 'Timmendorfer Strand' && (await schild.innerText()).includes('Ostsee mit Seebrücke')
  && (await schild.locator('a', { hasText: 'Route' }).getAttribute('href')).endsWith('&travelmode=driving'), 'ein Ziel aus dem Katalog zeigt dessen Titel und Text; besser mit dem Auto, also Route mit dem Auto');
await schild.locator('[data-zu-idee]').click();
await page.waitForSelector('[data-kat="ausflug"][open]');
check(await page.locator('[data-reiter="programm"]').getAttribute('aria-current') === 'page' && await page.locator('[data-kat="ausflug"] .karte', { hasText: 'Timmendorfer Strand' }).isVisible(), '„bei „Was immer geht““ führt zur Idee');
const inKat = (kat, titel) => page.locator(`details[data-kat="${kat}"] .karte`, { hasText: titel });
check(await inKat('natur', 'Nordwald').count() === 1 && await inKat('natur', 'Bachweg').count() === 1 && await inKat('ausflug', 'Fernheide').count() === 1 && await page.locator('details[data-kat] .karte', { hasText: 'Ostseestrand' }).count() === 0,
  'auch die anderen Ziele stehen dort – und was der Katalog schon kennt, nicht doppelt');
check(await page.locator('#abschnitt-wollen .karte', { hasText: 'Nordwald' }).count() === 1, 'mit Bock auch unter „Wollen wir mal“');
const strand = inKat('ausflug', 'Timmendorfer Strand');
check(await strand.locator('[data-aktion="idee-karte"]').count() === 1 && await page.locator('[data-kat="sport"] [data-aktion="idee-karte"]').count() === 0, '„Auf der Karte“ gibt es nur, wo es eine Fläche gibt');
await page.locator('details[data-kat="natur"] > summary').click();
await inKat('natur', 'Bachweg').locator('h3').click();
check((await inKat('natur', 'Bachweg').innerText()).includes('Ab Wandsbek: Bus & Bahn ca. 10 Min. bis „Bach“'), 'aufgeklappt mit Text und Weg');
await inKat('natur', 'Bachweg').locator('[data-aktion="idee-karte"]').click();
await schild.waitFor();
check(await page.locator('[data-reiter="karte"]').getAttribute('aria-current') === 'page' && await schild.locator('.pop-ort').innerText() === 'Bachweg', '„Auf der Karte“ zeigt die Fläche mit ihrem Schild');
await schild.locator('[data-zu-idee]').click();
await page.waitForSelector('[data-kat="natur"][open]');
check(await inKat('natur', 'Bachweg').isVisible(), '… und von dort geht es zurück zur Idee');

// Zoomen, Wege, Tastatur
await reiter('karte');
await page.waitForSelector('path.natur', { state: 'attached' });
await natur('naturZeigen', 'i:kleinmoor');
await schild.waitFor();
await page.waitForTimeout(400);
check(await page.locator('path.natur-punkt').count() === 0 && await page.evaluate(() => document.querySelector('.leaflet-natur-pane').classList.contains('nah')) && Number(await stil(form('moor'), 'fillOpacity')) < 0.2,
  'nah heran braucht das kleine Moor keinen Punkt mehr, und die Füllung ist blass');
await natur('naturZeigen', 'i:bachweg');
await ruhe();
const weg = page.locator('path.natur-linie:not(.fern)');
const griff = page.locator('path.natur-griff', { hasText: 'Bachweg' });
check(parseFloat(await stil(weg, 'strokeWidth')) < 10 && parseFloat(await stil(griff, 'strokeWidth')) >= 20 && await griff.count() === 1 && await schild.locator('.pop-ort').innerText() === 'Bachweg',
  'ein Weg ist eine schmale Linie mit einem breiten, unsichtbaren Griff zum Antippen');
await page.keyboard.press('Escape');
await griff.focus();
await page.keyboard.press('Enter');
await schild.waitFor();
check(await schild.locator('.pop-ort').innerText() === 'Bachweg' && await griff.getAttribute('role') === 'button', 'auch mit der Tastatur: Eingabe öffnet das Schild');
await A.ende({ schliessen: false });

// --- Der Filter „Natur“ im Programm (Tobi, 2.1.2027: „Natur nach entfernung sortiert und da gibt's null Ergebnisse?“)
{
  const P = await oeffne({
    tag: MO, zeit: '10:00', browser: A.page.context().browser(), stand: { version: 2, standort: { art: 'adresse', name: 'Bach', geo: [53.57, 10.07] } },
  });
  const q = P.page;
  const ziele = () => q.$$eval('#natur-ziele .karte h3', (hs) => hs.map((h) => h.textContent));
  const fuss = async () => (await q.locator('#blatt .blatt-fuss .knopf.haupt').innerText()).trim();
  check(await q.locator('#natur-ziele').count() === 0, 'ohne den Filter stehen keine Naturziele im Programm');
  await q.click('#ansicht [data-aktion="filter-auf"]');
  await q.locator('#blatt.offen').waitFor();
  await q.selectOption('#f-kategorie', 'Natur');
  const unten = await fuss();
  const alle = await ziele();
  check(unten === `${alle.length} Naturziele zeigen` && alle.length >= 5, `der Knopf zählt die Naturziele statt „0 Termine“ (${unten})`);
  await q.selectOption('#f-kategorie', '');
  check(/Termine? zeigen$/.test(await fuss()) && (await ziele()).length === 0, 'andere Kategorie: wieder nur Termine');
  await q.selectOption('#f-kategorie', 'Natur');
  await q.click('#blatt [data-filter="kostenlos"]');
  check(!(await ziele()).includes('Fernheide') && (await ziele()).includes('Nordwald'), 'die anderen Filter gelten mit: „kostenlos“ nimmt die Heide weg, die etwas kostet');
  await q.click('#blatt [data-filter="kostenlos"]');
  await q.click('#blatt [data-aktion="umkreis"][data-km="10"]');
  check(JSON.stringify((await ziele()).filter((t) => ['Bachweg', 'Kleines Moor', 'Nordwald', 'Fernheide'].includes(t))) === '["Bachweg","Kleines Moor","Nordwald"]', 'der Umkreis auch – und das Nächste steht oben');
  await q.click('#blatt [data-aktion="umkreis"][data-km="0"]');
  await q.click('#blatt [data-aktion="region"][data-wert="HH"]');
  check(!(await ziele()).includes('Fernheide') && (await ziele()).includes('Bachweg'), 'Region Hamburg: ohne die Ausflüge');
  await q.click('#blatt [data-aktion="region"][data-wert="HH"]');
  await q.click('#blatt [data-aktion="region"][data-wert="LUE"]');
  check(JSON.stringify(await ziele()) === '["Timmendorfer Strand"]', 'Region Lübeck: nur die Ostsee – auch bei einem Ziel aus dem Katalog');
  await q.click('#blatt [data-aktion="region"][data-wert=""]');
  await q.click('#blatt [data-aktion="blatt-zu"]');
  await q.locator('#blatt').waitFor({ state: 'detached' });
  check((await ziele())[0] === 'Bachweg' && (await ziele()).at(-1) === 'Timmendorfer Strand' && (await q.locator('#zaehler').innerText()).startsWith(`${alle.length} Naturziele`)
    && await q.locator('.leer-klein', { hasText: 'Keine Termine' }).count() === 0, 'am Tag: das Nächste zuerst, die Ostsee zuletzt, kein „Keine Termine“');
  const bach = q.locator('#natur-ziele .karte', { hasText: 'Bachweg' });
  await bach.locator('[data-aktion="abhaken"]').click();
  check((await ziele())[0] === 'Bachweg', 'abgehakt bleibt es erst stehen');
  await bach.locator('[data-aktion="planen"]').click();
  check(await q.locator('#natur-ziele .plan-datum').count() === 1 && await q.locator('.plan-datum').inputValue() === MO, 'Einplanen geht dort auf, mit dem Tag, den man ansieht');
  await q.locator('#natur-ziele [data-aktion="plan-speichern"]').click();
  check(await q.locator(`#tag-${MO} .meldung`).count() === 1 && await q.locator(`#tag-${MO} .karte`, { hasText: 'Bachweg' }).count() === 1, 'eingeplant: Meldung und Karte oben am Tag');
  for (const a of ['woche', 'monat']) {
    await q.click(`[data-kal-ansicht="${a}"]`);
    check((await ziele()).at(-1) === 'Bachweg' && (await ziele()).length === alle.length, `${a}: dieselben Ziele, Abgehaktes jetzt hinten`);
  }
  check(await q.evaluate(() => document.documentElement.scrollWidth) <= 390, 'nichts scrollt quer');
  await P.ende({ schliessen: false });
}

// --- Ein geteilter Link zu einem Ziel: seine Idee, von dort auf die Karte
const browser = A.page.context().browser();
const L = await oeffne({ tag: MO, hash: 'eintrag=i:nordwald', stand: { version: 2, karteNatur: false, karteBock: true }, browser });
const geteilt = L.page.locator('details[data-kat="natur"][open] .karte', { hasText: 'Nordwald' });
await geteilt.waitFor();
check(await L.page.locator('[data-reiter="programm"]').getAttribute('aria-current') === 'page', 'ein geteilter Link öffnet die Idee');
if (!await geteilt.locator('[data-aktion="idee-karte"]').isVisible()) await geteilt.locator('h3').click();
await geteilt.locator('[data-aktion="idee-karte"]').click();
await L.page.waitForSelector('.leaflet-popup .natur-schild');
check(await L.page.locator('[data-reiter="karte"]').getAttribute('aria-current') === 'page' && await L.page.locator('.natur-schild .pop-ort').innerText() === 'Nordwald' && (await L.gespeichert()).karteNatur === true && (await L.gespeichert()).karteBock === false,
  '„Auf der Karte“ öffnet das Ziel – auch wenn „Natur“ aus und „Nur mit Bock“ an war');
await L.page.waitForTimeout(400);
const mitte = await L.page.locator('path.natur.wald').boundingBox();
const karte = await L.page.locator('#landkarte').boundingBox();
check(mitte.x >= karte.x && mitte.x + mitte.width <= karte.x + karte.width && mitte.width > karte.width / 4, 'das Ziel steht ganz im Bild');
await L.ende({ schliessen: false });

// --- Ohne die Datei: kein Knopf, sonst alles wie immer
const O = await oeffne({ tag: MO, natur: null, browser });
await O.reiter('karte');
await O.page.waitForSelector('.leaflet-marker-icon');
check(await O.page.locator('.natur-knopf').count() === 0 && await O.page.locator('#natur-fuss').count() === 0 && await O.page.locator('path.natur').count() === 0, 'fehlt natur.json, gibt es den Knopf nicht – die Karte geht trotzdem');
await O.ende({ schliessen: false });

// --- Kim hat Bock: Tobi sieht das Herz auf der Fläche
const server = fakeServer();
const T = await oeffne({ tag: MO, server, browser });
await T.reiter('wir');
await T.page.fill('#wir-name', 'Tobi');
await T.page.click('[data-aktion="starten"]');
const code = (await T.page.locator('#einladungslink').inputValue()).split('#einladung=')[1];
const K = await oeffne({ tag: MO, server, hash: `einladung=${code}`, browser });
await K.page.fill('#wir-name', 'Kim');
await K.page.click('[data-aktion="beitreten"]');
await K.page.waitForFunction(() => document.querySelector('#ansicht').innerText.includes('Kim (du)'));
await K.reiter('karte');
await K.page.waitForSelector('path.natur', { state: 'attached' });
const zeige = (x) => x.page.evaluate(async () => (await import('./js/ansicht-natur.js')).naturZeigen('i:nordwald'));
await zeige(K);
await K.page.locator('.natur-schild [data-mitwem="gastgeber"]').click();
check(await K.page.locator('.natur-schild [data-mitwem="gastgeber"]').getAttribute('aria-pressed') === 'true' && await K.page.locator('.natur-zeichen.ich').count() === 1, 'Kim sagt am Schild „Mit Tobi“');
const eng = await K.page.locator('.natur-schild').evaluate((el) => el.scrollWidth <= el.clientWidth);
check(eng, '… beide Knöpfe passen ins Schild');
await K.page.waitForFunction(() => !JSON.parse(localStorage.getItem('freizeit.stand.v1')).warteschlange.length);
await T.aktion('abgleichen');
await T.reiter('karte');
await T.page.waitForSelector('.natur-zeichen.andere', { timeout: 6000 });
check(await T.page.locator('.natur-zeichen').count() === 1, 'Tobi sieht Kims Herz auf dem Wald');
await zeige(T);
await T.page.locator('.natur-schild [data-bock]').click();
check(await T.page.locator('.natur-zeichen.treffer').count() === 1, 'wollen es beide, ist es ein Treffer');
await T.page.click('.leaflet-popup-close-button');
await T.reiter('wir');
check(await T.page.locator('#ansicht .karte', { hasText: 'Nordwald' }).count() >= 1, '… und steht in „Wir“');
await K.ende({ schliessen: false });
await T.ende();
